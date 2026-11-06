import express, { type NextFunction, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ZodError, type z } from 'zod';
import { type DB, nowIso, seedDefaults, transaction } from './db.ts';
import { TABLES, deleteRow, exists, getRow, insertRow, loadState, updateRow, type TableDef } from './repo.ts';
import { Snapshots, exportBackup, restoreBackup, wipeAll } from './backup.ts';
import {
  FALLBACK_CATEGORY_ID,
  categoryInput,
  expenseInput,
  itemInput,
  noteInput,
  pendingInput,
  priceInput,
  projectInput,
  purchaseInput,
  supplierInput,
  type Category,
  type InventoryItem,
  type PendingItem,
  type Project,
} from '../shared/schemas.ts';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public fieldErrors?: Record<string, string>,
  ) {
    super(message);
  }
}

const notFound = (what = 'El elemento') => new HttpError(404, `${what} no existe`);

function zodFieldErrors(err: ZodError) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return fieldErrors;
}

/** Fecha "de hoy" del cliente (zona horaria del usuario) o del servidor. */
function today(req: Request) {
  const header = req.get('x-client-date');
  if (header && /^\d{4}-\d{2}-\d{2}$/.test(header)) return header;
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const newId = (prefix: string) => `${prefix}-${randomUUID()}`;

export interface AppOptions {
  db: DB;
  backupsDir: string;
  staticDir?: string;
}

export function createApp({ db, backupsDir, staticDir }: AppOptions) {
  const app = express();
  const snapshots = new Snapshots(db, backupsDir);

  app.disable('x-powered-by');
  app.use(express.json({ limit: '80mb' }));

  /* -------------------------------------------------------------- */
  /* Helpers                                                         */
  /* -------------------------------------------------------------- */

  function requireRow<T>(def: TableDef, id: string, what?: string): T {
    const row = getRow<T>(db, def, id);
    if (!row) throw notFound(what);
    return row;
  }

  function checkRef(def: TableDef, id: string | null | undefined, field: string, message: string) {
    if (id && !exists(db, def, id)) throw new HttpError(400, message, { [field]: message });
  }

  function checkCommonRefs(data: { projectId?: string | null; categoryId?: string | null; supplierId?: string | null }) {
    checkRef(TABLES.projects, data.projectId, 'projectId', 'El proyecto seleccionado no existe');
    checkRef(TABLES.categories, data.categoryId, 'categoryId', 'La categoría seleccionada no existe');
    checkRef(TABLES.suppliers, data.supplierId, 'supplierId', 'El proveedor seleccionado no existe');
  }

  function checkUniqueName(def: TableDef, name: string, exceptId?: string) {
    const row = db
      .prepare(`SELECT id FROM ${def.table} WHERE lower(trim(name)) = lower(trim(?)) AND id != ?`)
      .get(name, exceptId ?? '') as { id: string } | undefined;
    if (row) throw new HttpError(409, 'Ya existe un registro con ese nombre', { name: 'Ya existe un registro con ese nombre' });
  }

  /** Mezcla el registro existente con el parche y valida el resultado completo. */
  function mergeAndParse<S extends z.ZodTypeAny>(schema: S, existing: Record<string, unknown>, body: unknown): z.infer<S> {
    const patch = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
    return schema.parse({ ...existing, ...patch });
  }

  function addPriceEntry(pendingId: string, price: number, date: string, note: string) {
    insertRow(db, TABLES.priceHistory, { id: newId('prc'), pendingId, price, date, note, createdAt: nowIso() });
  }

  /* -------------------------------------------------------------- */
  /* Estado general                                                  */
  /* -------------------------------------------------------------- */

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/state', (_req, res) => {
    res.json(loadState(db));
  });

  /* -------------------------------------------------------------- */
  /* Proyectos                                                       */
  /* -------------------------------------------------------------- */

  app.post('/api/projects', (req, res) => {
    const data = projectInput.parse(req.body);
    const now = nowIso();
    const row = { id: newId('prj'), ...data, createdAt: now, updatedAt: now };
    insertRow(db, TABLES.projects, row);
    res.status(201).json(getRow(db, TABLES.projects, row.id));
  });

  app.put('/api/projects/:id', (req, res) => {
    const existing = requireRow<Project>(TABLES.projects, req.params.id, 'El proyecto');
    const data = mergeAndParse(projectInput, { ...existing }, req.body);
    updateRow(db, TABLES.projects, existing.id, { ...data, updatedAt: nowIso() });
    res.json(getRow(db, TABLES.projects, existing.id));
  });

  app.delete('/api/projects/:id', (req, res) => {
    requireRow(TABLES.projects, req.params.id, 'El proyecto');
    const count = (db.prepare('SELECT COUNT(*) AS n FROM projects').get() as { n: number }).n;
    if (count <= 1) throw new HttpError(400, 'Debe existir al menos un proyecto');
    deleteRow(db, TABLES.projects, req.params.id);
    res.status(204).end();
  });

  /* -------------------------------------------------------------- */
  /* Categorías                                                      */
  /* -------------------------------------------------------------- */

  app.post('/api/categories', (req, res) => {
    const data = categoryInput.parse(req.body);
    checkUniqueName(TABLES.categories, data.name);
    const max = (db.prepare('SELECT COALESCE(MAX(sortOrder), 0) AS m FROM categories').get() as { m: number }).m;
    const now = nowIso();
    const row = { id: newId('cat'), ...data, isDefault: false, sortOrder: max + 1, createdAt: now, updatedAt: now };
    insertRow(db, TABLES.categories, row);
    res.status(201).json(getRow(db, TABLES.categories, row.id));
  });

  app.put('/api/categories/:id', (req, res) => {
    const existing = requireRow<Category>(TABLES.categories, req.params.id, 'La categoría');
    const data = mergeAndParse(categoryInput, { ...existing }, req.body);
    checkUniqueName(TABLES.categories, data.name, existing.id);
    updateRow(db, TABLES.categories, existing.id, { ...data, updatedAt: nowIso() });
    res.json(getRow(db, TABLES.categories, existing.id));
  });

  app.delete('/api/categories/:id', (req, res) => {
    const existing = requireRow<Category>(TABLES.categories, req.params.id, 'La categoría');
    if (existing.isDefault) throw new HttpError(400, 'Las categorías predeterminadas no se pueden eliminar');
    transaction(db, () => {
      db.prepare('UPDATE items SET categoryId = ? WHERE categoryId = ?').run(FALLBACK_CATEGORY_ID, existing.id);
      db.prepare('UPDATE pending SET categoryId = ? WHERE categoryId = ?').run(FALLBACK_CATEGORY_ID, existing.id);
      deleteRow(db, TABLES.categories, existing.id);
    });
    res.status(204).end();
  });

  /* -------------------------------------------------------------- */
  /* Proveedores                                                     */
  /* -------------------------------------------------------------- */

  app.post('/api/suppliers', (req, res) => {
    const data = supplierInput.parse(req.body);
    checkUniqueName(TABLES.suppliers, data.name);
    const now = nowIso();
    const row = { id: newId('sup'), ...data, createdAt: now, updatedAt: now };
    insertRow(db, TABLES.suppliers, row);
    res.status(201).json(getRow(db, TABLES.suppliers, row.id));
  });

  app.put('/api/suppliers/:id', (req, res) => {
    const existing = requireRow<Record<string, unknown>>(TABLES.suppliers, req.params.id, 'El proveedor');
    const data = mergeAndParse(supplierInput, existing, req.body);
    checkUniqueName(TABLES.suppliers, data.name, req.params.id);
    updateRow(db, TABLES.suppliers, req.params.id, { ...data, updatedAt: nowIso() });
    res.json(getRow(db, TABLES.suppliers, req.params.id));
  });

  app.delete('/api/suppliers/:id', (req, res) => {
    requireRow(TABLES.suppliers, req.params.id, 'El proveedor');
    deleteRow(db, TABLES.suppliers, req.params.id);
    res.status(204).end();
  });

  /* -------------------------------------------------------------- */
  /* Inventario (Mi equipamiento)                                    */
  /* -------------------------------------------------------------- */

  app.post('/api/items', (req, res) => {
    const data = itemInput.parse(req.body);
    checkCommonRefs(data);
    if (data.pendingId && !exists(db, TABLES.pending, data.pendingId)) data.pendingId = null;
    const now = nowIso();
    const row = { id: newId('itm'), ...data, photo: data.photo ?? null, createdAt: now, updatedAt: now };
    insertRow(db, TABLES.items, row);
    res.status(201).json(getRow(db, TABLES.items, row.id));
  });

  app.put('/api/items/:id', (req, res) => {
    const existing = requireRow<InventoryItem>(TABLES.items, req.params.id, 'El equipo');
    const { hasPhoto: _ignored, ...base } = existing;
    const data = mergeAndParse(itemInput, { ...base, photo: undefined }, req.body);
    checkCommonRefs(data);
    // photo: undefined = mantener la actual · null = quitarla · string = reemplazarla
    updateRow(db, TABLES.items, existing.id, { ...data, updatedAt: nowIso() });
    res.json(getRow(db, TABLES.items, existing.id));
  });

  app.post('/api/items/:id/duplicate', (req, res) => {
    const original = getRow<Record<string, unknown>>(db, TABLES.items, req.params.id, true);
    if (!original) throw notFound('El equipo');
    const now = nowIso();
    const copy = {
      ...original,
      id: newId('itm'),
      name: `${String(original.name)} (copia)`.slice(0, 120),
      pendingId: null,
      createdAt: now,
      updatedAt: now,
    };
    insertRow(db, TABLES.items, copy);
    res.status(201).json(getRow(db, TABLES.items, copy.id));
  });

  app.delete('/api/items/:id', (req, res) => {
    requireRow(TABLES.items, req.params.id, 'El equipo');
    transaction(db, () => {
      db.prepare('UPDATE pending SET inventoryItemId = NULL WHERE inventoryItemId = ?').run(req.params.id);
      deleteRow(db, TABLES.items, req.params.id);
    });
    res.status(204).end();
  });

  app.get('/api/items/:id/photo', (req, res) => {
    const row = db.prepare('SELECT photo FROM items WHERE id = ?').get(req.params.id) as { photo: string | null } | undefined;
    if (!row?.photo) throw notFound('La foto');
    const match = /^data:(image\/[a-z]+);base64,(.*)$/s.exec(row.photo);
    if (!match) throw notFound('La foto');
    res.setHeader('Content-Type', match[1]);
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.send(Buffer.from(match[2], 'base64'));
  });

  /* -------------------------------------------------------------- */
  /* Lista de pendientes                                             */
  /* -------------------------------------------------------------- */

  app.post('/api/pending', (req, res) => {
    const data = pendingInput.parse(req.body);
    checkCommonRefs(data);
    if (data.status === 'comprado') {
      throw new HttpError(400, 'Usá "Marcar como comprado" para registrar una compra', {
        status: 'No se puede crear directamente como comprado',
      });
    }
    const now = nowIso();
    const row = {
      id: newId('pnd'),
      ...data,
      actualUnitPrice: null,
      purchasedAt: null,
      inventoryItemId: null,
      createdAt: now,
      updatedAt: now,
    };
    transaction(db, () => {
      insertRow(db, TABLES.pending, row);
      if (data.estimatedUnitPrice > 0) addPriceEntry(row.id, data.estimatedUnitPrice, today(req), 'Precio inicial');
    });
    res.status(201).json(getRow(db, TABLES.pending, row.id));
  });

  app.put('/api/pending/:id', (req, res) => {
    const existing = requireRow<PendingItem>(TABLES.pending, req.params.id, 'El pendiente');
    const data = mergeAndParse(pendingInput, { ...existing }, req.body);
    checkCommonRefs(data);
    if (existing.status === 'comprado' && data.status !== 'comprado') {
      throw new HttpError(400, 'Para volver a pendiente usá "Revertir compra"', { status: 'Usá "Revertir compra"' });
    }
    if (existing.status !== 'comprado' && data.status === 'comprado') {
      throw new HttpError(400, 'Usá "Marcar como comprado" para registrar la compra', {
        status: 'Usá "Marcar como comprado"',
      });
    }
    transaction(db, () => {
      updateRow(db, TABLES.pending, existing.id, { ...data, updatedAt: nowIso() });
      if (data.estimatedUnitPrice !== existing.estimatedUnitPrice && data.status !== 'comprado') {
        addPriceEntry(existing.id, data.estimatedUnitPrice, today(req), 'Actualización del precio estimado');
      }
    });
    res.json(getRow(db, TABLES.pending, existing.id));
  });

  app.delete('/api/pending/:id', (req, res) => {
    requireRow(TABLES.pending, req.params.id, 'El pendiente');
    transaction(db, () => {
      db.prepare('UPDATE items SET pendingId = NULL WHERE pendingId = ?').run(req.params.id);
      deleteRow(db, TABLES.pending, req.params.id);
    });
    res.status(204).end();
  });

  /** Marca un pendiente como comprado y lo transfiere al inventario. */
  app.post('/api/pending/:id/purchase', (req, res) => {
    const p = requireRow<PendingItem>(TABLES.pending, req.params.id, 'El pendiente');
    if (p.status !== 'pendiente') throw new HttpError(400, 'Sólo se pueden comprar elementos pendientes');
    const data = purchaseInput.parse(req.body);
    checkCommonRefs({ supplierId: data.supplierId });
    const now = nowIso();
    const supplierId = data.supplierId ?? p.supplierId;
    const result = transaction(db, () => {
      const itemId = newId('itm');
      insertRow(db, TABLES.items, {
        id: itemId,
        projectId: p.projectId,
        categoryId: p.categoryId,
        name: p.name,
        brand: data.brand,
        model: data.model,
        quantity: data.quantity,
        unitPrice: data.unitPrice,
        acquiredAt: data.date,
        condition: data.condition,
        location: data.location,
        photo: null,
        notes: [p.description, data.notes].filter(Boolean).join('\n\n'),
        supplierId,
        countsAsPurchase: true,
        pendingId: p.id,
        createdAt: now,
        updatedAt: now,
      });

      let remainderId: string | null = null;
      if (data.quantity < p.quantity && data.keepRemaining) {
        remainderId = newId('pnd');
        insertRow(db, TABLES.pending, {
          ...p,
          id: remainderId,
          quantity: p.quantity - data.quantity,
          status: 'pendiente',
          actualUnitPrice: null,
          purchasedAt: null,
          inventoryItemId: null,
          createdAt: now,
          updatedAt: now,
        });
        if (p.estimatedUnitPrice > 0) addPriceEntry(remainderId, p.estimatedUnitPrice, data.date, 'Unidades restantes');
      }

      updateRow(db, TABLES.pending, p.id, {
        status: 'comprado',
        quantity: data.quantity,
        actualUnitPrice: data.unitPrice,
        purchasedAt: data.date,
        inventoryItemId: itemId,
        supplierId,
        updatedAt: now,
      });
      addPriceEntry(p.id, data.unitPrice, data.date, 'Precio real de compra');
      return { itemId, remainderId };
    });
    res.status(201).json({
      pending: getRow(db, TABLES.pending, p.id),
      item: getRow(db, TABLES.items, result.itemId),
      remainder: result.remainderId ? getRow(db, TABLES.pending, result.remainderId) : null,
    });
  });

  /** Revierte una compra: elimina el equipo creado y vuelve el elemento a pendiente. */
  app.post('/api/pending/:id/revert', (req, res) => {
    const p = requireRow<PendingItem>(TABLES.pending, req.params.id, 'El pendiente');
    if (p.status !== 'comprado') throw new HttpError(400, 'El elemento no está marcado como comprado');
    const removeItem = (req.body as { removeItem?: unknown } | undefined)?.removeItem !== false;
    transaction(db, () => {
      if (removeItem && p.inventoryItemId) {
        db.prepare('DELETE FROM items WHERE id = ? AND pendingId = ?').run(p.inventoryItemId, p.id);
      } else if (p.inventoryItemId) {
        db.prepare('UPDATE items SET pendingId = NULL WHERE id = ?').run(p.inventoryItemId);
      }
      updateRow(db, TABLES.pending, p.id, {
        status: 'pendiente',
        actualUnitPrice: null,
        purchasedAt: null,
        inventoryItemId: null,
        updatedAt: nowIso(),
      });
    });
    res.json(getRow(db, TABLES.pending, p.id));
  });

  /** Registra un cambio de precio (cotización) para un pendiente. */
  app.post('/api/pending/:id/prices', (req, res) => {
    const p = requireRow<PendingItem>(TABLES.pending, req.params.id, 'El pendiente');
    const data = priceInput.parse(req.body);
    transaction(db, () => {
      addPriceEntry(p.id, data.price, data.date, data.note);
      if (data.updateEstimate && p.status === 'pendiente') {
        updateRow(db, TABLES.pending, p.id, { estimatedUnitPrice: data.price, updatedAt: nowIso() });
      }
    });
    res.status(201).json(getRow(db, TABLES.pending, p.id));
  });

  app.delete('/api/price-history/:id', (req, res) => {
    requireRow(TABLES.priceHistory, req.params.id, 'El registro de precio');
    deleteRow(db, TABLES.priceHistory, req.params.id);
    res.status(204).end();
  });

  /* -------------------------------------------------------------- */
  /* Gastos                                                          */
  /* -------------------------------------------------------------- */

  app.post('/api/expenses', (req, res) => {
    const data = expenseInput.parse(req.body);
    checkCommonRefs(data);
    const now = nowIso();
    const row = { id: newId('exp'), ...data, createdAt: now, updatedAt: now };
    insertRow(db, TABLES.expenses, row);
    res.status(201).json(getRow(db, TABLES.expenses, row.id));
  });

  app.put('/api/expenses/:id', (req, res) => {
    const existing = requireRow<Record<string, unknown>>(TABLES.expenses, req.params.id, 'El gasto');
    const data = mergeAndParse(expenseInput, existing, req.body);
    checkCommonRefs(data);
    updateRow(db, TABLES.expenses, req.params.id, { ...data, updatedAt: nowIso() });
    res.json(getRow(db, TABLES.expenses, req.params.id));
  });

  app.delete('/api/expenses/:id', (req, res) => {
    requireRow(TABLES.expenses, req.params.id, 'El gasto');
    deleteRow(db, TABLES.expenses, req.params.id);
    res.status(204).end();
  });

  /* -------------------------------------------------------------- */
  /* Notas                                                           */
  /* -------------------------------------------------------------- */

  app.post('/api/notes', (req, res) => {
    const data = noteInput.parse(req.body);
    checkCommonRefs({ projectId: data.projectId });
    const now = nowIso();
    const row = { id: newId('not'), ...data, createdAt: now, updatedAt: now };
    insertRow(db, TABLES.notes, row);
    res.status(201).json(getRow(db, TABLES.notes, row.id));
  });

  app.put('/api/notes/:id', (req, res) => {
    const existing = requireRow<Record<string, unknown>>(TABLES.notes, req.params.id, 'La nota');
    const data = mergeAndParse(noteInput, existing, req.body);
    checkCommonRefs({ projectId: data.projectId });
    updateRow(db, TABLES.notes, req.params.id, { ...data, updatedAt: nowIso() });
    res.json(getRow(db, TABLES.notes, req.params.id));
  });

  app.delete('/api/notes/:id', (req, res) => {
    requireRow(TABLES.notes, req.params.id, 'La nota');
    deleteRow(db, TABLES.notes, req.params.id);
    res.status(204).end();
  });

  /* -------------------------------------------------------------- */
  /* Copias de seguridad                                             */
  /* -------------------------------------------------------------- */

  app.get('/api/backup', (_req, res) => {
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    res.setHeader('Content-Disposition', `attachment; filename="indoor-manager-${stamp}.json"`);
    res.json(exportBackup(db));
  });

  app.post('/api/restore', (req, res) => {
    snapshots.create('prerestore');
    restoreBackup(db, req.body);
    res.json({ ok: true });
  });

  app.post('/api/reset', (_req, res) => {
    snapshots.create('prereset');
    transaction(db, () => {
      wipeAll(db);
      seedDefaults(db);
    });
    res.json({ ok: true });
  });

  app.get('/api/backups', (_req, res) => {
    res.json(snapshots.list());
  });

  app.post('/api/backups', (_req, res) => {
    res.status(201).json(snapshots.create('manual'));
  });

  app.get('/api/backups/:name', (req, res) => {
    if (!snapshots.isValidName(req.params.name)) throw new HttpError(400, 'Nombre de copia inválido');
    const file = snapshots.path(req.params.name);
    if (!existsSync(file)) throw notFound('La copia');
    res.download(file, req.params.name);
  });

  app.post('/api/backups/:name/restore', (req, res) => {
    if (!snapshots.isValidName(req.params.name)) throw new HttpError(400, 'Nombre de copia inválido');
    if (!existsSync(snapshots.path(req.params.name))) throw notFound('La copia');
    const content = snapshots.read(req.params.name);
    snapshots.create('prerestore');
    restoreBackup(db, content);
    res.json({ ok: true });
  });

  app.delete('/api/backups/:name', (req, res) => {
    if (!snapshots.isValidName(req.params.name)) throw new HttpError(400, 'Nombre de copia inválido');
    if (!existsSync(snapshots.path(req.params.name))) throw notFound('La copia');
    snapshots.remove(req.params.name);
    res.status(204).end();
  });

  app.use('/api', (_req, _res) => {
    throw new HttpError(404, 'Ruta no encontrada');
  });

  /* -------------------------------------------------------------- */
  /* Frontend compilado                                              */
  /* -------------------------------------------------------------- */

  if (staticDir && existsSync(staticDir)) {
    app.use(express.static(staticDir, { index: false, maxAge: '1h' }));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(join(staticDir, 'index.html'));
    });
  }

  /* -------------------------------------------------------------- */
  /* Errores                                                         */
  /* -------------------------------------------------------------- */

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      const fieldErrors = zodFieldErrors(err);
      const first = Object.values(fieldErrors)[0];
      res.status(400).json({ error: first ? `Datos inválidos: ${first}` : 'Datos inválidos', fieldErrors });
      return;
    }
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message, fieldErrors: err.fieldErrors });
      return;
    }
    const e = err as { type?: string; status?: number; message?: string; code?: string };
    if (e?.type === 'entity.too.large') {
      res.status(413).json({ error: 'El archivo es demasiado grande' });
      return;
    }
    if (e?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'El contenido enviado no es JSON válido' });
      return;
    }
    if (typeof e?.message === 'string' && e.message.includes('FOREIGN KEY constraint failed')) {
      res.status(400).json({ error: 'Los datos contienen referencias inválidas (proyecto, categoría o proveedor inexistente)' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  });

  return { app, snapshots };
}
