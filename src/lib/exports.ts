import { exportCsv } from './csv.ts';
import { lineTotal, upgradeCost, type HistoryEntry } from '../../shared/calc.ts';
import { computeBatch } from '../../shared/production.ts';
import {
  BATCH_STATUS_LABELS,
  PRIORITY_LABELS,
  UNIT_LABELS,
  type Batch,
  type Dataset,
  type Equipment,
  type Supplier,
  type Upgrade,
} from '../../shared/schemas.ts';
import { todayISO } from './format.ts';

function lookups(data: Dataset) {
  const cat = new Map(data.categories.map((c) => [c.id, c.name]));
  const sup = new Map(data.suppliers.map((s) => [s.id, s.name]));
  const prj = new Map(data.projects.map((p) => [p.id, p.name]));
  return { cat, sup, prj };
}

const stamp = () => todayISO();

export function exportEquipment(rows: Equipment[], data: Dataset) {
  const { cat, sup, prj } = lookups(data);
  exportCsv(`equipamiento-${stamp()}.csv`, rows, [
    { label: 'Nombre', value: (r) => r.name },
    { label: 'Estado', value: (r) => (r.retired ? 'Reemplazado' : r.owned ? 'Lo tengo' : 'Me falta') },
    { label: 'Categoría', value: (r) => cat.get(r.categoryId) },
    { label: 'Proyecto', value: (r) => prj.get(r.projectId) },
    { label: 'Marca / modelo', value: (r) => r.detail },
    { label: 'Cantidad', value: (r) => r.quantity },
    { label: 'Precio unitario (ARS)', value: (r) => r.price },
    { label: 'Total (ARS)', value: (r) => lineTotal(r) },
    { label: 'Prioridad', value: (r) => (r.owned ? '' : PRIORITY_LABELS[r.priority]) },
    { label: 'Conseguido el', value: (r) => r.acquiredAt },
    { label: 'Tienda / proveedor', value: (r) => (r.supplierId ? sup.get(r.supplierId) : '') },
    { label: 'Link', value: (r) => r.url },
    { label: 'Notas', value: (r) => r.notes },
  ]);
}

export function exportUpgrades(rows: Upgrade[], data: Dataset) {
  const byId = new Map(data.equipment.map((e) => [e.id, e]));
  exportCsv(`upgrades-${stamp()}.csv`, rows, [
    { label: 'Equipo actual', value: (r) => byId.get(r.equipmentId)?.name },
    { label: 'Upgrade', value: (r) => r.name },
    { label: 'Marca / modelo', value: (r) => r.detail },
    { label: 'Precio unitario (ARS)', value: (r) => r.price },
    { label: 'Costo total (ARS)', value: (r) => upgradeCost(r, byId) },
    { label: 'Prioridad', value: (r) => PRIORITY_LABELS[r.priority] },
    { label: 'Estado', value: (r) => (r.done ? 'Completado' : 'Meta') },
    { label: 'Completado el', value: (r) => r.doneAt },
    { label: 'Link', value: (r) => r.url },
  ]);
}

export function exportHistory(rows: HistoryEntry[], data: Dataset) {
  const { cat, sup, prj } = lookups(data);
  exportCsv(`historial-compras-${stamp()}.csv`, rows, [
    { label: 'Fecha', value: (r) => r.date },
    { label: 'Tipo', value: (r) => (r.kind === 'equipo' ? (r.isUpgrade ? 'Upgrade' : 'Equipo') : 'Gasto') },
    { label: 'Descripción', value: (r) => r.description },
    { label: 'Detalle', value: (r) => r.detail },
    { label: 'Categoría', value: (r) => (r.categoryId ? cat.get(r.categoryId) : '') },
    { label: 'Proyecto', value: (r) => prj.get(r.projectId) },
    { label: 'Proveedor', value: (r) => (r.supplierId ? sup.get(r.supplierId) : '') },
    { label: 'Cantidad', value: (r) => r.quantity },
    { label: 'Precio unitario (ARS)', value: (r) => r.unitPrice },
    { label: 'Total (ARS)', value: (r) => r.amount },
    { label: 'Reemplazado', value: (r) => (r.replaced ? 'Sí' : 'No') },
  ]);
}

export function exportBatches(rows: Batch[], data: Dataset, equipmentInvested: (b: Batch) => number) {
  const { prj } = lookups(data);
  exportCsv(`produccion-${stamp()}.csv`, rows, [
    { label: 'Tanda', value: (r) => r.name },
    { label: 'Estado', value: (r) => BATCH_STATUS_LABELS[r.status] },
    { label: 'Proyecto', value: (r) => (r.projectId ? prj.get(r.projectId) : 'Todos') },
    { label: 'Inicio', value: (r) => r.startDate },
    { label: 'Duración (semanas)', value: (r) => r.durationWeeks },
    { label: 'Unidad', value: (r) => UNIT_LABELS[r.unit].long },
    { label: 'Producción estimada', value: (r) => computeBatch(r, equipmentInvested(r)).expectedYield },
    { label: 'Precio por unidad (ARS)', value: (r) => r.pricePerUnit },
    { label: 'Ingreso estimado (ARS)', value: (r) => computeBatch(r, equipmentInvested(r)).revenue },
    { label: 'Electricidad (ARS)', value: (r) => computeBatch(r, equipmentInvested(r)).electricity },
    { label: 'Insumos (ARS)', value: (r) => computeBatch(r, equipmentInvested(r)).supplies },
    { label: 'Amortización (ARS)', value: (r) => computeBatch(r, equipmentInvested(r)).amortization },
    { label: 'Ganancia estimada (ARS)', value: (r) => computeBatch(r, equipmentInvested(r)).profit },
    { label: 'Producción real', value: (r) => r.actualYield },
  ]);
}

export function exportSuppliers(rows: Supplier[]) {
  exportCsv(`proveedores-${stamp()}.csv`, rows, [
    { label: 'Nombre', value: (r) => r.name },
    { label: 'Sitio web', value: (r) => r.website },
    { label: 'Teléfono', value: (r) => r.phone },
    { label: 'Email', value: (r) => r.email },
    { label: 'Dirección', value: (r) => r.address },
    { label: 'Notas', value: (r) => r.notes },
  ]);
}
