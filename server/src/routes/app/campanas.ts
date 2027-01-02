import { Router } from 'express';
import type { BaseDatos, Consultable } from '../../db/tipos';
import { contextoUsuario, requiereSesion } from '../../lib/auth';
import {
  badRequest,
  booleano,
  notFound,
  numeroRequerido,
  redondear,
  textoRequerido,
} from '../../lib/errores';
import { hoyBogota } from '../../lib/fechas';
import { auditar, auditorDesdeUsuario } from '../../services/auditoria';
import { mapaCostos, obtenerConfig } from '../../services/costos';
import { param } from '../../lib/http';

async function contarCampanasHoy(q: Consultable, cuentaId: string): Promise<number> {
  const [fila] = await q.query(
    `SELECT COUNT(*)::int AS n FROM campanas
     WHERE cuenta_id = $1 AND (creado_en AT TIME ZONE 'America/Bogota')::date = $2`,
    [cuentaId, hoyBogota()],
  );
  return Number(fila?.n ?? 0);
}

async function obtenerDetalleCampana(q: Consultable, cuentaId: string, campanaId: string) {
  const [fila] = await q.query(
    `SELECT c.*, p.nombre AS producto_nombre
     FROM campanas c JOIN productos p ON p.cuenta_id = c.cuenta_id AND p.id = c.producto_id
     WHERE c.cuenta_id = $1 AND c.id = $2`,
    [cuentaId, campanaId],
  );
  if (!fila) throw notFound('No encontramos esa campaña en tu panadería.');
  const destinatarios = await q.query(
    `SELECT d.id, d.cliente_id, d.ya_enviado, d.enviado_en,
            cl.nombre AS cliente_nombre, cl.whatsapp, cl.token_baja
     FROM campana_destinatarios d
     JOIN clientes cl ON cl.cuenta_id = d.cuenta_id AND cl.id = d.cliente_id
     WHERE d.cuenta_id = $1 AND d.campana_id = $2
     ORDER BY cl.nombre ASC`,
    [cuentaId, campanaId],
  );
  const costos = await mapaCostos(q, cuentaId);
  const costoUnitario = costos.get(fila.producto_id)?.costo_unitario ?? 0;
  const unidadesVendidas = Number(fila.unidades_vendidas ?? 0);
  const precioPromo = Number(fila.precio_promocional_unidad);
  const utilidadSobrante = redondear(unidadesVendidas * (precioPromo - costoUnitario), 2);
  const config = await obtenerConfig(q, cuentaId);
  const campanasHoy = await contarCampanasHoy(q, cuentaId);

  return {
    campana: {
      id: fila.id,
      producto_id: fila.producto_id,
      producto_nombre: fila.producto_nombre,
      texto: fila.texto,
      unidades_ofrecidas: Number(fila.unidades_ofrecidas),
      cupos: Number(fila.cupos),
      cantidad_por_paquete: Number(fila.cantidad_por_paquete),
      precio_paquete: Number(fila.precio_paquete),
      precio_promocional_unidad: precioPromo,
      unidades_vendidas: unidadesVendidas,
      creado_en: fila.creado_en instanceof Date ? fila.creado_en.toISOString() : fila.creado_en,
      actualizado_en: fila.actualizado_en instanceof Date ? fila.actualizado_en.toISOString() : fila.actualizado_en,
    },
    destinatarios: destinatarios.map((d) => ({
      id: d.id,
      cliente_id: d.cliente_id,
      cliente_nombre: d.cliente_nombre,
      whatsapp: d.whatsapp,
      token_baja: d.token_baja,
      ya_enviado: Boolean(d.ya_enviado),
      enviado_en: d.enviado_en ? (d.enviado_en instanceof Date ? d.enviado_en.toISOString() : d.enviado_en) : null,
    })),
    costo_unitario: costoUnitario,
    utilidad_sobrante: utilidadSobrante,
    total_destinatarios: destinatarios.length,
    enviados: destinatarios.filter((d) => d.ya_enviado).length,
    campanas_hoy: campanasHoy,
    limite_campanas_dia: config.limite_campanas_dia,
    aviso_muchos_chats: destinatarios.length > 10,
  };
}

export function rutasCampanas(db: BaseDatos): Router {
  const router = Router();

  router.get('/campanas', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const config = await obtenerConfig(db, ctx.cuentaId);
    const filas = await db.query(
      `SELECT c.*, p.nombre AS producto_nombre,
              COUNT(d.id)::int AS total_destinatarios,
              COUNT(d.id) FILTER (WHERE d.ya_enviado)::int AS enviados
       FROM campanas c
       JOIN productos p ON p.cuenta_id = c.cuenta_id AND p.id = c.producto_id
       LEFT JOIN campana_destinatarios d ON d.cuenta_id = c.cuenta_id AND d.campana_id = c.id
       WHERE c.cuenta_id = $1
       GROUP BY c.id, p.nombre
       ORDER BY c.creado_en DESC
       LIMIT 100`,
      [ctx.cuentaId],
    );
    const costos = await mapaCostos(db, ctx.cuentaId);
    const campanasHoy = await contarCampanasHoy(db, ctx.cuentaId);
    const [{ aceptan }] = await db.query<{ aceptan: number }>(
      'SELECT COUNT(*)::int AS aceptan FROM clientes WHERE cuenta_id = $1 AND acepta_promociones = true AND fecha_baja IS NULL',
      [ctx.cuentaId],
    );
    res.json({
      campanas: filas.map((c) => {
        const costo = costos.get(c.producto_id)?.costo_unitario ?? 0;
        const unidades = Number(c.unidades_vendidas ?? 0);
        return {
          id: c.id,
          producto_id: c.producto_id,
          producto_nombre: c.producto_nombre,
          texto: c.texto,
          precio_promocional_unidad: Number(c.precio_promocional_unidad),
          unidades_ofrecidas: Number(c.unidades_ofrecidas),
          unidades_vendidas: unidades,
          costo_unitario: costo,
          utilidad_sobrante: redondear(unidades * (Number(c.precio_promocional_unidad) - costo), 2),
          total_destinatarios: Number(c.total_destinatarios),
          enviados: Number(c.enviados),
          creado_en: c.creado_en instanceof Date ? c.creado_en.toISOString() : c.creado_en,
        };
      }),
      campanas_hoy: campanasHoy,
      limite_campanas_dia: config.limite_campanas_dia,
      clientes_aceptan: Number(aceptan),
    });
  });

  router.post('/campanas', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const productoId = typeof body.producto_id === 'string' ? body.producto_id : '';
    const unidadesOfrecidas = numeroRequerido(body.unidades_ofrecidas, 'Las unidades disponibles', { min: 1, max: 100000, entero: true });
    const cupos =
      body.cupos === undefined || body.cupos === null || body.cupos === ''
        ? 0
        : numeroRequerido(body.cupos, 'La cantidad de clientes', { min: 0, max: 10000, entero: true });
    const cantidadPaquete = numeroRequerido(body.cantidad_por_paquete, 'La cantidad por persona', { min: 1, max: 10000, entero: true });
    const precioPaquete = redondear(numeroRequerido(body.precio_paquete, 'El precio del paquete', { min: 0, max: 100000000 }), 2);
    const texto = textoRequerido(body.texto, 'el mensaje de la campaña', 5, 1200);
    const precioUnitario = redondear(precioPaquete / cantidadPaquete, 4);

    if (!Array.isArray(body.cliente_ids) || body.cliente_ids.length === 0) {
      throw badRequest('Elige al menos un cliente que haya aceptado promociones.');
    }
    const ids = Array.from(new Set(body.cliente_ids.filter((x: unknown) => typeof x === 'string' && x.trim() !== '').map((x: string) => x.trim()))) as string[];
    if (ids.length === 0) throw badRequest('Elige al menos un cliente que haya aceptado promociones.');
    if (ids.length > 1000) throw badRequest('Demasiados destinatarios para una sola campaña.');

    const campanaId = await db.tx(async (tx) => {
      const costos = await mapaCostos(tx, ctx.cuentaId);
      const producto = costos.get(productoId);
      if (!producto) throw badRequest('Elige un producto de tu panadería para la campaña.');
      if (producto.costo_unitario >= producto.precio_venta) {
        // No se bloquea: solo es información para que el dueño sepa que el margen está mal.
        void producto;
      }

      // Solo clientes de ESTA cuenta, con consentimiento vigente.
      const marcadores = ids.map((_, i) => `$${i + 2}`).join(',');
      const validos = await tx.query(
        `SELECT id FROM clientes
         WHERE cuenta_id = $1 AND id::text IN (${marcadores}) AND acepta_promociones = true AND fecha_baja IS NULL`,
        [ctx.cuentaId, ...ids],
      );
      const validosSet = new Set(validos.map((v) => String(v.id)));
      if (validosSet.size !== ids.length) {
        throw badRequest('Algunos clientes seleccionados ya no aceptan promociones o no pertenecen a esta panadería. Actualiza la lista e inténtalo de nuevo.');
      }

      const campanasAntes = await contarCampanasHoy(tx, ctx.cuentaId);
      const [campana] = await tx.query(
        `INSERT INTO campanas (cuenta_id, producto_id, texto, unidades_ofrecidas, cupos, cantidad_por_paquete,
                               precio_paquete, precio_promocional_unidad, unidades_vendidas, creado_por)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,0,$9) RETURNING id`,
        [ctx.cuentaId, productoId, texto, unidadesOfrecidas, cupos, cantidadPaquete, precioPaquete, precioUnitario, ctx.usuarioId],
      );
      for (const clienteId of ids) {
        await tx.query(
          'INSERT INTO campana_destinatarios (cuenta_id, campana_id, cliente_id) VALUES ($1,$2,$3)',
          [ctx.cuentaId, campana.id, clienteId],
        );
      }
      const config = await obtenerConfig(tx, ctx.cuentaId);
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'campanas',
        accion: 'campana.generada',
        entidad: 'campana',
        entidadId: campana.id,
        descripcion: `Generó una campaña de sobrante de ${producto.nombre} para ${ids.length} cliente(s): ${unidadesOfrecidas} disponibles, ${cantidadPaquete} por $${Math.round(precioPaquete).toLocaleString('es-CO')}.`,
        datos: {
          producto_id: productoId,
          destinatarios: ids.length,
          precio_promocional_unidad: precioUnitario,
          campanas_previas_hoy: campanasAntes,
          limite_recomendado: config.limite_campanas_dia,
        },
      });
      return campana.id as string;
    });

    const detalle = await obtenerDetalleCampana(db, ctx.cuentaId, campanaId);
    const config = await obtenerConfig(db, ctx.cuentaId);
    // Si ya había al menos el límite recomendado antes de esta campaña, esta se pasa del límite.
    const avisoLimite = detalle.campanas_hoy > config.limite_campanas_dia;
    res.status(201).json({ ...detalle, aviso_limite: avisoLimite });
  });

  router.get('/campanas/:id', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const detalle = await obtenerDetalleCampana(db, ctx.cuentaId, param(req, 'id'));
    res.json(detalle);
  });

  router.patch('/campanas/:id/destinatarios/:destId', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const yaEnviado = booleano(req.body?.ya_enviado, 'El estado de envío');
    const [fila] = await db.query(
      `UPDATE campana_destinatarios
       SET ya_enviado = $4, enviado_en = CASE WHEN $4 THEN COALESCE(enviado_en, now()) ELSE NULL END
       WHERE cuenta_id = $1 AND campana_id = $2 AND id = $3
       RETURNING id, ya_enviado, enviado_en`,
      [ctx.cuentaId, param(req, 'id'), param(req, 'destId'), yaEnviado],
    );
    if (!fila) throw notFound('No encontramos ese destinatario en la campaña.');
    res.json({
      destinatario: {
        id: fila.id,
        ya_enviado: Boolean(fila.ya_enviado),
        enviado_en: fila.enviado_en instanceof Date ? fila.enviado_en.toISOString() : fila.enviado_en,
      },
    });
  });

  router.patch('/campanas/:id', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const unidades = numeroRequerido(req.body?.unidades_vendidas, 'Las unidades vendidas', { min: 0, max: 100000, entero: true });
    const resultado = await db.tx(async (tx) => {
      const [campana] = await tx.query('SELECT * FROM campanas WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, param(req, 'id')]);
      if (!campana) throw notFound('No encontramos esa campaña en tu panadería.');
      if (unidades > Number(campana.unidades_ofrecidas)) {
        throw badRequest(`Las unidades vendidas no pueden superar las ofrecidas (${campana.unidades_ofrecidas}).`);
      }
      await tx.query(
        'UPDATE campanas SET unidades_vendidas = $3, actualizado_en = now() WHERE cuenta_id = $1 AND id = $2',
        [ctx.cuentaId, param(req, 'id'), unidades],
      );
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'campanas',
        accion: 'campana.sobrante_actualizado',
        entidad: 'campana',
        entidadId: param(req, 'id'),
        descripcion: `Marcó ${unidades} unidad(es) vendidas por la campaña de sobrante.`,
      });
    });
    void resultado;
    res.json(await obtenerDetalleCampana(db, ctx.cuentaId, param(req, 'id')));
  });

  return router;
}
