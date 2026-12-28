import type { Request } from 'express';

/** Lee un parámetro de ruta como texto (Express 5 tipa los params como string | string[]). */
export function param(req: Request, nombre: string): string {
  const valor = (req.params as Record<string, unknown>)[nombre];
  if (Array.isArray(valor)) return String(valor[0] ?? '');
  return valor === undefined || valor === null ? '' : String(valor);
}
