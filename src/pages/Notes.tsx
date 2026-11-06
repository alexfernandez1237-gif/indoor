import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Pencil, Pin, PinOff, Plus, StickyNote, Trash2 } from 'lucide-react';
import { useData } from '../store/DataProvider.tsx';
import { Card } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Tag } from '../components/ui/Badge.tsx';
import { EmptyState, PageHeader, SearchInput, Toolbar } from '../components/ui/Layout.tsx';
import { ActionMenu } from '../components/ui/Menu.tsx';
import { useConfirm } from '../components/ui/Confirm.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { NoteForm } from '../components/forms/SimpleForms.tsx';
import { api } from '../lib/api.ts';
import { formatDateTime, matches } from '../lib/format.ts';
import { cn } from '../lib/cn.ts';
import { useOpenParam } from '../lib/hooks.ts';
import { handleSubmitError } from '../lib/validation.ts';
import type { Note } from '../../shared/schemas.ts';

export function Notes() {
  const { data, scope, projectById, refresh, loading } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Note | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (params.get('new')) {
      setCreating(true);
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  useOpenParam((id) => {
    const n = data.notes.find((x) => x.id === id);
    if (n) setEditing(n);
  }, !loading);

  const notes = useMemo(
    () =>
      data.notes
        .filter((n) => scope === 'all' || n.projectId === null || n.projectId === scope)
        .filter((n) => matches(query, n.title, n.content))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt)),
    [data.notes, scope, query],
  );

  const togglePin = async (n: Note) => {
    try {
      await api.update('notes', n.id, { pinned: !n.pinned });
      await refresh();
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  const remove = async (n: Note) => {
    if (!(await confirm({ title: 'Eliminar nota', message: `¿Eliminar la nota “${n.title}”?`, confirmLabel: 'Eliminar', danger: true }))) return;
    try {
      await api.remove('notes', n.id);
      await refresh();
      toast.success('Nota eliminada');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Notas"
        description="Notas generales: ideas, medidas, comparativas, recordatorios."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
            Nueva nota
          </Button>
        }
      />
      <Toolbar>
        <SearchInput value={query} onChange={setQuery} placeholder="Buscar en notas…" className="col-span-2 sm:w-72" />
      </Toolbar>

      {notes.length === 0 ? (
        <Card>
          <EmptyState
            icon={StickyNote}
            title={data.notes.length === 0 ? 'Sin notas todavía' : 'Sin resultados'}
            description={data.notes.length === 0 ? 'Guardá ideas, medidas del espacio, comparativas de equipos o cualquier dato útil.' : undefined}
            action={
              data.notes.length === 0 ? (
                <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
                  Nueva nota
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="columns-1 gap-4 md:columns-2 xl:columns-3">
          {notes.map((n) => (
            <Card
              key={n.id}
              onClick={() => setEditing(n)}
              className={cn('mb-4 cursor-pointer break-inside-avoid p-4 transition-colors hover:border-line-strong', n.pinned && 'border-accent/40')}
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-fg">
                  {n.pinned && <Pin size={13} className="shrink-0 text-accent" />}
                  <span className="truncate">{n.title}</span>
                </h3>
                <div onClick={(e) => e.stopPropagation()}>
                  <ActionMenu
                    items={[
                      { label: 'Editar', icon: Pencil, onClick: () => setEditing(n) },
                      { label: n.pinned ? 'Desfijar' : 'Fijar', icon: n.pinned ? PinOff : Pin, onClick: () => void togglePin(n) },
                      { label: 'Eliminar', icon: Trash2, onClick: () => void remove(n), danger: true, separatorBefore: true },
                    ]}
                  />
                </div>
              </div>
              {n.content && <p className="mt-2 line-clamp-[10] text-sm leading-relaxed whitespace-pre-wrap text-fg-2">{n.content}</p>}
              <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-fg-3">
                <Tag>{n.projectId ? (projectById.get(n.projectId)?.name ?? 'Proyecto') : 'General'}</Tag>
                <span>{formatDateTime(n.updatedAt)}</span>
              </div>
            </Card>
          ))}
        </div>
      )}

      <NoteForm
        open={creating || editing !== null}
        note={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
      />
    </div>
  );
}
