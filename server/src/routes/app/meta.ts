import { Router } from 'express';
import type { BaseDatos } from '../../db/tipos';
import { contextoUsuario, requiereDueno } from '../../lib/auth';
import { badRequest, numeroRequerido, redondear, unoDe } from '../../lib/errores';
import { esFechaISO, hoyBogota, lunesDe } from '../../lib/fechas';
import { auditar, auditorDesdeUsuario } from '../../services/auditoria';
import { obtenerMetaSemana } from '../../services/meta';

export function rutasMeta(db: BaseDatos): Router {
  const router = Router();

  router.get('/meta', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const ref = typeof req.query.semana === 'string' && req.query.semana ? req.query.semana : hoyBogota();
    if (!esFechaISO(ref)) throw badRequest('La fecha de la semana no es válida.');
    res.json(await obtenerMetaSemana(db, ctx.cuentaId, ref));
  });

  router.put('/meta', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const monto = redondear(numeroRequerido(body.monto, 'La meta semanal', { min: 1, max: 999999999 }), 2);
    const tipo = body.tipo === undefined || body.tipo === '' ? 'ventas' : unoDe(body.tipo, ['ventas', 'utilidad'] as const, 'El tipo de meta');
    const semanaInicio = lunesDe(hoyBogota());

    await db.tx(async (tx) => {
      const [anterior] = await tx.query('SELECT * FROM metas_semanales WHERE cuenta_id = $1 AND semana_inicio = $2', [ctx.cuentaId, semanaInicio]);
      await tx.query(
        `INSERT INTO metas_semanales (cuenta_id, semana_inicio, tipo, monto, actualizado_por)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (cuenta_id, semana_inicio) DO UPDATE SET
           tipo = EXCLUDED.tipo, monto = EXCLUDED.monto, actualizado_por = EXCLUDED.actualizado_por, actualizado_en = now()`,
        [ctx.cuentaId, semanaInicio, tipo, monto, ctx.usuarioId],
      );
      const etiqueta = tipo === 'ventas' ? 'ventas' : 'utilidad disponible (ventas menos gastos)';
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'meta',
        accion: 'meta.actualizada',
        entidad: 'meta_semanal',
        entidadId: semanaInicio,
        descripcion: anterior && Number(anterior.monto) !== monto
          ? `Cambió la meta de ${etiqueta} de la semana del ${semanaInicio} de $${Math.round(Number(anterior.monto)).toLocaleString('es-CO')} a $${Math.round(monto).toLocaleString('es-CO')}.`
          : `Definió la meta de ${etiqueta} de la semana del ${semanaInicio} en $${Math.round(monto).toLocaleString('es-CO')}.`,
        datos: { monto_anterior: anterior ? Number(anterior.monto) : null, monto_nuevo: monto, tipo },
      });
    });

    res.json(await obtenerMetaSemana(db, ctx.cuentaId, semanaInicio));
  });

  return router;
}
