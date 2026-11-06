import type { DB } from './db.ts';
import type { Dataset } from '../shared/schemas.ts';

export interface TableDef {
  table: string;
  /** Todas las columnas (incluye id). */
  columns: string[];
  booleans: string[];
  /** Columnas guardadas como JSON. */
  json?: string[];
  /** Columnas que no se envían en el estado general (p. ej. fotos). */
  heavy?: string[];
}

export const TABLES = {
  projects: {
    table: 'projects',
    columns: ['id', 'name', 'description', 'color', 'budget', 'createdAt', 'updatedAt'],
    booleans: [],
  },
  categories: {
    table: 'categories',
    columns: ['id', 'name', 'color', 'icon', 'isDefault', 'sortOrder', 'createdAt', 'updatedAt'],
    booleans: ['isDefault'],
  },
  suppliers: {
    table: 'suppliers',
    columns: ['id', 'name', 'website', 'phone', 'email', 'address', 'notes', 'createdAt', 'updatedAt'],
    booleans: [],
  },
  equipment: {
    table: 'equipment',
    columns: [
      'id', 'projectId', 'categoryId', 'name', 'detail', 'quantity', 'price', 'owned', 'priority', 'acquiredAt',
      'supplierId', 'url', 'photo', 'notes', 'countsAsPurchase', 'retired', 'createdAt', 'updatedAt',
    ],
    booleans: ['owned', 'countsAsPurchase', 'retired'],
    heavy: ['photo'],
  },
  upgrades: {
    table: 'upgrades',
    columns: [
      'id', 'equipmentId', 'name', 'detail', 'price', 'priority', 'supplierId', 'url', 'notes', 'done', 'doneAt',
      'resultEquipmentId', 'createdAt', 'updatedAt',
    ],
    booleans: ['done'],
  },
  expenses: {
    table: 'expenses',
    columns: ['id', 'projectId', 'date', 'description', 'amount', 'categoryId', 'supplierId', 'notes', 'createdAt', 'updatedAt'],
    booleans: [],
  },
  priceHistory: {
    table: 'price_history',
    columns: ['id', 'equipmentId', 'price', 'date', 'note', 'createdAt'],
    booleans: [],
  },
  notes: {
    table: 'notes',
    columns: ['id', 'projectId', 'title', 'content', 'pinned', 'createdAt', 'updatedAt'],
    booleans: ['pinned'],
  },
  batches: {
    table: 'batches',
    columns: [
      'id', 'projectId', 'name', 'status', 'startDate', 'durationWeeks', 'method', 'plants', 'yieldPerPlant', 'totalYield',
      'unit', 'pricePerUnit', 'variancePct', 'kwhPrice', 'powerLines', 'costLines', 'amortize', 'amortizeBatches',
      'actualYield', 'actualPricePerUnit', 'notes', 'createdAt', 'updatedAt',
    ],
    booleans: ['amortize'],
    json: ['powerLines', 'costLines'],
  },
} satisfies Record<keyof Dataset, TableDef>;

export type TableName = keyof typeof TABLES;

type Row = Record<string, unknown>;
type SqlValue = string | number | null;

function toDb(value: unknown): SqlValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number' || typeof value === 'string') return value;
  return JSON.stringify(value);
}

function fromDb(def: TableDef, row: Row): Row {
  const out: Row = { ...row };
  for (const b of def.booleans) out[b] = Boolean(out[b]);
  for (const j of def.json ?? []) {
    try {
      out[j] = typeof out[j] === 'string' ? JSON.parse(out[j] as string) : (out[j] ?? []);
    } catch {
      out[j] = [];
    }
  }
  if ('hasPhoto' in out) out.hasPhoto = Boolean(out.hasPhoto);
  return out;
}

function orderBy(def: TableDef) {
  if (def.table === 'categories') return 'ORDER BY sortOrder, name COLLATE NOCASE';
  if (def.table === 'price_history') return 'ORDER BY date, createdAt';
  return 'ORDER BY createdAt';
}

function lightColumns(def: TableDef) {
  const cols = def.columns.filter((c) => !def.heavy?.includes(c));
  if (def.heavy?.includes('photo')) cols.push('(photo IS NOT NULL) AS hasPhoto');
  return cols.join(', ');
}

/** Filas "livianas" (sin fotos) para el estado de la app. */
export function listRows<T = Row>(db: DB, def: TableDef): T[] {
  const rows = db.prepare(`SELECT ${lightColumns(def)} FROM ${def.table} ${orderBy(def)}`).all() as Row[];
  return rows.map((r) => fromDb(def, r)) as T[];
}

/** Filas completas (con fotos) para copias de seguridad. */
export function listFullRows<T = Row>(db: DB, def: TableDef): T[] {
  const rows = db.prepare(`SELECT ${def.columns.join(', ')} FROM ${def.table} ${orderBy(def)}`).all() as Row[];
  return rows.map((r) => fromDb(def, r)) as T[];
}

export function getRow<T = Row>(db: DB, def: TableDef, id: string, full = false): T | null {
  const cols = full ? def.columns.join(', ') : lightColumns(def);
  const row = db.prepare(`SELECT ${cols} FROM ${def.table} WHERE id = ?`).get(id) as Row | undefined;
  return row ? (fromDb(def, row) as T) : null;
}

export function insertRow(db: DB, def: TableDef, row: Row) {
  const cols = def.columns.filter((c) => c in row && row[c] !== undefined);
  const sql = `INSERT INTO ${def.table} (${cols.join(', ')}) VALUES (${cols.map((c) => `:${c}`).join(', ')})`;
  const params: Record<string, SqlValue> = {};
  for (const c of cols) params[c] = toDb(row[c]);
  db.prepare(sql).run(params);
}

export function updateRow(db: DB, def: TableDef, id: string, patch: Row) {
  const cols = def.columns.filter((c) => c !== 'id' && c !== 'createdAt' && c in patch && patch[c] !== undefined);
  if (cols.length === 0) return;
  const sql = `UPDATE ${def.table} SET ${cols.map((c) => `${c} = :${c}`).join(', ')} WHERE id = :id`;
  const params: Record<string, SqlValue> = { id };
  for (const c of cols) params[c] = toDb(patch[c]);
  db.prepare(sql).run(params);
}

export function deleteRow(db: DB, def: TableDef, id: string): boolean {
  const res = db.prepare(`DELETE FROM ${def.table} WHERE id = ?`).run(id);
  return Number(res.changes) > 0;
}

export function exists(db: DB, def: TableDef, id: string): boolean {
  return Boolean(db.prepare(`SELECT 1 FROM ${def.table} WHERE id = ?`).get(id));
}

export function loadState(db: DB): Dataset {
  return {
    projects: listRows(db, TABLES.projects),
    categories: listRows(db, TABLES.categories),
    suppliers: listRows(db, TABLES.suppliers),
    equipment: listRows(db, TABLES.equipment),
    upgrades: listRows(db, TABLES.upgrades),
    expenses: listRows(db, TABLES.expenses),
    priceHistory: listRows(db, TABLES.priceHistory),
    notes: listRows(db, TABLES.notes),
    batches: listRows(db, TABLES.batches),
  };
}
