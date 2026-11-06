import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Enumeraciones                                                       */
/* ------------------------------------------------------------------ */

export const CONDITIONS = ['nuevo', 'usado', 'danado'] as const;
export type Condition = (typeof CONDITIONS)[number];
export const CONDITION_LABELS: Record<Condition, string> = {
  nuevo: 'Nuevo',
  usado: 'Usado',
  danado: 'Dañado',
};

export const PRIORITIES = ['urgente', 'alta', 'media', 'baja'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = {
  urgente: 'Urgente',
  alta: 'Alta',
  media: 'Media',
  baja: 'Baja',
};
export const PRIORITY_RANK: Record<Priority, number> = { urgente: 0, alta: 1, media: 2, baja: 3 };

export const PENDING_STATUSES = ['pendiente', 'comprado', 'descartado'] as const;
export type PendingStatus = (typeof PENDING_STATUSES)[number];
export const PENDING_STATUS_LABELS: Record<PendingStatus, string> = {
  pendiente: 'Pendiente',
  comprado: 'Comprado',
  descartado: 'Descartado',
};

/* ------------------------------------------------------------------ */
/* Categorías predeterminadas                                          */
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
const optionalText = (max: number) =>
  z.string().trim().max(max, `Máximo ${max} caracteres`).default('');

export const moneyField = z
  .number({ error: 'Ingresá un importe válido' })
  .refine((n) => Number.isFinite(n), 'Ingresá un importe válido')
  .refine((n) => n >= 0, 'El importe no puede ser negativo')
  .refine((n) => n <= MAX_MONEY, 'El importe es demasiado grande');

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
/* Esquemas de entrada (lo que el usuario puede editar)                */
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

export const itemInput = z.object({
  projectId: projectRef,
  categoryId: categoryRef,
  name: requiredText(120, 'El nombre'),
  brand: optionalText(80),
  model: optionalText(80),
  quantity: quantityField,
  unitPrice: moneyField,
  acquiredAt: optionalDateField,
  condition: z.enum(CONDITIONS, { error: 'Elegí un estado' }),
  location: optionalText(120),
  notes: optionalText(5000),
  supplierId: nullableId,
  countsAsPurchase: z.boolean().default(true),
  pendingId: nullableId,
  /** undefined = no cambiar; null = quitar; string = nueva foto */
  photo: photoField.optional(),
});

export const pendingInput = z.object({
  projectId: projectRef,
  categoryId: categoryRef,
  name: requiredText(120, 'El nombre del producto'),
  description: optionalText(2000),
  quantity: quantityField,
  estimatedUnitPrice: moneyField,
  priority: z.enum(PRIORITIES, { error: 'Elegí una prioridad' }),
  status: z.enum(PENDING_STATUSES, { error: 'Elegí un estado' }).default('pendiente'),
  supplierId: nullableId,
  url: urlField,
  notes: optionalText(5000),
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

/** Acción: marcar un pendiente como comprado. */
export const purchaseInput = z.object({
  unitPrice: moneyField,
  quantity: quantityField,
  date: dateField,
  supplierId: nullableId,
  condition: z.enum(CONDITIONS).default('nuevo'),
  location: optionalText(120),
  brand: optionalText(80),
  model: optionalText(80),
  notes: optionalText(5000),
  keepRemaining: z.boolean().default(true),
});

/** Acción: registrar un cambio de precio en un pendiente. */
export const priceInput = z.object({
  price: moneyField,
  date: dateField,
  note: optionalText(200),
  updateEstimate: z.boolean().default(true),
});

export type ProjectInput = z.input<typeof projectInput>;
export type CategoryInput = z.input<typeof categoryInput>;
export type SupplierInput = z.input<typeof supplierInput>;
export type ItemInput = z.input<typeof itemInput>;
export type PendingInput = z.input<typeof pendingInput>;
export type ExpenseInput = z.input<typeof expenseInput>;
export type NoteInput = z.input<typeof noteInput>;
export type PurchaseInput = z.input<typeof purchaseInput>;
export type PriceInput = z.input<typeof priceInput>;

/* ------------------------------------------------------------------ */
/* Entidades persistidas                                               */
/* ------------------------------------------------------------------ */

const timestamps = {
  createdAt: z.string(),
  updatedAt: z.string(),
};

export const projectEntity = projectInput.extend({ id: idField, ...timestamps });
export const categoryEntity = categoryInput.extend({
  id: idField,
  isDefault: z.boolean().default(false),
  sortOrder: z.number().int().default(100),
  ...timestamps,
});
export const supplierEntity = supplierInput.extend({ id: idField, ...timestamps });
export const itemEntity = itemInput.extend({
  id: idField,
  photo: photoField.default(null),
  ...timestamps,
});
export const pendingEntity = pendingInput.extend({
  id: idField,
  actualUnitPrice: z.number().nullable().default(null),
  purchasedAt: z.string().nullable().default(null),
  inventoryItemId: z.string().nullable().default(null),
  ...timestamps,
});
export const expenseEntity = expenseInput.extend({ id: idField, ...timestamps });
export const priceEntryEntity = z.object({
  id: idField,
  pendingId: idField,
  price: moneyField,
  date: dateField,
  note: optionalText(200),
  createdAt: z.string(),
});
export const noteEntity = noteInput.extend({ id: idField, ...timestamps });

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

export interface InventoryItem {
  id: string;
  projectId: string;
  categoryId: string;
  name: string;
  brand: string;
  model: string;
  quantity: number;
  unitPrice: number;
  acquiredAt: string | null;
  condition: Condition;
  location: string;
  notes: string;
  supplierId: string | null;
  countsAsPurchase: boolean;
  pendingId: string | null;
  /** En el estado general la foto no viaja: sólo si existe. */
  hasPhoto: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PendingItem {
  id: string;
  projectId: string;
  categoryId: string;
  name: string;
  description: string;
  quantity: number;
  estimatedUnitPrice: number;
  priority: Priority;
  status: PendingStatus;
  supplierId: string | null;
  url: string;
  notes: string;
  actualUnitPrice: number | null;
  purchasedAt: string | null;
  inventoryItemId: string | null;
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
  pendingId: string;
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

export interface Dataset {
  projects: Project[];
  categories: Category[];
  suppliers: Supplier[];
  items: InventoryItem[];
  pending: PendingItem[];
  expenses: Expense[];
  priceHistory: PriceEntry[];
  notes: Note[];
}

/** Formato del archivo de copia de seguridad. */
export const BACKUP_APP_ID = 'indoor-manager';
export const BACKUP_VERSION = 1;

export const backupSchema = z.object({
  app: z.literal(BACKUP_APP_ID, { error: 'El archivo no es una copia de Indoor Manager' }),
  version: z.number().int().min(1).max(BACKUP_VERSION, 'Versión de copia no soportada'),
  exportedAt: z.string(),
  data: z.object({
    projects: z.array(projectEntity),
    categories: z.array(categoryEntity),
    suppliers: z.array(supplierEntity),
    items: z.array(itemEntity),
    pending: z.array(pendingEntity),
    expenses: z.array(expenseEntity),
    priceHistory: z.array(priceEntryEntity),
    notes: z.array(noteEntity),
  }),
});
export type BackupFile = z.infer<typeof backupSchema>;
