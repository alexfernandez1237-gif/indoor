import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Enumeraciones                                                       */
/* ------------------------------------------------------------------ */

export const PRIORITIES = ['urgente', 'alta', 'media', 'baja'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = {
  urgente: 'Urgente',
  alta: 'Alta',
  media: 'Media',
  baja: 'Baja',
};
export const PRIORITY_RANK: Record<Priority, number> = { urgente: 0, alta: 1, media: 2, baja: 3 };

export const BATCH_STATUSES = ['planificada', 'en_curso', 'finalizada'] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];
export const BATCH_STATUS_LABELS: Record<BatchStatus, string> = {
  planificada: 'Planificada',
  en_curso: 'En curso',
  finalizada: 'Finalizada',
};

export const YIELD_METHODS = ['planta', 'total'] as const;
export type YieldMethod = (typeof YIELD_METHODS)[number];

export const UNITS = ['g', 'kg', 'unidades'] as const;
export type Unit = (typeof UNITS)[number];
export const UNIT_LABELS: Record<Unit, { short: string; long: string }> = {
  g: { short: 'g', long: 'gramos' },
  kg: { short: 'kg', long: 'kilos' },
  unidades: { short: 'u.', long: 'unidades' },
};

/* ------------------------------------------------------------------ */
/* Valores predeterminados                                             */
/* ------------------------------------------------------------------ */

export const FALLBACK_CATEGORY_ID = 'cat-otros';

export const DEFAULT_CATEGORIES: { id: string; name: string; icon: string; color: string }[] = [
  { id: 'cat-iluminacion', name: 'Iluminación', icon: 'Lightbulb', color: '#f5b83d' },
  { id: 'cat-carpas', name: 'Carpas y estructuras', icon: 'Tent', color: '#8b7cf6' },
  { id: 'cat-ventilacion', name: 'Ventilación y extracción', icon: 'Fan', color: '#4fa3f7' },
  { id: 'cat-filtrado', name: 'Filtrado de aire', icon: 'Wind', color: '#5ec2c9' },
  { id: 'cat-hidroponia', name: 'Hidroponía / DWC', icon: 'Droplets', color: '#3b82f6' },
  { id: 'cat-bombas', name: 'Bombas de aire', icon: 'Waves', color: '#38bdf8' },
  { id: 'cat-medicion', name: 'Instrumentos de medición', icon: 'Gauge', color: '#e879a6' },
  { id: 'cat-electricidad', name: 'Electricidad', icon: 'Zap', color: '#facc15' },
  { id: 'cat-control', name: 'Control ambiental', icon: 'Thermometer', color: '#f97352' },
  { id: 'cat-accesorios', name: 'Accesorios', icon: 'Wrench', color: '#a3a3ad' },
  { id: 'cat-consumibles', name: 'Consumibles', icon: 'FlaskConical', color: '#3ecf8e' },
  { id: FALLBACK_CATEGORY_ID, name: 'Otros', icon: 'Box', color: '#71717a' },
];

export const DEFAULT_PROJECT = {
  id: 'prj-principal',
  name: 'Indoor principal',
  description: 'Proyecto principal del espacio de cultivo.',
  color: '#3ecf8e',
};

/* ------------------------------------------------------------------ */
/* Campos reutilizables                                                */
/* ------------------------------------------------------------------ */

const MAX_MONEY = 1_000_000_000_000;

const idField = z.string().min(1, 'Requerido').max(100);
const projectRef = z.string({ error: 'Elegí un proyecto' }).min(1, 'Elegí un proyecto').max(100);
const categoryRef = z.string({ error: 'Elegí una categoría' }).min(1, 'Elegí una categoría').max(100);
const requiredText = (max: number, label = 'Este campo') =>
  z
    .string({ error: `${label} es obligatorio` })
    .trim()
    .min(1, `${label} es obligatorio`)
    .max(max, `Máximo ${max} caracteres`);
const optionalText = (max: number) => z.string().trim().max(max, `Máximo ${max} caracteres`).default('');

export const moneyField = z
  .number({ error: 'Ingresá un importe válido' })
  .refine((n) => Number.isFinite(n), 'Ingresá un importe válido')
  .refine((n) => n >= 0, 'El importe no puede ser negativo')
  .refine((n) => n <= MAX_MONEY, 'El importe es demasiado grande');

const positiveNumber = (max: number, label = 'un número válido') =>
  z
    .number({ error: `Ingresá ${label}` })
    .refine((n) => Number.isFinite(n), `Ingresá ${label}`)
    .refine((n) => n >= 0, 'No puede ser negativo')
    .refine((n) => n <= max, 'El valor es demasiado grande');

export const quantityField = z
  .number({ error: 'Ingresá una cantidad válida' })
  .int('La cantidad debe ser un número entero')
  .min(1, 'La cantidad mínima es 1')
  .max(100_000, 'La cantidad es demasiado grande');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function isRealDate(value: string) {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export const dateField = z
  .string({ error: 'Ingresá una fecha' })
  .refine((v) => v.length > 0, 'Ingresá una fecha')
  .refine((v) => v.length === 0 || isRealDate(v), 'Fecha inválida');

const optionalDateField = z
  .string()
  .nullable()
  .default(null)
  .transform((v) => (v === '' ? null : v))
  .refine((v) => v === null || isRealDate(v), 'Fecha inválida');

const nullableId = z
  .string()
  .nullable()
  .default(null)
  .transform((v) => (v === '' ? null : v));

const colorField = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color inválido');

function isValidUrl(value: string) {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

const urlField = z
  .string()
  .trim()
  .max(2000, 'La URL es demasiado larga')
  .default('')
  .refine((v) => v === '' || isValidUrl(v), 'Ingresá una URL válida (https://...)');

const emailField = z
  .string()
  .trim()
  .max(200)
  .default('')
  .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Ingresá un email válido');

/** Foto como data URL (JPEG/PNG/WebP), ya redimensionada en el navegador. */
export const MAX_PHOTO_CHARS = 6_000_000;
const photoField = z
  .string()
  .max(MAX_PHOTO_CHARS, 'La imagen es demasiado grande')
  .refine((v) => /^data:image\/(jpeg|png|webp|gif);base64,/.test(v), 'Formato de imagen no soportado')
  .nullable();

/* ------------------------------------------------------------------ */
/* Esquemas de entrada                                                 */
/* ------------------------------------------------------------------ */

export const projectInput = z.object({
  name: requiredText(80, 'El nombre'),
  description: optionalText(1000),
  color: colorField.default('#3ecf8e'),
  budget: moneyField.default(0),
});

export const categoryInput = z.object({
  name: requiredText(60, 'El nombre'),
  color: colorField.default('#71717a'),
  icon: z.string().trim().min(1).max(40).default('Box'),
});

export const supplierInput = z.object({
  name: requiredText(100, 'El nombre'),
  website: urlField,
  phone: optionalText(60),
  email: emailField,
  address: optionalText(200),
  notes: optionalText(2000),
});

/** Un equipo: lo tengo (owned) o me falta. */
export const equipmentInput = z.object({
  projectId: projectRef,
  categoryId: categoryRef,
  name: requiredText(120, 'El nombre'),
  detail: optionalText(160),
  quantity: quantityField.default(1),
  /** Precio unitario: estimado si falta, pagado si ya lo tengo. */
  price: moneyField.default(0),
  owned: z.boolean().default(false),
  priority: z.enum(PRIORITIES, { error: 'Elegí una prioridad' }).default('media'),
  acquiredAt: optionalDateField,
  supplierId: nullableId,
  url: urlField,
  notes: optionalText(5000),
  countsAsPurchase: z.boolean().default(true),
  /** undefined = no cambiar; null = quitar; string = nueva foto */
  photo: photoField.optional(),
});

/** Meta de upgrade para un equipo que ya tengo. */
export const upgradeInput = z.object({
  equipmentId: z.string({ error: 'Elegí el equipo a mejorar' }).min(1, 'Elegí el equipo a mejorar').max(100),
  name: requiredText(120, 'El nombre del upgrade'),
  detail: optionalText(160),
  price: moneyField.default(0),
  priority: z.enum(PRIORITIES).default('media'),
  supplierId: nullableId,
  url: urlField,
  notes: optionalText(2000),
});

export const completeUpgradeInput = z.object({
  price: moneyField,
  date: dateField,
  /** true: el equipo anterior queda como "reemplazado". */
  replace: z.boolean().default(true),
});

export const expenseInput = z.object({
  projectId: projectRef,
  date: dateField,
  description: requiredText(200, 'La descripción'),
  amount: moneyField.refine((n) => n > 0, 'El importe debe ser mayor a 0'),
  categoryId: nullableId,
  supplierId: nullableId,
  notes: optionalText(2000),
});

export const noteInput = z.object({
  projectId: nullableId,
  title: requiredText(120, 'El título'),
  content: optionalText(20000),
  pinned: z.boolean().default(false),
});

export const priceInput = z.object({
  price: moneyField,
  date: dateField,
  note: optionalText(200),
  updateEstimate: z.boolean().default(true),
});

/* ---------------------------- Producción ---------------------------- */

export const powerLineSchema = z.object({
  id: z.string().min(1).max(60),
  name: requiredText(60, 'El nombre'),
  watts: positiveNumber(100_000, 'la potencia en watts'),
  hoursPerDay: z
    .number({ error: 'Ingresá las horas por día' })
    .refine((n) => Number.isFinite(n), 'Ingresá las horas por día')
    .refine((n) => n >= 0 && n <= 24, 'Entre 0 y 24 horas'),
});

export const costLineSchema = z.object({
  id: z.string().min(1).max(60),
  name: requiredText(80, 'El concepto'),
  amount: moneyField,
});

export const batchInput = z
  .object({
    projectId: nullableId,
    name: requiredText(80, 'El nombre de la tanda'),
    status: z.enum(BATCH_STATUSES).default('planificada'),
    startDate: optionalDateField,
    durationWeeks: z
      .number({ error: 'Ingresá la duración en semanas' })
      .int('Usá semanas enteras')
      .min(1, 'Mínimo 1 semana')
      .max(104, 'Máximo 104 semanas'),
    method: z.enum(YIELD_METHODS).default('planta'),
    plants: z.number({ error: 'Ingresá la cantidad de plantas' }).int('Usá un número entero').min(0).max(100_000),
    yieldPerPlant: positiveNumber(10_000_000, 'el rendimiento por planta'),
    totalYield: positiveNumber(1_000_000_000, 'la producción total'),
    unit: z.enum(UNITS).default('g'),
    pricePerUnit: moneyField,
    variancePct: z
      .number({ error: 'Ingresá un porcentaje' })
      .refine((n) => Number.isFinite(n) && n >= 0 && n <= 90, 'Entre 0% y 90%'),
    kwhPrice: moneyField,
    powerLines: z.array(powerLineSchema).max(30, 'Máximo 30 consumos').default([]),
    costLines: z.array(costLineSchema).max(50, 'Máximo 50 costos').default([]),
    amortize: z.boolean().default(false),
    amortizeBatches: z
      .number({ error: 'Ingresá la cantidad de tandas' })
      .int('Usá un número entero')
      .min(1, 'Mínimo 1 tanda')
      .max(1000, 'Máximo 1000 tandas')
      .default(10),
    actualYield: positiveNumber(1_000_000_000, 'la producción real').nullable().default(null),
    actualPricePerUnit: moneyField.nullable().default(null),
    notes: optionalText(5000),
  })
  .superRefine((b, ctx) => {
    if (b.method === 'planta') {
      if (b.plants < 1) ctx.addIssue({ code: 'custom', path: ['plants'], message: 'Ingresá al menos 1 planta' });
      if (b.yieldPerPlant <= 0) ctx.addIssue({ code: 'custom', path: ['yieldPerPlant'], message: 'Ingresá el rendimiento estimado' });
    } else if (b.totalYield <= 0) {
      ctx.addIssue({ code: 'custom', path: ['totalYield'], message: 'Ingresá la producción estimada' });
    }
  });

export type ProjectInput = z.input<typeof projectInput>;
export type CategoryInput = z.input<typeof categoryInput>;
export type SupplierInput = z.input<typeof supplierInput>;
export type EquipmentInput = z.input<typeof equipmentInput>;
export type UpgradeInput = z.input<typeof upgradeInput>;
export type CompleteUpgradeInput = z.input<typeof completeUpgradeInput>;
export type ExpenseInput = z.input<typeof expenseInput>;
export type NoteInput = z.input<typeof noteInput>;
export type PriceInput = z.input<typeof priceInput>;
export type BatchInput = z.input<typeof batchInput>;
export type PowerLine = z.infer<typeof powerLineSchema>;
export type CostLine = z.infer<typeof costLineSchema>;

/* ------------------------------------------------------------------ */
/* Entidades persistidas                                               */
/* ------------------------------------------------------------------ */

const timestamps = { createdAt: z.string(), updatedAt: z.string() };

export const projectEntity = projectInput.extend({ id: idField, ...timestamps });
export const categoryEntity = categoryInput.extend({
  id: idField,
  isDefault: z.boolean().default(false),
  sortOrder: z.number().int().default(100),
  ...timestamps,
});
export const supplierEntity = supplierInput.extend({ id: idField, ...timestamps });
export const equipmentEntity = equipmentInput.extend({
  id: idField,
  photo: photoField.default(null),
  retired: z.boolean().default(false),
  ...timestamps,
});
export const upgradeEntity = upgradeInput.extend({
  id: idField,
  done: z.boolean().default(false),
  doneAt: z.string().nullable().default(null),
  resultEquipmentId: z.string().nullable().default(null),
  ...timestamps,
});
export const expenseEntity = expenseInput.extend({ id: idField, ...timestamps });
export const priceEntryEntity = z.object({
  id: idField,
  equipmentId: idField,
  price: moneyField,
  date: dateField,
  note: optionalText(200),
  createdAt: z.string(),
});
export const noteEntity = noteInput.extend({ id: idField, ...timestamps });
export const batchEntity = batchInput.safeExtend({ id: idField, ...timestamps });

export interface Project {
  id: string;
  name: string;
  description: string;
  color: string;
  budget: number;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  icon: string;
  isDefault: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  website: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Equipment {
  id: string;
  projectId: string;
  categoryId: string;
  name: string;
  detail: string;
  quantity: number;
  price: number;
  owned: boolean;
  priority: Priority;
  acquiredAt: string | null;
  supplierId: string | null;
  url: string;
  notes: string;
  countsAsPurchase: boolean;
  /** Reemplazado por un upgrade: ya no forma parte del equipamiento actual. */
  retired: boolean;
  /** En el estado general la foto no viaja: sólo si existe. */
  hasPhoto: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Upgrade {
  id: string;
  equipmentId: string;
  name: string;
  detail: string;
  price: number;
  priority: Priority;
  supplierId: string | null;
  url: string;
  notes: string;
  done: boolean;
  doneAt: string | null;
  resultEquipmentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Expense {
  id: string;
  projectId: string;
  date: string;
  description: string;
  amount: number;
  categoryId: string | null;
  supplierId: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PriceEntry {
  id: string;
  equipmentId: string;
  price: number;
  date: string;
  note: string;
  createdAt: string;
}

export interface Note {
  id: string;
  projectId: string | null;
  title: string;
  content: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Batch {
  id: string;
  projectId: string | null;
  name: string;
  status: BatchStatus;
  startDate: string | null;
  durationWeeks: number;
  method: YieldMethod;
  plants: number;
  yieldPerPlant: number;
  totalYield: number;
  unit: Unit;
  pricePerUnit: number;
  variancePct: number;
  kwhPrice: number;
  powerLines: PowerLine[];
  costLines: CostLine[];
  amortize: boolean;
  amortizeBatches: number;
  actualYield: number | null;
  actualPricePerUnit: number | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Dataset {
  projects: Project[];
  categories: Category[];
  suppliers: Supplier[];
  equipment: Equipment[];
  upgrades: Upgrade[];
  expenses: Expense[];
  priceHistory: PriceEntry[];
  notes: Note[];
  batches: Batch[];
}

/* ------------------------------------------------------------------ */
/* Copias de seguridad                                                 */
/* ------------------------------------------------------------------ */

export const BACKUP_APP_ID = 'indoor-manager';
export const BACKUP_VERSION = 2;

export const backupSchema = z.object({
  app: z.literal(BACKUP_APP_ID, { error: 'El archivo no es una copia de Indoor Manager' }),
  version: z.literal(BACKUP_VERSION, { error: 'Versión de copia no soportada' }),
  exportedAt: z.string(),
  data: z.object({
    projects: z.array(projectEntity),
    categories: z.array(categoryEntity),
    suppliers: z.array(supplierEntity),
    equipment: z.array(equipmentEntity),
    upgrades: z.array(upgradeEntity),
    expenses: z.array(expenseEntity),
    priceHistory: z.array(priceEntryEntity),
    notes: z.array(noteEntity),
    batches: z.array(batchEntity),
  }),
});
export type BackupFile = z.infer<typeof backupSchema>;

/**
 * Convierte una copia del formato anterior (v1: inventario + lista de pendientes separados)
 * al formato actual. Devuelve el objeto sin cambios si no es v1.
 */
export function upgradeBackupFormat(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const file = raw as { app?: unknown; version?: unknown; exportedAt?: unknown; data?: Record<string, unknown[]> };
  if (file.app !== BACKUP_APP_ID || file.version !== 1 || !file.data) return raw;
  const d = file.data;
  type Row = Record<string, unknown>;
  const items = (d.items ?? []) as Row[];
  const pending = (d.pending ?? []) as Row[];
  const open = pending.filter((p) => p.status === 'pendiente');
  const openIds = new Set(open.map((p) => p.id));
  const join = (...parts: unknown[]) => parts.filter((p) => typeof p === 'string' && p.trim()).join(' ').trim();
  const equipment: Row[] = [
    ...items.map((i) => ({
      id: i.id,
      projectId: i.projectId,
      categoryId: i.categoryId,
      name: i.name,
      detail: join(i.brand, i.model).slice(0, 160),
      quantity: i.quantity,
      price: i.unitPrice,
      owned: true,
      priority: 'media',
      acquiredAt: i.acquiredAt ?? null,
      supplierId: i.supplierId ?? null,
      url: '',
      notes: [i.location ? `Ubicación: ${String(i.location)}` : '', i.notes ?? ''].filter(Boolean).join('\n').slice(0, 5000),
      countsAsPurchase: i.countsAsPurchase ?? true,
      photo: i.photo ?? null,
      retired: false,
      createdAt: i.createdAt,
      updatedAt: i.updatedAt,
    })),
    ...open.map((p) => ({
      id: p.id,
      projectId: p.projectId,
      categoryId: p.categoryId,
      name: p.name,
      detail: '',
      quantity: p.quantity,
      price: p.estimatedUnitPrice,
      owned: false,
      priority: p.priority,
      acquiredAt: null,
      supplierId: p.supplierId ?? null,
      url: p.url ?? '',
      notes: [p.description, p.notes].filter((x) => typeof x === 'string' && x).join('\n\n').slice(0, 5000),
      countsAsPurchase: true,
      photo: null,
      retired: false,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    })),
  ];
  const priceHistory = ((d.priceHistory ?? []) as Row[])
    .filter((h) => openIds.has(h.pendingId))
    .map((h) => ({ id: h.id, equipmentId: h.pendingId, price: h.price, date: h.date, note: h.note ?? '', createdAt: h.createdAt }));
  return {
    app: BACKUP_APP_ID,
    version: BACKUP_VERSION,
    exportedAt: file.exportedAt ?? new Date().toISOString(),
    data: {
      projects: d.projects ?? [],
      categories: d.categories ?? [],
      suppliers: d.suppliers ?? [],
      equipment,
      upgrades: [],
      expenses: d.expenses ?? [],
      priceHistory,
      notes: d.notes ?? [],
      batches: [],
    },
  };
}
