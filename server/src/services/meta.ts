import type { Consultable } from '../db/tipos';
import { aNumero, redondear } from '../lib/errores';
import { lunesDe, sumarDias } from '../lib/fechas';
import { totalesSemana } from './caja';

export interface MetaSemana {
  semana_inicio: string;
  semana_fin: string;
  meta: { id: string; tipo: 'ventas' | 'utilidad'; monto: number; actualizado_en: string | null } | null;
  actuales: { ventas_total: number; gastos_total: number; disponible: number };
  actual: number;
  progreso_porcentaje: number;
  restante: number;
  cumplida: boolean;
}

export async function obtenerMetaSemana(q: Consultable, cuentaId: string, fechaReferencia: string): Promise<MetaSemana> {
  const semanaInicio = lunesDe(fechaReferencia);
  const semanaFin = sumarDias(semanaInicio, 6);
  const totales = await totalesSemana(q, cuentaId, semanaInicio);
  const [fila] = await q.query('SELECT * FROM metas_semanales WHERE cuenta_id = $1 AND semana_inicio = $2', [
    cuentaId,
    semanaInicio,
  ]);
  const actuales = {
    ventas_total: totales.ventas_total,
    gastos_total: totales.gastos_total,
    disponible: totales.disponible,
  };
  if (!fila) {
    return {
      semana_inicio: semanaInicio,
      semana_fin: semanaFin,
      meta: null,
      actuales,
      actual: 0,
      progreso_porcentaje: 0,
      restante: 0,
      cumplida: false,
    };
  }
  const tipo = fila.tipo as 'ventas' | 'utilidad';
  const monto = redondear(aNumero(fila.monto), 2);
  const actual = tipo === 'ventas' ? totales.ventas_total : totales.disponible;
  const progreso = monto > 0 ? Math.max(0, (actual / monto) * 100) : 0;
  return {
    semana_inicio: semanaInicio,
    semana_fin: semanaFin,
    meta: {
      id: fila.id,
      tipo,
      monto,
      actualizado_en: fila.actualizado_en instanceof Date ? fila.actualizado_en.toISOString() : fila.actualizado_en,
    },
    actuales,
    actual: redondear(actual, 2),
    progreso_porcentaje: redondear(progreso, 1),
    restante: redondear(Math.max(0, monto - actual), 2),
    cumplida: actual >= monto,
  };
}
