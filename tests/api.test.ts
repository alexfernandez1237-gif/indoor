import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';
import { DEFAULT_CATEGORIES, DEFAULT_PROJECT, type Dataset } from '../shared/schemas.ts';
import { computeStats } from '../shared/calc.ts';

type App = ReturnType<typeof createApp>['app'];
let app: App;

beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), 'indoor-test-'));
  const db = openDb(join(dir, 'test.db'));
  app = createApp({ db, backupsDir: join(dir, 'backups') }).app;
});

const state = async (): Promise<Dataset> => (await request(app).get('/api/state').expect(200)).body;

const baseItem = {
  projectId: DEFAULT_PROJECT.id,
  categoryId: 'cat-iluminacion',
  name: 'Panel LED 240W',
  brand: 'Marca',
  model: 'X1',
  quantity: 1,
  unitPrice: 250000,
  acquiredAt: '2026-10-01',
  condition: 'nuevo',
  location: 'Carpa 1',
  notes: '',
  supplierId: null,
  countsAsPurchase: true,
};

const basePending = {
  projectId: DEFAULT_PROJECT.id,
  categoryId: 'cat-ventilacion',
  name: 'Extractor 6"',
  description: 'Extractor en línea',
  quantity: 2,
  estimatedUnitPrice: 80000,
  priority: 'alta',
  url: 'https://tienda.example.com/extractor',
  notes: '',
};

describe('estado inicial', () => {
  it('crea categorías predeterminadas y el proyecto inicial', async () => {
    const s = await state();
    expect(s.categories).toHaveLength(DEFAULT_CATEGORIES.length);
    expect(s.categories.every((c) => c.isDefault)).toBe(true);
    expect(s.projects).toHaveLength(1);
    expect(s.projects[0].name).toBe('Indoor principal');
  });
});

describe('inventario', () => {
  it('crea, edita, duplica y elimina equipos', async () => {
    const created = (await request(app).post('/api/items').send(baseItem).expect(201)).body;
    expect(created.hasPhoto).toBe(false);
    expect(created.countsAsPurchase).toBe(true);

    const edited = (await request(app).put(`/api/items/${created.id}`).send({ quantity: 3 }).expect(200)).body;
    expect(edited.quantity).toBe(3);
    expect(edited.name).toBe(baseItem.name);

    const dup = (await request(app).post(`/api/items/${created.id}/duplicate`).expect(201)).body;
    expect(dup.name).toBe('Panel LED 240W (copia)');
    expect(dup.id).not.toBe(created.id);

    await request(app).delete(`/api/items/${created.id}`).expect(204);
    const s = await state();
    expect(s.items.map((i) => i.id)).toEqual([dup.id]);
  });

  it('valida los datos', async () => {
    const res = await request(app)
      .post('/api/items')
      .send({ ...baseItem, name: '  ', quantity: 0, unitPrice: -5, condition: 'roto' })
      .expect(400);
    expect(res.body.fieldErrors.name).toBeTruthy();
    expect(res.body.fieldErrors.quantity).toBeTruthy();
    expect(res.body.fieldErrors.unitPrice).toBeTruthy();
    expect(res.body.fieldErrors.condition).toBeTruthy();
  });

  it('rechaza categorías inexistentes', async () => {
    const res = await request(app).post('/api/items').send({ ...baseItem, categoryId: 'nope' }).expect(400);
    expect(res.body.fieldErrors.categoryId).toBeTruthy();
  });

  it('guarda, sirve y quita la foto', async () => {
    const png1x1 =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const created = (await request(app).post('/api/items').send({ ...baseItem, photo: png1x1 }).expect(201)).body;
    expect(created.hasPhoto).toBe(true);
    const photo = await request(app).get(`/api/items/${created.id}/photo`).expect(200);
    expect(photo.headers['content-type']).toBe('image/png');
    // Editar sin enviar foto la conserva
    const kept = (await request(app).put(`/api/items/${created.id}`).send({ name: 'Otro' }).expect(200)).body;
    expect(kept.hasPhoto).toBe(true);
    const removed = (await request(app).put(`/api/items/${created.id}`).send({ photo: null }).expect(200)).body;
    expect(removed.hasPhoto).toBe(false);
  });
});

describe('pendientes y compras', () => {
  it('registra historial de precios al crear y al cambiar el estimado', async () => {
    const p = (await request(app).post('/api/pending').send(basePending).expect(201)).body;
    await request(app).put(`/api/pending/${p.id}`).send({ estimatedUnitPrice: 90000 }).expect(200);
    await request(app)
      .post(`/api/pending/${p.id}/prices`)
      .send({ price: 85000, date: '2026-11-01', note: 'Oferta', updateEstimate: true })
      .expect(201);
    const s = await state();
    const prices = s.priceHistory.filter((h) => h.pendingId === p.id).map((h) => h.price);
    expect(prices.sort()).toEqual([80000, 85000, 90000].sort());
    expect(s.pending[0].estimatedUnitPrice).toBe(85000);
  });

  it('marca como comprado, transfiere al inventario y mantiene el resto pendiente', async () => {
    const p = (await request(app).post('/api/pending').send(basePending).expect(201)).body;
    const res = (
      await request(app)
        .post(`/api/pending/${p.id}/purchase`)
        .send({ unitPrice: 75000, quantity: 1, date: '2026-11-05', condition: 'nuevo', location: 'Carpa', keepRemaining: true })
        .expect(201)
    ).body;
    expect(res.pending.status).toBe('comprado');
    expect(res.pending.actualUnitPrice).toBe(75000);
    expect(res.item.unitPrice).toBe(75000);
    expect(res.item.pendingId).toBe(p.id);
    expect(res.remainder.quantity).toBe(1);
    expect(res.remainder.status).toBe('pendiente');

    const s = await state();
    const stats = computeStats(s, 'all');
    expect(stats.inventoryCount).toBe(1);
    expect(stats.pendingCount).toBe(1);
    expect(stats.invested).toBe(75000);
    expect(stats.pendingCost).toBe(80000);

    // No se puede volver a comprar ni cambiar el estado manualmente
    await request(app).post(`/api/pending/${p.id}/purchase`).send({ unitPrice: 1, quantity: 1, date: '2026-11-05' }).expect(400);
    await request(app).put(`/api/pending/${p.id}`).send({ status: 'pendiente' }).expect(400);

    // Revertir la compra elimina el equipo creado
    const reverted = (await request(app).post(`/api/pending/${p.id}/revert`).send({}).expect(200)).body;
    expect(reverted.status).toBe('pendiente');
    expect(reverted.inventoryItemId).toBeNull();
    const s2 = await state();
    expect(s2.items).toHaveLength(0);
  });

  it('no permite crear un pendiente directamente como comprado', async () => {
    await request(app).post('/api/pending').send({ ...basePending, status: 'comprado' }).expect(400);
  });

  it('valida la URL', async () => {
    const res = await request(app).post('/api/pending').send({ ...basePending, url: 'no es url' }).expect(400);
    expect(res.body.fieldErrors.url).toBeTruthy();
  });
});

describe('categorías, proveedores y proyectos', () => {
  it('reasigna a "Otros" al eliminar una categoría personalizada', async () => {
    const cat = (await request(app).post('/api/categories').send({ name: 'Riego', color: '#123456', icon: 'Droplets' }).expect(201)).body;
    await request(app).post('/api/categories').send({ name: 'riego ' }).expect(409);
    const item = (await request(app).post('/api/items').send({ ...baseItem, categoryId: cat.id }).expect(201)).body;
    await request(app).delete(`/api/categories/${cat.id}`).expect(204);
    const s = await state();
    expect(s.items.find((i) => i.id === item.id)?.categoryId).toBe('cat-otros');
    await request(app).delete('/api/categories/cat-iluminacion').expect(400);
  });

  it('desvincula el proveedor al eliminarlo', async () => {
    const sup = (await request(app).post('/api/suppliers').send({ name: 'Grow Shop', website: 'https://grow.example.com' }).expect(201)).body;
    await request(app).post('/api/suppliers').send({ name: 'x', email: 'mal' }).expect(400);
    const item = (await request(app).post('/api/items').send({ ...baseItem, supplierId: sup.id }).expect(201)).body;
    await request(app).delete(`/api/suppliers/${sup.id}`).expect(204);
    const s = await state();
    expect(s.items.find((i) => i.id === item.id)?.supplierId).toBeNull();
  });

  it('elimina en cascada los datos de un proyecto y protege el último', async () => {
    const prj = (await request(app).post('/api/projects').send({ name: 'DWC', budget: 500000 }).expect(201)).body;
    await request(app).post('/api/items').send({ ...baseItem, projectId: prj.id }).expect(201);
    await request(app).post('/api/pending').send({ ...basePending, projectId: prj.id }).expect(201);
    await request(app).post('/api/expenses').send({ projectId: prj.id, date: '2026-11-01', description: 'Envío', amount: 5000 }).expect(201);
    await request(app).delete(`/api/projects/${prj.id}`).expect(204);
    const s = await state();
    expect(s.items).toHaveLength(0);
    expect(s.pending).toHaveLength(0);
    expect(s.expenses).toHaveLength(0);
    expect(s.priceHistory).toHaveLength(0);
    await request(app).delete(`/api/projects/${DEFAULT_PROJECT.id}`).expect(400);
  });
});

describe('copias de seguridad', () => {
  it('exporta y restaura todos los datos', async () => {
    await request(app).post('/api/items').send(baseItem).expect(201);
    await request(app).post('/api/pending').send(basePending).expect(201);
    await request(app).post('/api/notes').send({ title: 'Idea', content: 'Comprar timer', projectId: null }).expect(201);
    const backup = (await request(app).get('/api/backup').expect(200)).body;
    expect(backup.app).toBe('indoor-manager');

    await request(app).post('/api/reset').expect(200);
    let s = await state();
    expect(s.items).toHaveLength(0);
    expect(s.categories.length).toBeGreaterThan(0);

    await request(app).post('/api/restore').send(backup).expect(200);
    s = await state();
    expect(s.items).toHaveLength(1);
    expect(s.pending).toHaveLength(1);
    expect(s.notes).toHaveLength(1);

    // Hay copias automáticas previas a reset/restore
    const snaps = (await request(app).get('/api/backups').expect(200)).body;
    expect(snaps.length).toBeGreaterThanOrEqual(2);
  });

  it('rechaza archivos inválidos sin tocar los datos', async () => {
    await request(app).post('/api/items').send(baseItem).expect(201);
    await request(app).post('/api/restore').send({ app: 'otra', data: {} }).expect(400);
    const s = await state();
    expect(s.items).toHaveLength(1);
  });
});
