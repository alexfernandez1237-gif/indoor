import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * Lee el parámetro ?open=<id> (usado por el buscador global) y lo consume una vez.
 * Devuelve el id a abrir y una función para limpiarlo.
 */
export function useOpenParam(onOpen: (id: string) => void, ready: boolean) {
  const [params, setParams] = useSearchParams();
  const id = params.get('open');
  useEffect(() => {
    if (!id || !ready) return;
    onOpen(id);
    const next = new URLSearchParams(params);
    next.delete('open');
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, ready]);
}

/** Marca temporalmente un id para resaltarlo en una tabla. */
export function useHighlight(): [string | null, (id: string) => void] {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    const el = document.querySelector(`[data-row-id="${CSS.escape(id)}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      const visible = r.top >= 56 && r.bottom <= window.innerHeight;
      if (!visible) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    const t = setTimeout(() => setId(null), 1800);
    return () => clearTimeout(t);
  }, [id]);
  return [id, setId];
}

export function useLocalState<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      return (localStorage.getItem(key) as T) || initial;
    } catch {
      return initial;
    }
  });
  const set = (v: T) => {
    setValue(v);
    try {
      localStorage.setItem(key, v);
    } catch {
      /* sin almacenamiento */
    }
  };
  return [value, set];
}

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const fn = () => setMatches(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [query]);
  return matches;
}
