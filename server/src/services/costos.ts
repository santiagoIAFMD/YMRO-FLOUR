import type { Consultable } from '../db/tipos';
import { aNumero, notFound, redondear } from '../lib/errores';

export interface ConfigCuenta {
  cuenta_id: string;
  margen_minimo_porcentaje: number;
  limite_campanas_dia: number;
  whatsapp_pedidos: string | null;
  pedidos_remotos_activo: boolean;
  porcentaje_cargo_variable: number;
  tope_cargo_variable_cop: number;
  mantenimiento_cop: number;
}

export type EstadoMargen = 'sin_receta' | 'perdida' | 'bajo' | 'ok';

export interface ProductoConCosto {
  id: string;
  nombre: string;
  categoria: string;
  precio_venta: number;
  rendimiento: number;
  costo_gas_estimado: number;
  activo: boolean;
  creado_en: string | null;
  actualizado_en: string | null;
  costo_receta: number;
  num_insumos: number;
  costo_unitario: number;
  margen_pesos: number;
  margen_porcentaje: number;
  estado_margen: EstadoMargen;
}

export const UNIDADES_BASE = ['g', 'ml', 'unidad'] as const;
export type UnidadBase = (typeof UNIDADES_BASE)[number];

export async function obtenerConfig(q: Consultable, cuentaId: string): Promise<ConfigCuenta> {
  await q.query('INSERT INTO configuracion_cuenta (cuenta_id) VALUES ($1) ON CONFLICT (cuenta_id) DO NOTHING', [cuentaId]);
  const [fila] = await q.query(
    `SELECT cuenta_id, margen_minimo_porcentaje, limite_campanas_dia, whatsapp_pedidos, pedidos_remotos_activo,
            porcentaje_cargo_variable, tope_cargo_variable_cop, mantenimiento_cop
     FROM configuracion_cuenta WHERE cuenta_id = $1`,
    [cuentaId],
  );
  if (!fila) throw notFound('No encontramos la configuración de la panadería.');
  return {
    cuenta_id: fila.cuenta_id,
    margen_minimo_porcentaje: aNumero(fila.margen_minimo_porcentaje),
    limite_campanas_dia: aNumero(fila.limite_campanas_dia),
    whatsapp_pedidos: fila.whatsapp_pedidos ?? null,
    pedidos_remotos_activo: Boolean(fila.pedidos_remotos_activo),
    porcentaje_cargo_variable: aNumero(fila.porcentaje_cargo_variable),
    tope_cargo_variable_cop: aNumero(fila.tope_cargo_variable_cop),
    mantenimiento_cop: aNumero(fila.mantenimiento_cop),
  };
}

function calcularEstado(numInsumos: number, margenPesos: number, margenPct: number, margenMinimo: number): EstadoMargen {
  if (numInsumos === 0) return 'sin_receta';
  if (margenPesos < 0) return 'perdida';
  if (margenPct < margenMinimo) return 'bajo';
  return 'ok';
}

export function construirProducto(fila: Record<string, any>, margenMinimo: number): ProductoConCosto {
  const rendimiento = Math.max(1, aNumero(fila.rendimiento));
  const costoReceta = aNumero(fila.costo_receta);
  const gas = aNumero(fila.costo_gas_estimado);
  const precio = aNumero(fila.precio_venta);
  const numInsumos = aNumero(fila.num_insumos);
  const costoUnitario = (costoReceta + gas) / rendimiento;
  const margenPesos = precio - costoUnitario;
  const margenPct = precio > 0 ? (margenPesos / precio) * 100 : 0;
  return {
    id: fila.id,
    nombre: fila.nombre,
    categoria: fila.categoria,
    precio_venta: redondear(precio, 2),
    rendimiento,
    costo_gas_estimado: redondear(gas, 2),
    activo: Boolean(fila.activo),
    creado_en: fila.creado_en instanceof Date ? fila.creado_en.toISOString() : fila.creado_en,
    actualizado_en: fila.actualizado_en instanceof Date ? fila.actualizado_en.toISOString() : fila.actualizado_en,
    costo_receta: redondear(costoReceta, 4),
    num_insumos: numInsumos,
    costo_unitario: redondear(costoUnitario, 2),
    margen_pesos: redondear(margenPesos, 2),
    margen_porcentaje: redondear(margenPct, 1),
    estado_margen: calcularEstado(numInsumos, margenPesos, margenPct, margenMinimo),
  };
}

const SELECT_PRODUCTOS = `
  SELECT p.id, p.nombre, p.categoria, p.precio_venta, p.rendimiento, p.costo_gas_estimado, p.activo,
         p.creado_en, p.actualizado_en,
         COALESCE(SUM(ri.cantidad * i.precio_base), 0) AS costo_receta,
         COUNT(ri.id)::int AS num_insumos
  FROM productos p
  LEFT JOIN receta_items ri ON ri.cuenta_id = p.cuenta_id AND ri.producto_id = p.id
  LEFT JOIN insumos i ON i.cuenta_id = p.cuenta_id AND i.id = ri.insumo_id
  WHERE p.cuenta_id = $1
`;

export async function listarProductos(
  q: Consultable,
  cuentaId: string,
  opciones: { soloActivos?: boolean; margenMinimo?: number } = {},
): Promise<ProductoConCosto[]> {
  const margenMinimo = opciones.margenMinimo ?? 30;
  const filas = await q.query(
    `${SELECT_PRODUCTOS}
     ${opciones.soloActivos ? 'AND p.activo = true' : ''}
     GROUP BY p.id
     ORDER BY p.activo DESC, p.nombre ASC`,
    [cuentaId],
  );
  return filas.map((f) => construirProducto(f, margenMinimo));
}

export async function obtenerProducto(
  q: Consultable,
  cuentaId: string,
  productoId: string,
  margenMinimo = 30,
): Promise<ProductoConCosto & { receta: Array<{ id: string; insumo_id: string; insumo_nombre: string; unidad_base: string; precio_base: number; cantidad: number; costo: number }> }> {
  const [fila] = await q.query(
    `${SELECT_PRODUCTOS} AND p.id = $2 GROUP BY p.id`,
    [cuentaId, productoId],
  );
  if (!fila) throw notFound('No encontramos ese producto en tu panadería.');
  const producto = construirProducto(fila, margenMinimo);
  const receta = await q.query(
    `SELECT ri.id, ri.insumo_id, ri.cantidad, i.nombre AS insumo_nombre, i.unidad_base, i.precio_base
     FROM receta_items ri
     JOIN insumos i ON i.cuenta_id = ri.cuenta_id AND i.id = ri.insumo_id
     WHERE ri.cuenta_id = $1 AND ri.producto_id = $2
     ORDER BY i.nombre ASC`,
    [cuentaId, productoId],
  );
  return {
    ...producto,
    receta: receta.map((r) => ({
      id: r.id,
      insumo_id: r.insumo_id,
      insumo_nombre: r.insumo_nombre,
      unidad_base: r.unidad_base,
      precio_base: aNumero(r.precio_base),
      cantidad: aNumero(r.cantidad),
      costo: redondear(aNumero(r.cantidad) * aNumero(r.precio_base), 4),
    })),
  };
}

/** Mapa producto_id → costo unitario actual (receta + gas) / rendimiento. */
export async function mapaCostos(q: Consultable, cuentaId: string): Promise<Map<string, ProductoConCosto>> {
  const productos = await listarProductos(q, cuentaId);
  return new Map(productos.map((p) => [p.id, p]));
}

export async function costoUnitarioProducto(q: Consultable, cuentaId: string, productoId: string): Promise<number> {
  const [fila] = await q.query(
    `${SELECT_PRODUCTOS} AND p.id = $2 GROUP BY p.id`,
    [cuentaId, productoId],
  );
  if (!fila) throw notFound('No encontramos ese producto en tu panadería.');
  return construirProducto(fila, 30).costo_unitario;
}
