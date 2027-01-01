import type { Consultable } from '../db/tipos';
import { iso, textoFecha } from '../db/tipos';
import { badRequest, notFound, redondear, aNumero } from '../lib/errores';
import { diferenciaDias, fechasDeSemana, hoyBogota, lunesDe, sumarDias } from '../lib/fechas';
import { mapaCostos } from './costos';

export const MEDIOS_PAGO = ['efectivo', 'nequi', 'daviplata', 'transferencia'] as const;
export type MedioPago = (typeof MEDIOS_PAGO)[number];

export const CATEGORIAS_GASTO = ['insumos', 'servicios', 'arriendo', 'sueldos', 'otros'] as const;
export type CategoriaGasto = (typeof CATEGORIAS_GASTO)[number];

export const ORIGENES_VENTA = ['caja', 'pedido', 'b2b', 'encargo', 'encargo_abono', 'fiado_pago'] as const;
export type OrigenVenta = (typeof ORIGENES_VENTA)[number];

export interface ItemVentaEntrada {
  producto_id: string;
  cantidad: number;
}

export interface VentaCreada {
  id: string;
  fecha: string;
  medio_pago: MedioPago;
  total: number;
  origen: OrigenVenta;
  referencia_id: string | null;
  descripcion: string;
  nota: string | null;
  creado_en: string | null;
  items: Array<{
    id: string;
    producto_id: string;
    nombre_producto: string;
    cantidad: number;
    precio_unitario: number;
    costo_unitario: number;
  }>;
}

export function mapearVenta(fila: Record<string, any>): VentaCreada {
  return {
    id: fila.id,
    fecha: textoFecha(fila.fecha),
    medio_pago: fila.medio_pago,
    total: redondear(aNumero(fila.total), 2),
    origen: fila.origen,
    referencia_id: fila.referencia_id ?? null,
    descripcion: fila.descripcion,
    nota: fila.nota ?? null,
    creado_en: iso(fila.creado_en),
    items: [],
  };
}

export interface CrearVentaEntrada {
  cuentaId: string;
  usuarioId: string | null;
  fecha: string;
  medioPago: MedioPago;
  origen: OrigenVenta;
  referenciaId?: string | null;
  descripcion?: string | null;
  nota?: string | null;
  items?: ItemVentaEntrada[];
  monto?: number;
  creadoEn?: Date;
}

/**
 * Registra una venta y sus ítems con precio y costo vigentes.
 * Si recibe ítems, calcula el total en el servidor; si no, exige un monto.
 */
export async function crearVenta(q: Consultable, entrada: CrearVentaEntrada): Promise<VentaCreada> {
  const items = (entrada.items ?? []).filter((i) => i && i.producto_id && Number(i.cantidad) > 0);
  let total = 0;
  let descripcion = (entrada.descripcion ?? '').trim();
  const lineas: Array<{
    producto_id: string;
    nombre_producto: string;
    cantidad: number;
    precio_unitario: number;
    costo_unitario: number;
  }> = [];

  if (items.length > 0) {
    const costos = await mapaCostos(q, entrada.cuentaId);
    for (const item of items) {
      const producto = costos.get(item.producto_id);
      if (!producto || !producto.activo) {
        throw badRequest('Uno de los productos ya no está disponible para vender.');
      }
      const cantidad = Number(item.cantidad);
      if (!Number.isFinite(cantidad) || cantidad <= 0) throw badRequest('La cantidad de un producto no es válida.');
      lineas.push({
        producto_id: producto.id,
        nombre_producto: producto.nombre,
        cantidad,
        precio_unitario: producto.precio_venta,
        costo_unitario: producto.costo_unitario,
      });
      total += cantidad * producto.precio_venta;
    }
    if (!descripcion) {
      descripcion = lineas
        .map((l) => `${Number.isInteger(l.cantidad) ? l.cantidad : l.cantidad.toFixed(2)} × ${l.nombre_producto}`)
        .join(', ')
        .slice(0, 300);
    }
  } else {
    total = Number(entrada.monto ?? 0);
    if (!Number.isFinite(total) || total <= 0) throw badRequest('Escribe el monto de la venta.');
    if (!descripcion) descripcion = 'Venta sin detalle';
  }
  total = redondear(total, 2);

  const columnasExtra = entrada.creadoEn ? ', creado_en' : '';

  const [ventaFila] = await q.query(
    `INSERT INTO ventas (cuenta_id, fecha, medio_pago, total, origen, referencia_id, descripcion, nota, registrado_por${columnasExtra})
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9${entrada.creadoEn ? ', $10' : ''})
     RETURNING *`,
    [
      entrada.cuentaId,
      entrada.fecha,
      entrada.medioPago,
      total,
      entrada.origen,
      entrada.referenciaId ?? null,
      descripcion,
      entrada.nota ?? null,
      entrada.usuarioId,
      ...(entrada.creadoEn ? [entrada.creadoEn] : []),
    ],
  );

  const itemsCreados: VentaCreada['items'] = [];
  for (const linea of lineas) {
    const [itemFila] = await q.query(
      `INSERT INTO venta_items (cuenta_id, venta_id, producto_id, cantidad, precio_unitario, costo_unitario)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [entrada.cuentaId, ventaFila.id, linea.producto_id, linea.cantidad, linea.precio_unitario, linea.costo_unitario],
    );
    itemsCreados.push({
      id: itemFila.id,
      producto_id: linea.producto_id,
      nombre_producto: linea.nombre_producto,
      cantidad: aNumero(linea.cantidad),
      precio_unitario: aNumero(linea.precio_unitario),
      costo_unitario: aNumero(linea.costo_unitario),
    });
  }

  return { ...mapearVenta(ventaFila), items: itemsCreados };
}

export interface TotalesSemana {
  semana_inicio: string;
  semana_fin: string;
  ventas_total: number;
  gastos_total: number;
  disponible: number;
  faltante: number;
  en_rojo: boolean;
}

export async function totalesSemana(q: Consultable, cuentaId: string, semanaInicio: string): Promise<TotalesSemana> {
  const semanaFin = sumarDias(semanaInicio, 6);
  const [fila] = await q.query(
    `SELECT
       (SELECT COALESCE(SUM(total), 0) FROM ventas WHERE cuenta_id = $1 AND fecha BETWEEN $2 AND $3) AS ventas,
       (SELECT COALESCE(SUM(monto), 0) FROM gastos WHERE cuenta_id = $1 AND fecha BETWEEN $2 AND $3) AS gastos`,
    [cuentaId, semanaInicio, semanaFin],
  );
  const ventasTotal = redondear(aNumero(fila?.ventas), 2);
  const gastosTotal = redondear(aNumero(fila?.gastos), 2);
  const disponible = redondear(ventasTotal - gastosTotal, 2);
  return {
    semana_inicio: semanaInicio,
    semana_fin: semanaFin,
    ventas_total: ventasTotal,
    gastos_total: gastosTotal,
    disponible,
    faltante: disponible < 0 ? Math.abs(disponible) : 0,
    en_rojo: disponible < 0,
  };
}

export async function resumenCajaSemana(q: Consultable, cuentaId: string, fechaReferencia: string) {
  const semanaInicio = lunesDe(fechaReferencia);
  const semanaFin = sumarDias(semanaInicio, 6);
  const totales = await totalesSemana(q, cuentaId, semanaInicio);

  const ventasFilas = await q.query(
    `SELECT v.*, u.nombre AS registrado_por_nombre
     FROM ventas v LEFT JOIN usuarios u ON u.id = v.registrado_por
     WHERE v.cuenta_id = $1 AND v.fecha BETWEEN $2 AND $3
     ORDER BY v.creado_en DESC`,
    [cuentaId, semanaInicio, semanaFin],
  );
  const gastosFilas = await q.query(
    `SELECT g.*, u.nombre AS registrado_por_nombre
     FROM gastos g LEFT JOIN usuarios u ON u.id = g.registrado_por
     WHERE g.cuenta_id = $1 AND g.fecha BETWEEN $2 AND $3
     ORDER BY g.creado_en DESC`,
    [cuentaId, semanaInicio, semanaFin],
  );

  const fiadosFilas = await q.query(
    `SELECT f.*, COALESCE(SUM(a.monto), 0) AS abonado, u.nombre AS registrado_por_nombre
     FROM fiados f
     LEFT JOIN fiado_abonos a ON a.cuenta_id = f.cuenta_id AND a.fiado_id = f.id
     LEFT JOIN usuarios u ON u.id = f.registrado_por
     WHERE f.cuenta_id = $1
     GROUP BY f.id, u.nombre
     ORDER BY (f.estado = 'pendiente') DESC, f.fecha DESC, f.creado_en DESC`,
    [cuentaId],
  );
  const hoy = hoyBogota();
  const fiados = fiadosFilas.map((f) => {
    const monto = redondear(aNumero(f.monto), 2);
    const abonado = redondear(aNumero(f.abonado), 2);
    return {
      id: f.id,
      cliente_nombre: f.cliente_nombre,
      whatsapp: f.whatsapp ?? null,
      monto,
      abonado,
      saldo: redondear(Math.max(0, monto - abonado), 2),
      fecha: textoFecha(f.fecha),
      estado: f.estado as 'pendiente' | 'pagado',
      nota: f.nota ?? null,
      dias_desde: Math.max(0, diferenciaDias(hoy, textoFecha(f.fecha))),
      registrado_por_nombre: f.registrado_por_nombre ?? null,
    };
  });
  const fiadosPorCobrar = redondear(
    fiados.filter((f) => f.estado === 'pendiente').reduce((s, f) => s + f.saldo, 0),
    2,
  );
  const fiadosNuevosSemana = redondear(
    fiadosFilas
      .filter((f) => {
        const fecha = textoFecha(f.fecha);
        return fecha >= semanaInicio && fecha <= semanaFin;
      })
      .reduce((s, f) => s + aNumero(f.monto), 0),
    2,
  );

  const porMedio = MEDIOS_PAGO.map((medio) => ({ medio, total: 0 }));
  for (const v of ventasFilas) {
    const item = porMedio.find((p) => p.medio === v.medio_pago);
    if (item) item.total = redondear(item.total + aNumero(v.total), 2);
  }

  const dias = fechasDeSemana(semanaInicio);
  const porDia = dias.map((fecha) => ({
    fecha,
    ventas: redondear(ventasFilas.filter((v) => textoFecha(v.fecha) === fecha).reduce((s, v) => s + aNumero(v.total), 0), 2),
    gastos: redondear(gastosFilas.filter((g) => textoFecha(g.fecha) === fecha).reduce((s, g) => s + aNumero(g.monto), 0), 2),
  }));

  const porCategoria = CATEGORIAS_GASTO.map((categoria) => ({ categoria, total: 0 }));
  for (const g of gastosFilas) {
    const item = porCategoria.find((p) => p.categoria === g.categoria);
    if (item) item.total = redondear(item.total + aNumero(g.monto), 2);
  }

  const movimientos = [
    ...ventasFilas.map((v) => ({
      id: v.id,
      tipo: 'venta' as const,
      fecha: textoFecha(v.fecha),
      creado_en: iso(v.creado_en),
      descripcion: v.descripcion,
      monto: redondear(aNumero(v.total), 2),
      medio_pago: v.medio_pago as MedioPago,
      categoria: null as string | null,
      origen: v.origen as OrigenVenta,
      registrado_por_nombre: v.registrado_por_nombre ?? null,
    })),
    ...gastosFilas.map((g) => ({
      id: g.id,
      tipo: 'gasto' as const,
      fecha: textoFecha(g.fecha),
      creado_en: iso(g.creado_en),
      descripcion: g.descripcion,
      monto: redondear(aNumero(g.monto), 2),
      medio_pago: g.medio_pago as MedioPago,
      categoria: g.categoria as CategoriaGasto,
      origen: null as OrigenVenta | null,
      registrado_por_nombre: g.registrado_por_nombre ?? null,
    })),
  ].sort((a, b) => {
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? 1 : -1;
    return String(b.creado_en ?? '').localeCompare(String(a.creado_en ?? ''));
  });

  return {
    ...totales,
    ventas_por_medio: porMedio,
    ventas_por_dia: porDia,
    gastos_por_categoria: porCategoria,
    fiados_por_cobrar: fiadosPorCobrar,
    fiados_nuevos_semana: fiadosNuevosSemana,
    fiados,
    movimientos,
  };
}

/** Corte de caja para un rango arbitrario de fechas (para exportar o imprimir). */
export async function obtenerCorteRango(q: Consultable, cuentaId: string, desde: string, hasta: string) {
  const ventasFilas = await q.query(
    `SELECT v.*, u.nombre AS registrado_por_nombre
     FROM ventas v LEFT JOIN usuarios u ON u.id = v.registrado_por
     WHERE v.cuenta_id = $1 AND v.fecha BETWEEN $2 AND $3
     ORDER BY v.fecha ASC, v.creado_en ASC`,
    [cuentaId, desde, hasta],
  );
  const gastosFilas = await q.query(
    `SELECT g.*, u.nombre AS registrado_por_nombre
     FROM gastos g LEFT JOIN usuarios u ON u.id = g.registrado_por
     WHERE g.cuenta_id = $1 AND g.fecha BETWEEN $2 AND $3
     ORDER BY g.fecha ASC, g.creado_en ASC`,
    [cuentaId, desde, hasta],
  );
  const ventasTotal = redondear(ventasFilas.reduce((s, v) => s + aNumero(v.total), 0), 2);
  const gastosTotal = redondear(gastosFilas.reduce((s, g) => s + aNumero(g.monto), 0), 2);
  const porMedio = MEDIOS_PAGO.map((medio) => ({ medio, total: 0 }));
  for (const v of ventasFilas) {
    const item = porMedio.find((p) => p.medio === v.medio_pago);
    if (item) item.total = redondear(item.total + aNumero(v.total), 2);
  }
  const porCategoria = CATEGORIAS_GASTO.map((categoria) => ({ categoria, total: 0 }));
  for (const g of gastosFilas) {
    const item = porCategoria.find((p) => p.categoria === g.categoria);
    if (item) item.total = redondear(item.total + aNumero(g.monto), 2);
  }
  const movimientos = [
    ...ventasFilas.map((v) => ({
      id: v.id,
      tipo: 'venta' as const,
      fecha: textoFecha(v.fecha),
      creado_en: iso(v.creado_en),
      descripcion: v.descripcion,
      monto: redondear(aNumero(v.total), 2),
      medio_pago: v.medio_pago as MedioPago,
      categoria: null as string | null,
      origen: v.origen as OrigenVenta,
      registrado_por_nombre: v.registrado_por_nombre ?? null,
    })),
    ...gastosFilas.map((g) => ({
      id: g.id,
      tipo: 'gasto' as const,
      fecha: textoFecha(g.fecha),
      creado_en: iso(g.creado_en),
      descripcion: g.descripcion,
      monto: redondear(aNumero(g.monto), 2),
      medio_pago: g.medio_pago as MedioPago,
      categoria: g.categoria as CategoriaGasto,
      origen: null as OrigenVenta | null,
      registrado_por_nombre: g.registrado_por_nombre ?? null,
    })),
  ].sort((a, b) => {
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
    return String(a.creado_en ?? '').localeCompare(String(b.creado_en ?? ''));
  });
  const fiados = await obtenerFiados(q, cuentaId, 'pendiente');
  return {
    desde,
    hasta,
    totales: {
      ventas_total: ventasTotal,
      gastos_total: gastosTotal,
      disponible: redondear(ventasTotal - gastosTotal, 2),
      fiados_por_cobrar: redondear(fiados.reduce((s, f) => s + f.saldo, 0), 2),
    },
    ventas_por_medio: porMedio,
    gastos_por_categoria: porCategoria,
    movimientos,
    fiados_pendientes: fiados,
  };
}

export interface FiadoDetalle {
  id: string;
  cliente_nombre: string;
  whatsapp: string | null;
  monto: number;
  abonado: number;
  saldo: number;
  fecha: string;
  estado: 'pendiente' | 'pagado';
  nota: string | null;
  dias_desde: number;
  abonos: Array<{ id: string; monto: number; medio_pago: string; fecha: string; creado_en: string | null }>;
}

export async function obtenerFiados(q: Consultable, cuentaId: string, estado?: string): Promise<FiadoDetalle[]> {
  const filas = await q.query(
    `SELECT f.*, COALESCE(SUM(a.monto), 0) AS abonado
     FROM fiados f
     LEFT JOIN fiado_abonos a ON a.cuenta_id = f.cuenta_id AND a.fiado_id = f.id
     WHERE f.cuenta_id = $1
     GROUP BY f.id
     ORDER BY (f.estado = 'pendiente') DESC, f.fecha DESC, f.creado_en DESC`,
    [cuentaId],
  );
  const abonos = await q.query(
    `SELECT id, fiado_id, monto, medio_pago, fecha, creado_en FROM fiado_abonos WHERE cuenta_id = $1 ORDER BY creado_en DESC`,
    [cuentaId],
  );
  const hoy = hoyBogota();
  return filas
    .map((f) => {
      const monto = redondear(aNumero(f.monto), 2);
      const abonado = redondear(aNumero(f.abonado), 2);
      return {
        id: f.id,
        cliente_nombre: f.cliente_nombre,
        whatsapp: f.whatsapp ?? null,
        monto,
        abonado,
        saldo: redondear(Math.max(0, monto - abonado), 2),
        fecha: textoFecha(f.fecha),
        estado: f.estado as 'pendiente' | 'pagado',
        nota: f.nota ?? null,
        dias_desde: Math.max(0, diferenciaDias(hoy, textoFecha(f.fecha))),
        abonos: abonos
          .filter((a) => a.fiado_id === f.id)
          .map((a) => ({
            id: a.id,
            monto: redondear(aNumero(a.monto), 2),
            medio_pago: a.medio_pago,
            fecha: textoFecha(a.fecha),
            creado_en: iso(a.creado_en),
          })),
      };
    })
    .filter((f) => (estado === 'pendiente' ? f.estado === 'pendiente' : estado === 'pagado' ? f.estado === 'pagado' : true));
}

export async function obtenerFiado(q: Consultable, cuentaId: string, fiadoId: string): Promise<FiadoDetalle> {
  const todos = await obtenerFiados(q, cuentaId);
  const fiado = todos.find((f) => f.id === fiadoId);
  if (!fiado) throw notFound('No encontramos ese fiado en tu panadería.');
  return fiado;
}

export async function obtenerGasto(q: Consultable, cuentaId: string, gastoId: string) {
  const [g] = await q.query('SELECT * FROM gastos WHERE cuenta_id = $1 AND id = $2', [cuentaId, gastoId]);
  if (!g) throw notFound('No encontramos ese gasto.');
  return g;
}
