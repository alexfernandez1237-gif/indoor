import type {
  BatchInput,
  CategoryInput,
  CompleteUpgradeInput,
  Dataset,
  EquipmentInput,
  ExpenseInput,
  NoteInput,
  PriceInput,
  ProjectInput,
  SupplierInput,
  UpgradeInput,
} from '../../shared/schemas.ts';
import { todayISO } from './format.ts';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fieldErrors?: Record<string, string>,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        'X-Client-Date': todayISO(),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'No se pudo conectar con el servidor. ¿Está en ejecución?');
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* respuesta no JSON */
  }
  if (!res.ok) {
    const err = (json ?? {}) as { error?: string; fieldErrors?: Record<string, string> };
    throw new ApiError(res.status, err.error ?? `Error ${res.status}`, err.fieldErrors);
  }
  return json as T;
}

export interface SnapshotInfo {
  name: string;
  size: number;
  createdAt: string;
  reason: string;
}

interface Inputs {
  projects: ProjectInput;
  categories: CategoryInput;
  suppliers: SupplierInput;
  equipment: EquipmentInput;
  upgrades: UpgradeInput;
  expenses: ExpenseInput;
  notes: NoteInput;
  batches: BatchInput;
}
type Resource = keyof Inputs;

export const api = {
  state: () => request<Dataset>('GET', '/api/state'),
  create: <R extends Resource>(resource: R, data: Inputs[R]) => request<{ id: string }>('POST', `/api/${resource}`, data),
  update: <R extends Resource>(resource: R, id: string, data: Partial<Inputs[R]>) =>
    request<{ id: string }>('PUT', `/api/${resource}/${id}`, data),
  remove: (resource: Resource | 'price-history', id: string) => request<void>('DELETE', `/api/${resource}/${id}`),
  duplicateEquipment: (id: string) => request<{ id: string }>('POST', `/api/equipment/${id}/duplicate`),
  addPrice: (id: string, data: PriceInput) => request<void>('POST', `/api/equipment/${id}/prices`, data),
  completeUpgrade: (id: string, data: CompleteUpgradeInput) =>
    request<{ equipment: { id: string } }>('POST', `/api/upgrades/${id}/complete`, data),
  undoUpgrade: (id: string) => request<void>('POST', `/api/upgrades/${id}/undo`),
  restore: (data: unknown) => request<void>('POST', '/api/restore', data),
  reset: () => request<void>('POST', '/api/reset'),
  listBackups: () => request<SnapshotInfo[]>('GET', '/api/backups'),
  createBackup: () => request<SnapshotInfo>('POST', '/api/backups'),
  restoreBackup: (name: string) => request<void>('POST', `/api/backups/${encodeURIComponent(name)}/restore`),
  deleteBackup: (name: string) => request<void>('DELETE', `/api/backups/${encodeURIComponent(name)}`),
};

export const photoUrl = (id: string, version: string) => `/api/equipment/${id}/photo?v=${encodeURIComponent(version)}`;
