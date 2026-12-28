import type { Consultable } from '../db/tipos';
import { iso, textoFecha } from '../db/tipos';
import { aNumero, redondear } from '../lib/errores';
import { diaSemanaISO, fechasDeSemana, hoyBogota, lunesDe, sumarDias } from '../lib/fechas';
import { mapaCostos } from './costos';

export interface PlanB2BItem {
  id: string;
  producto_id: string;
  nombre_producto: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
}

export interface PlanB2B {
  id: string;
  cliente_nombre: string;
  tipo: string;
  contacto: string | null;
  whatsapp: string | null;
  nota: string | null;
  dias_semana: number[];
  hora_entrega: string;
  activo: boolean;
  total_por_entrega: number;
  items: PlanB2BItem[];
  creado_en: string | null;
  actualizado_en: string | null;
}

export async function listarPlanes(q: Consultable, cuentaId: string): Promise<PlanB2B[]> {
  const planes = await q.query(
    `SELECT * FROM pedidos_b2b WHERE cuenta_id = $1 ORDER BY activo DESC, cliente_nombre ASC`,
    [cuentaId],
  );
  const items = await q.query(
    `SELECT pi.*, p.nombre AS nombre_producto
     FROM pedidos_b2b_items pi
     JOIN productos p ON p.cuenta_id = pi.cuenta_id AND p.id = pi.producto_id
     WHERE pi.cuenta_id = $1
     ORDER BY p.nombre ASC`,
    [cuentaId],
  );
  return planes.map((p) => {
    const propios = items
      .filter((i) => i.pedido_b2b_id === p.id)
      .map((i) => {
        const cantidad = aNumero(i.cantidad);
        const precio = aNumero(i.precio_unitario);
        return {
          id: i.id,
          producto_id: i.producto_id,
          nombre_producto: i.nombre_producto,
          cantidad,
          precio_unitario: precio,
          subtotal: redondear(cantidad * precio, 2),
        };
      });
    return {
      id: p.id,
      cliente_nombre: p.cliente_nombre,
      tipo: p.tipo,
      contacto: p.contacto ?? null,
      whatsapp: p.whatsapp ?? null,
      nota: p.nota ?? null,
      dias_semana: (p.dias_semana as number[]).map(Number).sort((a, b) => a - b),
      hora_entrega: p.hora_entrega,
      activo: Boolean(p.activo),
      total_por_entrega: redondear(propios.reduce((s, i) => s + i.subtotal, 0), 2),
      items: propios,
      creado_en: iso(p.creado_en),
      actualizado_en: iso(p.actualizado_en),
    };
  });
}

export function mapearEntrega(fila: Record<string, any>, itemsFilas: Record<string, any>[]) {
  return {
    id: fila.id,
    pedido_b2b_id: fila.pedido_b2b_id,
    fecha: textoFecha(fila.fecha),
    hora_entrega: fila.hora_entrega,
    cliente_nombre: fila.cliente_nombre,
    tipo: fila.tipo,
    contacto: fila.contacto ?? null,
    whatsapp: fila.whatsapp ?? null,
    estado: fila.estado as 'programada' | 'entregada' | 'omitida',
    pago_estado: fila.pago_estado as 'pendiente' | 'pagada',
    total: redondear(aNumero(fila.total), 2),
    venta_id: fila.venta_id ?? null,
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

/** Crea de forma idempotente las entregas de la semana para los planes activos. */
export async function asegurarEntregasSemana(q: Consultable, cuentaId: string, semanaInicio: string): Promise<void> {
  const planes = await q.query(
    `SELECT * FROM pedidos_b2b WHERE cuenta_id = $1 AND activo = true ORDER BY creado_en ASC`,
    [cuentaId],
  );
  if (planes.length === 0) return;
  const planesItems = await q.query(
    `SELECT pi.*, p.nombre AS nombre_producto
     FROM pedidos_b2b_items pi
     JOIN productos p ON p.cuenta_id = pi.cuenta_id AND p.id = pi.producto_id
     WHERE pi.cuenta_id = $1`,
    [cuentaId],
  );
  const costos = await mapaCostos(q, cuentaId);
  const fechas = fechasDeSemana(semanaInicio);

  for (const fecha of fechas) {
    const dia = diaSemanaISO(fecha);
    for (const plan of planes) {
      const dias = (plan.dias_semana as number[]).map(Number);
      if (!dias.includes(dia)) continue;
      const [existente] = await q.query(
        'SELECT id FROM entregas_b2b WHERE cuenta_id = $1 AND pedido_b2b_id = $2 AND fecha = $3',
        [cuentaId, plan.id, fecha],
      );
      if (existente) continue;
      const itemsPlan = planesItems.filter((i) => i.pedido_b2b_id === plan.id);
      if (itemsPlan.length === 0) continue;
      let total = 0;
      const snapshots = itemsPlan.map((i) => {
        const cantidad = aNumero(i.cantidad);
        const precio = aNumero(i.precio_unitario);
        const costo = costos.get(i.producto_id)?.costo_unitario ?? 0;
        total += cantidad * precio;
        return {
          producto_id: i.producto_id,
          nombre_producto: i.nombre_producto,
          cantidad,
          precio_unitario: precio,
          costo_unitario: costo,
        };
      });
      const [entrega] = await q.query(
        `INSERT INTO entregas_b2b (cuenta_id, pedido_b2b_id, fecha, total)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (pedido_b2b_id, fecha) DO NOTHING
         RETURNING id`,
        [cuentaId, plan.id, fecha, redondear(total, 2)],
      );
      if (!entrega) continue;
      for (const s of snapshots) {
        await q.query(
          `INSERT INTO entrega_b2b_items (cuenta_id, entrega_b2b_id, producto_id, nombre_producto, cantidad, precio_unitario, costo_unitario)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [cuentaId, entrega.id, s.producto_id, s.nombre_producto, s.cantidad, s.precio_unitario, s.costo_unitario],
        );
      }
    }
  }
}

export async function obtenerEntregasSemana(q: Consultable, cuentaId: string, fechaReferencia: string) {
  const semanaInicio = lunesDe(fechaReferencia);
  const semanaFin = sumarDias(semanaInicio, 6);
  await asegurarEntregasSemana(q, cuentaId, semanaInicio);
  const filas = await q.query(
    `SELECT e.*, p.cliente_nombre, p.tipo, p.contacto, p.whatsapp, p.hora_entrega
     FROM entregas_b2b e
     JOIN pedidos_b2b p ON p.cuenta_id = e.cuenta_id AND p.id = e.pedido_b2b_id
     WHERE e.cuenta_id = $1 AND e.fecha BETWEEN $2 AND $3
     ORDER BY e.fecha ASC, p.hora_entrega ASC, p.cliente_nombre ASC`,
    [cuentaId, semanaInicio, semanaFin],
  );
  const items = await q.query(
    `SELECT ei.*
     FROM entrega_b2b_items ei
     JOIN entregas_b2b e ON e.cuenta_id = ei.cuenta_id AND e.id = ei.entrega_b2b_id
     WHERE ei.cuenta_id = $1 AND e.fecha BETWEEN $2 AND $3
     ORDER BY ei.nombre_producto ASC`,
    [cuentaId, semanaInicio, semanaFin],
  );
  const entregas = filas.map((f) => mapearEntrega(f, items.filter((i) => i.entrega_b2b_id === f.id)));
  const vigentes = entregas.filter((e) => e.estado !== 'omitida');
  const totalSemana = redondear(vigentes.reduce((s, e) => s + e.total, 0), 2);
  const cobrado = redondear(vigentes.filter((e) => e.pago_estado === 'pagada').reduce((s, e) => s + e.total, 0), 2);
  return {
    semana_inicio: semanaInicio,
    semana_fin: semanaFin,
    entregas,
    resumen: {
      total_semana: totalSemana,
      cobrado,
      por_cobrar: redondear(totalSemana - cobrado, 2),
      entregadas: entregas.filter((e) => e.estado === 'entregada').length,
      pendientes: entregas.filter((e) => e.estado === 'programada').length,
      omitidas: entregas.filter((e) => e.estado === 'omitida').length,
    },
  };
}

export async function eliminarEntregasFuturasProgramadas(q: Consultable, cuentaId: string, planId: string): Promise<void> {
  await q.query(
    `DELETE FROM entregas_b2b
     WHERE cuenta_id = $1 AND pedido_b2b_id = $2 AND estado = 'programada' AND fecha >= $3`,
    [cuentaId, planId, hoyBogota()],
  );
}
