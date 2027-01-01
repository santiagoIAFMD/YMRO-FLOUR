import { Router } from 'express';
import type { BaseDatos } from '../../db/tipos';
import { contextoUsuario, requiereSesion } from '../../lib/auth';
import { badRequest, textoOpcional, textoRequerido, unoDe } from '../../lib/errores';
import { esFechaISO, esHora, hoyBogota, sumarDias } from '../../lib/fechas';
import { normalizarWhatsapp } from '../../lib/seguridad';
import { MEDIOS_PAGO, type MedioPago } from '../../services/caja';
import { param } from '../../lib/http';
import {
  cancelarPedido,
  confirmarPedido,
  crearPedidoMostrador,
  entregarPedido,
  listarPedidos,
  marcarPedidoListo,
  obtenerPedido,
} from '../../services/pedidos';

function whatsappOpcional(valor: unknown): string | null {
  if (valor === undefined || valor === null || String(valor).trim() === '') return null;
  try {
    return normalizarWhatsapp(valor);
  } catch (error) {
    throw badRequest((error as Error).message);
  }
}

export function rutasPedidos(db: BaseDatos): Router {
  const router = Router();

  router.get('/pedidos', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const estado = typeof req.query.estado === 'string' && req.query.estado ? req.query.estado : 'activos';
    const permitidos = ['activos', 'por_confirmar', 'pendiente', 'listo', 'entregado', 'cancelado', 'todos'];
    if (!permitidos.includes(estado)) throw badRequest('El filtro de estado de pedidos no es válido.');
    const desde = typeof req.query.desde === 'string' && req.query.desde ? req.query.desde : undefined;
    const hasta = typeof req.query.hasta === 'string' && req.query.hasta ? req.query.hasta : undefined;
    if (desde && !esFechaISO(desde)) throw badRequest('La fecha inicial no es válida.');
    if (hasta && !esFechaISO(hasta)) throw badRequest('La fecha final no es válida.');
    if (desde && hasta && desde > hasta) throw badRequest('La fecha inicial no puede ser posterior a la final.');
    const resultado = await listarPedidos(db, ctx.cuentaId, { estado, desde, hasta });
    res.json({ ...resultado, hoy: hoyBogota() });
  });

  router.get('/pedidos/:id', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    res.json({ pedido: await obtenerPedido(db, ctx.cuentaId, param(req, 'id')) });
  });

  router.post('/pedidos', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const hoy = hoyBogota();
    const clienteNombre = textoRequerido(body.cliente_nombre, 'el nombre del cliente', 2, 80);
    const clienteWhatsapp = whatsappOpcional(body.cliente_whatsapp);
    const fechaRecogida = body.fecha_recogida === undefined || body.fecha_recogida === null || body.fecha_recogida === ''
      ? hoy
      : body.fecha_recogida;
    if (!esFechaISO(fechaRecogida)) throw badRequest('La fecha de recogida no es válida.');
    if (fechaRecogida < hoy || fechaRecogida > sumarDias(hoy, 30)) {
      throw badRequest('La fecha de recogida debe estar entre hoy y los próximos 30 días.');
    }
    let horaRecogida: string | null = null;
    if (body.hora_recogida !== undefined && body.hora_recogida !== null && body.hora_recogida !== '') {
      if (!esHora(body.hora_recogida)) throw badRequest('La hora de recogida no es válida. Usa el formato HH:MM.');
      horaRecogida = body.hora_recogida;
    }
    const pagoEstado = body.pago_estado === undefined || body.pago_estado === ''
      ? 'al_recoger'
      : unoDe(body.pago_estado, ['al_recoger', 'pagado'] as const, 'El estado de pago');
    const medioPago = unoDe(body.medio_pago, MEDIOS_PAGO, 'El medio de pago');
    const nota = textoOpcional(body.nota, 240);
    if (!Array.isArray(body.items) || body.items.length === 0) {
      throw badRequest('Agrega al menos un producto al pedido.');
    }
    const agrupados = new Map<string, number>();
    for (const item of body.items) {
      const id = typeof item?.producto_id === 'string' ? item.producto_id : '';
      const cantidad = Number(item?.cantidad);
      if (!id) throw badRequest('Hay un producto que no es válido.');
      if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > 9999) {
        throw badRequest('Revisa las cantidades del pedido.');
      }
      agrupados.set(id, (agrupados.get(id) ?? 0) + cantidad);
    }
    const items = Array.from(agrupados.entries()).map(([producto_id, cantidad]) => ({ producto_id, cantidad }));
    if (items.length > 60) throw badRequest('El pedido tiene demasiados productos distintos.');

    const pedidoId = await db.tx(async (tx) => {
      return crearPedidoMostrador(tx, ctx, {
        cliente_nombre: clienteNombre,
        cliente_whatsapp: clienteWhatsapp,
        fecha_recogida: fechaRecogida,
        hora_recogida: horaRecogida,
        pago_estado: pagoEstado,
        medio_pago: medioPago as MedioPago,
        nota,
        items,
      });
    });
    res.status(201).json({ pedido: await obtenerPedido(db, ctx.cuentaId, pedidoId) });
  });

  router.patch('/pedidos/:id/estado', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const estado = unoDe(body.estado, ['pendiente', 'listo', 'entregado', 'cancelado'] as const, 'El nuevo estado del pedido');
    const motivo = textoOpcional(body.motivo, 200);
    if (body.medio_pago !== undefined && body.medio_pago !== null && body.medio_pago !== '') {
      unoDe(body.medio_pago, MEDIOS_PAGO, 'El medio de pago');
    }
    if (estado === 'pendiente') {
      await db.tx(async (tx) => {
        await confirmarPedido(tx, ctx, param(req, 'id'));
      });
    } else if (estado === 'entregado') {
      await db.tx(async (tx) => {
        await entregarPedido(tx, ctx, param(req, 'id'), { medio_pago: body.medio_pago as MedioPago | undefined });
      });
    } else if (estado === 'listo') {
      await db.tx(async (tx) => {
        await marcarPedidoListo(tx, ctx, param(req, 'id'));
      });
    } else {
      await db.tx(async (tx) => {
        await cancelarPedido(tx, ctx, param(req, 'id'), motivo);
      });
    }
    res.json({ pedido: await obtenerPedido(db, ctx.cuentaId, param(req, 'id')) });
  });

  return router;
}
