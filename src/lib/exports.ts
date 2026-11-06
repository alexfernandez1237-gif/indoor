import { exportCsv } from './csv.ts';
import { itemTotal, pendingTotal, type HistoryEntry } from '../../shared/calc.ts';
import {
  CONDITION_LABELS,
  PENDING_STATUS_LABELS,
  PRIORITY_LABELS,
  type Dataset,
  type InventoryItem,
  type PendingItem,
  type Supplier,
} from '../../shared/schemas.ts';
import { todayISO } from './format.ts';

function lookups(data: Dataset) {
  const cat = new Map(data.categories.map((c) => [c.id, c.name]));
  const sup = new Map(data.suppliers.map((s) => [s.id, s.name]));
  const prj = new Map(data.projects.map((p) => [p.id, p.name]));
  return { cat, sup, prj };
}

const stamp = () => todayISO();

export function exportInventory(rows: InventoryItem[], data: Dataset) {
  const { cat, sup, prj } = lookups(data);
  exportCsv(`equipamiento-${stamp()}.csv`, rows, [
    { label: 'Nombre', value: (r) => r.name },
    { label: 'Categoría', value: (r) => cat.get(r.categoryId) },
    { label: 'Proyecto', value: (r) => prj.get(r.projectId) },
    { label: 'Marca', value: (r) => r.brand },
    { label: 'Modelo', value: (r) => r.model },
    { label: 'Cantidad', value: (r) => r.quantity },
    { label: 'Precio unitario (ARS)', value: (r) => r.unitPrice },
    { label: 'Total (ARS)', value: (r) => itemTotal(r) },
    { label: 'Fecha de adquisición', value: (r) => r.acquiredAt },
    { label: 'Estado', value: (r) => CONDITION_LABELS[r.condition] },
    { label: 'Ubicación', value: (r) => r.location },
    { label: 'Proveedor', value: (r) => (r.supplierId ? sup.get(r.supplierId) : '') },
    { label: 'Cuenta como compra', value: (r) => (r.countsAsPurchase ? 'Sí' : 'No') },
    { label: 'Observaciones', value: (r) => r.notes },
  ]);
}

export function exportPending(rows: PendingItem[], data: Dataset) {
  const { cat, sup, prj } = lookups(data);
  exportCsv(`pendientes-${stamp()}.csv`, rows, [
    { label: 'Producto', value: (r) => r.name },
    { label: 'Categoría', value: (r) => cat.get(r.categoryId) },
    { label: 'Proyecto', value: (r) => prj.get(r.projectId) },
    { label: 'Descripción', value: (r) => r.description },
    { label: 'Cantidad', value: (r) => r.quantity },
    { label: 'Precio estimado unitario (ARS)', value: (r) => r.estimatedUnitPrice },
    { label: 'Total estimado (ARS)', value: (r) => pendingTotal(r) },
    { label: 'Prioridad', value: (r) => PRIORITY_LABELS[r.priority] },
    { label: 'Estado', value: (r) => PENDING_STATUS_LABELS[r.status] },
    { label: 'Precio real unitario (ARS)', value: (r) => r.actualUnitPrice },
    { label: 'Fecha de compra', value: (r) => r.purchasedAt },
    { label: 'Tienda o proveedor', value: (r) => (r.supplierId ? sup.get(r.supplierId) : '') },
    { label: 'URL', value: (r) => r.url },
    { label: 'Notas', value: (r) => r.notes },
  ]);
}

export function exportHistory(rows: HistoryEntry[], data: Dataset) {
  const { cat, sup, prj } = lookups(data);
  exportCsv(`historial-compras-${stamp()}.csv`, rows, [
    { label: 'Fecha', value: (r) => r.date },
    { label: 'Tipo', value: (r) => (r.kind === 'equipo' ? 'Equipo' : 'Gasto') },
    { label: 'Descripción', value: (r) => r.description },
    { label: 'Detalle', value: (r) => r.detail },
    { label: 'Categoría', value: (r) => (r.categoryId ? cat.get(r.categoryId) : '') },
    { label: 'Proyecto', value: (r) => prj.get(r.projectId) },
    { label: 'Proveedor', value: (r) => (r.supplierId ? sup.get(r.supplierId) : '') },
    { label: 'Cantidad', value: (r) => r.quantity },
    { label: 'Precio unitario (ARS)', value: (r) => r.unitPrice },
    { label: 'Total (ARS)', value: (r) => r.amount },
    { label: 'Desde lista de pendientes', value: (r) => (r.fromPending ? 'Sí' : 'No') },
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
