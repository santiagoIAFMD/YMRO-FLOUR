export const TZ_BOGOTA = 'America/Bogota';

/** Fecha de hoy (AAAA-MM-DD) en hora de Bogotá. */
export function hoyBogota(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ_BOGOTA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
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

export function fechasDeSemana(semanaInicio: string): string[] {
  return Array.from({ length: 7 }, (_, i) => sumarDias(semanaInicio, i));
}

export function periodoDe(fecha: string): string {
  return fecha.slice(0, 7);
}

export function desplazarPeriodo(periodo: string, delta: number): string {
  const [y, m] = periodo.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function periodoActual(): string {
  return periodoDe(hoyBogota());
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

export function nombreMes(periodo: string): string {
  const [y, m] = periodo.split('-').map(Number);
  return `${MESES[m - 1]} de ${y}`;
}

export function nombreMesCorto(periodo: string): string {
  const [y, m] = periodo.split('-').map(Number);
  return `${MESES_CORTOS[m - 1]} ${y}`;
}

/** "lun, 28 dic" (o "lun, 28 dic 2026" si es otro año). */
export function fechaCorta(fecha: string, conAnio = false): string {
  const d = utc(fecha);
  const base = `${DIAS_CORTOS[d.getUTCDay()]}, ${d.getUTCDate()} ${MESES_CORTOS[d.getUTCMonth()]}`;
  return conAnio ? `${base} ${d.getUTCFullYear()}` : base;
}

/** "lunes 28 de diciembre". */
export function fechaLarga(fecha: string): string {
  const d = utc(fecha);
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
}

export function diaCorto(dia: number): string {
  return DIAS_CORTOS[(dia % 7 + 7) % 7] ?? '';
}

export function diaLargo(dia: number): string {
  return DIAS[(dia % 7 + 7) % 7] ?? '';
}

/** Fecha y hora de un instante ISO en hora de Bogotá. */
export function fechaHoraBogota(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: TZ_BOGOTA,
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
}

export function horaBogota(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: TZ_BOGOTA,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
}

export function esFechaISO(valor: unknown): valor is string {
  return typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor);
}

export function esHora(valor: unknown): valor is string {
  return typeof valor === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(valor);
}

export function textoRelativoDias(dias: number): string {
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'mañana';
  if (dias === -1) return 'ayer';
  if (dias > 1) return `en ${dias} días`;
  return `hace ${Math.abs(dias)} días`;
}
