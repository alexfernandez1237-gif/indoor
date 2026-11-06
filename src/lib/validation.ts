import type { ZodType } from 'zod';
import { ApiError } from './api.ts';

export type FieldErrors = Record<string, string>;

/** Valida con zod y devuelve los datos o los errores por campo (primer error de cada campo). */
export function validate<T>(schema: ZodType<T>, payload: unknown): { ok: true; data: T } | { ok: false; errors: FieldErrors } {
  const result = schema.safeParse(payload);
  if (result.success) return { ok: true, data: result.data };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length ? issue.path.join('.') : '_';
    if (!errors[key]) errors[key] = issue.message;
  }
  return { ok: false, errors };
}

/** Convierte un error de la API en errores de campo + mensaje general. */
export function handleSubmitError(
  err: unknown,
  setErrors: (e: FieldErrors) => void,
  toastError: (m: string) => void,
) {
  if (err instanceof ApiError) {
    if (err.fieldErrors && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
    toastError(err.message);
  } else if (err instanceof Error) {
    toastError(err.message);
  } else {
    toastError('Ocurrió un error inesperado');
  }
}
