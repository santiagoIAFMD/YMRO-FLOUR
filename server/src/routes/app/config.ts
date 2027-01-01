import { Router } from 'express';
import type { BaseDatos } from '../../db/tipos';
import { requiereDueno, requiereSesion } from '../../lib/auth';
import { badRequest, booleano } from '../../lib/errores';
import { normalizarWhatsapp } from '../../lib/seguridad';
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
    let whatsappPedidos: string | null | undefined;
    let pedidosActivo: boolean | null = null;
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
    if (body.whatsapp_pedidos !== undefined) {
      if (body.whatsapp_pedidos === null || String(body.whatsapp_pedidos).trim() === '') {
        whatsappPedidos = null;
      } else {
        try {
          whatsappPedidos = normalizarWhatsapp(body.whatsapp_pedidos);
        } catch (error) {
          throw badRequest((error as Error).message);
        }
      }
    }
    if (body.pedidos_remotos_activo !== undefined) {
      pedidosActivo = booleano(body.pedidos_remotos_activo, 'El estado de los pedidos por enlace');
    }
    if (limite === null && margen === null && whatsappPedidos === undefined && pedidosActivo === null) {
      throw badRequest('No hay cambios para guardar.');
    }

    await db.tx(async (tx) => {
      const actual = await obtenerConfig(tx, ctx.cuentaId);
      const whatsappFinal = whatsappPedidos === undefined ? actual.whatsapp_pedidos : whatsappPedidos;
      if (pedidosActivo === true && !whatsappFinal) {
        throw badRequest('Escribe primero el WhatsApp donde quieres recibir los pedidos.');
      }
      if (whatsappPedidos === null && actual.pedidos_remotos_activo && pedidosActivo !== false) {
        throw badRequest('Para quitar el WhatsApp de pedidos, primero desactiva los pedidos por enlace.');
      }
      if (whatsappPedidos !== undefined) {
        await tx.query(
          'UPDATE configuracion_cuenta SET whatsapp_pedidos = $2, actualizado_en = now() WHERE cuenta_id = $1',
          [ctx.cuentaId, whatsappPedidos],
        );
      }
      if (limite !== null) {
        await tx.query('UPDATE configuracion_cuenta SET limite_campanas_dia = $2, actualizado_en = now() WHERE cuenta_id = $1', [ctx.cuentaId, limite]);
      }
      if (margen !== null) {
        await tx.query('UPDATE configuracion_cuenta SET margen_minimo_porcentaje = $2, actualizado_en = now() WHERE cuenta_id = $1', [ctx.cuentaId, margen]);
      }
      if (pedidosActivo !== null) {
        await tx.query(
          'UPDATE configuracion_cuenta SET pedidos_remotos_activo = $2, actualizado_en = now() WHERE cuenta_id = $1',
          [ctx.cuentaId, pedidosActivo],
        );
      }
      const partes: string[] = [];
      if (limite !== null) partes.push(`límite recomendado de campañas al día: ${limite}`);
      if (margen !== null) partes.push(`margen mínimo saludable: ${margen} %`);
      if (whatsappPedidos !== undefined) {
        partes.push(whatsappPedidos ? `WhatsApp de pedidos: ${whatsappPedidos}` : 'quitó el WhatsApp de pedidos');
      }
      if (pedidosActivo !== null) partes.push(pedidosActivo ? 'activó los pedidos por enlace público' : 'pausó los pedidos por enlace público');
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
