import { textoFecha, type Consultable } from '../db/tipos';
import { aNumero, badRequest, redondear } from '../lib/errores';
import { esPeriodo, periodoDeInstante } from '../lib/fechas';
import { obtenerConfig } from './costos';
import { calcularUtilidadAtribuible } from './utilidad';

/** El mantenimiento se cobra cada 4 meses contados desde el mes de alta (meses 4, 8, 12…). */
export function mantenimientoAplica(creadaEn: Date | string, periodo: string): boolean {
  const alta = periodoDeInstante(creadaEn);
  const [ay, am] = alta.split('-').map(Number);
  const [py, pm] = periodo.split('-').map(Number);
  const diferencia = (py - ay) * 12 + (pm - am);
  return diferencia > 0 && diferencia % 4 === 0;
}

function mapearCobro(fila: Record<string, any>) {
  return {
    id: fila.id,
    cuenta_id: fila.cuenta_id,
    cuenta_nombre: fila.cuenta_nombre ?? null,
    cuenta_estado: fila.cuenta_estado ?? null,
    propietario_email: fila.propietario_email ?? null,
    periodo: fila.periodo,
    infraestructura_cop: redondear(aNumero(fila.infraestructura_cop), 2),
    mantenimiento_aplica: Boolean(fila.mantenimiento_aplica),
    mantenimiento_cop: redondear(aNumero(fila.mantenimiento_cop), 2),
    utilidad_atribuible_cop: redondear(aNumero(fila.utilidad_atribuible_cop), 2),
    porcentaje_variable: aNumero(fila.porcentaje_variable),
    tope_variable_cop: redondear(aNumero(fila.tope_variable_cop), 2),
    cargo_variable_cop: redondear(aNumero(fila.cargo_variable_cop), 2),
    total_cop: redondear(aNumero(fila.total_cop), 2),
    estado_pago: fila.estado_pago as 'pagado' | 'debe',
    fecha_pago: fila.fecha_pago ? textoFecha(fila.fecha_pago) : null,
    notas: fila.notas ?? null,
    actualizado_en: fila.actualizado_en instanceof Date ? fila.actualizado_en.toISOString() : fila.actualizado_en,
  };
}

export async function obtenerCobroPeriodo(q: Consultable, periodo: string) {
  if (!esPeriodo(periodo)) throw badRequest('El periodo debe tener el formato AAAA-MM.');
  const [infra] = await q.query('SELECT * FROM costos_infraestructura WHERE periodo = $1', [periodo]);
  const [{ n }] = await q.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM cuentas WHERE estado = 'activa'`,
  );
  const cuentasActivas = Number(n);
  const filas = await q.query(
    `SELECT cb.*, c.nombre AS cuenta_nombre, c.estado AS cuenta_estado,
            (SELECT u.email FROM usuarios u WHERE u.cuenta_id = c.id AND u.rol = 'dueno' ORDER BY u.creado_en LIMIT 1) AS propietario_email
     FROM cobros_mensuales cb
     JOIN cuentas c ON c.id = cb.cuenta_id
     WHERE cb.periodo = $1
     ORDER BY c.nombre ASC`,
    [periodo],
  );
  const cobros = filas.map(mapearCobro);
  const montoInfra = infra ? redondear(aNumero(infra.monto_cop), 2) : null;
  const reparto = montoInfra !== null && cuentasActivas > 0 ? redondear(montoInfra / cuentasActivas, 2) : 0;
  const totales = {
    facturado: redondear(cobros.reduce((s, c) => s + c.total_cop, 0), 2),
    recaudado: redondear(cobros.filter((c) => c.estado_pago === 'pagado').reduce((s, c) => s + c.total_cop, 0), 2),
    por_cobrar: redondear(cobros.filter((c) => c.estado_pago === 'debe').reduce((s, c) => s + c.total_cop, 0), 2),
    mantenimiento: redondear(cobros.reduce((s, c) => s + c.mantenimiento_cop, 0), 2),
    cargo_variable: redondear(cobros.reduce((s, c) => s + c.cargo_variable_cop, 0), 2),
  };
  return {
    periodo,
    infraestructura: infra
      ? {
          periodo: infra.periodo,
          monto_cop: redondear(aNumero(infra.monto_cop), 2),
          monto_usd: infra.monto_usd === null ? null : aNumero(infra.monto_usd),
          tasa_cambio: infra.tasa_cambio === null ? null : aNumero(infra.tasa_cambio),
          notas: infra.notas ?? null,
          actualizado_en: infra.actualizado_en instanceof Date ? infra.actualizado_en.toISOString() : infra.actualizado_en,
        }
      : null,
    cuentas_activas: cuentasActivas,
    reparto_infraestructura_cop: reparto,
    cobros,
    totales,
    generado: cobros.length > 0,
  };
}

/**
 * Cobro visible para una panadería: si el superadmin ya generó el cobro del periodo,
 * muestra ese registro; si no, muestra una estimación con las mismas reglas.
 */
export async function obtenerMiCobro(q: Consultable, cuentaId: string, periodo: string) {
  if (!esPeriodo(periodo)) throw badRequest('El periodo debe tener el formato AAAA-MM.');
  const [cuenta] = await q.query('SELECT id, creada_en FROM cuentas WHERE id = $1', [cuentaId]);
  if (!cuenta) throw badRequest('No encontramos tu panadería.');
  const config = await obtenerConfig(q, cuentaId);
  const utilidad = await calcularUtilidadAtribuible(q, cuentaId, periodo, config);
  const aplica = mantenimientoAplica(cuenta.creada_en, periodo);
  const mantenimiento = aplica ? config.mantenimiento_cop : 0;
  const [infra] = await q.query('SELECT * FROM costos_infraestructura WHERE periodo = $1', [periodo]);
  const [{ n }] = await q.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM cuentas WHERE estado = 'activa'`);
  const activas = Number(n);
  const reparto = infra && activas > 0 ? aNumero(infra.monto_cop) / activas : 0;
  const totalEstimado = redondear(reparto + mantenimiento + utilidad.cargo_variable, 2);

  const [generado] = await q.query('SELECT * FROM cobros_mensuales WHERE cuenta_id = $1 AND periodo = $2', [cuentaId, periodo]);
  const historial = await q.query(
    `SELECT id, periodo, infraestructura_cop, mantenimiento_aplica, mantenimiento_cop, utilidad_atribuible_cop,
            porcentaje_variable, tope_variable_cop, cargo_variable_cop, total_cop, estado_pago, fecha_pago, notas, actualizado_en
     FROM cobros_mensuales WHERE cuenta_id = $1 ORDER BY periodo DESC LIMIT 12`,
    [cuentaId],
  );
  const fila = generado ?? null;
  let cobro: Record<string, unknown>;
  if (fila) {
    cobro = { ...mapearCobro(fila) };
  } else {
    cobro = {
      id: null,
      cuenta_id: cuentaId,
      periodo,
      infraestructura_cop: redondear(reparto, 2),
      mantenimiento_aplica: aplica,
      mantenimiento_cop: redondear(mantenimiento, 2),
      utilidad_atribuible_cop: redondear(utilidad.total, 2),
      porcentaje_variable: utilidad.porcentaje_cargo_variable,
      tope_variable_cop: utilidad.tope_cargo_variable_cop,
      cargo_variable_cop: utilidad.cargo_variable,
      total_cop: totalEstimado,
      estado_pago: null,
      fecha_pago: null,
      notas: null,
      actualizado_en: null,
    };
  }
  return {
    periodo,
    generado: Boolean(fila),
    cobro,
    estimado: {
      infraestructura_cop: redondear(reparto, 2),
      mantenimiento_cop: redondear(mantenimiento, 2),
      cargo_variable_cop: utilidad.cargo_variable,
      total_cop: totalEstimado,
      cuentas_activas: activas,
      infraestructura_registrada: Boolean(infra),
      infraestructura_notas: infra?.notas ?? null,
    },
    utilidad,
    historial: historial.map((h) => mapearCobro({ ...h, cuenta_id: cuentaId, cuenta_nombre: null, cuenta_estado: null, propietario_email: null })),
  };
}

/**
 * Genera/actualiza los cobros del periodo para las cuentas activas.
 * Conserva el estado manual de pago y las notas. Quita borradores (debe) de cuentas que ya no están activas.
 */
export async function generarCobrosPeriodo(q: Consultable, periodo: string, usuarioId: string | null) {
  if (!esPeriodo(periodo)) throw badRequest('El periodo debe tener el formato AAAA-MM.');
  const [infra] = await q.query('SELECT * FROM costos_infraestructura WHERE periodo = $1', [periodo]);
  if (!infra) throw badRequest('Primero registra el costo real de Amplify del mes para poder repartirlo.');

  const activas = await q.query(
    `SELECT c.id, c.creada_en FROM cuentas c WHERE c.estado = 'activa' ORDER BY c.creada_en ASC`,
  );
  if (activas.length === 0) {
    await q.query(`DELETE FROM cobros_mensuales WHERE periodo = $1 AND estado_pago = 'debe'`, [periodo]);
    return obtenerCobroPeriodo(q, periodo);
  }

  const montoInfra = aNumero(infra.monto_cop);
  const reparto = montoInfra / activas.length;

  for (const cuenta of activas) {
    const config = await obtenerConfig(q, cuenta.id);
    const utilidad = await calcularUtilidadAtribuible(q, cuenta.id, periodo, config);
    const aplica = mantenimientoAplica(cuenta.creada_en, periodo);
    const mantenimiento = aplica ? config.mantenimiento_cop : 0;
    const total = redondear(reparto + mantenimiento + utilidad.cargo_variable, 2);
    await q.query(
      `INSERT INTO cobros_mensuales
         (cuenta_id, periodo, infraestructura_cop, mantenimiento_aplica, mantenimiento_cop,
          utilidad_atribuible_cop, porcentaje_variable, tope_variable_cop, cargo_variable_cop, total_cop,
          actualizado_por, actualizado_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())
       ON CONFLICT (cuenta_id, periodo) DO UPDATE SET
         infraestructura_cop = EXCLUDED.infraestructura_cop,
         mantenimiento_aplica = EXCLUDED.mantenimiento_aplica,
         mantenimiento_cop = EXCLUDED.mantenimiento_cop,
         utilidad_atribuible_cop = EXCLUDED.utilidad_atribuible_cop,
         porcentaje_variable = EXCLUDED.porcentaje_variable,
         tope_variable_cop = EXCLUDED.tope_variable_cop,
         cargo_variable_cop = EXCLUDED.cargo_variable_cop,
         total_cop = EXCLUDED.total_cop,
         actualizado_por = EXCLUDED.actualizado_por,
         actualizado_en = now()`,
      [
        cuenta.id,
        periodo,
        redondear(reparto, 2),
        aplica,
        redondear(mantenimiento, 2),
        redondear(utilidad.total, 2),
        utilidad.porcentaje_cargo_variable,
        utilidad.tope_cargo_variable_cop,
        utilidad.cargo_variable,
        total,
        usuarioId,
      ],
    );
  }

  // Los borradores de cuentas pausadas/eliminadas no se siguen cobrando.
  await q.query(
    `DELETE FROM cobros_mensuales cb
     USING cuentas c
     WHERE cb.cuenta_id = c.id AND cb.periodo = $1 AND c.estado <> 'activa' AND cb.estado_pago = 'debe'`,
    [periodo],
  );

  return obtenerCobroPeriodo(q, periodo);
}
