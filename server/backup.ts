import { mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type DB, seedDefaults, transaction } from './db.ts';
import { TABLES, insertRow, listFullRows } from './repo.ts';
import { BACKUP_APP_ID, BACKUP_VERSION, backupSchema, upgradeBackupFormat, type BackupFile } from '../shared/schemas.ts';

export function exportBackup(db: DB): BackupFile {
  return {
    app: BACKUP_APP_ID,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      projects: listFullRows(db, TABLES.projects),
      categories: listFullRows(db, TABLES.categories),
      suppliers: listFullRows(db, TABLES.suppliers),
      equipment: listFullRows(db, TABLES.equipment),
      upgrades: listFullRows(db, TABLES.upgrades),
      expenses: listFullRows(db, TABLES.expenses),
      priceHistory: listFullRows(db, TABLES.priceHistory),
      notes: listFullRows(db, TABLES.notes),
      batches: listFullRows(db, TABLES.batches),
    },
  };
}

/** Orden de borrado (hijos primero) e inserción (padres primero). */
const INSERT_ORDER = [
  'projects',
  'categories',
  'suppliers',
  'equipment',
  'upgrades',
  'expenses',
  'priceHistory',
  'notes',
  'batches',
] as const;

export function wipeAll(db: DB) {
  for (const name of [...INSERT_ORDER].reverse()) db.exec(`DELETE FROM ${TABLES[name].table}`);
}

/** Valida y reemplaza todos los datos (acepta copias v1 y v2). Lanza ZodError si el archivo es inválido. */
export function restoreBackup(db: DB, raw: unknown) {
  const file = backupSchema.parse(upgradeBackupFormat(raw));
  transaction(db, () => {
    wipeAll(db);
    for (const name of INSERT_ORDER) {
      for (const row of file.data[name]) insertRow(db, TABLES[name], row as Record<string, unknown>);
      // Garantiza categorías predeterminadas (y un proyecto) antes de insertar el equipamiento.
      if (name === 'categories') seedDefaults(db);
    }
  });
  return file;
}

/* ------------------------------------------------------------------ */
/* Copias automáticas en disco                                         */
/* ------------------------------------------------------------------ */

const NAME_RE = /^indoor-\d{8}-\d{6}-[a-z]+\.json$/;
const MAX_SNAPSHOTS = 30;

export interface SnapshotInfo {
  name: string;
  size: number;
  createdAt: string;
  reason: string;
}

export class Snapshots {
  constructor(private db: DB, private dir: string) {
    mkdirSync(dir, { recursive: true });
  }

  isValidName(name: string) {
    return NAME_RE.test(name);
  }

  list(): SnapshotInfo[] {
    return readdirSync(this.dir)
      .filter((f) => NAME_RE.test(f))
      .map((name) => {
        const st = statSync(join(this.dir, name));
        const reason = name.replace(/\.json$/, '').split('-').at(-1) ?? 'manual';
        return { name, size: st.size, createdAt: st.mtime.toISOString(), reason };
      })
      .sort((a, b) => b.name.localeCompare(a.name));
  }

  create(reason: 'manual' | 'auto' | 'prerestore' | 'prereset'): SnapshotInfo {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    let name = `indoor-${stamp}-${reason}.json`;
    // Evita colisiones si se crean dos copias en el mismo segundo.
    let n = 0;
    while (this.list().some((s) => s.name === name)) {
      n++;
      const shifted = new Date(d.getTime() + n * 1000);
      const s2 = `${shifted.getFullYear()}${pad(shifted.getMonth() + 1)}${pad(shifted.getDate())}-${pad(shifted.getHours())}${pad(shifted.getMinutes())}${pad(shifted.getSeconds())}`;
      name = `indoor-${s2}-${reason}.json`;
    }
    writeFileSync(join(this.dir, name), JSON.stringify(exportBackup(this.db)));
    this.prune();
    return this.list().find((s) => s.name === name)!;
  }

  read(name: string): unknown {
    if (!this.isValidName(name)) throw new Error('Nombre de copia inválido');
    return JSON.parse(readFileSync(join(this.dir, name), 'utf8'));
  }

  path(name: string) {
    if (!this.isValidName(name)) throw new Error('Nombre de copia inválido');
    return join(this.dir, name);
  }

  remove(name: string) {
    if (!this.isValidName(name)) throw new Error('Nombre de copia inválido');
    unlinkSync(join(this.dir, name));
  }

  /** Crea una copia automática si la última tiene más de 24 h. */
  autoSnapshotIfNeeded() {
    const last = this.list()[0];
    const age = last ? Date.now() - new Date(last.createdAt).getTime() : Infinity;
    if (age > 24 * 60 * 60 * 1000) return this.create('auto');
    return null;
  }

  private prune() {
    const all = this.list();
    for (const s of all.slice(MAX_SNAPSHOTS)) unlinkSync(join(this.dir, s.name));
  }
}
