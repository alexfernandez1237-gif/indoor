import { useEffect, useState, type FormEvent } from 'react';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, Input, MoneyInput, Switch, Textarea, useFormState } from '../ui/Field.tsx';
import { useToast } from '../ui/Toast.tsx';
import { CategoryField, ColorPicker, IconPicker, ProjectField, SupplierField, formGrid } from './common.tsx';
import { useData } from '../../store/DataProvider.tsx';
import { api } from '../../lib/api.ts';
import { formatMoneyInput, parseMoney, todayISO } from '../../lib/format.ts';
import { handleSubmitError, validate } from '../../lib/validation.ts';
import { categoryIcon } from '../../lib/icons.ts';
import {
  categoryInput,
  expenseInput,
  noteInput,
  projectInput,
  supplierInput,
  type Category,
  type Expense,
  type Note,
  type Project,
  type Supplier,
} from '../../../shared/schemas.ts';

function FormFooter({ formId, onClose, saving, label }: { formId: string; onClose: () => void; saving: boolean; label: string }) {
  return (
    <>
      <Button variant="ghost" onClick={onClose}>
        Cancelar
      </Button>
      <Button variant="primary" type="submit" form={formId} loading={saving}>
        {label}
      </Button>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Gasto                                                               */
/* ------------------------------------------------------------------ */

export function ExpenseForm({ open, onClose, expense }: { open: boolean; onClose: () => void; expense?: Expense | null }) {
  const { defaultProjectId, supplierById, refresh, ensureSupplier } = useData();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const initial = () => ({
    projectId: expense?.projectId ?? defaultProjectId,
    description: expense?.description ?? '',
    amount: expense ? formatMoneyInput(expense.amount) : '',
    date: expense?.date ?? todayISO(),
    categoryId: expense?.categoryId ?? '',
    supplier: expense?.supplierId ? (supplierById.get(expense.supplierId)?.name ?? '') : '',
    notes: expense?.notes ?? '',
  });
  const { values, set, setValues, errors, setErrors } = useFormState(initial());
  useEffect(() => {
    if (open) {
      setValues(initial());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, expense?.id]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      projectId: values.projectId,
      description: values.description,
      amount: parseMoney(values.amount),
      date: values.date,
      categoryId: values.categoryId || null,
      supplierId: null,
      notes: values.notes,
    };
    const result = validate(expenseInput, payload);
    if (!result.ok) return setErrors(result.errors);
    setSaving(true);
    try {
      const supplierId = await ensureSupplier(values.supplier);
      const body = { ...payload, supplierId };
      if (expense) await api.update('expenses', expense.id, body);
      else await api.create('expenses', body);
      await refresh();
      toast.success(expense ? 'Gasto actualizado' : 'Gasto registrado');
      onClose();
    } catch (err) {
      handleSubmitError(err, setErrors, toast.error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={expense ? 'Editar gasto' : 'Registrar gasto'}
      description="Envíos, instalación, servicios u otros gastos que no son equipos del inventario."
      footer={<FormFooter formId="expense-form" onClose={onClose} saving={saving} label={expense ? 'Guardar cambios' : 'Registrar gasto'} />}
    >
      <form id="expense-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Descripción" required error={errors.description} htmlFor="e-desc">
          <Input id="e-desc" value={values.description} invalid={!!errors.description} onChange={(e) => set('description', e.target.value)} placeholder="Ej.: Envío de la carpa" />
        </Field>
        <div className={formGrid}>
          <Field label="Importe" required error={errors.amount} htmlFor="e-amount">
            <MoneyInput id="e-amount" value={values.amount} invalid={!!errors.amount} onChange={(v) => set('amount', v)} />
          </Field>
          <Field label="Fecha" required error={errors.date} htmlFor="e-date">
            <Input id="e-date" type="date" value={values.date} invalid={!!errors.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
          <ProjectField value={values.projectId} onChange={(v) => set('projectId', v)} error={errors.projectId} />
          <CategoryField value={values.categoryId} onChange={(v) => set('categoryId', v)} error={errors.categoryId} allowNone required={false} />
        </div>
        <SupplierField value={values.supplier} onChange={(v) => set('supplier', v)} error={errors.supplierId} />
        <Field label="Notas" error={errors.notes} htmlFor="e-notes">
          <Textarea id="e-notes" value={values.notes} onChange={(e) => set('notes', e.target.value)} className="min-h-[64px]" />
        </Field>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Proyecto                                                            */
/* ------------------------------------------------------------------ */

export function ProjectForm({
  open,
  onClose,
  project,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  project?: Project | null;
  onSaved?: (id: string) => void;
}) {
  const { refresh } = useData();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const initial = () => ({
    name: project?.name ?? '',
    description: project?.description ?? '',
    color: project?.color ?? '#3ecf8e',
    budget: project ? formatMoneyInput(project.budget) : '',
  });
  const { values, set, setValues, errors, setErrors } = useFormState(initial());
  useEffect(() => {
    if (open) {
      setValues(initial());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, project?.id]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      name: values.name,
      description: values.description,
      color: values.color,
      budget: values.budget.trim() === '' ? 0 : parseMoney(values.budget),
    };
    const result = validate(projectInput, payload);
    if (!result.ok) return setErrors(result.errors);
    setSaving(true);
    try {
      const saved = project ? await api.update('projects', project.id, payload) : await api.create('projects', payload);
      await refresh();
      toast.success(project ? 'Proyecto actualizado' : 'Proyecto creado');
      onSaved?.(saved.id);
      onClose();
    } catch (err) {
      handleSubmitError(err, setErrors, toast.error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={project ? 'Editar proyecto' : 'Nuevo proyecto'}
      description="Cada proyecto tiene su propio inventario, lista de compras y presupuesto."
      footer={<FormFooter formId="project-form" onClose={onClose} saving={saving} label={project ? 'Guardar cambios' : 'Crear proyecto'} />}
    >
      <form id="project-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Nombre" required error={errors.name} htmlFor="pr-name">
          <Input id="pr-name" value={values.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="Ej.: Sistema de ventilación" />
        </Field>
        <Field label="Descripción" error={errors.description} htmlFor="pr-desc">
          <Textarea id="pr-desc" value={values.description} onChange={(e) => set('description', e.target.value)} className="min-h-[64px]" />
        </Field>
        <Field label="Presupuesto máximo" error={errors.budget} htmlFor="pr-budget" hint="Dejalo vacío si todavía no lo definiste.">
          <MoneyInput id="pr-budget" value={values.budget} invalid={!!errors.budget} onChange={(v) => set('budget', v)} />
        </Field>
        <Field label="Color" error={errors.color}>
          <ColorPicker value={values.color} onChange={(v) => set('color', v)} />
        </Field>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Categoría                                                           */
/* ------------------------------------------------------------------ */

export function CategoryForm({ open, onClose, category }: { open: boolean; onClose: () => void; category?: Category | null }) {
  const { refresh } = useData();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const initial = () => ({ name: category?.name ?? '', color: category?.color ?? '#3ecf8e', icon: category?.icon ?? 'Box' });
  const { values, set, setValues, errors, setErrors } = useFormState(initial());
  useEffect(() => {
    if (open) {
      setValues(initial());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, category?.id]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = validate(categoryInput, values);
    if (!result.ok) return setErrors(result.errors);
    setSaving(true);
    try {
      if (category) await api.update('categories', category.id, values);
      else await api.create('categories', values);
      await refresh();
      toast.success(category ? 'Categoría actualizada' : 'Categoría creada');
      onClose();
    } catch (err) {
      handleSubmitError(err, setErrors, toast.error);
    } finally {
      setSaving(false);
    }
  };

  const Icon = categoryIcon(values.icon);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={category ? 'Editar categoría' : 'Nueva categoría'}
      footer={<FormFooter formId="category-form" onClose={onClose} saving={saving} label={category ? 'Guardar cambios' : 'Crear categoría'} />}
    >
      <form id="category-form" onSubmit={submit} noValidate className="space-y-4">
        <div className="flex items-end gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2">
            <Icon size={17} style={{ color: values.color }} />
          </span>
          <Field label="Nombre" required error={errors.name} htmlFor="c-name" className="flex-1">
            <Input id="c-name" value={values.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="Ej.: Riego automático" />
          </Field>
        </div>
        <Field label="Icono">
          <IconPicker value={values.icon} onChange={(v) => set('icon', v)} color={values.color} />
        </Field>
        <Field label="Color" error={errors.color}>
          <ColorPicker value={values.color} onChange={(v) => set('color', v)} />
        </Field>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Proveedor                                                           */
/* ------------------------------------------------------------------ */

export function SupplierForm({ open, onClose, supplier }: { open: boolean; onClose: () => void; supplier?: Supplier | null }) {
  const { refresh } = useData();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const initial = () => ({
    name: supplier?.name ?? '',
    website: supplier?.website ?? '',
    phone: supplier?.phone ?? '',
    email: supplier?.email ?? '',
    address: supplier?.address ?? '',
    notes: supplier?.notes ?? '',
  });
  const { values, set, setValues, errors, setErrors } = useFormState(initial());
  useEffect(() => {
    if (open) {
      setValues(initial());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, supplier?.id]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = { ...values, website: values.website.trim() };
    const result = validate(supplierInput, payload);
    if (!result.ok) return setErrors(result.errors);
    setSaving(true);
    try {
      if (supplier) await api.update('suppliers', supplier.id, payload);
      else await api.create('suppliers', payload);
      await refresh();
      toast.success(supplier ? 'Proveedor actualizado' : 'Proveedor agregado');
      onClose();
    } catch (err) {
      handleSubmitError(err, setErrors, toast.error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={supplier ? 'Editar proveedor' : 'Nuevo proveedor'}
      footer={<FormFooter formId="supplier-form" onClose={onClose} saving={saving} label={supplier ? 'Guardar cambios' : 'Agregar proveedor'} />}
    >
      <form id="supplier-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Nombre" required error={errors.name} htmlFor="s-name">
          <Input id="s-name" value={values.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="Ej.: Grow shop del barrio" />
        </Field>
        <div className={formGrid}>
          <Field label="Sitio web" error={errors.website} htmlFor="s-web">
            <Input id="s-web" type="url" value={values.website} invalid={!!errors.website} onChange={(e) => set('website', e.target.value)} placeholder="https://…" />
          </Field>
          <Field label="Teléfono / WhatsApp" error={errors.phone} htmlFor="s-phone">
            <Input id="s-phone" type="tel" value={values.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
          <Field label="Email" error={errors.email} htmlFor="s-email">
            <Input id="s-email" type="email" value={values.email} invalid={!!errors.email} onChange={(e) => set('email', e.target.value)} />
          </Field>
          <Field label="Dirección" error={errors.address} htmlFor="s-address">
            <Input id="s-address" value={values.address} onChange={(e) => set('address', e.target.value)} />
          </Field>
        </div>
        <Field label="Notas" error={errors.notes} htmlFor="s-notes">
          <Textarea id="s-notes" value={values.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Horarios, envíos, descuentos…" />
        </Field>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Nota                                                                */
/* ------------------------------------------------------------------ */

export function NoteForm({ open, onClose, note }: { open: boolean; onClose: () => void; note?: Note | null }) {
  const { refresh, activeProject } = useData();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const initial = () => ({
    title: note?.title ?? '',
    content: note?.content ?? '',
    projectId: note ? (note.projectId ?? '') : (activeProject?.id ?? ''),
    pinned: note?.pinned ?? false,
  });
  const { values, set, setValues, errors, setErrors } = useFormState(initial());
  useEffect(() => {
    if (open) {
      setValues(initial());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, note?.id]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = { ...values, projectId: values.projectId || null };
    const result = validate(noteInput, payload);
    if (!result.ok) return setErrors(result.errors);
    setSaving(true);
    try {
      if (note) await api.update('notes', note.id, payload);
      else await api.create('notes', payload);
      await refresh();
      toast.success(note ? 'Nota guardada' : 'Nota creada');
      onClose();
    } catch (err) {
      handleSubmitError(err, setErrors, toast.error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={note ? 'Editar nota' : 'Nueva nota'}
      footer={<FormFooter formId="note-form" onClose={onClose} saving={saving} label={note ? 'Guardar' : 'Crear nota'} />}
    >
      <form id="note-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Título" required error={errors.title} htmlFor="n-title">
          <Input id="n-title" value={values.title} invalid={!!errors.title} onChange={(e) => set('title', e.target.value)} />
        </Field>
        <ProjectField value={values.projectId} onChange={(v) => set('projectId', v)} error={errors.projectId} allowNone />
        <Field label="Contenido" error={errors.content} htmlFor="n-content">
          <Textarea id="n-content" value={values.content} onChange={(e) => set('content', e.target.value)} className="min-h-[220px]" placeholder="Ideas, medidas, recordatorios, comparativas…" />
        </Field>
        <Switch checked={values.pinned} onChange={(v) => set('pinned', v)} label="Fijar nota" description="Las notas fijadas aparecen primero." />
      </form>
    </Modal>
  );
}
