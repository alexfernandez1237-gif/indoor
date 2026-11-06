import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DEFAULT_CATEGORIES, DEFAULT_PROJECT } from '../shared/schemas.ts';

export type DB = DatabaseSync;

export const SCHEMA_VERSION = 2;

const BASE_SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#3ecf8e',
  budget REAL NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  icon TEXT NOT NULL,
  isDefault INTEGER NOT NULL DEFAULT 0,
  sortOrder INTEGER NOT NULL DEFAULT 100,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  website TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  description TEXT NOT NULL,
  amount REAL NOT NULL,
  categoryId TEXT REFERENCES categories(id) ON DELETE SET NULL,
  supplierId TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  notes TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  projectId TEXT REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  pinned INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
`;

const EQUIPMENT_SQL = `
CREATE TABLE IF NOT EXISTS equipment (
  id TEXT PRIMARY KEY,
  projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  categoryId TEXT NOT NULL REFERENCES categories(id),
  name TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1,
  price REAL NOT NULL DEFAULT 0,
  owned INTEGER NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT 'media',
  acquiredAt TEXT,
  supplierId TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  url TEXT NOT NULL DEFAULT '',
  photo TEXT,
  notes TEXT NOT NULL DEFAULT '',
  countsAsPurchase INTEGER NOT NULL DEFAULT 1,
  retired INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);`;

const PRICE_HISTORY_SQL = (name: string) => `
CREATE TABLE IF NOT EXISTS ${name} (
  id TEXT PRIMARY KEY,
  equipmentId TEXT NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  price REAL NOT NULL,
  date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL
);`;

const V2_SCHEMA = `
${EQUIPMENT_SQL}
${PRICE_HISTORY_SQL('price_history')}

CREATE TABLE IF NOT EXISTS upgrades (
  id TEXT PRIMARY KEY,
  equipmentId TEXT NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  price REAL NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT 'media',
  supplierId TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  url TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0,
  doneAt TEXT,
  resultEquipmentId TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY,
  projectId TEXT REFERENCES projects(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'planificada',
  startDate TEXT,
  durationWeeks INTEGER NOT NULL DEFAULT 12,
  method TEXT NOT NULL DEFAULT 'planta',
  plants INTEGER NOT NULL DEFAULT 0,
  yieldPerPlant REAL NOT NULL DEFAULT 0,
  totalYield REAL NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'g',
  pricePerUnit REAL NOT NULL DEFAULT 0,
  variancePct REAL NOT NULL DEFAULT 20,
  kwhPrice REAL NOT NULL DEFAULT 0,
  powerLines TEXT NOT NULL DEFAULT '[]',
  costLines TEXT NOT NULL DEFAULT '[]',
  amortize INTEGER NOT NULL DEFAULT 0,
  amortizeBatches INTEGER NOT NULL DEFAULT 10,
  actualYield REAL,
  actualPricePerUnit REAL,
  notes TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_equipment_project ON equipment(projectId);
CREATE INDEX IF NOT EXISTS idx_expenses_project ON expenses(projectId);
CREATE INDEX IF NOT EXISTS idx_price_equipment ON price_history(equipmentId);
CREATE INDEX IF NOT EXISTS idx_upgrades_equipment ON upgrades(equipmentId);
`;

export function nowIso() {
  return new Date().toISOString();
}

function tableExists(db: DB, name: string) {
  return Boolean(db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name));
}

/**
 * Migra la versión 1 (inventario "items" + lista "pending" separados) al modelo unificado "equipment".
 *  - items → equipos que tengo
 *  - pending en estado "pendiente" → equipos que me faltan (los comprados ya están en items; los descartados se omiten)
 *  - historial de precios de los pendientes → historial del equipo
 */
function migrateFromV1(db: DB) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(EQUIPMENT_SQL);
    db.exec(`
      INSERT OR IGNORE INTO equipment (id, projectId, categoryId, name, detail, quantity, price, owned, priority, acquiredAt,
        supplierId, url, photo, notes, countsAsPurchase, retired, createdAt, updatedAt)
      SELECT id, projectId, categoryId, name, substr(trim(brand || ' ' || model), 1, 160), quantity, unitPrice, 1, 'media', acquiredAt,
        supplierId, '', photo,
        substr(trim(CASE WHEN location != '' THEN 'Ubicación: ' || location || char(10) ELSE '' END || notes), 1, 5000),
        countsAsPurchase, 0, createdAt, updatedAt
      FROM items;

      INSERT OR IGNORE INTO equipment (id, projectId, categoryId, name, detail, quantity, price, owned, priority, acquiredAt,
        supplierId, url, photo, notes, countsAsPurchase, retired, createdAt, updatedAt)
      SELECT id, projectId, categoryId, name, '', quantity, estimatedUnitPrice, 0, priority, NULL,
        supplierId, url, NULL,
        substr(trim(description || CASE WHEN description != '' AND notes != '' THEN char(10) || char(10) ELSE '' END || notes), 1, 5000),
        1, 0, createdAt, updatedAt
      FROM pending WHERE status = 'pendiente';
    `);
    db.exec(PRICE_HISTORY_SQL('price_history_v2'));
    if (tableExists(db, 'price_history')) {
      db.exec(`
        INSERT INTO price_history_v2 (id, equipmentId, price, date, note, createdAt)
        SELECT h.id, h.pendingId, h.price, h.date, h.note, h.createdAt
        FROM price_history h JOIN equipment e ON e.id = h.pendingId;
        DROP TABLE price_history;
      `);
    }
    db.exec(`
      DROP TABLE IF EXISTS pending;
      DROP TABLE IF EXISTS items;
      ALTER TABLE price_history_v2 RENAME TO price_history;
    `);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function openDb(path: string): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON;');
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(BASE_SCHEMA);
  if (tableExists(db, 'items') || tableExists(db, 'pending')) migrateFromV1(db);
  db.exec(V2_SCHEMA);
  db.prepare(`INSERT INTO meta (key, value) VALUES ('schemaVersion', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(
    String(SCHEMA_VERSION),
  );
  seedDefaults(db);
  return db;
}

/** Crea categorías predeterminadas y el proyecto inicial si faltan. Idempotente. */
export function seedDefaults(db: DB) {
  const now = nowIso();
  const insertCat = db.prepare(
    `INSERT OR IGNORE INTO categories (id, name, color, icon, isDefault, sortOrder, createdAt, updatedAt)
     VALUES (:id, :name, :color, :icon, 1, :sortOrder, :now, :now)`,
  );
  DEFAULT_CATEGORIES.forEach((c, i) => insertCat.run({ ...c, sortOrder: i, now }));

  const projectCount = (db.prepare('SELECT COUNT(*) AS n FROM projects').get() as { n: number }).n;
  if (projectCount === 0) {
    db.prepare(
      `INSERT INTO projects (id, name, description, color, budget, createdAt, updatedAt)
       VALUES (:id, :name, :description, :color, 0, :now, :now)`,
    ).run({ ...DEFAULT_PROJECT, now });
  }
}

export function transaction<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
