import { Router } from 'express';
import type { BaseDatos } from '../db/tipos';
import { badRequest, conflict, notFound, textoOpcional, textoRequerido } from '../lib/errores';
import { esFechaISO, esHora, fechaHoraBogota, hoyBogota, sumarDias } from '../lib/fechas';
import { generarTokenBaja, normalizarWhatsapp } from '../lib/seguridad';
import { auditar, auditorPublico } from '../services/auditoria';
import { listarProductos, obtenerConfig } from '../services/costos';
import { crearPedidoPublico } from '../services/pedidos';
import { fotoProducto } from '../services/fotos';
import { param } from '../lib/http';

const MENSAJE_CUENTA_NO_DISPONIBLE = 'Esta panadería no está disponible por ahora.';
const MENSAJE_PEDIDOS_PAUSADOS = 'Por ahora esta panadería no está recibiendo pedidos por este enlace. Escríbele por WhatsApp o pásate por el mostrador.';
const DIAS_RANGO_RECOGIDA = 7;
const MAX_POR_CONFIRMAR_POR_WHATSAPP = 3;
const MAX_POR_CONFIRMAR_POR_CUENTA = 30;
const MAX_UNIDADES_PEDIDO = 200;
const MAX_PRODUCTOS_DISTINTOS = 30;
const MAX_TOTAL_PEDIDO = 1500000;

// Límite sencillo en memoria por IP para frenar ráfagas de pedidos falsos.
// En Amplify cada instancia tiene su propio contador; se complementa con los topes en base de datos.
const VENTANA_IP_MS = 10 * 60 * 1000;
const MAX_PEDIDOS_POR_IP = 15;
const pedidosPorIp = new Map<string, number[]>();

/** Solo para pruebas: limpia el contador en memoria de pedidos por IP. */
export function reiniciarLimitePedidosPorIp(): void {
  pedidosPorIp.clear();
}

function permitirPedidoPorIp(ip: string, ahora = Date.now()): boolean {
  const previos = (pedidosPorIp.get(ip) ?? []).filter((t) => ahora - t < VENTANA_IP_MS);
  if (previos.length >= MAX_PEDIDOS_POR_IP) {
    pedidosPorIp.set(ip, previos);
    return false;
  }
  previos.push(ahora);
  pedidosPorIp.set(ip, previos);
  if (pedidosPorIp.size > 5000) {
    for (const [clave, marcas] of pedidosPorIp) {
      if (marcas.every((t) => ahora - t >= VENTANA_IP_MS)) pedidosPorIp.delete(clave);
    }
  }
  return true;
}

async function obtenerCuentaActiva(db: BaseDatos, cuentaId: string) {
  const [cuenta] = await db.query('SELECT id, nombre, estado FROM cuentas WHERE id = $1', [cuentaId]);
  if (!cuenta || cuenta.estado !== 'activa') {
    throw notFound(MENSAJE_CUENTA_NO_DISPONIBLE);
  }
  return { id: cuenta.id as string, nombre: cuenta.nombre as string };
}

function whatsappRequerido(valor: unknown, etiqueta = 'tu número de WhatsApp'): string {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    throw badRequest(`Escribe ${etiqueta}.`);
  }
  try {
    return normalizarWhatsapp(valor);
  } catch (error) {
    throw badRequest((error as Error).message);
  }
}

export function rutasPublicas(db: BaseDatos): Router {
  const router = Router();

  // Lo único que se expone de una cuenta al público para el registro de promociones: nombre y estado.
  // El QR es solo para que los vecinos se registren y reciban promociones.
  router.get('/cuentas/:cuentaId', async (req, res) => {
    const cuenta = await obtenerCuentaActiva(db, param(req, 'cuentaId'));
    res.json({
      cuenta: { id: cuenta.id, nombre: cuenta.nombre, activa: true },
    });
  });

  // Catálogo público para hacer pedidos por enlace (/p/{cuenta_id}).
  // Solo productos activos y datos públicos: nunca costos, recetas ni márgenes.
  router.get('/cuentas/:cuentaId/pedidos', async (req, res) => {
    const cuenta = await obtenerCuentaActiva(db, param(req, 'cuentaId'));
    const config = await obtenerConfig(db, cuenta.id);
    const activo = Boolean(config.pedidos_remotos_activo && config.whatsapp_pedidos);
    const hoy = hoyBogota();
    let productos: Array<{ id: string; nombre: string; categoria: string; precio_venta: number; foto: string }> = [];
    if (activo) {
      const lista = await listarProductos(db, cuenta.id, { soloActivos: true });
      productos = lista
        .map((p) => ({
          id: p.id,
          nombre: p.nombre,
          categoria: p.categoria,
          precio_venta: p.precio_venta,
          foto: fotoProducto(p.nombre, p.categoria),
        }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    }
    res.json({
      cuenta: { id: cuenta.id, nombre: cuenta.nombre, activa: true },
      pedidos_remotos_activo: activo,
      whatsapp_pedidos: config.whatsapp_pedidos,
      fecha_min: hoy,
      fecha_max: sumarDias(hoy, DIAS_RANGO_RECOGIDA),
      productos,
    });
  });

  // Pedido hecho desde el enlace público. Los precios y el total se calculan aquí con los
  // productos activos de la cuenta; lo que mande el cliente en precio/total se ignora.
  // El pedido entra como 'por_confirmar' y siempre se paga al recoger.
  router.post('/cuentas/:cuentaId/pedidos', async (req, res) => {
    const cuenta = await obtenerCuentaActiva(db, param(req, 'cuentaId'));
    const config = await obtenerConfig(db, cuenta.id);
    if (!config.pedidos_remotos_activo || !config.whatsapp_pedidos) {
      throw conflict(MENSAJE_PEDIDOS_PAUSADOS);
    }

    const ip = req.ip ?? req.socket.remoteAddress ?? 'desconocida';
    if (!permitirPedidoPorIp(ip)) {
      throw conflict('Recibimos muchos pedidos desde tu conexión en poco tiempo. Espera unos minutos o escríbele a la panadería por WhatsApp.');
    }

    const body = req.body ?? {};
    const nombre = textoRequerido(body.cliente_nombre, 'tu nombre', 2, 80);
    const whatsapp = whatsappRequerido(body.cliente_whatsapp);

    const hoy = hoyBogota();
    if (!body.fecha_recogida) {
      throw badRequest('Elige la fecha en que vas a recoger tu pedido.');
    }
    if (!esFechaISO(body.fecha_recogida)) {
      throw badRequest('La fecha de recogida no es válida.');
    }
    if (body.fecha_recogida < hoy || body.fecha_recogida > sumarDias(hoy, DIAS_RANGO_RECOGIDA)) {
      throw badRequest(`La fecha de recogida debe estar entre hoy y los próximos ${DIAS_RANGO_RECOGIDA} días.`);
    }

    let hora: string | null = null;
    if (body.hora_recogida !== undefined && body.hora_recogida !== null && body.hora_recogida !== '') {
      if (!esHora(body.hora_recogida)) throw badRequest('La hora estimada no es válida. Usa el formato HH:MM.');
      if (body.fecha_recogida === hoy && body.hora_recogida <= fechaHoraBogota().hora) {
        throw badRequest('La hora estimada ya pasó. Elige una hora más tarde o déjala vacía para recoger cuando puedas.');
      }
      hora = body.hora_recogida;
    }

    const nota = textoOpcional(body.nota, 240);
    if (!Array.isArray(body.items) || body.items.length === 0) {
      throw badRequest('Agrega al menos un producto al pedido.');
    }
    if (body.items.length > 120) throw badRequest('El pedido tiene demasiados productos.');

    const agrupados = new Map<string, number>();
    for (const item of body.items) {
      const id = typeof item?.producto_id === 'string' ? item.producto_id.trim() : '';
      const cantidad = Number(item?.cantidad);
      if (!id) throw badRequest('Hay un producto que no es válido.');
      if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > 99) {
        throw badRequest('Revisa las cantidades del pedido: deben ser números enteros entre 1 y 99.');
      }
      agrupados.set(id, (agrupados.get(id) ?? 0) + cantidad);
    }
    if (agrupados.size > MAX_PRODUCTOS_DISTINTOS) {
      throw badRequest('El pedido tiene demasiados productos distintos.');
    }
    let unidades = 0;
    for (const cantidad of agrupados.values()) {
      if (cantidad > 99) throw badRequest('Revisa las cantidades del pedido: máximo 99 por producto.');
      unidades += cantidad;
    }
    if (unidades > MAX_UNIDADES_PEDIDO) {
      throw badRequest('El pedido tiene demasiadas unidades para hacerlo por este enlace. Escríbele a la panadería por WhatsApp.');
    }
    const items = Array.from(agrupados.entries()).map(([producto_id, cantidad]) => ({ producto_id, cantidad }));

    const pedido = await db.tx(async (tx) => {
      const [porWhatsapp] = await tx.query(
        `SELECT COUNT(*)::int AS n FROM pedidos
         WHERE cuenta_id = $1 AND cliente_whatsapp = $2 AND estado = 'por_confirmar'`,
        [cuenta.id, whatsapp],
      );
      if (Number(porWhatsapp?.n ?? 0) >= MAX_POR_CONFIRMAR_POR_WHATSAPP) {
        throw conflict('Ya tienes pedidos esperando confirmación de esta panadería. Espera su respuesta por WhatsApp antes de hacer otro.');
      }
      const [recientes] = await tx.query(
        `SELECT COUNT(*)::int AS n FROM pedidos
         WHERE cuenta_id = $1 AND estado = 'por_confirmar' AND creado_en > now() - interval '24 hours'`,
        [cuenta.id],
      );
      if (Number(recientes?.n ?? 0) >= MAX_POR_CONFIRMAR_POR_CUENTA) {
        throw conflict('La panadería tiene muchos pedidos por confirmar en este momento. Inténtalo más tarde o escríbele por WhatsApp.');
      }
      const creado = await crearPedidoPublico(tx, cuenta.id, {
        cliente_nombre: nombre,
        cliente_whatsapp: whatsapp,
        fecha_recogida: body.fecha_recogida,
        hora_recogida: hora,
        nota,
        items,
      });
      if (creado.total > MAX_TOTAL_PEDIDO) {
        throw badRequest('El pedido supera el valor máximo permitido por este enlace. Escríbele a la panadería por WhatsApp.');
      }
      return creado;
    });

    res.status(201).json({ pedido, whatsapp_pedidos: config.whatsapp_pedidos });
  });

  // Solo CREA un cliente. No lista, no consulta, no actualiza clientes existentes.
  router.post('/cuentas/:cuentaId/clientes', async (req, res) => {
    const cuenta = await obtenerCuentaActiva(db, param(req, 'cuentaId'));
    const body = req.body ?? {};
    const nombre = textoRequerido(body.nombre, 'el nombre', 2, 80);
    if (body.acepta_promociones !== true) {
      throw badRequest('Para registrarte debes marcar la casilla de aceptación de promociones. Es obligatoria.');
    }
    let whatsapp: string;
    try {
      whatsapp = normalizarWhatsapp(body.whatsapp);
    } catch (error) {
      throw badRequest((error as Error).message);
    }
    const token = generarTokenBaja();

    try {
      const clienteId = await db.tx(async (tx) => {
        const [cliente] = await tx.query(
          `INSERT INTO clientes (cuenta_id, nombre, whatsapp, acepta_promociones, fecha_consentimiento, token_baja)
           VALUES ($1, $2, $3, true, now(), $4) RETURNING id`,
          [cuenta.id, nombre, whatsapp, token],
        );
        await auditar(tx, auditorPublico(cuenta.id), {
          categoria: 'clientes',
          accion: 'cliente.creado_publico',
          entidad: 'cliente',
          entidadId: cliente.id,
          descripcion: `${nombre} se registró desde el formulario público y aceptó recibir promociones.`,
        });
        return cliente.id as string;
      });
      void clienteId;
    } catch (error: any) {
      if (error?.code === '23505') {
        throw conflict('Este número ya está registrado o fue dado de baja. Si ya recibías promociones, no necesitas volver a registrarte.');
      }
      throw error;
    }

    res.status(201).json({
      mensaje: '¡Listo! Ya estás en la lista para recibir promociones de tu panadería.',
    });
  });

  router.get('/baja/:token', async (req, res) => {
    const token = param(req, 'token');
    const [fila] = await db.query(
      `SELECT c.acepta_promociones, c.fecha_baja, p.nombre AS panaderia
       FROM clientes c JOIN cuentas p ON p.id = c.cuenta_id
       WHERE c.token_baja = $1`,
      [token],
    );
    if (!fila) throw notFound('Este enlace de baja ya no es válido.');
    res.json({ panaderia: fila.panaderia, ya_dado_de_baja: !fila.acepta_promociones });
  });

  router.post('/baja/:token', async (req, res) => {
    const token = param(req, 'token');
    const [fila] = await db.query(
      `SELECT c.id, c.cuenta_id, c.acepta_promociones, c.nombre, p.nombre AS panaderia
       FROM clientes c JOIN cuentas p ON p.id = c.cuenta_id
       WHERE c.token_baja = $1`,
      [token],
    );
    if (!fila) throw notFound('Este enlace de baja ya no es válido.');
    if (fila.acepta_promociones) {
      await db.tx(async (tx) => {
        await tx.query(
          `UPDATE clientes SET acepta_promociones = false, fecha_baja = now(), actualizado_en = now()
           WHERE cuenta_id = $1 AND id = $2`,
          [fila.cuenta_id, fila.id],
        );
        await auditar(tx, auditorPublico(fila.cuenta_id), {
          categoria: 'clientes',
          accion: 'cliente.baja_publica',
          entidad: 'cliente',
          entidadId: fila.id,
          descripcion: `${fila.nombre} pidió la baja de promociones desde el enlace de su mensaje.`,
        });
      });
    }
    res.json({
      mensaje: 'Listo. No volverás a recibir promociones de esta panadería.',
      panaderia: fila.panaderia,
    });
  });

  return router;
}
