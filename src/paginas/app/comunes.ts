import { TZ_BOGOTA, diferenciaDias, fechaCorta, hoyBogota, sumarDias } from '../../lib/fechas';

/** "Hoy", "Mañana" o "lun, 28 dic" (con año si es de otro año). */
export function fechaCortaConHoy(fecha: string): string {
  const hoy = hoyBogota();
  if (fecha === hoy) return 'Hoy';
  if (fecha === sumarDias(hoy, 1)) return 'Mañana';
  if (fecha === sumarDias(hoy, -1)) return 'Ayer';
  const otroAnio = fecha.slice(0, 4) !== hoy.slice(0, 4);
  return fechaCorta(fecha, otroAnio);
}

/** "Hoy" / "Mañana" / "Ayer" / "Hace 3 días" / "En 2 días" para una fecha ISO. */
export function textoDiaRelativo(fecha: string): string {
  const dias = diferenciaDias(fecha, hoyBogota());
  if (dias === 0) return 'Hoy';
  if (dias === 1) return 'Mañana';
  if (dias === -1) return 'Ayer';
  if (dias > 1) return `En ${dias} días`;
  return `Hace ${Math.abs(dias)} días`;
}

/** Saludo según la hora de Bogotá. */
export function saludoBogota(ahora: Date = new Date()): string {
  const hora = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TZ_BOGOTA,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(ahora),
  );
  if (hora < 12) return 'Buenos días';
  if (hora < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

/** Fecha legible de hoy: "lunes 28 de diciembre". */
export function fechaLargaConHoy(fecha: string = hoyBogota()): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  return new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(d);
}

export function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Primer día del rango para un periodo YYYY-MM. */
export function fechaInicioPeriodo(periodo: string): string {
  return `${periodo}-01`;
}
