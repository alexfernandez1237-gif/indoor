import type {
  CategoryInput,
  Dataset,
  ExpenseInput,
  ItemInput,
  NoteInput,
  PendingInput,
  PriceInput,
  ProjectInput,
  PurchaseInput,
  SupplierInput,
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

type Resource = 'projects' | 'categories' | 'suppliers' | 'items' | 'pending' | 'expenses' | 'notes';
type InputFor<R extends Resource> = R extends 'projects'
  ? ProjectInput
  : R extends 'categories'
    ? CategoryInput
    : R extends 'suppliers'
      ? SupplierInput
      : R extends 'items'
        ? ItemInput
        : R extends 'pending'
          ? PendingInput
          : R extends 'expenses'
            ? ExpenseInput
            : NoteInput;

export const api = {
  state: () => request<Dataset>('GET', '/api/state'),
  create: <R extends Resource>(resource: R, data: InputFor<R>) => request<{ id: string }>('POST', `/api/${resource}`, data),
  update: <R extends Resource>(resource: R, id: string, data: Partial<InputFor<R>>) =>
    request<{ id: string }>('PUT', `/api/${resource}/${id}`, data),
  remove: (resource: Resource | 'price-history', id: string) => request<void>('DELETE', `/api/${resource}/${id}`),
  duplicateItem: (id: string) => request<{ id: string }>('POST', `/api/items/${id}/duplicate`),
  purchase: (id: string, data: PurchaseInput) =>
    request<{ item: { id: string }; remainder: { id: string } | null }>('POST', `/api/pending/${id}/purchase`, data),
  revert: (id: string, removeItem: boolean) => request<void>('POST', `/api/pending/${id}/revert`, { removeItem }),
  addPrice: (id: string, data: PriceInput) => request<void>('POST', `/api/pending/${id}/prices`, data),
  restore: (data: unknown) => request<void>('POST', '/api/restore', data),
  reset: () => request<void>('POST', '/api/reset'),
  listBackups: () => request<SnapshotInfo[]>('GET', '/api/backups'),
  createBackup: () => request<SnapshotInfo>('POST', '/api/backups'),
  restoreBackup: (name: string) => request<void>('POST', `/api/backups/${encodeURIComponent(name)}/restore`),
  deleteBackup: (name: string) => request<void>('DELETE', `/api/backups/${encodeURIComponent(name)}`),
};

export const photoUrl = (id: string, version: string) => `/api/items/${id}/photo?v=${encodeURIComponent(version)}`;
