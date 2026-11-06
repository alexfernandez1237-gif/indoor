import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DEFAULT_CATEGORIES, DEFAULT_PROJECT } from '../shared/schemas.ts';

export type DB = DatabaseSync;

const SCHEMA = `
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

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  categoryId TEXT NOT NULL REFERENCES categories(id),
  name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1,
  unitPrice REAL NOT NULL DEFAULT 0,
  acquiredAt TEXT,
  condition TEXT NOT NULL DEFAULT 'nuevo',
  location TEXT NOT NULL DEFAULT '',
  photo TEXT,
  notes TEXT NOT NULL DEFAULT '',
  supplierId TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  countsAsPurchase INTEGER NOT NULL DEFAULT 1,
  pendingId TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pending (
  id TEXT PRIMARY KEY,
  projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  categoryId TEXT NOT NULL REFERENCES categories(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1,
  estimatedUnitPrice REAL NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT 'media',
  status TEXT NOT NULL DEFAULT 'pendiente',
  supplierId TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  url TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  actualUnitPrice REAL,
  purchasedAt TEXT,
  inventoryItemId TEXT,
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

CREATE TABLE IF NOT EXISTS price_history (
  id TEXT PRIMARY KEY,
  pendingId TEXT NOT NULL REFERENCES pending(id) ON DELETE CASCADE,
  price REAL NOT NULL,
  date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL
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

CREATE INDEX IF NOT EXISTS idx_items_project ON items(projectId);
CREATE INDEX IF NOT EXISTS idx_pending_project ON pending(projectId);
CREATE INDEX IF NOT EXISTS idx_expenses_project ON expenses(projectId);
CREATE INDEX IF NOT EXISTS idx_price_pending ON price_history(pendingId);
`;

export function nowIso() {
  return new Date().toISOString();
}

export function openDb(path: string): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON;');
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  db.prepare(`INSERT OR IGNORE INTO meta (key, value) VALUES ('schemaVersion', '1')`).run();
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
