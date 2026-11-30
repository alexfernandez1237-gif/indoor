import { beforeEach, describe, expect, it } from 'vitest';
import { createLocalApi, memoryStorage, type LocalApi, type Storage } from '../src/lib/localApi.ts';
import { DEFAULT_CATEGORIES, DEFAULT_PROJECT } from '../shared/schemas.ts';
import { computeStats } from '../shared/calc.ts';

let storage: Storage;
let api: LocalApi;

beforeEach(() => {
  storage = memoryStorage();
  api = createLocalApi(storage);
});

const P = DEFAULT_PROJECT.id;
const owned = { projectId: P, categoryId: 'cat-iluminacion', name: 'Panel LED 240W', quantity: 2, price: 100000, owned: true };
const missing = { projectId: P, categoryId: 'cat-ventilacion', name: 'Extractor', price: 80000, priority: 'alta' };

describe('API local (navegador)', () => {
  it('arranca con categorías y proyecto predeterminados', async () => {
    const s = await api.state();
    expect(s.categories).toHaveLength(DEFAULT_CATEGORIES.length);
    expect(s.projects).toHaveLength(1);
  });

  it('persiste entre recargas', async () => {
    await api.create('equipment', owned);
    const again = createLocalApi(storage);
    expect((await again.state()).equipment).toHaveLength(1);
  });

  it('valida y no guarda datos inválidos', async () => {
    await expect(api.create('equipment', { ...owned, name: ' ', quantity: 0 })).rejects.toMatchObject({
      status: 400,
      fieldErrors: { name: expect.any(String), quantity: expect.any(String) },
    });
    await expect(api.create('equipment', { ...owned, categoryId: 'nope' })).rejects.toMatchObject({ status: 400 });
    expect((await api.state()).equipment).toHaveLength(0);
  });

  it('marca como conseguido, registra precios y fecha', async () => {
    const { id } = await api.create('equipment', missing);
    await api.update('equipment', id, { price: 90000 });
    let s = await api.state();
    expect(s.priceHistory.map((h) => h.price)).toEqual([80000, 90000]);
    await api.update('equipment', id, { owned: true });
    s = await api.state();
    expect(s.equipment[0].owned).toBe(true);
    expect(s.equipment[0].acquiredAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await api.update('equipment', id, { owned: false });
    expect((await api.state()).equipment[0].acquiredAt).toBeNull();
  });

  it('fotos: se guardan, se sirven y se conservan al editar', async () => {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const { id } = await api.create('equipment', { ...owned, photo: png });
    await api.update('equipment', id, { name: 'Otro' });
    const s = await api.state();
    expect(s.equipment[0].hasPhoto).toBe(true);
    expect('photo' in s.equipment[0]).toBe(false);
    expect(api.photo(id)).toBe(png);
  });

  it('upgrade: completar y deshacer', async () => {
    const { id } = await api.create('equipment', owned);
    const u = await api.create('upgrades', { equipmentId: id, name: 'Panel LED 480W', price: 300000 });
    await api.completeUpgrade(u.id, { price: 280000, date: '2026-11-06', replace: true });
    let s = await api.state();
    const stats = computeStats(s, 'all');
    expect(stats.ownedCount).toBe(1);
    expect(stats.invested).toBe(760000);
    await api.undoUpgrade(u.id);
    s = await api.state();
    expect(s.equipment).toHaveLength(1);
    expect(s.equipment[0].retired).toBe(false);
  });

  it('cascadas al eliminar proyecto, categoría y proveedor', async () => {
    const prj = await api.create('projects', { name: 'DWC' });
    const cat = await api.create('categories', { name: 'Riego' });
    await expect(api.create('categories', { name: 'riego ' })).rejects.toMatchObject({ status: 409 });
    const sup = await api.create('suppliers', { name: 'Grow' });
    const e = await api.create('equipment', { ...missing, projectId: prj.id, categoryId: cat.id, supplierId: sup.id });
    await api.remove('categories', cat.id);
    await api.remove('suppliers', sup.id);
    let s = await api.state();
    expect(s.equipment[0]).toMatchObject({ categoryId: 'cat-otros', supplierId: null });
    await api.remove('projects', prj.id);
    s = await api.state();
    expect(s.equipment.find((x) => x.id === e.id)).toBeUndefined();
    expect(s.priceHistory).toHaveLength(0);
    await expect(api.remove('projects', P)).rejects.toMatchObject({ status: 400 });
  });

  it('tandas de producción', async () => {
    const b = await api.create('batches', {
      name: 'T1', durationWeeks: 10, method: 'planta', plants: 4, yieldPerPlant: 100, totalYield: 0, unit: 'g',
      pricePerUnit: 1000, variancePct: 20, kwhPrice: 100, powerLines: [{ id: 'a', name: 'Luz', watts: 200, hoursPerDay: 12 }],
    });
    await api.update('batches', b.id, { actualYield: 350 });
    expect((await api.state()).batches[0].actualYield).toBe(350);
  });

  it('copias: exporta, borra, restaura (también formato v1 del servidor)', async () => {
    await api.create('equipment', owned);
    const backup = await api.exportBackup();
    await api.reset();
    expect((await api.state()).equipment).toHaveLength(0);
    await api.restore(backup);
    expect((await api.state()).equipment).toHaveLength(1);
    const snaps = await api.listBackups();
    expect(snaps.map((x) => x.reason)).toEqual(expect.arrayContaining(['prerestore', 'prereset']));
    await api.restoreBackup(snaps.find((x) => x.reason === 'prereset')!.name);
    expect((await api.state()).equipment).toHaveLength(1);

    const ts = '2026-10-01T00:00:00.000Z';
    await api.restore({
      app: 'indoor-manager', version: 1, exportedAt: ts,
      data: {
        projects: [{ id: P, name: 'Indoor', description: '', color: '#3ecf8e', budget: 0, createdAt: ts, updatedAt: ts }],
        categories: [], suppliers: [], expenses: [], notes: [], priceHistory: [],
        items: [{ id: 'i1', projectId: P, categoryId: 'cat-iluminacion', name: 'LED', brand: '', model: '', quantity: 1, unitPrice: 5, acquiredAt: null, condition: 'nuevo', location: '', photo: null, notes: '', supplierId: null, countsAsPurchase: true, pendingId: null, createdAt: ts, updatedAt: ts }],
        pending: [],
      },
    });
    const s = await api.state();
    expect(s.equipment.map((x) => x.name)).toEqual(['LED']);
    await expect(api.restore({ app: 'otra' })).rejects.toMatchObject({ status: 400 });
    expect((await api.state()).equipment).toHaveLength(1);
  });
});
