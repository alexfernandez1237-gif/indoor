import { lazy, Suspense, type ComponentType } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { DataProvider } from './store/DataProvider.tsx';
import { ToastProvider } from './components/ui/Toast.tsx';
import { ConfirmProvider } from './components/ui/Confirm.tsx';
import { AppShell } from './components/layout/AppShell.tsx';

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
    <BrowserRouter>
      <ToastProvider>
        <ConfirmProvider>
          <DataProvider>
            <Routes>
              <Route element={<AppShell />}>
                <Route index element={page(() => import('./pages/Dashboard.tsx'), 'Dashboard')} />
                <Route path="equipamiento" element={page(() => import('./pages/Inventory.tsx'), 'Inventory')} />
                <Route path="pendientes" element={page(() => import('./pages/Pending.tsx'), 'Pending')} />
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
    </BrowserRouter>
  );
}
