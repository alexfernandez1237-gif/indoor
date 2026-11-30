import { lazy, Suspense, type ComponentType } from 'react';
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { IS_LOCAL } from './lib/api.ts';
import { DataProvider } from './store/DataProvider.tsx';
import { ToastProvider } from './components/ui/Toast.tsx';
import { ConfirmProvider } from './components/ui/Confirm.tsx';
import { AppShell } from './components/layout/AppShell.tsx';

/** En la versión web (GitHub Pages) las rutas van después de # porque no hay servidor. */
const Router = IS_LOCAL ? HashRouter : BrowserRouter;

/** Carga diferida de cada página (código dividido por ruta). */
function page<K extends string>(loader: () => Promise<Record<K, ComponentType>>, name: K) {
  const Component = lazy<ComponentType>(() => loader().then((m) => ({ default: m[name] as ComponentType })));
  return (
    <Suspense fallback={null}>
      <Component />
    </Suspense>
  );
}

export function App() {
  return (
    <Router>
      <ToastProvider>
        <ConfirmProvider>
          <DataProvider>
            <Routes>
              <Route element={<AppShell />}>
                <Route index element={page(() => import('./pages/Dashboard.tsx'), 'Dashboard')} />
                <Route path="equipamiento" element={page(() => import('./pages/Equipment.tsx'), 'Equipment')} />
                <Route path="pendientes" element={<Navigate to="/equipamiento?tab=falta" replace />} />
                <Route path="produccion" element={page(() => import('./pages/Production.tsx'), 'Production')} />
                <Route path="produccion/:id" element={page(() => import('./pages/BatchEditor.tsx'), 'BatchEditor')} />
                <Route path="presupuesto" element={page(() => import('./pages/Budget.tsx'), 'Budget')} />
                <Route path="historial" element={page(() => import('./pages/History.tsx'), 'History')} />
                <Route path="proyectos" element={page(() => import('./pages/Projects.tsx'), 'Projects')} />
                <Route path="categorias" element={page(() => import('./pages/Categories.tsx'), 'Categories')} />
                <Route path="proveedores" element={page(() => import('./pages/Suppliers.tsx'), 'Suppliers')} />
                <Route path="notas" element={page(() => import('./pages/Notes.tsx'), 'Notes')} />
                <Route path="ajustes" element={page(() => import('./pages/Settings.tsx'), 'Settings')} />
                <Route path="*" element={page(() => import('./pages/NotFound.tsx'), 'NotFound')} />
              </Route>
            </Routes>
          </DataProvider>
        </ConfirmProvider>
      </ToastProvider>
    </Router>
  );
}
