import { Router } from 'express';
import type { BaseDatos } from '../../db/tipos';
import { contextoUsuario, requiereSesion } from '../../lib/auth';
import { badRequest, numeroRequerido, textoOpcional, textoRequerido, unoDe } from '../../lib/errores';
import { esFechaISO, esHora, hoyBogota, sumarDias } from '../../lib/fechas';
import { normalizarWhatsapp } from '../../lib/seguridad';
import { MEDIOS_PAGO, type MedioPago } from '../../services/caja';
import { param } from '../../lib/http';
import {
  actualizarEncargo,
  cancelarEncargo,
  crearEncargo,
  entregarEncargo,
  listarEncargos,
  marcarEncargoListo,
  obtenerEncargo,
  type EntradaEditarEncargo,
} from '../../services/encargos';

function whatsappOpcional(valor: unknown): string | null {
  if (valor === undefined || valor === null || String(valor).trim() === '') return null;
  try {
    return normalizarWhatsapp(valor);
  } catch (error) {
    throw badRequest((error as Error).message);
  }
}

function horaOpcional(valor: unknown): string | null {
  if (valor === undefined || valor === null || valor === '') return null;
  if (!esHora(valor)) throw badRequest('La hora de entrega no es válida. Usa el formato HH:MM.');
  return valor;
}

function fechaEntregaNueva(valor: unknown): string {
  if (!esFechaISO(valor)) throw badRequest('La fecha de entrega no es válida.');
  const hoy = hoyBogota();
  if (valor < hoy) throw badRequest('La fecha de entrega no puede ser anterior a hoy.');
  if (valor > sumarDias(hoy, 365)) throw badRequest('La fecha de entrega es demasiado lejana.');
  return valor;
}

export function rutasEncargos(db: BaseDatos): Router {
  const router = Router();

  router.get('/encargos', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const estado = typeof req.query.estado === 'string' && req.query.estado ? req.query.estado : 'activos';
    if (!['activos', 'pendiente', 'listo', 'entregado', 'cancelado', 'todos'].includes(estado)) {
      throw badRequest('El filtro de estado de encargos no es válido.');
    }
    res.json({ ...(await listarEncargos(db, ctx.cuentaId, estado)), hoy: hoyBogota() });
  });

  router.get('/encargos/:id', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    res.json({ encargo: await obtenerEncargo(db, ctx.cuentaId, param(req, 'id')) });
  });

  router.post('/encargos', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const clienteNombre = textoRequerido(body.cliente_nombre, 'el nombre del cliente', 2, 80);
    const clienteWhatsapp = whatsappOpcional(body.cliente_whatsapp);
    const descripcion = textoRequerido(body.descripcion, 'la descripción del encargo', 3, 240);
    const fechaEntrega = fechaEntregaNueva(body.fecha_entrega);
    const horaEntrega = horaOpcional(body.hora_entrega);
    const valor = numeroRequerido(body.valor, 'El valor del encargo', { min: 1, max: 999999999 });
    const abono = body.abono === undefined || body.abono === null || body.abono === ''
      ? 0
      : numeroRequerido(body.abono, 'El abono', { min: 0, max: 999999999 });
    if (abono > valor) throw badRequest('El abono no puede ser mayor que el valor del encargo.');
    const costo = body.costo_estimado === undefined || body.costo_estimado === null || body.costo_estimado === ''
      ? 0
      : numeroRequerido(body.costo_estimado, 'El costo estimado', { min: 0, max: 999999999 });
    const nota = textoOpcional(body.nota, 300);
    let medioAbono: MedioPago | undefined;
    if (abono > 0) {
      medioAbono = body.medio_abono === undefined || body.medio_abono === ''
        ? 'efectivo'
        : unoDe(body.medio_abono, MEDIOS_PAGO, 'El medio de pago del abono');
    }
    const encargo = await db.tx(async (tx) =>
      crearEncargo(tx, ctx, {
        cliente_nombre: clienteNombre,
        cliente_whatsapp: clienteWhatsapp,
        descripcion,
        fecha_entrega: fechaEntrega,
        hora_entrega: horaEntrega,
        valor,
        abono,
        costo_estimado: costo,
        nota,
        medio_abono: medioAbono,
      }),
    );
    res.status(201).json({ encargo });
  });

  router.patch('/encargos/:id', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const cambios: EntradaEditarEncargo = {};
    if (body.cliente_nombre !== undefined) cambios.cliente_nombre = textoRequerido(body.cliente_nombre, 'el nombre del cliente', 2, 80);
    if (body.cliente_whatsapp !== undefined) cambios.cliente_whatsapp = whatsappOpcional(body.cliente_whatsapp);
    if (body.descripcion !== undefined) cambios.descripcion = textoRequerido(body.descripcion, 'la descripción del encargo', 3, 240);
    if (body.fecha_entrega !== undefined) cambios.fecha_entrega = fechaEntregaNueva(body.fecha_entrega);
    if (body.hora_entrega !== undefined) cambios.hora_entrega = horaOpcional(body.hora_entrega);
    if (body.valor !== undefined) cambios.valor = numeroRequerido(body.valor, 'El valor del encargo', { min: 1, max: 999999999 });
    if (body.costo_estimado !== undefined) cambios.costo_estimado = numeroRequerido(body.costo_estimado, 'El costo estimado', { min: 0, max: 999999999 });
    if (body.nota !== undefined) cambios.nota = textoOpcional(body.nota, 300);
    if (body.abono !== undefined) throw badRequest('El abono inicial no se puede cambiar. Si el cliente abona más, regístralo al entregar o edita el valor.');
    if (Object.keys(cambios).length === 0) throw badRequest('No hay cambios para guardar.');
    const encargo = await db.tx(async (tx) => actualizarEncargo(tx, ctx, param(req, 'id'), cambios));
    res.json({ encargo });
  });

  router.patch('/encargos/:id/estado', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const estado = unoDe(body.estado, ['listo', 'entregado', 'cancelado'] as const, 'El nuevo estado del encargo');
    const motivo = textoOpcional(body.motivo, 200);
    const encargo = await db.tx(async (tx) => {
      if (estado === 'listo') {
        await marcarEncargoListo(tx, ctx, param(req, 'id'));
        return obtenerEncargo(tx, ctx.cuentaId, param(req, 'id'));
      }
      if (estado === 'entregado') {
        const medio = body.medio_pago === undefined || body.medio_pago === null || body.medio_pago === ''
          ? 'efectivo'
          : unoDe(body.medio_pago, MEDIOS_PAGO, 'El medio de pago del saldo');
        return entregarEncargo(tx, ctx, param(req, 'id'), { medio_pago: medio as MedioPago });
      }
      return cancelarEncargo(tx, ctx, param(req, 'id'), motivo);
    });
    res.json({ encargo });
  });

  return router;
}
