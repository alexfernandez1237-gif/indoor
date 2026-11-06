import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError } from '../lib/api.ts';
import type { Category, Dataset, Project, Supplier } from '../../shared/schemas.ts';
import type { ProjectScope } from '../../shared/calc.ts';

interface DataContextValue {
  data: Dataset;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  scope: ProjectScope;
  setScope: (scope: ProjectScope) => void;
  /** Proyecto activo (null si se ven todos). */
  activeProject: Project | null;
  /** Proyecto a usar por defecto al crear algo nuevo. */
  defaultProjectId: string;
  categoryById: Map<string, Category>;
  supplierById: Map<string, Supplier>;
  projectById: Map<string, Project>;
  /** Busca un proveedor por nombre y lo crea si no existe. Devuelve su id (o null si el nombre está vacío). */
  ensureSupplier: (name: string) => Promise<string | null>;
}

const EMPTY: Dataset = {
  projects: [],
  categories: [],
  suppliers: [],
  equipment: [],
  upgrades: [],
  expenses: [],
  priceHistory: [],
  notes: [],
  batches: [],
};

const DataContext = createContext<DataContextValue | null>(null);
const SCOPE_KEY = 'im-scope';

function readScope(): ProjectScope {
  try {
    return localStorage.getItem(SCOPE_KEY) || 'all';
  } catch {
    return 'all';
  }
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Dataset>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scope, setScopeState] = useState<ProjectScope>(readScope);

  const refresh = useCallback(async () => {
    try {
      const next = await api.state();
      setData(next);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudieron cargar los datos');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setScope = useCallback((next: ProjectScope) => {
    setScopeState(next);
    try {
      localStorage.setItem(SCOPE_KEY, next);
    } catch {
      /* almacenamiento no disponible */
    }
  }, []);

  // Si el proyecto activo deja de existir, volver a "Todos".
  useEffect(() => {
    if (!loading && scope !== 'all' && !data.projects.some((p) => p.id === scope)) setScope('all');
  }, [data.projects, loading, scope, setScope]);

  const categoryById = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
  const supplierById = useMemo(() => new Map(data.suppliers.map((s) => [s.id, s])), [data.suppliers]);
  const projectById = useMemo(() => new Map(data.projects.map((p) => [p.id, p])), [data.projects]);
  const activeProject = scope === 'all' ? null : (projectById.get(scope) ?? null);
  const defaultProjectId = activeProject?.id ?? data.projects[0]?.id ?? '';

  const ensureSupplier = useCallback(
    async (name: string) => {
      const clean = name.trim();
      if (!clean) return null;
      const found = data.suppliers.find((s) => s.name.trim().toLowerCase() === clean.toLowerCase());
      if (found) return found.id;
      const created = await api.create('suppliers', { name: clean });
      return created.id;
    },
    [data.suppliers],
  );

  const value = useMemo<DataContextValue>(
    () => ({
      data,
      loading,
      error,
      refresh,
      scope,
      setScope,
      activeProject,
      defaultProjectId,
      categoryById,
      supplierById,
      projectById,
      ensureSupplier,
    }),
    [data, loading, error, refresh, scope, setScope, activeProject, defaultProjectId, categoryById, supplierById, projectById, ensureSupplier],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData debe usarse dentro de DataProvider');
  return ctx;
}
