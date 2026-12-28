export const TZ_BOGOTA = 'America/Bogota';
export const MSG_FECHA_INVALIDA = 'La fecha no es válida. Usa el formato AAAA-MM-DD.';

/** Fecha de hoy (AAAA-MM-DD) en America/Bogota. */
export function hoyBogota(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ_BOGOTA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Fecha y hora local de Bogotá a partir de un instante. */
export function fechaHoraBogota(now: Date = new Date()): { fecha: string; hora: string } {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ_BOGOTA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? '';
  return { fecha: `${v('year')}-${v('month')}-${v('day')}`, hora: `${v('hour')}:${v('minute')}` };
}

export function esFechaISO(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const d = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valor;
}

function utc(fecha: string): Date {
  return new Date(`${fecha}T00:00:00Z`);
}

function fmt(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function sumarDias(fecha: string, dias: number): string {
  const d = utc(fecha);
  d.setUTCDate(d.getUTCDate() + dias);
  return fmt(d);
}

/** a − b en días calendario. */
export function diferenciaDias(a: string, b: string): number {
  return Math.round((utc(a).getTime() - utc(b).getTime()) / 86400000);
}

/** 1 = lunes … 7 = domingo. */
export function diaSemanaISO(fecha: string): number {
  const d = utc(fecha).getUTCDay();
  return d === 0 ? 7 : d;
}

export function lunesDe(fecha: string): string {
  return sumarDias(fecha, -(diaSemanaISO(fecha) - 1));
}

export function domingoDe(fecha: string): string {
  return sumarDias(lunesDe(fecha), 6);
}

export function rangoSemana(fecha: string): { inicio: string; fin: string } {
  const inicio = lunesDe(fecha);
  return { inicio, fin: sumarDias(inicio, 6) };
}

export function fechasDeSemana(semanaInicio: string): string[] {
  return Array.from({ length: 7 }, (_, i) => sumarDias(semanaInicio, i));
}

export function periodoDe(fecha: string): string {
  return fecha.slice(0, 7);
}

export function esPeriodo(valor: unknown): valor is string {
  return typeof valor === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(valor);
}

export function inicioMes(periodo: string): string {
  return `${periodo}-01`;
}

export function finMes(periodo: string): string {
  const [y, m] = periodo.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 0));
  return fmt(d);
}

export function desplazarPeriodo(periodo: string, delta: number): string {
  const [y, m] = periodo.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Suma meses a una fecha AAAA-MM-DD conservando el día cuando es posible. */
export function sumarMeses(fecha: string, meses: number): string {
  const [y, m, d] = fecha.split('-').map(Number);
  const ultimoDia = new Date(Date.UTC(y, m + meses, 0)).getUTCDate();
  const nuevo = new Date(Date.UTC(y, m - 1 + meses, Math.min(d, ultimoDia)));
  return fmt(nuevo);
}

/** Instante ISO para una fecha y hora de Bogotá (UTC-5 todo el año). */
export function instanteBogota(fecha: string, hora = '12:00'): Date {
  const h = /^\d{2}:\d{2}$/.test(hora) ? hora : '12:00';
  return new Date(`${fecha}T${h}:00-05:00`);
}

export function esHora(valor: unknown): valor is string {
  return typeof valor === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(valor);
}

export function nombreMes(periodo: string): string {
  const [y, m] = periodo.split('-').map(Number);
  return new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, 15)),
  );
}

export function nombreDiaCorto(fecha: string): string {
  const mapa = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  return mapa[utc(fecha).getUTCDay()];
}

/** Periodo (YYYY-MM) de un timestamptz en Bogotá. */
export function periodoDeInstante(valor: Date | string): string {
  return periodoDe(hoyBogota(new Date(valor)));
}

/** Fecha (YYYY-MM-DD) de un timestamptz en Bogotá. */
export function fechaDeInstante(valor: Date | string): string {
  return hoyBogota(new Date(valor));
}
