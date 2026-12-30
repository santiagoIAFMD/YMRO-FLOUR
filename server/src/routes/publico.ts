import { Router } from 'express';
import type { BaseDatos } from '../db/tipos';
import { badRequest, conflict, notFound, textoRequerido } from '../lib/errores';
import { generarTokenBaja, normalizarWhatsapp } from '../lib/seguridad';
import { auditar, auditorPublico } from '../services/auditoria';
import { param } from '../lib/http';

const MENSAJE_CUENTA_NO_DISPONIBLE = 'Esta panadería no está disponible por ahora.';

async function obtenerCuentaActiva(db: BaseDatos, cuentaId: string) {
  const [cuenta] = await db.query('SELECT id, nombre, estado FROM cuentas WHERE id = $1', [cuentaId]);
  if (!cuenta || cuenta.estado !== 'activa') {
    throw notFound(MENSAJE_CUENTA_NO_DISPONIBLE);
  }
  return { id: cuenta.id as string, nombre: cuenta.nombre as string };
}

export function rutasPublicas(db: BaseDatos): Router {
  const router = Router();

  // Lo único que se expone de una cuenta al público: nombre y estado.
  // El QR es solo para que los vecinos se registren y reciban promociones.
  router.get('/cuentas/:cuentaId', async (req, res) => {
    const cuenta = await obtenerCuentaActiva(db, param(req, 'cuentaId'));
    res.json({
      cuenta: { id: cuenta.id, nombre: cuenta.nombre, activa: true },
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
