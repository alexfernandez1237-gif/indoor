const arsFormatter = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const arsCentsFormatter = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const numberFormatter = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
const compactFormatter = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 });
const pctFormatter = new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 0 });
const pct1Formatter = new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 1 });

/** Formatea pesos argentinos: $ 1.234.567 (con centavos sólo en montos chicos). */
export function ars(value: number | null | undefined): string {
  const n = value ?? 0;
  if (Math.abs(n) >= 100 || Number.isInteger(Math.round(n * 100) / 100)) return arsFormatter.format(Math.round(n));
  return arsCentsFormatter.format(n);
}

/** $ 1,2 M — para ejes de gráficos y espacios reducidos. */
export function arsCompact(value: number): string {
  if (Math.abs(value) < 10_000) return ars(value);
  return `$ ${compactFormatter.format(value)}`;
}

export function num(value: number): string {
  return numberFormatter.format(value);
}

export function pct(value: number, decimals = false): string {
  return (decimals ? pct1Formatter : pctFormatter).format(Number.isFinite(value) ? value : 0);
}

/** Interpreta un importe escrito al estilo argentino: "150.000", "1.500,50", "1500.5". */
export function parseMoney(input: string): number {
  let s = input.trim().replace(/\$|\s|ARS/gi, '');
  if (s === '') return Number.NaN;
  const hasComma = s.includes(',');
  const dots = (s.match(/\./g) ?? []).length;
  if (hasComma) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (dots > 1) {
    s = s.replace(/\./g, '');
  } else if (dots === 1) {
    const decimals = s.split('.')[1] ?? '';
    // "150.000" = miles; "1500.5" o "99.99" = decimales
    if (decimals.length === 3) s = s.replace('.', '');
  }
  if (!/^-?\d*\.?\d+$/.test(s)) return Number.NaN;
  return Number(s);
}

/** Formato de edición de importes: 150.000 o 1.500,5 */
export function formatMoneyInput(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '';
  return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2, useGrouping: true }).format(value);
}

export function parseIntSafe(input: string): number {
  const s = input.trim();
  if (!/^-?\d+$/.test(s)) return Number.NaN;
  return Number(s);
}

/* ------------------------------------------------------------------ */
/* Fechas (YYYY-MM-DD en hora local)                                   */
/* ------------------------------------------------------------------ */

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseLocalDate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

const dayFmt = new Intl.DateTimeFormat('es-AR', { day: 'numeric' });
const monthShortFmt = new Intl.DateTimeFormat('es-AR', { month: 'short' });
const dateTimeFmt = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const monthFmt = new Intl.DateTimeFormat('es-AR', { month: 'short' });
const monthYearFmt = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' });

/** "6 nov 2026" */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = value.length > 10 ? new Date(value) : parseLocalDate(value);
  if (!d || Number.isNaN(d.getTime())) return '—';
  return `${dayFmt.format(d)} ${monthShortFmt.format(d).replace('.', '')} ${d.getFullYear()}`;
}

export function formatDateTime(value: string): string {
  return dateTimeFmt.format(new Date(value));
}

/** "2026-03" → "mar" */
export function monthShort(key: string): string {
  const d = parseLocalDate(`${key}-01`);
  return d ? monthFmt.format(d).replace('.', '') : key;
}

export function monthLong(key: string): string {
  const d = parseLocalDate(`${key}-01`);
  return d ? monthYearFmt.format(d) : key;
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Normaliza texto para búsquedas sin acentos ni mayúsculas. */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export function matches(query: string, ...fields: (string | null | undefined)[]): boolean {
  const q = normalize(query.trim());
  if (!q) return true;
  const hay = normalize(fields.filter(Boolean).join(' '));
  return q.split(/\s+/).every((w) => hay.includes(w));
}
