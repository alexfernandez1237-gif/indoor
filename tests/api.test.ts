import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';
import { DEFAULT_CATEGORIES, DEFAULT_PROJECT, type Dataset } from '../shared/schemas.ts';
import { computeStats } from '../shared/calc.ts';

type App = ReturnType<typeof createApp>['app'];
let app: App;
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'indoor-test-'));
  const db = openDb(join(dir, 'test.db'));
  app = createApp({ db, backupsDir: join(dir, 'backups') }).app;
});

const state = async (): Promise<Dataset> => (await request(app).get('/api/state').expect(200)).body;

const owned = {
  projectId: DEFAULT_PROJECT.id,
  categoryId: 'cat-iluminacion',
  name: 'Panel LED 240W',
  detail: 'Samsung LM301H',
  quantity: 1,
  price: 250000,
  owned: true,
};

const missing = {
  projectId: DEFAULT_PROJECT.id,
  categoryId: 'cat-ventilacion',
  name: 'Extractor 6"',
  quantity: 2,
  price: 80000,
  priority: 'alta',
  url: 'https://tienda.example.com/extractor',
};

describe('estado inicial', () => {
  it('crea categorías predeterminadas y el proyecto inicial', async () => {
    const s = await state();
    expect(s.categories).toHaveLength(DEFAULT_CATEGORIES.length);
    expect(s.projects).toHaveLength(1);
    expect(s.equipment).toEqual([]);
    expect(s.batches).toEqual([]);
  });
});

describe('equipamiento', () => {
  it('crea con valores mínimos (sólo nombre y categoría)', async () => {
    const e = (await request(app).post('/api/equipment').send({ projectId: DEFAULT_PROJECT.id, categoryId: 'cat-otros', name: 'Timer' }).expect(201)).body;
    expect(e).toMatchObject({ owned: false, price: 0, quantity: 1, priority: 'media', retired: false, hasPhoto: false });
  });

  it('marca y desmarca como conseguido registrando la fecha', async () => {
    const e = (await request(app).post('/api/equipment').send(missing).expect(201)).body;
    expect(e.acquiredAt).toBeNull();
    const got = (await request(app).put(`/api/equipment/${e.id}`).set('X-Client-Date', '2026-11-05').send({ owned: true }).expect(200)).body;
    expect(got.owned).toBe(true);
    expect(got.acquiredAt).toBe('2026-11-05');
    const back = (await request(app).put(`/api/equipment/${e.id}`).send({ owned: false }).expect(200)).body;
    expect(back.owned).toBe(false);
    expect(back.acquiredAt).toBeNull();
  });

  it('registra el historial de precios de lo que falta', async () => {
    const e = (await request(app).post('/api/equipment').send(missing).expect(201)).body;
    await request(app).put(`/api/equipment/${e.id}`).send({ price: 90000 }).expect(200);
    await request(app).post(`/api/equipment/${e.id}/prices`).send({ price: 85000, date: '2026-11-01', note: 'Oferta' }).expect(201);
    const s = await state();
    expect(s.priceHistory.map((h) => h.price).sort()).toEqual([80000, 85000, 90000]);
    expect(s.equipment[0].price).toBe(85000);
  });

  it('duplica, elimina y valida', async () => {
    const e = (await request(app).post('/api/equipment').send(owned).expect(201)).body;
    const dup = (await request(app).post(`/api/equipment/${e.id}/duplicate`).expect(201)).body;
    expect(dup.name).toBe('Panel LED 240W (copia)');
    await request(app).delete(`/api/equipment/${dup.id}`).expect(204);
    const bad = await request(app).post('/api/equipment').send({ ...owned, name: ' ', quantity: 0, price: -1, url: 'x' }).expect(400);
    expect(Object.keys(bad.body.fieldErrors).sort()).toEqual(['name', 'price', 'quantity', 'url']);
    await request(app).post('/api/equipment').send({ ...owned, categoryId: 'nope' }).expect(400);
  });

  it('guarda, sirve y quita la foto', async () => {
    const png =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const e = (await request(app).post('/api/equipment').send({ ...owned, photo: png }).expect(201)).body;
    expect(e.hasPhoto).toBe(true);
    const photo = await request(app).get(`/api/equipment/${e.id}/photo`).expect(200);
    expect(photo.headers['content-type']).toBe('image/png');
    expect((await request(app).put(`/api/equipment/${e.id}`).send({ name: 'Otro' }).expect(200)).body.hasPhoto).toBe(true);
    expect((await request(app).put(`/api/equipment/${e.id}`).send({ photo: null }).expect(200)).body.hasPhoto).toBe(false);
  });
});

describe('metas de upgrade', () => {
  it('sólo se pueden planear para equipos que ya tengo', async () => {
    const m = (await request(app).post('/api/equipment').send(missing).expect(201)).body;
    const res = await request(app).post('/api/upgrades').send({ equipmentId: m.id, name: 'Otro' }).expect(400);
    expect(res.body.fieldErrors.equipmentId).toBeTruthy();
  });

  it('completa un upgrade reemplazando el equipo y lo puede deshacer', async () => {
    const e = (await request(app).post('/api/equipment').send({ ...owned, quantity: 2, price: 100000 }).expect(201)).body;
    const u = (await request(app).post('/api/upgrades').send({ equipmentId: e.id, name: 'Panel LED 480W', price: 300000, priority: 'alta' }).expect(201)).body;

    let s = await state();
    let stats = computeStats(s, 'all');
    expect(stats.upgradesCount).toBe(1);
    expect(stats.upgradesCost).toBe(600000); // 2 unidades × 300.000
    expect(stats.invested).toBe(200000);

    const done = (await request(app).post(`/api/upgrades/${u.id}/complete`).send({ price: 280000, date: '2026-11-06', replace: true }).expect(201)).body;
    expect(done.upgrade.done).toBe(true);
    expect(done.equipment).toMatchObject({ name: 'Panel LED 480W', owned: true, quantity: 2, price: 280000 });

    s = await state();
    stats = computeStats(s, 'all');
    expect(s.equipment.find((x) => x.id === e.id)?.retired).toBe(true);
    expect(stats.ownedCount).toBe(1); // el reemplazado no cuenta como equipo actual
    expect(stats.inventoryValue).toBe(560000);
    expect(stats.invested).toBe(760000); // lo que se gastó en ambas versiones
    expect(stats.upgradesCount).toBe(0);

    await request(app).post(`/api/upgrades/${u.id}/complete`).send({ price: 1, date: '2026-11-06' }).expect(400);
    await request(app).post(`/api/upgrades/${u.id}/undo`).expect(200);
    s = await state();
    expect(s.equipment).toHaveLength(1);
    expect(s.equipment[0].retired).toBe(false);
    expect(s.upgrades[0].done).toBe(false);
  });

  it('eliminar el equipo resultante deshace el upgrade', async () => {
    const e = (await request(app).post('/api/equipment').send(owned).expect(201)).body;
    const u = (await request(app).post('/api/upgrades').send({ equipmentId: e.id, name: 'Nuevo', price: 1 }).expect(201)).body;
    const done = (await request(app).post(`/api/upgrades/${u.id}/complete`).send({ price: 1, date: '2026-11-06' }).expect(201)).body;
    await request(app).delete(`/api/equipment/${done.equipment.id}`).expect(204);
    const s = await state();
    expect(s.equipment[0].retired).toBe(false);
    expect(s.upgrades[0]).toMatchObject({ done: false, resultEquipmentId: null });
  });
});

describe('producción', () => {
  const batch = {
    name: 'Tanda 1',
    durationWeeks: 12,
    method: 'planta',
    plants: 4,
    yieldPerPlant: 100,
    totalYield: 0,
    unit: 'g',
    pricePerUnit: 5000,
    variancePct: 20,
    kwhPrice: 120,
    powerLines: [{ id: 'l1', name: 'Luz', watts: 240, hoursPerDay: 18 }],
    costLines: [{ id: 'c1', name: 'Sustrato', amount: 30000 }],
    amortize: true,
    amortizeBatches: 10,
  };

  it('crea, edita y elimina tandas con sus líneas de costos', async () => {
    const b = (await request(app).post('/api/batches').send(batch).expect(201)).body;
    expect(b.powerLines).toEqual(batch.powerLines);
    expect(b.costLines).toEqual(batch.costLines);
    expect(b.amortize).toBe(true);
    const ed = (await request(app).put(`/api/batches/${b.id}`).send({ status: 'finalizada', actualYield: 450 }).expect(200)).body;
    expect(ed).toMatchObject({ status: 'finalizada', actualYield: 450, plants: 4 });
    const cleared = (await request(app).put(`/api/batches/${b.id}`).send({ actualYield: null }).expect(200)).body;
    expect(cleared.actualYield).toBeNull();
    await request(app).delete(`/api/batches/${b.id}`).expect(204);
  });

  it('valida los datos de la tanda', async () => {
    const res = await request(app)
      .post('/api/batches')
      .send({ ...batch, plants: 0, durationWeeks: 0, powerLines: [{ id: 'x', name: '', watts: -1, hoursPerDay: 30 }] })
      .expect(400);
    expect(res.body.fieldErrors.durationWeeks).toBeTruthy();
    expect(res.body.fieldErrors['powerLines.0.name']).toBeTruthy();
    expect(res.body.fieldErrors['powerLines.0.hoursPerDay']).toBeTruthy();
  });
});

describe('categorías, proveedores y proyectos', () => {
  it('reasigna a "Otros" al eliminar una categoría personalizada', async () => {
    const cat = (await request(app).post('/api/categories').send({ name: 'Riego', color: '#123456', icon: 'Droplets' }).expect(201)).body;
    await request(app).post('/api/categories').send({ name: 'riego ' }).expect(409);
    const e = (await request(app).post('/api/equipment').send({ ...owned, categoryId: cat.id }).expect(201)).body;
    await request(app).delete(`/api/categories/${cat.id}`).expect(204);
    expect((await state()).equipment.find((x) => x.id === e.id)?.categoryId).toBe('cat-otros');
    await request(app).delete('/api/categories/cat-iluminacion').expect(400);
  });

  it('desvincula el proveedor al eliminarlo', async () => {
    const sup = (await request(app).post('/api/suppliers').send({ name: 'Grow Shop', website: 'https://grow.example.com' }).expect(201)).body;
    await request(app).post('/api/suppliers').send({ name: 'x', email: 'mal' }).expect(400);
    const e = (await request(app).post('/api/equipment').send({ ...owned, supplierId: sup.id }).expect(201)).body;
    await request(app).delete(`/api/suppliers/${sup.id}`).expect(204);
    expect((await state()).equipment.find((x) => x.id === e.id)?.supplierId).toBeNull();
  });

  it('elimina en cascada los datos de un proyecto y protege el último', async () => {
    const prj = (await request(app).post('/api/projects').send({ name: 'DWC', budget: 500000 }).expect(201)).body;
    const e = (await request(app).post('/api/equipment').send({ ...owned, projectId: prj.id }).expect(201)).body;
    await request(app).post('/api/upgrades').send({ equipmentId: e.id, name: 'Mejor' }).expect(201);
    await request(app).post('/api/equipment').send({ ...missing, projectId: prj.id }).expect(201);
    await request(app).post('/api/expenses').send({ projectId: prj.id, date: '2026-11-01', description: 'Envío', amount: 5000 }).expect(201);
    await request(app).delete(`/api/projects/${prj.id}`).expect(204);
    const s = await state();
    expect(s.equipment).toHaveLength(0);
    expect(s.upgrades).toHaveLength(0);
    expect(s.expenses).toHaveLength(0);
    expect(s.priceHistory).toHaveLength(0);
    await request(app).delete(`/api/projects/${DEFAULT_PROJECT.id}`).expect(400);
  });
});

describe('copias de seguridad', () => {
  it('exporta y restaura todos los datos', async () => {
    const e = (await request(app).post('/api/equipment').send(owned).expect(201)).body;
    await request(app).post('/api/upgrades').send({ equipmentId: e.id, name: 'Mejor', price: 10 }).expect(201);
    await request(app).post('/api/equipment').send(missing).expect(201);
    await request(app).post('/api/notes').send({ title: 'Idea', content: 'Comprar timer', projectId: null }).expect(201);
    await request(app)
      .post('/api/batches')
      .send({ name: 'T', durationWeeks: 10, method: 'total', plants: 0, yieldPerPlant: 0, totalYield: 300, unit: 'g', pricePerUnit: 1, variancePct: 10, kwhPrice: 1 })
      .expect(201);
    const backup = (await request(app).get('/api/backup').expect(200)).body;
    expect(backup.version).toBe(2);

    await request(app).post('/api/reset').expect(200);
    let s = await state();
    expect(s.equipment).toHaveLength(0);

    await request(app).post('/api/restore').send(backup).expect(200);
    s = await state();
    expect(s.equipment).toHaveLength(2);
    expect(s.upgrades).toHaveLength(1);
    expect(s.notes).toHaveLength(1);
    expect(s.batches).toHaveLength(1);
    expect((await request(app).get('/api/backups').expect(200)).body.length).toBeGreaterThanOrEqual(2);
  });

  it('acepta copias del formato anterior (v1)', async () => {
    const ts = '2026-10-01T00:00:00.000Z';
    const v1 = {
      app: 'indoor-manager',
      version: 1,
      exportedAt: ts,
      data: {
        projects: [{ id: DEFAULT_PROJECT.id, name: 'Indoor principal', description: '', color: '#3ecf8e', budget: 100, createdAt: ts, updatedAt: ts }],
        categories: [],
        suppliers: [],
        items: [
          { id: 'itm-1', projectId: DEFAULT_PROJECT.id, categoryId: 'cat-iluminacion', name: 'LED', brand: 'Marca', model: 'X', quantity: 1, unitPrice: 10, acquiredAt: '2026-09-01', condition: 'nuevo', location: 'Carpa', photo: null, notes: '', supplierId: null, countsAsPurchase: true, pendingId: null, createdAt: ts, updatedAt: ts },
        ],
        pending: [
          { id: 'pnd-1', projectId: DEFAULT_PROJECT.id, categoryId: 'cat-bombas', name: 'Bomba', description: 'Grande', quantity: 1, estimatedUnitPrice: 5, priority: 'alta', status: 'pendiente', supplierId: null, url: '', notes: '', actualUnitPrice: null, purchasedAt: null, inventoryItemId: null, createdAt: ts, updatedAt: ts },
          { id: 'pnd-2', projectId: DEFAULT_PROJECT.id, categoryId: 'cat-bombas', name: 'Descartado', description: '', quantity: 1, estimatedUnitPrice: 5, priority: 'baja', status: 'descartado', supplierId: null, url: '', notes: '', actualUnitPrice: null, purchasedAt: null, inventoryItemId: null, createdAt: ts, updatedAt: ts },
        ],
        expenses: [],
        priceHistory: [{ id: 'h1', pendingId: 'pnd-1', price: 5, date: '2026-10-01', note: '', createdAt: ts }],
        notes: [],
      },
    };
    await request(app).post('/api/restore').send(v1).expect(200);
    const s = await state();
    expect(s.equipment.map((e) => [e.name, e.owned, e.detail])).toEqual([
      ['LED', true, 'Marca X'],
      ['Bomba', false, ''],
    ]);
    expect(s.equipment[0].notes).toContain('Ubicación: Carpa');
    expect(s.priceHistory).toHaveLength(1);
  });

  it('rechaza archivos inválidos sin tocar los datos', async () => {
    await request(app).post('/api/equipment').send(owned).expect(201);
    await request(app).post('/api/restore').send({ app: 'otra', data: {} }).expect(400);
    expect((await state()).equipment).toHaveLength(1);
  });
});

describe('migración de la base v1', () => {
  it('convierte inventario y pendientes en equipamiento unificado', async () => {
    const path = join(dir, 'v1.db');
    const old = new DatabaseSync(path);
    const ts = '2026-10-01T00:00:00.000Z';
    old.exec(`
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO meta VALUES ('schemaVersion', '1');
      CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', color TEXT NOT NULL, budget REAL NOT NULL DEFAULT 0, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
      CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL, icon TEXT NOT NULL, isDefault INTEGER NOT NULL DEFAULT 0, sortOrder INTEGER NOT NULL DEFAULT 100, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
      CREATE TABLE suppliers (id TEXT PRIMARY KEY, name TEXT NOT NULL, website TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
      CREATE TABLE items (id TEXT PRIMARY KEY, projectId TEXT NOT NULL, categoryId TEXT NOT NULL, name TEXT NOT NULL, brand TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', quantity INTEGER NOT NULL DEFAULT 1, unitPrice REAL NOT NULL DEFAULT 0, acquiredAt TEXT, condition TEXT NOT NULL DEFAULT 'nuevo', location TEXT NOT NULL DEFAULT '', photo TEXT, notes TEXT NOT NULL DEFAULT '', supplierId TEXT, countsAsPurchase INTEGER NOT NULL DEFAULT 1, pendingId TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
      CREATE TABLE pending (id TEXT PRIMARY KEY, projectId TEXT NOT NULL, categoryId TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', quantity INTEGER NOT NULL DEFAULT 1, estimatedUnitPrice REAL NOT NULL DEFAULT 0, priority TEXT NOT NULL DEFAULT 'media', status TEXT NOT NULL DEFAULT 'pendiente', supplierId TEXT, url TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', actualUnitPrice REAL, purchasedAt TEXT, inventoryItemId TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
      CREATE TABLE price_history (id TEXT PRIMARY KEY, pendingId TEXT NOT NULL REFERENCES pending(id) ON DELETE CASCADE, price REAL NOT NULL, date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', createdAt TEXT NOT NULL);
      INSERT INTO projects VALUES ('prj-principal', 'Indoor principal', '', '#3ecf8e', 0, '${ts}', '${ts}');
      INSERT INTO categories VALUES ('cat-iluminacion', 'Iluminación', '#fff', 'Lightbulb', 1, 0, '${ts}', '${ts}');
      INSERT INTO categories VALUES ('cat-bombas', 'Bombas', '#fff', 'Waves', 1, 0, '${ts}', '${ts}');
      INSERT INTO items VALUES ('itm-1', 'prj-principal', 'cat-iluminacion', 'LED', 'Samsung', 'LM301', 2, 100, '2026-09-01', 'usado', 'Carpa', NULL, 'Ok', NULL, 1, NULL, '${ts}', '${ts}');
      INSERT INTO pending VALUES ('pnd-1', 'prj-principal', 'cat-bombas', 'Bomba', 'Grande', 1, 50, 'urgente', 'pendiente', NULL, 'https://x.example.com', '', NULL, NULL, NULL, '${ts}', '${ts}');
      INSERT INTO pending VALUES ('pnd-2', 'prj-principal', 'cat-bombas', 'Comprado', '', 1, 50, 'media', 'comprado', NULL, '', '', 40, '2026-09-01', 'itm-1', '${ts}', '${ts}');
      INSERT INTO price_history VALUES ('h1', 'pnd-1', 50, '2026-10-01', 'Precio inicial', '${ts}');
      INSERT INTO price_history VALUES ('h2', 'pnd-2', 40, '2026-10-01', 'Real', '${ts}');
    `);
    old.close();

    const db = openDb(path);
    const migrated = createApp({ db, backupsDir: join(dir, 'b2') }).app;
    const s: Dataset = (await request(migrated).get('/api/state').expect(200)).body;
    expect(s.equipment).toHaveLength(2);
    const led = s.equipment.find((e) => e.id === 'itm-1');
    expect(led).toMatchObject({ owned: true, detail: 'Samsung LM301', price: 100, quantity: 2 });
    expect(led?.notes).toContain('Ubicación: Carpa');
    const bomba = s.equipment.find((e) => e.id === 'pnd-1');
    expect(bomba).toMatchObject({ owned: false, priority: 'urgente', notes: 'Grande', url: 'https://x.example.com' });
    expect(s.priceHistory.map((h) => h.id)).toEqual(['h1']);
    const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all().map((r) => (r as { name: string }).name);
    expect(tables).not.toContain('items');
    expect(tables).not.toContain('pending');
  });
});
