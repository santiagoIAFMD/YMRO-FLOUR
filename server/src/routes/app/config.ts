import { Router } from 'express';
import type { BaseDatos } from '../../db/tipos';
import { requiereDueno, requiereSesion } from '../../lib/auth';
import { badRequest } from '../../lib/errores';
import { auditar, auditorDesdeUsuario } from '../../services/auditoria';
import { obtenerConfig } from '../../services/costos';
import { contextoUsuario } from '../../lib/auth';

export function rutasConfig(db: BaseDatos): Router {
  const router = Router();

  router.get('/config', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    res.json({ config: await obtenerConfig(db, ctx.cuentaId) });
  });

  router.patch('/config', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    let limite: number | null = null;
    let margen: number | null = null;
    if (body.limite_campanas_dia !== undefined) {
      limite = Number(body.limite_campanas_dia);
      if (!Number.isInteger(limite) || limite < 0 || limite > 10) {
        throw badRequest('El límite recomendado debe ser un número entero entre 0 y 10.');
      }
    }
    if (body.margen_minimo_porcentaje !== undefined) {
      margen = Number(body.margen_minimo_porcentaje);
      if (!Number.isFinite(margen) || margen < 0 || margen > 90) {
        throw badRequest('El margen mínimo debe estar entre 0 % y 90 %.');
      }
    }
    if (limite === null && margen === null) throw badRequest('No hay cambios para guardar.');

    await db.tx(async (tx) => {
      await obtenerConfig(tx, ctx.cuentaId);
      if (limite !== null) {
        await tx.query('UPDATE configuracion_cuenta SET limite_campanas_dia = $2, actualizado_en = now() WHERE cuenta_id = $1', [ctx.cuentaId, limite]);
      }
      if (margen !== null) {
        await tx.query('UPDATE configuracion_cuenta SET margen_minimo_porcentaje = $2, actualizado_en = now() WHERE cuenta_id = $1', [ctx.cuentaId, margen]);
      }
      const partes: string[] = [];
      if (limite !== null) partes.push(`límite recomendado de campañas al día: ${limite}`);
      if (margen !== null) partes.push(`margen mínimo saludable: ${margen} %`);
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'config',
        accion: 'config.actualizada',
        entidad: 'configuracion_cuenta',
        entidadId: ctx.cuentaId,
        descripcion: `Ajustó ${partes.join(' y ')}.`,
      });
    });

    res.json({ config: await obtenerConfig(db, ctx.cuentaId) });
  });

  return router;
}
