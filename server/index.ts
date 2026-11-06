import { networkInterfaces } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { openDb } from './db.ts';
import { createApp } from './app.ts';

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '0.0.0.0';
const DB_PATH = resolve(process.env.DB_PATH ?? join(process.cwd(), 'data', 'indoor.db'));
const BACKUPS_DIR = resolve(process.env.BACKUPS_DIR ?? join(dirname(DB_PATH), 'backups'));
const STATIC_DIR = resolve(process.env.STATIC_DIR ?? join(process.cwd(), 'dist'));

const db = openDb(DB_PATH);
const { app, snapshots } = createApp({ db, backupsDir: BACKUPS_DIR, staticDir: STATIC_DIR });

// Copia de seguridad automática diaria.
snapshots.autoSnapshotIfNeeded();
setInterval(() => snapshots.autoSnapshotIfNeeded(), 60 * 60 * 1000).unref();

const server = app.listen(PORT, HOST, () => {
  const urls = [`http://localhost:${PORT}`];
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) urls.push(`http://${net.address}:${PORT}`);
    }
  }
  console.log('\n  🌱 Indoor Manager en marcha');
  for (const u of urls) console.log(`     ${u}`);
  console.log(`\n  Base de datos: ${DB_PATH}`);
  console.log(`  Copias:        ${BACKUPS_DIR}\n`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
