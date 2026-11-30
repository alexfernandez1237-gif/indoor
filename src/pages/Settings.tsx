import { useCallback, useEffect, useRef, useState } from 'react';
import { Database, Download, FileDown, HardDrive, Moon, RotateCcw, Save, Sun, Trash2, TriangleAlert, Upload } from 'lucide-react';
import { useData } from '../store/DataProvider.tsx';
import { Card, CardHeader } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { PageHeader } from '../components/ui/Layout.tsx';
import { ActionMenu } from '../components/ui/Menu.tsx';
import { useConfirm } from '../components/ui/Confirm.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { api, IS_LOCAL, type SnapshotInfo } from '../lib/api.ts';
import { bytes, formatDateTime } from '../lib/format.ts';
import { cn } from '../lib/cn.ts';
import { useTheme } from '../lib/theme.ts';
import { exportBatches, exportEquipment, exportHistory, exportSuppliers, exportUpgrades } from '../lib/exports.ts';
import { computeStats } from '../../shared/calc.ts';
import { handleSubmitError } from '../lib/validation.ts';
import { buildHistory } from '../../shared/calc.ts';

const REASONS: Record<string, string> = {
  manual: 'Manual',
  auto: 'Automática (diaria)',
  prerestore: 'Antes de restaurar',
  prereset: 'Antes de borrar datos',
};

export function Settings() {
  const { data, refresh } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const [theme, setTheme] = useTheme();
  const [snapshots, setSnapshots] = useState<SnapshotInfo[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadSnapshots = useCallback(async () => {
    try {
      setSnapshots(await api.listBackups());
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  }, [toast]);

  useEffect(() => {
    void loadSnapshots();
  }, [loadSnapshots]);

  const withBusy = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    } finally {
      setBusy(null);
    }
  };

  const restoreFromFile = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      toast.error('El archivo no es un JSON válido');
      return;
    }
    const ok = await confirm({
      title: 'Restaurar copia de seguridad',
      message: (
        <>
          Se reemplazarán <strong className="text-fg">todos los datos actuales</strong> por los de “{file.name}”. Antes se guarda automáticamente una
          copia del estado actual.
        </>
      ),
      confirmLabel: 'Restaurar',
      danger: true,
    });
    if (!ok) return;
    await withBusy('restore', async () => {
      await api.restore(parsed);
      await refresh();
      await loadSnapshots();
      toast.success('Datos restaurados correctamente');
    });
  };

  const restoreSnapshot = async (s: SnapshotInfo) => {
    const ok = await confirm({
      title: 'Restaurar copia',
      message: `Se reemplazarán todos los datos actuales por la copia del ${formatDateTime(s.createdAt)}. Antes se guarda una copia del estado actual.`,
      confirmLabel: 'Restaurar',
      danger: true,
    });
    if (!ok) return;
    await withBusy('restore', async () => {
      await api.restoreBackup(s.name);
      await refresh();
      await loadSnapshots();
      toast.success('Copia restaurada');
    });
  };

  const deleteSnapshot = async (s: SnapshotInfo) => {
    if (!(await confirm({ title: 'Eliminar copia', message: `¿Eliminar la copia ${s.name}?`, confirmLabel: 'Eliminar', danger: true }))) return;
    await withBusy('delete', async () => {
      await api.deleteBackup(s.name);
      await loadSnapshots();
      toast.success('Copia eliminada');
    });
  };

  const resetAll = async () => {
    const ok = await confirm({
      title: 'Borrar todos los datos',
      message: (
        <>
          Se eliminarán todos los proyectos, equipos, upgrades, tandas, gastos, proveedores y notas. Se guarda una copia automática antes, que podés
          restaurar desde esta misma página.
        </>
      ),
      confirmLabel: 'Borrar todo',
      danger: true,
    });
    if (!ok) return;
    await withBusy('reset', async () => {
      await api.reset();
      await refresh();
      await loadSnapshots();
      toast.success('Datos borrados. Se creó una copia de seguridad previa.');
    });
  };

  const counts = [
    ['Proyectos', data.projects.length],
    ['Lo tengo', data.equipment.filter((e) => e.owned && !e.retired).length],
    ['Me falta', data.equipment.filter((e) => !e.owned && !e.retired).length],
    ['Upgrades', data.upgrades.length],
    ['Tandas', data.batches.length],
    ['Gastos', data.expenses.length],
    ['Proveedores', data.suppliers.length],
    ['Notas', data.notes.length],
  ] as const;

  return (
    <div className="animate-fade-in">
      <PageHeader title="Ajustes y copias de seguridad" description="Apariencia, exportaciones, copias de seguridad y restauración." />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Apariencia" />
          <div className="flex gap-2 px-4 pb-5 sm:px-5">
            {(['dark', 'light'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTheme(t)}
                aria-pressed={theme === t}
                className={cn(
                  'flex flex-1 items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors',
                  theme === t ? 'border-accent bg-accent-soft text-fg' : 'border-line text-fg-2 hover:border-line-strong',
                )}
              >
                {t === 'dark' ? <Moon size={15} /> : <Sun size={15} />}
                {t === 'dark' ? 'Oscuro' : 'Claro'}
              </button>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Tus datos"
            icon={Database}
            description={
              IS_LOCAL
                ? 'Guardados en este navegador. Cada dispositivo tiene sus propios datos: usá “Descargar copia” y “Restaurar” para pasarlos de uno a otro.'
                : 'Guardados en una base de datos SQLite en el servidor de la app.'
            }
          />
          <dl className="grid grid-cols-2 gap-3 px-4 pb-5 sm:grid-cols-4 sm:px-5">
            {counts.map(([label, n]) => (
              <div key={label} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                <dt className="text-[11px] text-fg-3">{label}</dt>
                <dd className="tabular text-sm font-medium text-fg">{n}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card>
          <CardHeader title="Copia de seguridad completa" icon={Save} description="Un archivo JSON con todos tus datos, incluidas las fotos." />
          <div className="flex flex-wrap gap-2 px-4 pb-5 sm:px-5">
            <Button variant="primary" icon={Download} onClick={() => void api.downloadBackup().catch((err) => handleSubmitError(err, () => {}, toast.error))}>
              Descargar copia
            </Button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void restoreFromFile(e.target.files?.[0])} aria-label="Archivo de copia" />
            <Button icon={Upload} loading={busy === 'restore'} onClick={() => fileRef.current?.click()}>
              Restaurar desde archivo
            </Button>
          </div>
        </Card>

        <Card>
          <CardHeader title="Exportar a CSV" icon={FileDown} description="Planillas compatibles con Excel y Google Sheets (separador “;”)." />
          <div className="grid grid-cols-2 gap-2 px-4 pb-5 sm:px-5">
            <Button icon={Download} onClick={() => exportEquipment(data.equipment, data)} disabled={!data.equipment.length}>
              Equipamiento
            </Button>
            <Button icon={Download} onClick={() => exportUpgrades(data.upgrades, data)} disabled={!data.upgrades.length}>
              Upgrades
            </Button>
            <Button icon={Download} onClick={() => exportHistory(buildHistory(data.equipment, data.expenses, data.upgrades), data)} disabled={!data.equipment.length && !data.expenses.length}>
              Historial
            </Button>
            <Button icon={Download} onClick={() => exportBatches(data.batches, data, (b) => computeStats(data, b.projectId ?? 'all').invested)} disabled={!data.batches.length}>
              Producción
            </Button>
            <Button icon={Download} onClick={() => exportSuppliers(data.suppliers)} disabled={!data.suppliers.length}>
              Proveedores
            </Button>
          </div>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader
          title="Copias automáticas"
          icon={HardDrive}
          description={IS_LOCAL ? 'La app guarda una copia diaria y otra antes de cada restauración o borrado (se conservan las últimas 10).' : 'El servidor guarda una copia diaria y otra antes de cada restauración o borrado (se conservan las últimas 30).'}
          action={
            <Button
              size="sm"
              icon={Save}
              loading={busy === 'create'}
              onClick={() =>
                void withBusy('create', async () => {
                  await api.createBackup();
                  await loadSnapshots();
                  toast.success('Copia creada');
                })
              }
            >
              Crear copia ahora
            </Button>
          }
        />
        {snapshots.length === 0 ? (
          <p className="border-t border-line px-5 py-8 text-center text-sm text-fg-3">Todavía no hay copias guardadas.</p>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {snapshots.map((s) => (
              <li key={s.name} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                <HardDrive size={15} className="shrink-0 text-fg-3" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-fg">{formatDateTime(s.createdAt)}</div>
                  <div className="truncate text-xs text-fg-3">
                    {REASONS[s.reason] ?? s.reason} · {bytes(s.size)}
                  </div>
                </div>
                <ActionMenu
                  items={[
                    { label: 'Restaurar', icon: RotateCcw, onClick: () => void restoreSnapshot(s) },
                    { label: 'Descargar', icon: Download, onClick: () => void api.downloadSnapshot(s.name).catch((err) => handleSubmitError(err, () => {}, toast.error)) },
                    { label: 'Eliminar', icon: Trash2, onClick: () => void deleteSnapshot(s), danger: true, separatorBefore: true },
                  ]}
                />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="mt-4 border-danger/30">
        <CardHeader title="Zona de peligro" icon={TriangleAlert} description="Borra todos los datos y deja la app como recién instalada." />
        <div className="px-4 pb-5 sm:px-5">
          <Button variant="danger" icon={Trash2} loading={busy === 'reset'} onClick={() => void resetAll()}>
            Borrar todos los datos
          </Button>
        </div>
      </Card>

      <p className="mt-6 text-center text-xs text-fg-3">Indoor Manager · v1.0.0 · Valores en pesos argentinos (ARS)</p>
    </div>
  );
}
