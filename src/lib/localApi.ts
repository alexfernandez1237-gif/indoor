/**
 * Implementación de la API que corre completamente en el navegador.
 * Replica la lógica del servidor (validaciones, cascadas, upgrades, historial de precios)
 * y guarda todo en IndexedDB. Se usa en la versión publicada (GitHub Pages).
 */
import { ZodError, type z } from 'zod';
import {
  BACKUP_APP_ID,
  BACKUP_VERSION,
  DEFAULT_CATEGORIES,
  DEFAULT_PROJECT,
  FALLBACK_CATEGORY_ID,
  backupSchema,
  batchInput,
  categoryInput,
  completeUpgradeInput,
  equipmentInput,
  expenseInput,
  noteInput,
  priceInput,
  projectInput,
  supplierInput,
  upgradeBackupFormat,
  upgradeInput,
  type BackupFile,
  type Dataset,
} from '../../shared/schemas.ts';

/* ------------------------------------------------------------------ */
/* Tipos y almacenamiento                                              */
/* ------------------------------------------------------------------ */

export type FullData = BackupFile['data'];
type Row = Record<string, unknown> & { id: string };

export interface Snapshot {
  name: string;
  createdAt: string;
  reason: string;
  size: number;
  file: BackupFile;
}

export interface Storage {
  load(): Promise<{ data: FullData | null; snapshots: Snapshot[] }>;
  saveData(data: FullData): Promise<void>;
  saveSnapshots(snapshots: Snapshot[]): Promise<void>;
}

export class LocalApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fieldErrors?: Record<string, string>,
  ) {
    super(message);
  }
}

const EMPTY = (): FullData => ({
  projects: [],
  categories: [],
  suppliers: [],
  equipment: [],
  upgrades: [],
  expenses: [],
  priceHistory: [],
  notes: [],
  batches: [],
});

const MAX_SNAPSHOTS = 10;

/* ------------------------------------------------------------------ */
/* IndexedDB                                                           */
/* ------------------------------------------------------------------ */

export function indexedDbStorage(dbName = 'indoor-manager'): Storage {
  const open = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  const get = async <T>(key: string): Promise<T | undefined> => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const r = db.transaction('kv').objectStore('kv').get(key);
      r.onsuccess = () => resolve(r.result as T | undefined);
      r.onerror = () => reject(r.error);
    });
  };
  const put = async (key: string, value: unknown) => {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('No se pudo guardar (¿falta espacio?)'));
    });
  };
  return {
    async load() {
      return { data: (await get<FullData>('data')) ?? null, snapshots: (await get<Snapshot[]>('snapshots')) ?? [] };
    },
    saveData: (data) => put('data', data),
    saveSnapshots: (s) => put('snapshots', s),
  };
}

export function memoryStorage(): Storage {
  let data: FullData | null = null;
  let snapshots: Snapshot[] = [];
  return {
    async load() {
      return { data: data ? structuredClone(data) : null, snapshots: structuredClone(snapshots) };
    },
    async saveData(d) {
      data = structuredClone(d);
    },
    async saveSnapshots(s) {
      snapshots = structuredClone(s);
    },
  };
}

/* ------------------------------------------------------------------ */
/* API local                                                           */
/* ------------------------------------------------------------------ */

const nowIso = () => new Date().toISOString();
const uid = (prefix: string) =>
  `${prefix}-${typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)}`;
const pad = (n: number) => String(n).padStart(2, '0');
function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function zodToApiError(err: ZodError) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  const first = Object.values(fieldErrors)[0];
  return new LocalApiError(400, first ? `Datos inválidos: ${first}` : 'Datos inválidos', fieldErrors);
}

function parse<S extends z.ZodTypeAny>(schema: S, value: unknown): z.infer<S> {
  try {
    return schema.parse(value);
  } catch (err) {
    if (err instanceof ZodError) throw zodToApiError(err);
    throw err;
  }
}

type Coll = keyof FullData;

export function createLocalApi(storage: Storage) {
  let data: FullData = EMPTY();
  let snapshots: Snapshot[] = [];
  let loaded: Promise<void> | null = null;
  /** Cola para que las escrituras no se pisen. */
  let queue: Promise<unknown> = Promise.resolve();
  const photos = new Map<string, string>();

  function seedDefaults(d: FullData) {
    const now = nowIso();
    DEFAULT_CATEGORIES.forEach((c, i) => {
      if (!d.categories.some((x) => x.id === c.id)) {
        d.categories.push({ ...c, isDefault: true, sortOrder: i, createdAt: now, updatedAt: now });
      }
    });
    if (d.projects.length === 0) {
      d.projects.push({ ...DEFAULT_PROJECT, budget: 0, createdAt: now, updatedAt: now });
    }
  }

  function refreshPhotos() {
    photos.clear();
    for (const e of data.equipment) if (e.photo) photos.set(e.id, e.photo);
  }

  async function ensureLoaded() {
    if (!loaded) {
      loaded = (async () => {
        const stored = await storage.load();
        data = stored.data ? { ...EMPTY(), ...stored.data } : EMPTY();
        snapshots = stored.snapshots;
        seedDefaults(data);
        refreshPhotos();
        if (!stored.data) await storage.saveData(data);
        // Copia automática diaria
        const last = snapshots[0];
        if (!last || Date.now() - new Date(last.createdAt).getTime() > 24 * 3600 * 1000) {
          if (stored.data) await addSnapshot('auto');
        }
      })();
    }
    await loaded;
  }

  /** Ejecuta una modificación sobre una copia y la guarda; si falla, no cambia nada. */
  function mutate<T>(fn: (d: FullData) => T): Promise<T> {
    const run = async () => {
      await ensureLoaded();
      const draft = structuredClone(data);
      const result = fn(draft);
      await storage.saveData(draft);
      data = draft;
      refreshPhotos();
      return result;
    };
    const p = queue.then(run, run);
    queue = p.catch(() => undefined);
    return p;
  }

  function exportFile(): BackupFile {
    return { app: BACKUP_APP_ID, version: BACKUP_VERSION, exportedAt: nowIso(), data: structuredClone(data) };
  }

  async function addSnapshot(reason: 'manual' | 'auto' | 'prerestore' | 'prereset') {
    const d = new Date();
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    let name = `indoor-${stamp}-${reason}.json`;
    let n = 1;
    while (snapshots.some((s) => s.name === name)) name = `indoor-${stamp}${n++}-${reason}.json`;
    const file = exportFile();
    const snap: Snapshot = { name, createdAt: d.toISOString(), reason, size: JSON.stringify(file).length, file };
    snapshots = [snap, ...snapshots].slice(0, MAX_SNAPSHOTS);
    await storage.saveSnapshots(snapshots);
    return snap;
  }

  /* -------------------------- helpers ---------------------------- */

  const find = <K extends Coll>(d: FullData, coll: K, id: string) => (d[coll] as unknown as Row[]).find((r) => r.id === id);

  function requireRow<K extends Coll>(d: FullData, coll: K, id: string, what = 'El elemento'): FullData[K][number] {
    const row = find(d, coll, id);
    if (!row) throw new LocalApiError(404, `${what} no existe`);
    return row as unknown as FullData[K][number];
  }

  function checkRef(d: FullData, coll: Coll, id: string | null | undefined, field: string, message: string) {
    if (id && !find(d, coll, id)) throw new LocalApiError(400, message, { [field]: message });
  }

  function checkCommonRefs(d: FullData, x: { projectId?: string | null; categoryId?: string | null; supplierId?: string | null }) {
    checkRef(d, 'projects', x.projectId, 'projectId', 'El proyecto seleccionado no existe');
    checkRef(d, 'categories', x.categoryId, 'categoryId', 'La categoría seleccionada no existe');
    checkRef(d, 'suppliers', x.supplierId, 'supplierId', 'El proveedor seleccionado no existe');
  }

  function checkUniqueName(rows: { id: string; name: string }[], name: string, exceptId?: string) {
    const n = name.trim().toLowerCase();
    if (rows.some((r) => r.id !== exceptId && r.name.trim().toLowerCase() === n)) {
      throw new LocalApiError(409, 'Ya existe un registro con ese nombre', { name: 'Ya existe un registro con ese nombre' });
    }
  }

  function merge(existing: object, body: unknown) {
    return { ...existing, ...(body && typeof body === 'object' ? body : {}) };
  }

  function addPrice(d: FullData, equipmentId: string, price: number, date: string, note: string) {
    d.priceHistory.push({ id: uid('prc'), equipmentId, price, date, note, createdAt: nowIso() });
  }

  function replaceRow<K extends Coll>(d: FullData, coll: K, row: FullData[K][number]) {
    const list = d[coll] as unknown as Row[];
    const i = list.findIndex((r) => r.id === (row as Row).id);
    list[i] = row as Row;
  }

  function deleteEquipment(d: FullData, id: string) {
    // Si era resultado de un upgrade, se deshace
    for (const u of d.upgrades.filter((x) => x.resultEquipmentId === id)) {
      const old = d.equipment.find((e) => e.id === u.equipmentId);
      if (old) old.retired = false;
      Object.assign(u, { done: false, doneAt: null, resultEquipmentId: null, updatedAt: nowIso() });
    }
    d.equipment = d.equipment.filter((e) => e.id !== id);
    d.upgrades = d.upgrades.filter((u) => u.equipmentId !== id);
    d.priceHistory = d.priceHistory.filter((h) => h.equipmentId !== id);
  }

  function lightState(): Dataset {
    const d = structuredClone(data);
    return {
      ...d,
      equipment: d.equipment.map(({ photo, ...e }) => ({ ...e, hasPhoto: Boolean(photo) })),
      categories: [...d.categories].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
      priceHistory: [...d.priceHistory].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)),
    } as Dataset;
  }

  type Body = Record<string, unknown>;

  /* --------------------------- create ---------------------------- */

  const creators: Record<string, (d: FullData, body: unknown) => { id: string }> = {
    projects(d, body) {
      const x = parse(projectInput, body);
      const now = nowIso();
      const row = { id: uid('prj'), ...x, createdAt: now, updatedAt: now };
      d.projects.push(row);
      return row;
    },
    categories(d, body) {
      const x = parse(categoryInput, body);
      checkUniqueName(d.categories, x.name);
      const now = nowIso();
      const max = d.categories.reduce((m, c) => Math.max(m, c.sortOrder), 0);
      const row = { id: uid('cat'), ...x, isDefault: false, sortOrder: max + 1, createdAt: now, updatedAt: now };
      d.categories.push(row);
      return row;
    },
    suppliers(d, body) {
      const x = parse(supplierInput, body);
      checkUniqueName(d.suppliers, x.name);
      const now = nowIso();
      const row = { id: uid('sup'), ...x, createdAt: now, updatedAt: now };
      d.suppliers.push(row);
      return row;
    },
    equipment(d, body) {
      const x = parse(equipmentInput, body);
      checkCommonRefs(d, x);
      const now = nowIso();
      const row = {
        id: uid('eq'),
        ...x,
        acquiredAt: x.owned ? (x.acquiredAt ?? todayISO()) : x.acquiredAt,
        photo: x.photo ?? null,
        retired: false,
        createdAt: now,
        updatedAt: now,
      };
      d.equipment.push(row);
      if (!x.owned && x.price > 0) addPrice(d, row.id, x.price, todayISO(), 'Precio inicial');
      return row;
    },
    upgrades(d, body) {
      const x = parse(upgradeInput, body);
      checkUpgradeTarget(d, x.equipmentId);
      checkCommonRefs(d, { supplierId: x.supplierId });
      const now = nowIso();
      const row = { id: uid('upg'), ...x, done: false, doneAt: null, resultEquipmentId: null, createdAt: now, updatedAt: now };
      d.upgrades.push(row);
      return row;
    },
    expenses(d, body) {
      const x = parse(expenseInput, body);
      checkCommonRefs(d, x);
      const now = nowIso();
      const row = { id: uid('exp'), ...x, createdAt: now, updatedAt: now };
      d.expenses.push(row);
      return row;
    },
    notes(d, body) {
      const x = parse(noteInput, body);
      checkCommonRefs(d, { projectId: x.projectId });
      const now = nowIso();
      const row = { id: uid('not'), ...x, createdAt: now, updatedAt: now };
      d.notes.push(row);
      return row;
    },
    batches(d, body) {
      const x = parse(batchInput, body);
      checkCommonRefs(d, { projectId: x.projectId });
      const now = nowIso();
      const row = { id: uid('bat'), ...x, createdAt: now, updatedAt: now };
      d.batches.push(row);
      return row;
    },
  };

  function checkUpgradeTarget(d: FullData, equipmentId: string) {
    const e = d.equipment.find((x) => x.id === equipmentId);
    if (!e) throw new LocalApiError(400, 'El equipo a mejorar no existe', { equipmentId: 'El equipo a mejorar no existe' });
    if (!e.owned || e.retired) {
      throw new LocalApiError(400, 'Sólo se pueden planear upgrades de equipos que ya tenés', { equipmentId: 'Elegí un equipo que ya tengas' });
    }
  }

  /* --------------------------- update ---------------------------- */

  const updaters: Record<string, (d: FullData, id: string, body: unknown) => { id: string }> = {
    projects(d, id, body) {
      const ex = requireRow(d, 'projects', id, 'El proyecto');
      const row = { ...ex, ...parse(projectInput, merge(ex, body)), updatedAt: nowIso() };
      replaceRow(d, 'projects', row);
      return row;
    },
    categories(d, id, body) {
      const ex = requireRow(d, 'categories', id, 'La categoría');
      const x = parse(categoryInput, merge(ex, body));
      checkUniqueName(d.categories, x.name, id);
      const row = { ...ex, ...x, updatedAt: nowIso() };
      replaceRow(d, 'categories', row);
      return row;
    },
    suppliers(d, id, body) {
      const ex = requireRow(d, 'suppliers', id, 'El proveedor');
      const x = parse(supplierInput, merge(ex, body));
      checkUniqueName(d.suppliers, x.name, id);
      const row = { ...ex, ...x, updatedAt: nowIso() };
      replaceRow(d, 'suppliers', row);
      return row;
    },
    equipment(d, id, body) {
      const ex = requireRow(d, 'equipment', id, 'El equipo');
      const b = (body ?? {}) as Body;
      const x = parse(equipmentInput, merge({ ...ex, photo: undefined }, b));
      checkCommonRefs(d, x);
      let acquiredAt = x.acquiredAt;
      if (x.owned && !ex.owned && !('acquiredAt' in b)) acquiredAt = todayISO();
      if (!x.owned && ex.owned && !('acquiredAt' in b)) acquiredAt = null;
      const row = { ...ex, ...x, acquiredAt, photo: x.photo === undefined ? ex.photo : x.photo, updatedAt: nowIso() };
      replaceRow(d, 'equipment', row);
      if (!x.owned && x.price !== ex.price) addPrice(d, id, x.price, todayISO(), 'Actualización del precio');
      return row;
    },
    upgrades(d, id, body) {
      const ex = requireRow(d, 'upgrades', id, 'La meta de upgrade');
      const x = parse(upgradeInput, merge(ex, body));
      if (x.equipmentId !== ex.equipmentId) {
        if (ex.done) throw new LocalApiError(400, 'No se puede cambiar el equipo de un upgrade ya completado');
        checkUpgradeTarget(d, x.equipmentId);
      }
      checkCommonRefs(d, { supplierId: x.supplierId });
      const row = { ...ex, ...x, updatedAt: nowIso() };
      replaceRow(d, 'upgrades', row);
      return row;
    },
    expenses(d, id, body) {
      const ex = requireRow(d, 'expenses', id, 'El gasto');
      const x = parse(expenseInput, merge(ex, body));
      checkCommonRefs(d, x);
      const row = { ...ex, ...x, updatedAt: nowIso() };
      replaceRow(d, 'expenses', row);
      return row;
    },
    notes(d, id, body) {
      const ex = requireRow(d, 'notes', id, 'La nota');
      const x = parse(noteInput, merge(ex, body));
      checkCommonRefs(d, { projectId: x.projectId });
      const row = { ...ex, ...x, updatedAt: nowIso() };
      replaceRow(d, 'notes', row);
      return row;
    },
    batches(d, id, body) {
      const ex = requireRow(d, 'batches', id, 'La tanda');
      const x = parse(batchInput, merge(ex, body));
      checkCommonRefs(d, { projectId: x.projectId });
      const row = { ...ex, ...x, updatedAt: nowIso() };
      replaceRow(d, 'batches', row);
      return row;
    },
  };

  /* --------------------------- delete ---------------------------- */

  const removers: Record<string, (d: FullData, id: string) => void> = {
    projects(d, id) {
      requireRow(d, 'projects', id, 'El proyecto');
      if (d.projects.length <= 1) throw new LocalApiError(400, 'Debe existir al menos un proyecto');
      for (const e of d.equipment.filter((x) => x.projectId === id)) deleteEquipment(d, e.id);
      d.expenses = d.expenses.filter((x) => x.projectId !== id);
      d.notes = d.notes.filter((x) => x.projectId !== id);
      for (const b of d.batches) if (b.projectId === id) b.projectId = null;
      d.projects = d.projects.filter((p) => p.id !== id);
    },
    categories(d, id) {
      const c = requireRow(d, 'categories', id, 'La categoría');
      if (c.isDefault) throw new LocalApiError(400, 'Las categorías predeterminadas no se pueden eliminar');
      for (const e of d.equipment) if (e.categoryId === id) e.categoryId = FALLBACK_CATEGORY_ID;
      for (const x of d.expenses) if (x.categoryId === id) x.categoryId = null;
      d.categories = d.categories.filter((x) => x.id !== id);
    },
    suppliers(d, id) {
      requireRow(d, 'suppliers', id, 'El proveedor');
      for (const r of [...d.equipment, ...d.upgrades, ...d.expenses]) if (r.supplierId === id) r.supplierId = null;
      d.suppliers = d.suppliers.filter((x) => x.id !== id);
    },
    equipment(d, id) {
      requireRow(d, 'equipment', id, 'El equipo');
      deleteEquipment(d, id);
    },
    upgrades(d, id) {
      requireRow(d, 'upgrades', id, 'La meta de upgrade');
      d.upgrades = d.upgrades.filter((x) => x.id !== id);
    },
    expenses(d, id) {
      requireRow(d, 'expenses', id, 'El gasto');
      d.expenses = d.expenses.filter((x) => x.id !== id);
    },
    notes(d, id) {
      requireRow(d, 'notes', id, 'La nota');
      d.notes = d.notes.filter((x) => x.id !== id);
    },
    batches(d, id) {
      requireRow(d, 'batches', id, 'La tanda');
      d.batches = d.batches.filter((x) => x.id !== id);
    },
    'price-history'(d, id) {
      requireRow(d, 'priceHistory', id, 'El registro de precio');
      d.priceHistory = d.priceHistory.filter((x) => x.id !== id);
    },
  };

  function restoreInto(raw: unknown): FullData {
    let file: BackupFile;
    try {
      file = backupSchema.parse(upgradeBackupFormat(raw));
    } catch (err) {
      if (err instanceof ZodError) throw zodToApiError(err);
      throw err;
    }
    const d = structuredClone(file.data);
    seedDefaults(d);
    // Integridad básica de referencias
    const projects = new Set(d.projects.map((p) => p.id));
    const categories = new Set(d.categories.map((c) => c.id));
    for (const e of d.equipment) {
      if (!projects.has(e.projectId) || !categories.has(e.categoryId)) {
        throw new LocalApiError(400, 'Los datos contienen referencias inválidas (proyecto o categoría inexistente)');
      }
    }
    return d;
  }

  return {
    /** Data URL de la foto de un equipo (para <img src>). */
    photo: (id: string) => photos.get(id) ?? '',

    async state(): Promise<Dataset> {
      await ensureLoaded();
      await queue;
      return lightState();
    },
    create: (resource: string, body: unknown) =>
      mutate((d) => {
        const fn = creators[resource];
        if (!fn) throw new LocalApiError(404, 'Ruta no encontrada');
        return { id: fn(d, body).id };
      }),
    update: (resource: string, id: string, body: unknown) =>
      mutate((d) => {
        const fn = updaters[resource];
        if (!fn) throw new LocalApiError(404, 'Ruta no encontrada');
        return { id: fn(d, id, body).id };
      }),
    remove: (resource: string, id: string) =>
      mutate((d) => {
        const fn = removers[resource];
        if (!fn) throw new LocalApiError(404, 'Ruta no encontrada');
        fn(d, id);
      }),
    duplicateEquipment: (id: string) =>
      mutate((d) => {
        const ex = requireRow(d, 'equipment', id, 'El equipo');
        const now = nowIso();
        const copy = { ...structuredClone(ex), id: uid('eq'), name: `${ex.name} (copia)`.slice(0, 120), retired: false, createdAt: now, updatedAt: now };
        d.equipment.push(copy);
        return { id: copy.id };
      }),
    addPrice: (id: string, body: unknown) =>
      mutate((d) => {
        const e = requireRow(d, 'equipment', id, 'El equipo');
        const x = parse(priceInput, body);
        addPrice(d, id, x.price, x.date, x.note);
        if (x.updateEstimate && !e.owned) Object.assign(e, { price: x.price, updatedAt: nowIso() });
      }),
    completeUpgrade: (id: string, body: unknown) =>
      mutate((d) => {
        const u = requireRow(d, 'upgrades', id, 'La meta de upgrade');
        if (u.done) throw new LocalApiError(400, 'Este upgrade ya está completado');
        const old = requireRow(d, 'equipment', u.equipmentId, 'El equipo');
        const x = parse(completeUpgradeInput, body);
        const now = nowIso();
        const eq = {
          id: uid('eq'),
          projectId: old.projectId,
          categoryId: old.categoryId,
          name: u.name,
          detail: u.detail,
          quantity: old.quantity,
          price: x.price,
          owned: true,
          priority: old.priority,
          acquiredAt: x.date,
          supplierId: u.supplierId,
          url: u.url,
          photo: null,
          notes: u.notes ? `Upgrade de: ${old.name}\n${u.notes}` : `Upgrade de: ${old.name}`,
          countsAsPurchase: true,
          retired: false,
          createdAt: now,
          updatedAt: now,
        };
        d.equipment.push(eq);
        if (x.replace) Object.assign(old, { retired: true, updatedAt: now });
        Object.assign(u, { done: true, doneAt: x.date, resultEquipmentId: eq.id, updatedAt: now });
        return { equipment: { id: eq.id } };
      }),
    undoUpgrade: (id: string) =>
      mutate((d) => {
        const u = requireRow(d, 'upgrades', id, 'La meta de upgrade');
        if (!u.done) throw new LocalApiError(400, 'Este upgrade no está completado');
        if (u.resultEquipmentId) {
          d.equipment = d.equipment.filter((e) => e.id !== u.resultEquipmentId);
          d.priceHistory = d.priceHistory.filter((h) => h.equipmentId !== u.resultEquipmentId);
        }
        const old = d.equipment.find((e) => e.id === u.equipmentId);
        if (old) old.retired = false;
        Object.assign(u, { done: false, doneAt: null, resultEquipmentId: null, updatedAt: nowIso() });
      }),

    /* ------------------------- copias ------------------------- */
    async exportBackup(): Promise<BackupFile> {
      await ensureLoaded();
      await queue;
      return exportFile();
    },
    async restore(raw: unknown) {
      await ensureLoaded();
      const next = restoreInto(raw);
      await addSnapshot('prerestore');
      await mutate((d) => {
        Object.assign(d, next);
      });
    },
    async reset() {
      await ensureLoaded();
      await addSnapshot('prereset');
      await mutate((d) => {
        Object.assign(d, EMPTY());
        seedDefaults(d);
      });
    },
    async listBackups() {
      await ensureLoaded();
      return snapshots.map(({ name, createdAt, reason, size }) => ({ name, createdAt, reason, size }));
    },
    async createBackup() {
      await ensureLoaded();
      await queue;
      const s = await addSnapshot('manual');
      return { name: s.name, createdAt: s.createdAt, reason: s.reason, size: s.size };
    },
    async getBackup(name: string) {
      await ensureLoaded();
      const s = snapshots.find((x) => x.name === name);
      if (!s) throw new LocalApiError(404, 'La copia no existe');
      return s.file;
    },
    async restoreBackup(name: string) {
      await ensureLoaded();
      const s = snapshots.find((x) => x.name === name);
      if (!s) throw new LocalApiError(404, 'La copia no existe');
      const next = restoreInto(s.file);
      await addSnapshot('prerestore');
      await mutate((d) => {
        Object.assign(d, next);
      });
    },
    async deleteBackup(name: string) {
      await ensureLoaded();
      if (!snapshots.some((x) => x.name === name)) throw new LocalApiError(404, 'La copia no existe');
      snapshots = snapshots.filter((x) => x.name !== name);
      await storage.saveSnapshots(snapshots);
    },
  };
}

export type LocalApi = ReturnType<typeof createLocalApi>;
