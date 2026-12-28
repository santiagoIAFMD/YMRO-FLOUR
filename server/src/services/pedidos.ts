import type { Consultable } from '../db/tipos';
import { iso, textoFecha } from '../db/tipos';
import { aNumero, badRequest, conflict, notFound, redondear } from '../lib/errores';
import { hoyBogota } from '../lib/fechas';
import { generarCodigoPedido } from '../lib/seguridad';
import type { ContextoUsuario } from '../lib/contexto';
import { auditar, auditorDesdeUsuario } from './auditoria';
import type { MedioPago } from './caja';
import { listarProductos } from './costos';

export interface PedidoItemDetalle {
  id: string;
  producto_id: string;
  nombre_producto: string;
  cantidad: number;
  precio_unitario: number;
  costo_unitario: number;
  subtotal: number;
}

export interface PedidoDetalle {
  id: string;
  codigo: string;
  cliente_nombre: string;
  cliente_whatsapp: string | null;
  fecha_recogida: string;
  hora_recogida: string | null;
  pago_estado: 'al_recoger' | 'pagado';
  medio_pago: MedioPago;
  estado: 'pendiente' | 'listo' | 'entregado' | 'cancelado';
  nota: string | null;
  total: number;
  origen: 'publico' | 'mostrador';
  venta_id: string | null;
  creado_en: string | null;
  actualizado_en: string | null;
  entregado_en: string | null;
  items: PedidoItemDetalle[];
}

function mapearPedido(fila: Record<string, any>, itemsFilas: Record<string, any>[]): PedidoDetalle {
  return {
    id: fila.id,
    codigo: fila.codigo,
    cliente_nombre: fila.cliente_nombre,
    cliente_whatsapp: fila.cliente_whatsapp ?? null,
    fecha_recogida: textoFecha(fila.fecha_recogida),
    hora_recogida: fila.hora_recogida ?? null,
    pago_estado: fila.pago_estado,
    medio_pago: fila.medio_pago,
    estado: fila.estado,
    nota: fila.nota ?? null,
    total: redondear(aNumero(fila.total), 2),
    origen: fila.origen,
    venta_id: fila.venta_id ?? null,
    creado_en: iso(fila.creado_en),
    actualizado_en: iso(fila.actualizado_en),
    entregado_en: iso(fila.entregado_en),
    items: itemsFilas.map((i) => ({
      id: i.id,
      producto_id: i.producto_id,
      nombre_producto: i.nombre_producto,
      cantidad: aNumero(i.cantidad),
      precio_unitario: aNumero(i.precio_unitario),
      costo_unitario: aNumero(i.costo_unitario),
      subtotal: redondear(aNumero(i.cantidad) * aNumero(i.precio_unitario), 2),
    })),
  };
}

async function cargarItems(q: Consultable, cuentaId: string, pedidoIds: string[]) {
  if (pedidoIds.length === 0) return [];
  const marcadores = pedidoIds.map((_, i) => `$${i + 2}`).join(',');
  return q.query(
    `SELECT * FROM pedido_items WHERE cuenta_id = $1 AND pedido_id::text IN (${marcadores}) ORDER BY nombre_producto ASC`,
    [cuentaId, ...pedidoIds],
  );
}

export async function generarCodigoPedidoUnico(q: Consultable, cuentaId: string): Promise<string> {
  for (let intento = 0; intento < 12; intento++) {
    const candidato = generarCodigoPedido();
    const [existe] = await q.query('SELECT 1 FROM pedidos WHERE cuenta_id = $1 AND codigo = $2', [cuentaId, candidato]);
    if (!existe) return candidato;
  }
  throw new Error('No se pudo generar el código del pedido. Inténtalo de nuevo.');
}

export interface FiltrosPedidos {
  estado?: string;
  desde?: string;
  hasta?: string;
  limite?: number;
}

export async function listarPedidos(q: Consultable, cuentaId: string, filtros: FiltrosPedidos = {}) {
  const condiciones: string[] = ['cuenta_id = $1'];
  const params: unknown[] = [cuentaId];
  const estado = filtros.estado ?? 'activos';
  if (estado === 'activos') {
    condiciones.push(`estado IN ('pendiente', 'listo')`);
  } else if (estado !== 'todos') {
    params.push(estado);
    condiciones.push(`estado = $${params.length}`);
  }
  if (filtros.desde) {
    params.push(filtros.desde);
    condiciones.push(`fecha_recogida >= $${params.length}`);
  }
  if (filtros.hasta) {
    params.push(filtros.hasta);
    condiciones.push(`fecha_recogida <= $${params.length}`);
  }
  const limite = Math.min(Math.max(filtros.limite ?? 200, 1), 500);
  const filas = await q.query(
    `SELECT * FROM pedidos WHERE ${condiciones.join(' AND ')}
     ORDER BY CASE estado WHEN 'listo' THEN 0 WHEN 'pendiente' THEN 1 WHEN 'entregado' THEN 2 ELSE 3 END,
              fecha_recogida DESC, hora_recogida DESC NULLS LAST, creado_en DESC
     LIMIT ${limite}`,
    params,
  );
  const items = await cargarItems(q, cuentaId, filas.map((f) => f.id));
  const pedidos = filas.map((f) => mapearPedido(f, items.filter((i) => i.pedido_id === f.id)));

  const conteoFilas = await q.query(
    `SELECT estado, COUNT(*)::int AS n FROM pedidos WHERE cuenta_id = $1 GROUP BY estado`,
    [cuentaId],
  );
  const contadores: Record<string, number> = { pendiente: 0, listo: 0, entregado: 0, cancelado: 0, activos: 0 };
  for (const c of conteoFilas) contadores[c.estado] = Number(c.n);
  contadores.activos = contadores.pendiente + contadores.listo;
  return { pedidos, contadores };
}

export async function obtenerPedido(q: Consultable, cuentaId: string, pedidoId: string): Promise<PedidoDetalle> {
  const [fila] = await q.query('SELECT * FROM pedidos WHERE cuenta_id = $1 AND id = $2', [cuentaId, pedidoId]);
  if (!fila) throw notFound('No encontramos ese pedido en tu panadería.');
  const items = await q.query(
    'SELECT * FROM pedido_items WHERE cuenta_id = $1 AND pedido_id = $2 ORDER BY nombre_producto ASC',
    [cuentaId, pedidoId],
  );
  return mapearPedido(fila, items);
}

async function obtenerFilaPedido(q: Consultable, cuentaId: string, pedidoId: string) {
  const [fila] = await q.query('SELECT * FROM pedidos WHERE cuenta_id = $1 AND id = $2', [cuentaId, pedidoId]);
  if (!fila) throw notFound('No encontramos ese pedido en tu panadería.');
  return fila;
}

export interface EntradaPedidoMostrador {
  cliente_nombre: string;
  cliente_whatsapp: string | null;
  fecha_recogida: string;
  hora_recogida: string | null;
  pago_estado?: 'al_recoger' | 'pagado';
  medio_pago: MedioPago;
  nota?: string | null;
  items: Array<{ producto_id: string; cantidad: number }>;
}

export async function crearPedidoMostrador(q: Consultable, ctx: ContextoUsuario, datos: EntradaPedidoMostrador): Promise<string> {
  const productos = await listarProductos(q, ctx.cuentaId, { soloActivos: true });
  const porId = new Map(productos.map((p) => [p.id, p]));
  const lineas: Array<{ producto_id: string; nombre_producto: string; cantidad: number; precio_unitario: number; costo_unitario: number }> = [];
  let total = 0;
  for (const item of datos.items) {
    const producto = porId.get(item.producto_id);
    if (!producto) throw badRequest('Uno de los productos ya no está disponible. Actualiza la lista e inténtalo de nuevo.');
    lineas.push({
      producto_id: producto.id,
      nombre_producto: producto.nombre,
      cantidad: item.cantidad,
      precio_unitario: producto.precio_venta,
      costo_unitario: producto.costo_unitario,
    });
    total += item.cantidad * producto.precio_venta;
  }
  total = redondear(total, 2);
  const codigo = await generarCodigoPedidoUnico(q, ctx.cuentaId);
  const [pedido] = await q.query(
    `INSERT INTO pedidos (cuenta_id, codigo, cliente_nombre, cliente_whatsapp, fecha_recogida, hora_recogida,
                          pago_estado, medio_pago, estado, nota, total, origen, creado_por)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pendiente',$9,$10,'mostrador',$11) RETURNING id`,
    [
      ctx.cuentaId,
      codigo,
      datos.cliente_nombre,
      datos.cliente_whatsapp,
      datos.fecha_recogida,
      datos.hora_recogida,
      datos.pago_estado ?? 'al_recoger',
      datos.medio_pago,
      datos.nota ?? null,
      total,
      ctx.usuarioId,
    ],
  );
  for (const l of lineas) {
    await q.query(
      `INSERT INTO pedido_items (cuenta_id, pedido_id, producto_id, nombre_producto, cantidad, precio_unitario, costo_unitario)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [ctx.cuentaId, pedido.id, l.producto_id, l.nombre_producto, l.cantidad, l.precio_unitario, l.costo_unitario],
    );
  }
  await auditar(q, auditorDesdeUsuario(ctx), {
    categoria: 'pedidos',
    accion: 'pedido.creado',
    entidad: 'pedido',
    entidadId: pedido.id,
    descripcion: `Creó el pedido ${codigo} de ${datos.cliente_nombre} para recoger el ${datos.fecha_recogida}${datos.hora_recogida ? ` a las ${datos.hora_recogida}` : ''} por $${Math.round(total).toLocaleString('es-CO')}.`,
    datos: { codigo, total, origen: 'mostrador', items: lineas.length },
  });
  return pedido.id as string;
}

export async function marcarPedidoListo(q: Consultable, ctx: ContextoUsuario, pedidoId: string): Promise<void> {
  const fila = await obtenerFilaPedido(q, ctx.cuentaId, pedidoId);
  if (fila.estado === 'entregado') throw conflict('Este pedido ya fue entregado.');
  if (fila.estado === 'cancelado') throw conflict('Este pedido está cancelado.');
  if (fila.estado === 'listo') return;
  await q.query(
    `UPDATE pedidos SET estado = 'listo', actualizado_en = now() WHERE cuenta_id = $1 AND id = $2`,
    [ctx.cuentaId, pedidoId],
  );
  await auditar(q, auditorDesdeUsuario(ctx), {
    categoria: 'pedidos',
    accion: 'pedido.listo',
    entidad: 'pedido',
    entidadId: pedidoId,
    descripcion: `Marcó como listo el pedido ${fila.codigo} de ${fila.cliente_nombre} ($${Math.round(aNumero(fila.total)).toLocaleString('es-CO')}).`,
  });
}

export interface ResultadoEntregaPedido {
  pedido_id: string;
  codigo: string;
  total: number;
  medio_pago: MedioPago;
  venta_id: string;
}

export async function entregarPedido(
  q: Consultable,
  ctx: ContextoUsuario,
  pedidoId: string,
  opciones: { medio_pago?: MedioPago } = {},
): Promise<ResultadoEntregaPedido> {
  const fila = await obtenerFilaPedido(q, ctx.cuentaId, pedidoId);
  if (fila.estado === 'entregado') throw conflict('Este pedido ya fue entregado.');
  if (fila.estado === 'cancelado') throw conflict('Este pedido está cancelado; no se puede entregar.');
  const items = await q.query('SELECT * FROM pedido_items WHERE cuenta_id = $1 AND pedido_id = $2 ORDER BY nombre_producto', [
    ctx.cuentaId,
    pedidoId,
  ]);
  const medioPago: MedioPago = opciones.medio_pago ?? fila.medio_pago;
  const total = redondear(aNumero(fila.total), 2);
  const fecha = hoyBogota();

  // La venta usa el precio y el costo congelados cuando se hizo el pedido.
  const [venta] = await q.query(
    `INSERT INTO ventas (cuenta_id, fecha, medio_pago, total, origen, referencia_id, descripcion, registrado_por)
     VALUES ($1,$2,$3,$4,'pedido',$5,$6,$7) RETURNING id`,
    [ctx.cuentaId, fecha, medioPago, total, pedidoId, `Pedido ${fila.codigo} · ${fila.cliente_nombre}`, ctx.usuarioId],
  );
  for (const item of items) {
    await q.query(
      `INSERT INTO venta_items (cuenta_id, venta_id, producto_id, cantidad, precio_unitario, costo_unitario)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [ctx.cuentaId, venta.id, item.producto_id, item.cantidad, item.precio_unitario, item.costo_unitario],
    );
  }
  await q.query(
    `UPDATE pedidos
     SET estado = 'entregado', pago_estado = 'pagado', medio_pago = $3, venta_id = $4,
         entregado_en = now(), actualizado_en = now()
     WHERE cuenta_id = $1 AND id = $2`,
    [ctx.cuentaId, pedidoId, medioPago, venta.id],
  );
  await auditar(q, auditorDesdeUsuario(ctx), {
    categoria: 'pedidos',
    accion: 'pedido.entregado',
    entidad: 'pedido',
    entidadId: pedidoId,
    descripcion: `Entregó el pedido ${fila.codigo} de ${fila.cliente_nombre} por $${Math.round(total).toLocaleString('es-CO')} (${medioPago}).`,
    datos: { codigo: fila.codigo, total, medio_pago: medioPago, venta_id: venta.id },
  });
  return { pedido_id: pedidoId, codigo: fila.codigo, total, medio_pago: medioPago, venta_id: venta.id };
}

export async function cancelarPedido(q: Consultable, ctx: ContextoUsuario, pedidoId: string, motivo?: string | null): Promise<void> {
  const fila = await obtenerFilaPedido(q, ctx.cuentaId, pedidoId);
  if (fila.estado === 'entregado') throw conflict('No puedes cancelar un pedido que ya fue entregado.');
  if (fila.estado === 'cancelado') return;
  const nota = motivo ? `${fila.nota ? `${fila.nota} · ` : ''}Cancelado: ${motivo}`.slice(0, 500) : fila.nota;
  await q.query(
    `UPDATE pedidos SET estado = 'cancelado', nota = $3, actualizado_en = now() WHERE cuenta_id = $1 AND id = $2`,
    [ctx.cuentaId, pedidoId, nota],
  );
  await auditar(q, auditorDesdeUsuario(ctx), {
    categoria: 'pedidos',
    accion: 'pedido.cancelado',
    entidad: 'pedido',
    entidadId: pedidoId,
    descripcion: `Canceló el pedido ${fila.codigo} de ${fila.cliente_nombre}${motivo ? ` (${motivo})` : ''}.`,
  });
}
