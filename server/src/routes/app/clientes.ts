import { Router } from 'express';
import type { BaseDatos } from '../../db/tipos';
import { contextoUsuario, requiereSesion } from '../../lib/auth';
import { notFound } from '../../lib/errores';
import { auditar, auditorDesdeUsuario } from '../../services/auditoria';
import { param } from '../../lib/http';

function mapearCliente(c: Record<string, any>) {
  return {
    id: c.id,
    nombre: c.nombre,
    whatsapp: c.whatsapp,
    acepta_promociones: Boolean(c.acepta_promociones),
    destacado: Boolean(c.destacado),
    fecha_consentimiento: c.fecha_consentimiento instanceof Date ? c.fecha_consentimiento.toISOString() : c.fecha_consentimiento,
    fecha_baja: c.fecha_baja ? (c.fecha_baja instanceof Date ? c.fecha_baja.toISOString() : c.fecha_baja) : null,
    creado_en: c.creado_en instanceof Date ? c.creado_en.toISOString() : c.creado_en,
  };
}

export function rutasClientes(db: BaseDatos): Router {
  const router = Router();

  router.get('/clientes', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const filas = await db.query(
      `SELECT id, nombre, whatsapp, acepta_promociones, destacado, fecha_consentimiento, fecha_baja, creado_en
       FROM clientes WHERE cuenta_id = $1 ORDER BY destacado DESC, nombre ASC`,
      [ctx.cuentaId],
    );
    const clientes = filas.map(mapearCliente);
    res.json({
      clientes,
      stats: {
        total: clientes.length,
        aceptan: clientes.filter((c) => c.acepta_promociones && !c.fecha_baja).length,
        bajas: clientes.filter((c) => !c.acepta_promociones).length,
      },
    });
  });

  router.patch('/clientes/:id/destacado', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const destacado = req.body?.destacado === true;
    const cliente = await db.tx(async (tx) => {
      const [fila] = await tx.query('SELECT * FROM clientes WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, param(req, 'id')]);
      if (!fila) throw notFound('No encontramos ese cliente.');
      const [actualizado] = await tx.query(
        'UPDATE clientes SET destacado = $3, actualizado_en = now() WHERE cuenta_id = $1 AND id = $2 RETURNING *',
        [ctx.cuentaId, fila.id, destacado],
      );
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'clientes',
        accion: destacado ? 'cliente.destacado' : 'cliente.destacado_quitado',
        entidad: 'cliente',
        entidadId: fila.id,
        descripcion: destacado
          ? `Destacó a ${fila.nombre}. Quedará de primero en la lista, sin quedar elegido para las promociones.`
          : `Quitó a ${fila.nombre} de los clientes destacados.`,
      });
      return actualizado;
    });
    res.json({ cliente: mapearCliente(cliente) });
  });

  router.patch('/clientes/:id/baja', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const cliente = await db.tx(async (tx) => {
      const [fila] = await tx.query('SELECT * FROM clientes WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, param(req, 'id')]);
      if (!fila) throw notFound('No encontramos ese cliente en tu panadería.');
      if (!fila.acepta_promociones) return fila;
      const [actualizado] = await tx.query(
        `UPDATE clientes SET acepta_promociones = false, fecha_baja = now(), actualizado_en = now()
         WHERE cuenta_id = $1 AND id = $2 RETURNING *`,
        [ctx.cuentaId, fila.id],
      );
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'clientes',
        accion: 'cliente.baja_manual',
        entidad: 'cliente',
        entidadId: fila.id,
        descripcion: `Dio de baja a ${fila.nombre} de la lista de promociones.`,
      });
      return actualizado;
    });
    res.json({ cliente: mapearCliente(cliente) });
  });

  // Reactivación manual: el dueño confirma que el cliente volvió a pedir promociones.
  router.patch('/clientes/:id/reactivar', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const cliente = await db.tx(async (tx) => {
      const [fila] = await tx.query('SELECT * FROM clientes WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, param(req, 'id')]);
      if (!fila) throw notFound('No encontramos ese cliente en tu panadería.');
      if (fila.acepta_promociones && !fila.fecha_baja) return fila;
      const [actualizado] = await tx.query(
        `UPDATE clientes SET acepta_promociones = true, fecha_baja = NULL, fecha_consentimiento = now(), actualizado_en = now()
         WHERE cuenta_id = $1 AND id = $2 RETURNING *`,
        [ctx.cuentaId, fila.id],
      );
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'clientes',
        accion: 'cliente.reactivado_manual',
        entidad: 'cliente',
        entidadId: fila.id,
        descripcion: `Reactivó manualmente a ${fila.nombre} en la lista de promociones (confirmó que el cliente lo pidió).`,
      });
      return actualizado;
    });
    res.json({ cliente: mapearCliente(cliente) });
  });

  return router;
}
