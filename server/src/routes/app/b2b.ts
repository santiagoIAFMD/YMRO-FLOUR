import { Router } from 'express';
import { textoFecha, type BaseDatos, type Consultable } from '../../db/tipos';
import { contextoUsuario, requiereSesion } from '../../lib/auth';
import {
  badRequest,
  booleano,
  conflict,
  notFound,
  numeroRequerido,
  redondear,
  textoOpcional,
  textoRequerido,
  unoDe,
} from '../../lib/errores';
import { esFechaISO, esHora, hoyBogota, lunesDe } from '../../lib/fechas';
import { normalizarWhatsapp } from '../../lib/seguridad';
import { auditar, auditorDesdeUsuario } from '../../services/auditoria';
import {
  asegurarEntregasSemana,
  eliminarEntregasFuturasProgramadas,
  listarPlanes,
  mapearEntrega,
  obtenerEntregasSemana,
} from '../../services/b2b';
import { MEDIOS_PAGO, type MedioPago } from '../../services/caja';
import { listarProductos } from '../../services/costos';
import { param } from '../../lib/http';

const TIPOS_B2B = ['cafe', 'fonda', 'oficina', 'iglesia', 'otro'] as const;

function validarDias(valor: unknown): number[] {
  if (!Array.isArray(valor) || valor.length === 0) throw badRequest('Elige al menos un día de entrega a la semana.');
  const dias = Array.from(new Set(valor.map((d) => Number(d)))).sort((a, b) => a - b);
  for (const d of dias) {
    if (!Number.isInteger(d) || d < 1 || d > 7) throw badRequest('Los días de entrega deben estar entre lunes (1) y domingo (7).');
  }
  return dias;
}

function validarHora(valor: unknown): string {
  if (!esHora(valor)) throw badRequest('La hora de entrega no es válida. Usa el formato HH:MM.');
  return valor;
}

interface LineaPlan {
  producto_id: string;
  cantidad: number;
  precio_unitario: number;
}

async function validarItems(q: Consultable, cuentaId: string, valor: unknown): Promise<LineaPlan[]> {
  if (!Array.isArray(valor) || valor.length === 0) throw badRequest('Agrega al menos un producto al pedido fijo.');
  if (valor.length > 60) throw badRequest('El pedido fijo tiene demasiados productos distintos.');
  const productos = await listarProductos(q, cuentaId);
  const porId = new Map(productos.map((p) => [p.id, p]));
  const vistos = new Set<string>();
  const lineas: LineaPlan[] = [];
  for (const item of valor) {
    const productoId = typeof item?.producto_id === 'string' ? item.producto_id : '';
    const producto = porId.get(productoId);
    if (!producto) throw badRequest('Uno de los productos no pertenece a tu panadería.');
    if (vistos.has(productoId)) throw badRequest('Un producto aparece repetido en el pedido fijo.');
    vistos.add(productoId);
    const cantidad = numeroRequerido(item?.cantidad, 'La cantidad', { min: 0.01, max: 100000 });
    const precio = item?.precio_unitario === undefined || item?.precio_unitario === null || item?.precio_unitario === ''
      ? producto.precio_venta
      : numeroRequerido(item.precio_unitario, 'El precio acordado', { min: 0, max: 100000000 });
    lineas.push({ producto_id: productoId, cantidad: redondear(cantidad, 3), precio_unitario: redondear(precio, 2) });
  }
  return lineas;
}

async function reemplazarItems(q: Consultable, cuentaId: string, planId: string, lineas: LineaPlan[]) {
  await q.query('DELETE FROM pedidos_b2b_items WHERE cuenta_id = $1 AND pedido_b2b_id = $2', [cuentaId, planId]);
  for (const l of lineas) {
    await q.query(
      'INSERT INTO pedidos_b2b_items (cuenta_id, pedido_b2b_id, producto_id, cantidad, precio_unitario) VALUES ($1,$2,$3,$4,$5)',
      [cuentaId, planId, l.producto_id, l.cantidad, l.precio_unitario],
    );
  }
}

async function obtenerEntrega(tx: Consultable, cuentaId: string, entregaId: string) {
  const [fila] = await tx.query(
    `SELECT e.*, p.cliente_nombre, p.tipo, p.contacto, p.whatsapp, p.hora_entrega
     FROM entregas_b2b e
     JOIN pedidos_b2b p ON p.cuenta_id = e.cuenta_id AND p.id = e.pedido_b2b_id
     WHERE e.cuenta_id = $1 AND e.id = $2`,
    [cuentaId, entregaId],
  );
  if (!fila) throw notFound('No encontramos esa entrega en tu panadería.');
  const items = await tx.query(
    'SELECT * FROM entrega_b2b_items WHERE cuenta_id = $1 AND entrega_b2b_id = $2 ORDER BY nombre_producto ASC',
    [cuentaId, entregaId],
  );
  return mapearEntrega(fila, items);
}

export function rutasB2B(db: BaseDatos): Router {
  const router = Router();

  // ===================== PLANES / CLIENTES FIJOS =====================
  router.get('/b2b/planes', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    res.json({ planes: await listarPlanes(db, ctx.cuentaId) });
  });

  router.post('/b2b/planes', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const clienteNombre = textoRequerido(body.cliente_nombre, 'el nombre del cliente', 2, 100);
    const tipo = body.tipo === undefined || body.tipo === '' ? 'otro' : unoDe(body.tipo, TIPOS_B2B, 'El tipo de cliente');
    const contacto = textoOpcional(body.contacto, 80);
    let whatsapp: string | null = null;
    if (body.whatsapp !== undefined && body.whatsapp !== null && String(body.whatsapp).trim() !== '') {
      try {
        whatsapp = normalizarWhatsapp(body.whatsapp);
      } catch (error) {
        throw badRequest((error as Error).message);
      }
    }
    const nota = textoOpcional(body.nota, 240);
    const dias = validarDias(body.dias_semana);
    const hora = validarHora(body.hora_entrega);

    const planId = await db.tx(async (tx) => {
      const lineas = await validarItems(tx, ctx.cuentaId, body.items);
      const [plan] = await tx.query(
        `INSERT INTO pedidos_b2b (cuenta_id, cliente_nombre, tipo, contacto, whatsapp, nota, dias_semana, hora_entrega, activo, creado_por)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true,$9) RETURNING id`,
        [ctx.cuentaId, clienteNombre, tipo, contacto, whatsapp, nota, dias, hora, ctx.usuarioId],
      );
      await reemplazarItems(tx, ctx.cuentaId, plan.id, lineas);
      await asegurarEntregasSemana(tx, ctx.cuentaId, lunesDe(hoyBogota()));
      const total = redondear(lineas.reduce((s, l) => s + l.cantidad * l.precio_unitario, 0), 2);
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'b2b',
        accion: 'b2b.plan_creado',
        entidad: 'pedido_b2b',
        entidadId: plan.id,
        descripcion: `Creó el cliente fijo ${clienteNombre} (${tipo}) con entregas los días ${dias.join(', ')} a las ${hora}; total por entrega $${Math.round(total).toLocaleString('es-CO')}.`,
        datos: { dias_semana: dias, hora_entrega: hora, total_por_entrega: total },
      });
      return plan.id as string;
    });
    const planes = await listarPlanes(db, ctx.cuentaId);
    res.status(201).json({ plan: planes.find((p) => p.id === planId) });
  });

  router.patch('/b2b/planes/:id', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    await db.tx(async (tx) => {
      const [actual] = await tx.query('SELECT * FROM pedidos_b2b WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, param(req, 'id')]);
      if (!actual) throw notFound('No encontramos ese cliente fijo en tu panadería.');
      const clienteNombre = body.cliente_nombre !== undefined ? textoRequerido(body.cliente_nombre, 'el nombre del cliente', 2, 100) : actual.cliente_nombre;
      const tipo = body.tipo !== undefined ? unoDe(body.tipo, TIPOS_B2B, 'El tipo de cliente') : actual.tipo;
      const contacto = body.contacto !== undefined ? textoOpcional(body.contacto, 80) : (actual.contacto ?? null);
      let whatsapp: string | null = actual.whatsapp ?? null;
      if (body.whatsapp !== undefined) {
        if (body.whatsapp === null || String(body.whatsapp).trim() === '') whatsapp = null;
        else {
          try {
            whatsapp = normalizarWhatsapp(body.whatsapp);
          } catch (error) {
            throw badRequest((error as Error).message);
          }
        }
      }
      const nota = body.nota !== undefined ? textoOpcional(body.nota, 240) : (actual.nota ?? null);
      const dias = body.dias_semana !== undefined ? validarDias(body.dias_semana) : (actual.dias_semana as number[]).map(Number).sort((a, b) => a - b);
      const hora = body.hora_entrega !== undefined ? validarHora(body.hora_entrega) : actual.hora_entrega;
      const activo = body.activo !== undefined ? booleano(body.activo, 'El estado del cliente fijo') : Boolean(actual.activo);
      const lineas = body.items !== undefined ? await validarItems(tx, ctx.cuentaId, body.items) : null;

      const cambioProgramacion =
        JSON.stringify(dias) !== JSON.stringify((actual.dias_semana as number[]).map(Number).sort((a, b) => a - b)) ||
        hora !== actual.hora_entrega ||
        lineas !== null ||
        activo !== Boolean(actual.activo) ||
        clienteNombre !== actual.cliente_nombre;

      await tx.query(
        `UPDATE pedidos_b2b SET cliente_nombre = $3, tipo = $4, contacto = $5, whatsapp = $6, nota = $7,
                               dias_semana = $8, hora_entrega = $9, activo = $10, actualizado_en = now()
         WHERE cuenta_id = $1 AND id = $2`,
        [ctx.cuentaId, param(req, 'id'), clienteNombre, tipo, contacto, whatsapp, nota, dias, hora, activo],
      );
      if (lineas !== null) await reemplazarItems(tx, ctx.cuentaId, param(req, 'id'), lineas);

      if (cambioProgramacion) {
        // Los cambios aplican hacia adelante: se regeneran las entregas programadas de hoy en adelante.
        await eliminarEntregasFuturasProgramadas(tx, ctx.cuentaId, param(req, 'id'));
        if (activo) await asegurarEntregasSemana(tx, ctx.cuentaId, lunesDe(hoyBogota()));
        await auditar(tx, auditorDesdeUsuario(ctx), {
          categoria: 'b2b',
          accion: 'b2b.plan_actualizado',
          entidad: 'pedido_b2b',
          entidadId: param(req, 'id'),
          descripcion: `Actualizó el cliente fijo ${clienteNombre}${!activo ? ' y lo desactivó' : ''}. Las entregas programadas de hoy en adelante se regeneraron con la nueva programación.`,
          datos: { dias_semana: dias, hora_entrega: hora, activo },
        });
      }
    });
    const planes = await listarPlanes(db, ctx.cuentaId);
    res.json({ plan: planes.find((p) => p.id === param(req, 'id')) });
  });

  router.delete('/b2b/planes/:id', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    await db.tx(async (tx) => {
      const [actual] = await tx.query('SELECT * FROM pedidos_b2b WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, param(req, 'id')]);
      if (!actual) throw notFound('No encontramos ese cliente fijo en tu panadería.');
      const [{ entregadas }] = await tx.query<{ entregadas: number }>(
        `SELECT COUNT(*)::int AS entregadas FROM entregas_b2b WHERE cuenta_id = $1 AND pedido_b2b_id = $2 AND estado = 'entregada'`,
        [ctx.cuentaId, param(req, 'id')],
      );
      if (Number(entregadas) > 0) {
        throw conflict('Este cliente fijo ya tiene entregas realizadas. Desactívalo para dejar de programar entregas sin borrar su historial.');
      }
      await tx.query('DELETE FROM pedidos_b2b WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, param(req, 'id')]);
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'b2b',
        accion: 'b2b.plan_eliminado',
        entidad: 'pedido_b2b',
        entidadId: param(req, 'id'),
        descripcion: `Eliminó el cliente fijo ${actual.cliente_nombre} (aún no tenía entregas realizadas).`,
      });
    });
    res.json({ ok: true });
  });

  // ===================== ENTREGAS DE LA SEMANA =====================
  router.get('/b2b/entregas', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const ref = typeof req.query.semana === 'string' && req.query.semana ? req.query.semana : hoyBogota();
    if (!esFechaISO(ref)) throw badRequest('La fecha de la semana no es válida.');
    const datos = await obtenerEntregasSemana(db, ctx.cuentaId, ref);
    res.json({ ...datos, hoy: hoyBogota() });
  });

  router.patch('/b2b/entregas/:id', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    if (body.estado === undefined && body.pago_estado === undefined) {
      throw badRequest('Indica qué quieres cambiar de la entrega.');
    }
    if (body.estado !== undefined) {
      unoDe(body.estado, ['entregada', 'omitida', 'programada'] as const, 'El estado de la entrega');
    }
    if (body.pago_estado !== undefined) {
      unoDe(body.pago_estado, ['pendiente', 'pagada'] as const, 'El estado de pago');
    }
    if (body.medio_pago !== undefined) unoDe(body.medio_pago, MEDIOS_PAGO, 'El medio de pago');

    await db.tx(async (tx) => {
      const [entrega] = await tx.query(
        `SELECT e.*, p.cliente_nombre
         FROM entregas_b2b e JOIN pedidos_b2b p ON p.cuenta_id = e.cuenta_id AND p.id = e.pedido_b2b_id
         WHERE e.cuenta_id = $1 AND e.id = $2`,
        [ctx.cuentaId, param(req, 'id')],
      );
      if (!entrega) throw notFound('No encontramos esa entrega en tu panadería.');
      const hoy = hoyBogota();
      const fecha = textoFecha(entrega.fecha);
      const estadoNuevo = body.estado as 'entregada' | 'omitida' | 'programada' | undefined;

      if (estadoNuevo === 'entregada') {
        if (entrega.estado === 'entregada') throw conflict('Esta entrega ya fue marcada como entregada.');
        if (fecha > hoy) throw badRequest('Todavía no es el día de esta entrega. Solo puedes marcarla como entregada el día programado.');
        const items = await tx.query('SELECT * FROM entrega_b2b_items WHERE cuenta_id = $1 AND entrega_b2b_id = $2 ORDER BY nombre_producto', [
          ctx.cuentaId,
          param(req, 'id'),
        ]);
        if (items.length === 0) throw badRequest('La entrega no tiene productos. Edita el cliente fijo y vuelve a intentarlo.');
        const total = redondear(Number(entrega.total), 2);
        const pagoEstado = (body.pago_estado as 'pendiente' | 'pagada' | undefined) ?? 'pagada';
        const medio = (body.medio_pago as MedioPago | undefined) ?? 'efectivo';
        const [venta] = await tx.query(
          `INSERT INTO ventas (cuenta_id, fecha, medio_pago, total, origen, referencia_id, descripcion, registrado_por)
           VALUES ($1,$2,$3,$4,'b2b',$5,$6,$7) RETURNING id`,
          [ctx.cuentaId, fecha, medio, total, param(req, 'id'), `Entrega fija · ${entrega.cliente_nombre}`, ctx.usuarioId],
        );
        for (const item of items) {
          await tx.query(
            `INSERT INTO venta_items (cuenta_id, venta_id, producto_id, cantidad, precio_unitario, costo_unitario)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [ctx.cuentaId, venta.id, item.producto_id, item.cantidad, item.precio_unitario, item.costo_unitario],
          );
        }
        await tx.query(
          `UPDATE entregas_b2b
           SET estado = 'entregada', pago_estado = $3, venta_id = $4, entregado_en = now(), actualizado_en = now()
           WHERE cuenta_id = $1 AND id = $2`,
          [ctx.cuentaId, param(req, 'id'), pagoEstado, venta.id],
        );
        await auditar(tx, auditorDesdeUsuario(ctx), {
          categoria: 'b2b',
          accion: 'b2b.entrega_entregada',
          entidad: 'entrega_b2b',
          entidadId: param(req, 'id'),
          descripcion: `Entregó el pedido fijo de ${entrega.cliente_nombre} por $${Math.round(total).toLocaleString('es-CO')} (${medio}).${pagoEstado === 'pendiente' ? ' Quedó pendiente de pago.' : ''}`,
          datos: { venta_id: venta.id, total, medio_pago: medio, pago_estado: pagoEstado },
        });
        return;
      }

      if (entrega.estado === 'entregada') {
        if (estadoNuevo !== undefined) {
          throw conflict('Una entrega ya entregada no se puede cambiar de estado. Solo puedes actualizar si te pagaron o no.');
        }
        if (body.pago_estado !== undefined) {
          const pagoEstado = body.pago_estado as 'pendiente' | 'pagada';
          await tx.query(
            'UPDATE entregas_b2b SET pago_estado = $3, actualizado_en = now() WHERE cuenta_id = $1 AND id = $2',
            [ctx.cuentaId, param(req, 'id'), pagoEstado],
          );
          await auditar(tx, auditorDesdeUsuario(ctx), {
            categoria: 'b2b',
            accion: 'b2b.entrega_pago_actualizado',
            entidad: 'entrega_b2b',
            entidadId: param(req, 'id'),
            descripcion: `Marcó la entrega de ${entrega.cliente_nombre} (${fecha}) como ${pagoEstado === 'pagada' ? 'pagada' : 'pendiente de pago'}.`,
          });
        }
        return;
      }

      if (estadoNuevo !== undefined) {
        await tx.query(
          'UPDATE entregas_b2b SET estado = $3, actualizado_en = now() WHERE cuenta_id = $1 AND id = $2',
          [ctx.cuentaId, param(req, 'id'), estadoNuevo],
        );
        const texto = estadoNuevo === 'omitida' ? 'omitida (no se entregó)' : 'programada nuevamente';
        await auditar(tx, auditorDesdeUsuario(ctx), {
          categoria: 'b2b',
          accion: estadoNuevo === 'omitida' ? 'b2b.entrega_omitida' : 'b2b.entrega_reprogramada',
          entidad: 'entrega_b2b',
          entidadId: param(req, 'id'),
          descripcion: `Marcó la entrega de ${entrega.cliente_nombre} (${fecha}) como ${texto}.`,
        });
      } else {
        throw badRequest('Solo puedes cambiar el estado de pago de una entrega ya entregada.');
      }
    });
    res.json({ entrega: await obtenerEntrega(db, ctx.cuentaId, param(req, 'id')) });
  });

  return router;
}
