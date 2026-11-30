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
import { LocalApiError, createLocalApi, indexedDbStorage } from './localApi.ts';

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

/** true en la versión publicada en la web: los datos viven en el navegador. */
export const IS_LOCAL = import.meta.env.VITE_STORAGE === 'local';

const localApi = IS_LOCAL ? createLocalApi(indexedDbStorage()) : null;
// Pide al navegador que no borre los datos para liberar espacio.
if (IS_LOCAL && typeof navigator !== 'undefined') void navigator.storage?.persist?.().catch(() => false);

/** Envuelve la API local para que sus errores lleguen como ApiError. */
function local<A extends unknown[], T>(fn: (...args: A) => Promise<T>) {
  return async (...args: A): Promise<T> => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof LocalApiError) throw new ApiError(err.status, err.message, err.fieldErrors);
      if (err instanceof Error && /quota|espacio/i.test(err.message)) {
        throw new ApiError(507, 'No hay espacio suficiente en el navegador. Probá quitar algunas fotos.');
      }
      throw err;
    }
  };
}

function downloadJson(filename: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const remoteApi = {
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
  downloadBackup: async () => {
    window.location.assign('/api/backup');
  },
  downloadSnapshot: async (name: string) => {
    window.open(`/api/backups/${encodeURIComponent(name)}`, '_blank');
  },
};

const stamp = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const api: typeof remoteApi = localApi
  ? {
      state: local(localApi.state),
      create: local((resource, data) => localApi.create(resource, data)),
      update: local((resource, id, data) => localApi.update(resource, id, data)),
      remove: local(localApi.remove),
      duplicateEquipment: local(localApi.duplicateEquipment),
      addPrice: local(localApi.addPrice),
      completeUpgrade: local(localApi.completeUpgrade),
      undoUpgrade: local(localApi.undoUpgrade),
      restore: local(localApi.restore),
      reset: local(localApi.reset),
      listBackups: local(localApi.listBackups),
      createBackup: local(localApi.createBackup),
      restoreBackup: local(localApi.restoreBackup),
      deleteBackup: local(localApi.deleteBackup),
      downloadBackup: local(async () => downloadJson(`indoor-manager-${stamp()}.json`, await localApi.exportBackup())),
      downloadSnapshot: local(async (name: string) => downloadJson(name, await localApi.getBackup(name))),
    }
  : remoteApi;

export const photoUrl = (id: string, version: string) =>
  localApi ? localApi.photo(id) : `/api/equipment/${id}/photo?v=${encodeURIComponent(version)}`;
