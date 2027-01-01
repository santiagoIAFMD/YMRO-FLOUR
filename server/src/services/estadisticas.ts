import type { Consultable } from '../db/tipos';
import { textoFecha } from '../db/tipos';
import { aNumero, redondear } from '../lib/errores';
import { fechasDeSemana, finMes, inicioMes, lunesDe, periodoDe, sumarDias } from '../lib/fechas';
import { CATEGORIAS_GASTO, MEDIOS_PAGO } from './caja';

export const VISTAS_ESTADISTICAS = ['dia', 'semana', 'mes'] as const;
export type VistaEstadisticas = (typeof VISTAS_ESTADISTICAS)[number];

/** Rango de fechas (incluido) para una vista: día específico, semana lunes–domingo o mes calendario. */
export function rangoEstadisticas(vista: VistaEstadisticas, fecha: string): { desde: string; hasta: string } {
  if (vista === 'dia') return { desde: fecha, hasta: fecha };
  if (vista === 'semana') {
    const desde = lunesDe(fecha);
    return { desde, hasta: sumarDias(desde, 6) };
  }
  const periodo = periodoDe(fecha);
  return { desde: inicioMes(periodo), hasta: finMes(periodo) };
}

function diasDelRango(desde: string, hasta: string): string[] {
  const dias: string[] = [];
  for (let fecha = desde; fecha <= hasta; fecha = sumarDias(fecha, 1)) dias.push(fecha);
  return dias;
}

/**
 * Estadísticas de caja para el dueño: ingresos, gastos y utilidad (ingresos − gastos)
 * en un día, una semana (lunes–domingo) o un mes calendario, con su desglose.
 */
export async function obtenerEstadisticas(
  q: Consultable,
  cuentaId: string,
  vista: VistaEstadisticas,
  fecha: string,
) {
  const { desde, hasta } = rangoEstadisticas(vista, fecha);

  const ventasFilas = await q.query(
    `SELECT fecha, medio_pago, total FROM ventas WHERE cuenta_id = $1 AND fecha BETWEEN $2 AND $3`,
    [cuentaId, desde, hasta],
  );
  const gastosFilas = await q.query(
    `SELECT fecha, categoria, monto FROM gastos WHERE cuenta_id = $1 AND fecha BETWEEN $2 AND $3`,
    [cuentaId, desde, hasta],
  );

  const ingresos = redondear(ventasFilas.reduce((s, v) => s + aNumero(v.total), 0), 2);
  const gastos = redondear(gastosFilas.reduce((s, g) => s + aNumero(g.monto), 0), 2);
  const utilidad = redondear(ingresos - gastos, 2);

  const fechas = vista === 'dia' ? [fecha] : vista === 'semana' ? fechasDeSemana(desde) : diasDelRango(desde, hasta);
  const ventasPorDia = fechas.map((dia) => ({
    fecha: dia,
    ventas: redondear(
      ventasFilas.filter((v) => textoFecha(v.fecha) === dia).reduce((s, v) => s + aNumero(v.total), 0),
      2,
    ),
    gastos: redondear(
      gastosFilas.filter((g) => textoFecha(g.fecha) === dia).reduce((s, g) => s + aNumero(g.monto), 0),
      2,
    ),
  }));

  const ventasPorMedio = MEDIOS_PAGO.map((medio) => ({ medio, total: 0 }));
  for (const v of ventasFilas) {
    const item = ventasPorMedio.find((m) => m.medio === v.medio_pago);
    if (item) item.total = redondear(item.total + aNumero(v.total), 2);
  }

  const gastosPorCategoria = CATEGORIAS_GASTO.map((categoria) => ({ categoria, total: 0 }));
  for (const g of gastosFilas) {
    const item = gastosPorCategoria.find((c) => c.categoria === g.categoria);
    if (item) item.total = redondear(item.total + aNumero(g.monto), 2);
  }

  return {
    vista,
    fecha,
    desde,
    hasta,
    ingresos,
    gastos,
    utilidad,
    en_rojo: utilidad < 0,
    ventas_registradas: ventasFilas.length,
    gastos_registrados: gastosFilas.length,
    ticket_promedio: ventasFilas.length > 0 ? redondear(ingresos / ventasFilas.length, 2) : 0,
    ventas_por_dia: ventasPorDia,
    ventas_por_medio: ventasPorMedio,
    gastos_por_categoria: gastosPorCategoria,
  };
}
