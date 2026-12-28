export class HttpError extends Error {
  status: number;
  codigo?: string;
  extra?: Record<string, unknown>;

  constructor(status: number, message: string, codigo?: string, extra?: Record<string, unknown>) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.codigo = codigo;
    this.extra = extra;
  }
}

export function badRequest(message: string, extra?: Record<string, unknown>): HttpError {
  return new HttpError(400, message, 'SOLICITUD_INVALIDA', extra);
}

export function unauthorized(message = 'Inicia sesión para continuar.'): HttpError {
  return new HttpError(401, message, 'SIN_SESION');
}

export function forbidden(message = 'No tienes permiso para hacer esto.'): HttpError {
  return new HttpError(403, message, 'SIN_PERMISO');
}

export function notFound(message = 'No encontramos lo que buscabas.'): HttpError {
  return new HttpError(404, message, 'NO_ENCONTRADO');
}

export function conflict(message: string, extra?: Record<string, unknown>): HttpError {
  return new HttpError(409, message, 'CONFLICTO', extra);
}

export function textoRequerido(valor: unknown, campo: string, min = 2, max = 120): string {
  const texto = typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : '';
  if (texto.length < min) throw badRequest(`Falta ${campo} (mínimo ${min} caracteres).`);
  if (texto.length > max) throw badRequest(`${campo} es demasiado largo (máximo ${max} caracteres).`);
  return texto;
}

export function textoOpcional(valor: unknown, max = 300): string | null {
  if (valor === null || valor === undefined) return null;
  const texto = String(valor).trim();
  if (!texto) return null;
  return texto.slice(0, max);
}

export function numeroRequerido(valor: unknown, campo: string, opciones: { min?: number; max?: number; entero?: boolean } = {}): number {
  const n = typeof valor === 'number' ? valor : Number(String(valor ?? '').replace(',', '.'));
  if (!Number.isFinite(n)) throw badRequest(`${campo} debe ser un número válido.`);
  if (opciones.entero && !Number.isInteger(n)) throw badRequest(`${campo} debe ser un número entero.`);
  if (opciones.min !== undefined && n < opciones.min) throw badRequest(`${campo} debe ser mayor o igual a ${opciones.min}.`);
  if (opciones.max !== undefined && n > opciones.max) throw badRequest(`${campo} debe ser menor o igual a ${opciones.max}.`);
  return n;
}

export function booleano(valor: unknown, campo: string): boolean {
  if (typeof valor !== 'boolean') throw badRequest(`${campo} debe ser verdadero o falso.`);
  return valor;
}

export function unoDe<T extends string>(valor: unknown, permitidos: readonly T[], campo: string): T {
  if (typeof valor !== 'string' || !permitidos.includes(valor as T)) {
    throw badRequest(`${campo} no es válido. Opciones: ${permitidos.join(', ')}.`);
  }
  return valor as T;
}

export function redondear(n: number, decimales = 2): number {
  const f = 10 ** decimales;
  return Math.round((n + Number.EPSILON) * f) / f;
}

export function aNumero(valor: unknown): number {
  if (valor === null || valor === undefined) return 0;
  const n = typeof valor === 'number' ? valor : Number(valor);
  return Number.isFinite(n) ? n : 0;
}
