import { useState } from 'react';
import { useData } from '../../store/DataProvider.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useConfirm } from '../ui/Confirm.tsx';
import { PaidPriceDialog } from '../forms/EquipmentForm.tsx';
import { api } from '../../lib/api.ts';
import { handleSubmitError } from '../../lib/validation.ts';
import type { Equipment } from '../../../shared/schemas.ts';

/** Acciones comunes sobre el equipamiento (marcar, duplicar, eliminar) con sus avisos. */
export function useEquipmentActions(onHighlight?: (id: string) => void) {
  const { data, refresh } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const [paidFor, setPaidFor] = useState<Equipment | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const toggleOwned = async (e: Equipment) => {
    if (busy) return;
    setBusy(e.id);
    try {
      await api.update('equipment', e.id, { owned: !e.owned });
      await refresh();
      if (!e.owned) {
        toast.success(`¡${e.name} conseguido!`, {
          label: e.price > 0 ? 'Ajustar precio' : 'Cargar precio',
          onClick: () => setPaidFor({ ...e, owned: true }),
        });
      } else {
        toast.info(`${e.name} volvió a "me falta"`, {
          label: 'Deshacer',
          onClick: () => void api.update('equipment', e.id, { owned: true, acquiredAt: e.acquiredAt }).then(refresh),
        });
      }
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    } finally {
      setBusy(null);
    }
  };

  const duplicate = async (e: Equipment) => {
    try {
      const copy = await api.duplicateEquipment(e.id);
      await refresh();
      onHighlight?.(copy.id);
      toast.success('Equipo duplicado');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  const remove = async (e: Equipment) => {
    const upgrades = data.upgrades.filter((u) => u.equipmentId === e.id && !u.done).length;
    const ok = await confirm({
      title: 'Eliminar equipo',
      message: (
        <>
          ¿Eliminar <strong className="text-fg">{e.name}</strong>?
          {upgrades > 0 && ` También se eliminarán sus ${upgrades} metas de upgrade.`}
          {e.owned && e.countsAsPurchase && e.price > 0 && ' Dejará de sumar a lo invertido.'}
        </>
      ),
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.remove('equipment', e.id);
      await refresh();
      toast.success('Equipo eliminado');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  const latest = paidFor ? (data.equipment.find((x) => x.id === paidFor.id) ?? paidFor) : null;

  return {
    toggleOwned,
    duplicate,
    remove,
    busy,
    openPaid: setPaidFor,
    dialogs: <PaidPriceDialog equipment={latest} onClose={() => setPaidFor(null)} />,
  };
}
