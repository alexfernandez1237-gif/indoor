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
  batchInput,
  categoryInput,
  completeUpgradeInput,
  equipmentInput,
  expenseInput,
  noteInput,
  priceInput,
  projectInput,
  supplierInput,
  upgradeInput,
  type Batch,
  type Category,
  type Equipment,
  type Project,
  type Upgrade,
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

  function addPriceEntry(equipmentId: string, price: number, date: string, note: string) {
    insertRow(db, TABLES.priceHistory, { id: newId('prc'), equipmentId, price, date, note, createdAt: nowIso() });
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
      db.prepare('UPDATE equipment SET categoryId = ? WHERE categoryId = ?').run(FALLBACK_CATEGORY_ID, existing.id);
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
  /* Equipamiento (lo tengo / me falta)                              */
  /* -------------------------------------------------------------- */

  app.post('/api/equipment', (req, res) => {
    const data = equipmentInput.parse(req.body);
    checkCommonRefs(data);
    const now = nowIso();
    const row = {
      id: newId('eq'),
      ...data,
      acquiredAt: data.owned ? (data.acquiredAt ?? today(req)) : data.acquiredAt,
      photo: data.photo ?? null,
      retired: false,
      createdAt: now,
      updatedAt: now,
    };
    transaction(db, () => {
      insertRow(db, TABLES.equipment, row);
      if (!data.owned && data.price > 0) addPriceEntry(row.id, data.price, today(req), 'Precio inicial');
    });
    res.status(201).json(getRow(db, TABLES.equipment, row.id));
  });

  app.put('/api/equipment/:id', (req, res) => {
    const existing = requireRow<Equipment>(TABLES.equipment, req.params.id, 'El equipo');
    const { hasPhoto: _ignored, ...base } = existing;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const data = mergeAndParse(equipmentInput, { ...base, photo: undefined }, body);
    checkCommonRefs(data);
    // Al marcarlo como conseguido se registra la fecha; al desmarcarlo se limpia.
    let acquiredAt = data.acquiredAt;
    if (data.owned && !existing.owned && !('acquiredAt' in body)) acquiredAt = today(req);
    if (!data.owned && existing.owned && !('acquiredAt' in body)) acquiredAt = null;
    transaction(db, () => {
      // photo: undefined = mantener · null = quitar · string = reemplazar
      updateRow(db, TABLES.equipment, existing.id, { ...data, acquiredAt, updatedAt: nowIso() });
      if (acquiredAt === null) db.prepare('UPDATE equipment SET acquiredAt = NULL WHERE id = ?').run(existing.id);
      if (!data.owned && data.price !== existing.price) {
        addPriceEntry(existing.id, data.price, today(req), 'Actualización del precio');
      }
    });
    res.json(getRow(db, TABLES.equipment, existing.id));
  });

  app.post('/api/equipment/:id/duplicate', (req, res) => {
    const original = getRow<Record<string, unknown>>(db, TABLES.equipment, req.params.id, true);
    if (!original) throw notFound('El equipo');
    const now = nowIso();
    const copy = {
      ...original,
      id: newId('eq'),
      name: `${String(original.name)} (copia)`.slice(0, 120),
      retired: false,
      createdAt: now,
      updatedAt: now,
    };
    insertRow(db, TABLES.equipment, copy);
    res.status(201).json(getRow(db, TABLES.equipment, copy.id));
  });

  app.delete('/api/equipment/:id', (req, res) => {
    requireRow(TABLES.equipment, req.params.id, 'El equipo');
    transaction(db, () => {
      // Si era el resultado de un upgrade, se deshace: el equipo anterior vuelve a estar activo.
      const origin = db.prepare('SELECT id, equipmentId FROM upgrades WHERE resultEquipmentId = ?').all(req.params.id) as {
        id: string;
        equipmentId: string;
      }[];
      for (const u of origin) {
        db.prepare('UPDATE equipment SET retired = 0 WHERE id = ?').run(u.equipmentId);
        db.prepare('UPDATE upgrades SET done = 0, doneAt = NULL, resultEquipmentId = NULL, updatedAt = ? WHERE id = ?').run(nowIso(), u.id);
      }
      deleteRow(db, TABLES.equipment, req.params.id);
    });
    res.status(204).end();
  });

  app.get('/api/equipment/:id/photo', (req, res) => {
    const row = db.prepare('SELECT photo FROM equipment WHERE id = ?').get(req.params.id) as { photo: string | null } | undefined;
    if (!row?.photo) throw notFound('La foto');
    const match = /^data:(image\/[a-z]+);base64,(.*)$/s.exec(row.photo);
    if (!match) throw notFound('La foto');
    res.setHeader('Content-Type', match[1]);
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.send(Buffer.from(match[2], 'base64'));
  });

  /** Registra un cambio de precio (cotización). */
  app.post('/api/equipment/:id/prices', (req, res) => {
    const e = requireRow<Equipment>(TABLES.equipment, req.params.id, 'El equipo');
    const data = priceInput.parse(req.body);
    transaction(db, () => {
      addPriceEntry(e.id, data.price, data.date, data.note);
      if (data.updateEstimate && !e.owned) updateRow(db, TABLES.equipment, e.id, { price: data.price, updatedAt: nowIso() });
    });
    res.status(201).json(getRow(db, TABLES.equipment, e.id));
  });

  app.delete('/api/price-history/:id', (req, res) => {
    requireRow(TABLES.priceHistory, req.params.id, 'El registro de precio');
    deleteRow(db, TABLES.priceHistory, req.params.id);
    res.status(204).end();
  });

  /* -------------------------------------------------------------- */
  /* Metas de upgrade                                                */
  /* -------------------------------------------------------------- */

  function checkUpgradeTarget(equipmentId: string) {
    const e = getRow<Equipment>(db, TABLES.equipment, equipmentId);
    if (!e) throw new HttpError(400, 'El equipo a mejorar no existe', { equipmentId: 'El equipo a mejorar no existe' });
    if (!e.owned || e.retired) {
      throw new HttpError(400, 'Sólo se pueden planear upgrades de equipos que ya tenés', {
        equipmentId: 'Elegí un equipo que ya tengas',
      });
    }
    return e;
  }

  app.post('/api/upgrades', (req, res) => {
    const data = upgradeInput.parse(req.body);
    checkUpgradeTarget(data.equipmentId);
    checkCommonRefs({ supplierId: data.supplierId });
    const now = nowIso();
    const row = { id: newId('upg'), ...data, done: false, doneAt: null, resultEquipmentId: null, createdAt: now, updatedAt: now };
    insertRow(db, TABLES.upgrades, row);
    res.status(201).json(getRow(db, TABLES.upgrades, row.id));
  });

  app.put('/api/upgrades/:id', (req, res) => {
    const existing = requireRow<Upgrade>(TABLES.upgrades, req.params.id, 'La meta de upgrade');
    const data = mergeAndParse(upgradeInput, { ...existing }, req.body);
    if (data.equipmentId !== existing.equipmentId) {
      if (existing.done) throw new HttpError(400, 'No se puede cambiar el equipo de un upgrade ya completado');
      checkUpgradeTarget(data.equipmentId);
    }
    checkCommonRefs({ supplierId: data.supplierId });
    updateRow(db, TABLES.upgrades, existing.id, { ...data, updatedAt: nowIso() });
    res.json(getRow(db, TABLES.upgrades, existing.id));
  });

  app.delete('/api/upgrades/:id', (req, res) => {
    requireRow(TABLES.upgrades, req.params.id, 'La meta de upgrade');
    deleteRow(db, TABLES.upgrades, req.params.id);
    res.status(204).end();
  });

  /** Completa un upgrade: crea el equipo nuevo y (opcionalmente) marca el anterior como reemplazado. */
  app.post('/api/upgrades/:id/complete', (req, res) => {
    const u = requireRow<Upgrade>(TABLES.upgrades, req.params.id, 'La meta de upgrade');
    if (u.done) throw new HttpError(400, 'Este upgrade ya está completado');
    const old = requireRow<Equipment>(TABLES.equipment, u.equipmentId, 'El equipo');
    const data = completeUpgradeInput.parse(req.body);
    const now = nowIso();
    const newEquipmentId = newId('eq');
    transaction(db, () => {
      insertRow(db, TABLES.equipment, {
        id: newEquipmentId,
        projectId: old.projectId,
        categoryId: old.categoryId,
        name: u.name,
        detail: u.detail,
        quantity: old.quantity,
        price: data.price,
        owned: true,
        priority: old.priority,
        acquiredAt: data.date,
        supplierId: u.supplierId,
        url: u.url,
        photo: null,
        notes: u.notes ? `Upgrade de: ${old.name}\n${u.notes}` : `Upgrade de: ${old.name}`,
        countsAsPurchase: true,
        retired: false,
        createdAt: now,
        updatedAt: now,
      });
      if (data.replace) updateRow(db, TABLES.equipment, old.id, { retired: true, updatedAt: now });
      updateRow(db, TABLES.upgrades, u.id, { done: true, doneAt: data.date, resultEquipmentId: newEquipmentId, updatedAt: now });
    });
    res.status(201).json({ upgrade: getRow(db, TABLES.upgrades, u.id), equipment: getRow(db, TABLES.equipment, newEquipmentId) });
  });

  /** Deshace un upgrade completado: elimina el equipo nuevo y reactiva el anterior. */
  app.post('/api/upgrades/:id/undo', (req, res) => {
    const u = requireRow<Upgrade>(TABLES.upgrades, req.params.id, 'La meta de upgrade');
    if (!u.done) throw new HttpError(400, 'Este upgrade no está completado');
    transaction(db, () => {
      if (u.resultEquipmentId) db.prepare('DELETE FROM equipment WHERE id = ?').run(u.resultEquipmentId);
      db.prepare('UPDATE equipment SET retired = 0 WHERE id = ?').run(u.equipmentId);
      db.prepare('UPDATE upgrades SET done = 0, doneAt = NULL, resultEquipmentId = NULL, updatedAt = ? WHERE id = ?').run(nowIso(), u.id);
    });
    res.json(getRow(db, TABLES.upgrades, u.id));
  });

  /* -------------------------------------------------------------- */
  /* Producción por tanda                                            */
  /* -------------------------------------------------------------- */

  app.post('/api/batches', (req, res) => {
    const data = batchInput.parse(req.body);
    checkCommonRefs({ projectId: data.projectId });
    const now = nowIso();
    const row = { id: newId('bat'), ...data, createdAt: now, updatedAt: now };
    insertRow(db, TABLES.batches, row);
    res.status(201).json(getRow(db, TABLES.batches, row.id));
  });

  app.put('/api/batches/:id', (req, res) => {
    const existing = requireRow<Batch>(TABLES.batches, req.params.id, 'La tanda');
    const data = mergeAndParse(batchInput, { ...existing }, req.body);
    checkCommonRefs({ projectId: data.projectId });
    transaction(db, () => {
      updateRow(db, TABLES.batches, existing.id, { ...data, updatedAt: nowIso() });
      // Campos que pueden volver a quedar vacíos
      db.prepare('UPDATE batches SET projectId = ?, startDate = ?, actualYield = ?, actualPricePerUnit = ? WHERE id = ?').run(
        data.projectId,
        data.startDate,
        data.actualYield,
        data.actualPricePerUnit,
        existing.id,
      );
    });
    res.json(getRow(db, TABLES.batches, existing.id));
  });

  app.delete('/api/batches/:id', (req, res) => {
    requireRow(TABLES.batches, req.params.id, 'La tanda');
    deleteRow(db, TABLES.batches, req.params.id);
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
    transaction(db, () => {
      updateRow(db, TABLES.expenses, req.params.id, { ...data, updatedAt: nowIso() });
      db.prepare('UPDATE expenses SET categoryId = ?, supplierId = ? WHERE id = ?').run(data.categoryId, data.supplierId, req.params.id);
    });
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
