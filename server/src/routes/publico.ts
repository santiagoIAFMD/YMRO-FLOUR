import { Router } from 'express';
import type { BaseDatos } from '../db/tipos';
import { badRequest, conflict, notFound, textoOpcional, textoRequerido, unoDe } from '../lib/errores';
import { esFechaISO, esHora, hoyBogota, sumarDias } from '../lib/fechas';
import { generarCodigoPedido, generarTokenBaja, normalizarWhatsapp } from '../lib/seguridad';
import { auditar, auditorPublico } from '../services/auditoria';
import { listarProductos } from '../services/costos';
import { param } from '../lib/http';

const MENSAJE_CUENTA_NO_DISPONIBLE = 'Esta panadería no está recibiendo pedidos por ahora.';

async function obtenerCuentaActiva(db: BaseDatos, cuentaId: string) {
  const [cuenta] = await db.query('SELECT id, nombre, estado FROM cuentas WHERE id = $1', [cuentaId]);
  if (!cuenta || cuenta.estado !== 'activa') {
    throw notFound(MENSAJE_CUENTA_NO_DISPONIBLE);
  }
  return { id: cuenta.id as string, nombre: cuenta.nombre as string };
}

export function rutasPublicas(db: BaseDatos): Router {
  const router = Router();

  // Lo único que se expone de una cuenta al público: nombre, estado y menú activo sin costos.
  router.get('/cuentas/:cuentaId', async (req, res) => {
    const cuenta = await obtenerCuentaActiva(db, param(req, 'cuentaId'));
    const productos = await listarProductos(db, cuenta.id, { soloActivos: true });
    res.json({
      cuenta: { id: cuenta.id, nombre: cuenta.nombre, activa: true },
      productos: productos.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        categoria: p.categoria,
        precio_venta: p.precio_venta,
      })),
    });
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

  // Solo CREA un pedido para recoger. Precios y productos se validan en el servidor.
  router.post('/cuentas/:cuentaId/pedidos', async (req, res) => {
    const cuenta = await obtenerCuentaActiva(db, param(req, 'cuentaId'));
    const body = req.body ?? {};
    const clienteNombre = textoRequerido(body.cliente_nombre, 'tu nombre', 2, 80);
    let clienteWhatsapp: string | null = null;
    if (body.cliente_whatsapp !== undefined && body.cliente_whatsapp !== null && String(body.cliente_whatsapp).trim() !== '') {
      try {
        clienteWhatsapp = normalizarWhatsapp(body.cliente_whatsapp);
      } catch (error) {
        throw badRequest((error as Error).message);
      }
    }
    const hoy = hoyBogota();
    const fechaRecogida = body.fecha_recogida === undefined || body.fecha_recogida === null || body.fecha_recogida === ''
      ? hoy
      : body.fecha_recogida;
    if (!esFechaISO(fechaRecogida)) throw badRequest('La fecha de recogida no es válida.');
    if (fechaRecogida < hoy || fechaRecogida > sumarDias(hoy, 7)) {
      throw badRequest('Puedes hacer pedidos para recoger entre hoy y los próximos 7 días.');
    }
    if (!esHora(body.hora_recogida)) throw badRequest('Elige la hora a la que vas a recoger tu pedido.');
    const pagoEstado = unoDe(body.pago_estado, ['al_recoger', 'pagado'] as const, 'La forma de pago');
    const medioPago = unoDe(body.medio_pago, ['efectivo', 'nequi', 'daviplata', 'transferencia'] as const, 'El medio de pago');
    const nota = textoOpcional(body.nota, 240);

    if (!Array.isArray(body.items) || body.items.length === 0) {
      throw badRequest('Agrega al menos un producto a tu pedido.');
    }
    const agrupados = new Map<string, number>();
    for (const item of body.items) {
      const id = typeof item?.producto_id === 'string' ? item.producto_id : '';
      const cantidad = Number(item?.cantidad);
      if (!id) throw badRequest('Hay un producto que no es válido.');
      if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > 999) {
        throw badRequest('Revisa las cantidades de tu pedido.');
      }
      agrupados.set(id, (agrupados.get(id) ?? 0) + cantidad);
    }

    const productos = await listarProductos(db, cuenta.id, { soloActivos: true });
    const porId = new Map(productos.map((p) => [p.id, p]));
    const lineas: Array<{ producto_id: string; nombre_producto: string; cantidad: number; precio_unitario: number; costo_unitario: number }> = [];
    let total = 0;
    for (const [productoId, cantidad] of agrupados) {
      const producto = porId.get(productoId);
      if (!producto) throw badRequest('Uno de los productos ya no está disponible. Actualiza tu pedido e inténtalo de nuevo.');
      lineas.push({
        producto_id: producto.id,
        nombre_producto: producto.nombre,
        cantidad,
        precio_unitario: producto.precio_venta,
        costo_unitario: producto.costo_unitario,
      });
      total += cantidad * producto.precio_venta;
    }
    total = Math.round(total * 100) / 100;

    const resultado = await db.tx(async (tx) => {
      let codigo = '';
      for (let intento = 0; intento < 10; intento++) {
        const candidato = generarCodigoPedido();
        const [existe] = await tx.query('SELECT 1 FROM pedidos WHERE cuenta_id = $1 AND codigo = $2', [cuenta.id, candidato]);
        if (!existe) {
          codigo = candidato;
          break;
        }
      }
      if (!codigo) throw new Error('No se pudo generar el código del pedido.');
      const [pedido] = await tx.query(
        `INSERT INTO pedidos (cuenta_id, codigo, cliente_nombre, cliente_whatsapp, fecha_recogida, hora_recogida,
                              pago_estado, medio_pago, estado, nota, total, origen)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pendiente',$9,$10,'publico') RETURNING id`,
        [cuenta.id, codigo, clienteNombre, clienteWhatsapp, fechaRecogida, body.hora_recogida, pagoEstado, medioPago, nota, total],
      );
      for (const l of lineas) {
        await tx.query(
          `INSERT INTO pedido_items (cuenta_id, pedido_id, producto_id, nombre_producto, cantidad, precio_unitario, costo_unitario)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [cuenta.id, pedido.id, l.producto_id, l.nombre_producto, l.cantidad, l.precio_unitario, l.costo_unitario],
        );
      }
      await auditar(tx, auditorPublico(cuenta.id), {
        categoria: 'pedidos',
        accion: 'pedido.creado_publico',
        entidad: 'pedido',
        entidadId: pedido.id,
        descripcion: `${clienteNombre} hizo un pedido para recoger (${codigo}) por $${Math.round(total).toLocaleString('es-CO')}.`,
      });
      return { codigo, pedidoId: pedido.id as string };
    });

    res.status(201).json({
      codigo: resultado.codigo,
      total,
      fecha_recogida: fechaRecogida,
      hora_recogida: body.hora_recogida,
      mensaje: '¡Pedido recibido! Muéstrale este código al panadero cuando vayas a recogerlo.',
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
