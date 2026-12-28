import type { Consultable } from '../db/tipos';
import { aNumero, redondear } from '../lib/errores';
import { finMes, inicioMes, esPeriodo } from '../lib/fechas';
import { mapaCostos, obtenerConfig } from './costos';

export interface ComponentesUtilidad {
  sobrantes: number;
  pedidos: number;
  b2b: number;
  encargos: number;
  margen_corregido: number;
}

export interface UtilidadAtribuible {
  periodo: string;
  desde: string;
  hasta: string;
  componentes: ComponentesUtilidad;
  total: number;
  porcentaje_cargo_variable: number;
  tope_cargo_variable_cop: number;
  cargo_variable: number;
  detalle: {
    campanas: number;
    pedidos_entregados: number;
    entregas_b2b: number;
    encargos_entregados: number;
    cambios_precio_margen: number;
    unidades_margen_corregido: number;
  };
}

/** 20 % de la utilidad atribuible positiva, con tope mensual, redondeado al peso. */
export function calcularCargoVariable(totalUtilidad: number, porcentaje: number, topeCop: number): number {
  if (!Number.isFinite(totalUtilidad) || totalUtilidad <= 0) return 0;
  return Math.round(Math.min(topeCop, (totalUtilidad * porcentaje) / 100));
}

/**
 * Utilidad atribuible del mes: SOLO los cinco rubros definidos.
 * No se estiman ventas ni utilidades no registradas en la app.
 */
export async function calcularUtilidadAtribuible(
  q: Consultable,
  cuentaId: string,
  periodo: string,
  configOpcional?: { porcentaje_cargo_variable: number; tope_cargo_variable_cop: number },
): Promise<UtilidadAtribuible> {
  if (!esPeriodo(periodo)) throw new Error('Periodo inválido');
  const desde = inicioMes(periodo);
  const hasta = finMes(periodo);
  const config = configOpcional ?? (await obtenerConfig(q, cuentaId));

  // 1) Sobrantes: campañas creadas en el mes.
  const campanas = await q.query(
    `SELECT id, producto_id, unidades_vendidas, precio_promocional_unidad
     FROM campanas
     WHERE cuenta_id = $1
       AND (creado_en AT TIME ZONE 'America/Bogota')::date BETWEEN $2 AND $3`,
    [cuentaId, desde, hasta],
  );
  const costos = await mapaCostos(q, cuentaId);
  let sobrantes = 0;
  for (const c of campanas) {
    const unidades = aNumero(c.unidades_vendidas);
    if (unidades <= 0) continue;
    const producto = costos.get(c.producto_id);
    const costo = producto ? producto.costo_unitario : 0;
    sobrantes += unidades * (aNumero(c.precio_promocional_unidad) - costo);
  }

  // 2) Pedidos para recoger entregados en el mes.
  const pedidos = await q.query(
    `SELECT p.id, p.total, COALESCE(SUM(pi.cantidad * pi.costo_unitario), 0) AS costo
     FROM pedidos p
     LEFT JOIN pedido_items pi ON pi.cuenta_id = p.cuenta_id AND pi.pedido_id = p.id
     WHERE p.cuenta_id = $1
       AND p.estado = 'entregado'
       AND p.entregado_en IS NOT NULL
       AND (p.entregado_en AT TIME ZONE 'America/Bogota')::date BETWEEN $2 AND $3
     GROUP BY p.id`,
    [cuentaId, desde, hasta],
  );
  const utilidadPedidos = pedidos.reduce((s, p) => s + aNumero(p.total) - aNumero(p.costo), 0);

  // 3) Ventas B2B creadas en la app con fecha del mes.
  const [filaB2b] = await q.query(
    `SELECT COALESCE(SUM(vi.cantidad * (vi.precio_unitario - vi.costo_unitario)), 0) AS utilidad,
            COUNT(DISTINCT v.id)::int AS entregas
     FROM ventas v
     JOIN venta_items vi ON vi.cuenta_id = v.cuenta_id AND vi.venta_id = v.id
     WHERE v.cuenta_id = $1 AND v.origen = 'b2b' AND v.fecha BETWEEN $2 AND $3`,
    [cuentaId, desde, hasta],
  );
  const utilidadB2b = aNumero(filaB2b?.utilidad);

  // 4) Encargos entregados en el mes.
  const [filaEncargos] = await q.query(
    `SELECT COALESCE(SUM(valor - costo_estimado), 0) AS utilidad, COUNT(*)::int AS cantidad
     FROM encargos
     WHERE cuenta_id = $1
       AND estado = 'entregado'
       AND entregado_en IS NOT NULL
       AND (entregado_en AT TIME ZONE 'America/Bogota')::date BETWEEN $2 AND $3`,
    [cuentaId, desde, hasta],
  );
  const utilidadEncargos = aNumero(filaEncargos?.utilidad);

  // 5) Margen corregido: cambios de precio por corrección de margen hechos en el mes
  //    × unidades del producto vendidas después del cambio, dentro del mismo mes y
  //    antes del siguiente cambio de precio del producto (para no atribuir unidades
  //    cuyo precio ya corresponde a un ajuste posterior).
  const cambios = await q.query(
    `SELECT cp.id, cp.producto_id, cp.margen_anterior, cp.margen_nuevo, cp.creado_en,
            COALESCE((
              SELECT SUM(vi.cantidad)
              FROM venta_items vi
              JOIN ventas v ON v.cuenta_id = vi.cuenta_id AND v.id = vi.venta_id
              WHERE vi.cuenta_id = cp.cuenta_id
                AND vi.producto_id = cp.producto_id
                AND v.fecha BETWEEN $2 AND $3
                AND v.creado_en > cp.creado_en
                AND v.creado_en < COALESCE((
                  SELECT MIN(cp2.creado_en)
                  FROM cambios_precio cp2
                  WHERE cp2.cuenta_id = cp.cuenta_id
                    AND cp2.producto_id = cp.producto_id
                    AND cp2.creado_en > cp.creado_en
                ), 'infinity'::timestamptz)
            ), 0) AS unidades
     FROM cambios_precio cp
     WHERE cp.cuenta_id = $1
       AND cp.motivo = 'correccion_margen'
       AND (cp.creado_en AT TIME ZONE 'America/Bogota')::date BETWEEN $2 AND $3`,
    [cuentaId, desde, hasta],
  );
  let margenCorregido = 0;
  let unidadesMargen = 0;
  for (const c of cambios) {
    const unidades = aNumero(c.unidades);
    if (unidades <= 0) continue;
    margenCorregido += (aNumero(c.margen_nuevo) - aNumero(c.margen_anterior)) * unidades;
    unidadesMargen += unidades;
  }

  const componentes: ComponentesUtilidad = {
    sobrantes: redondear(sobrantes, 2),
    pedidos: redondear(utilidadPedidos, 2),
    b2b: redondear(utilidadB2b, 2),
    encargos: redondear(utilidadEncargos, 2),
    margen_corregido: redondear(margenCorregido, 2),
  };
  const total = redondear(
    componentes.sobrantes + componentes.pedidos + componentes.b2b + componentes.encargos + componentes.margen_corregido,
    2,
  );
  const porcentaje = aNumero(config.porcentaje_cargo_variable);
  const tope = aNumero(config.tope_cargo_variable_cop);
  const cargo = calcularCargoVariable(total, porcentaje, tope);

  return {
    periodo,
    desde,
    hasta,
    componentes,
    total,
    porcentaje_cargo_variable: porcentaje,
    tope_cargo_variable_cop: tope,
    cargo_variable: cargo,
    detalle: {
      campanas: campanas.length,
      pedidos_entregados: pedidos.length,
      entregas_b2b: aNumero(filaB2b?.entregas),
      encargos_entregados: aNumero(filaEncargos?.cantidad),
      cambios_precio_margen: cambios.length,
      unidades_margen_corregido: unidadesMargen,
    },
  };
}
