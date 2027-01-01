import { Router } from 'express';
import { textoFecha, type BaseDatos } from '../../db/tipos';
import { requiereSesion, contextoUsuario } from '../../lib/auth';
import { aNumero } from '../../lib/errores';
import { diferenciaDias, hoyBogota, periodoDe } from '../../lib/fechas';
import { obtenerEntregasSemana } from '../../services/b2b';
import { resumenCajaSemana } from '../../services/caja';
import { listarProductos, obtenerConfig } from '../../services/costos';
import { obtenerMetaSemana } from '../../services/meta';
import { calcularUtilidadAtribuible } from '../../services/utilidad';

export function rutasInicio(db: BaseDatos): Router {
  const router = Router();

  router.get('/inicio', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const esDueno = ctx.rol === 'dueno';
    const hoy = hoyBogota();
    const periodo = periodoDe(hoy);

    const [config, caja, meta, campanasHoyFila] = await Promise.all([
      obtenerConfig(db, ctx.cuentaId),
      resumenCajaSemana(db, ctx.cuentaId, hoy),
      obtenerMetaSemana(db, ctx.cuentaId, hoy),
      db.query(
        `SELECT COUNT(*)::int AS n FROM campanas
         WHERE cuenta_id = $1 AND (creado_en AT TIME ZONE 'America/Bogota')::date = $2`,
        [ctx.cuentaId, hoy],
      ),
    ]);

    const pedidosFilas = await db.query(
      `SELECT id, codigo, cliente_nombre, fecha_recogida, hora_recogida, estado, pago_estado, medio_pago, total, origen
       FROM pedidos
       WHERE cuenta_id = $1 AND estado IN ('por_confirmar', 'pendiente', 'listo')
       ORDER BY CASE estado WHEN 'por_confirmar' THEN 0 ELSE 1 END,
                fecha_recogida ASC, hora_recogida ASC NULLS LAST, creado_en ASC
       LIMIT 6`,
      [ctx.cuentaId],
    );
    const pedidosTotalFila = await db.query(
      `SELECT COUNT(*)::int AS n FROM pedidos WHERE cuenta_id = $1 AND estado IN ('por_confirmar', 'pendiente', 'listo')`,
      [ctx.cuentaId],
    );
    const pedidosPorConfirmarFila = await db.query(
      `SELECT COUNT(*)::int AS n FROM pedidos WHERE cuenta_id = $1 AND estado = 'por_confirmar'`,
      [ctx.cuentaId],
    );

    // Orden cronológico: los atrasados quedan primero y luego los próximos desde el más cercano al más lejano.
    const encargosFilas = await db.query(
      `SELECT id, cliente_nombre, descripcion, fecha_entrega, hora_entrega, valor, abono, estado
       FROM encargos
       WHERE cuenta_id = $1 AND estado IN ('pendiente', 'listo')
       ORDER BY fecha_entrega ASC, hora_entrega ASC NULLS LAST
       LIMIT 6`,
      [ctx.cuentaId],
    );
    const encargosTotalFila = await db.query(
      `SELECT COUNT(*)::int AS n FROM encargos WHERE cuenta_id = $1 AND estado IN ('pendiente', 'listo')`,
      [ctx.cuentaId],
    );

    let b2bHoy: Array<Record<string, unknown>> = [];
    try {
      const semanaB2b = await obtenerEntregasSemana(db, ctx.cuentaId, hoy);
      b2bHoy = semanaB2b.entregas
        .filter((e) => e.fecha === hoy && e.estado === 'programada')
        .map((e) => ({
          id: e.id,
          cliente_nombre: e.cliente_nombre,
          tipo: e.tipo,
          hora_entrega: e.hora_entrega,
          total: e.total,
          pago_estado: e.pago_estado,
          estado: e.estado,
        }));
    } catch (error) {
      console.error('No se pudieron preparar las entregas B2B de hoy:', error);
    }

    let soloDueno: Record<string, unknown> | null = null;
    if (esDueno) {
      const productos = await listarProductos(db, ctx.cuentaId, { margenMinimo: config.margen_minimo_porcentaje });
      const alertas = productos
        .filter((p) => p.activo && p.estado_margen !== 'ok')
        .sort((a, b) => a.margen_porcentaje - b.margen_porcentaje)
        .slice(0, 5)
        .map((p) => ({
          id: p.id,
          nombre: p.nombre,
          precio_venta: p.precio_venta,
          costo_unitario: p.costo_unitario,
          margen_pesos: p.margen_pesos,
          margen_porcentaje: p.margen_porcentaje,
          estado_margen: p.estado_margen,
        }));
      const utilidad = await calcularUtilidadAtribuible(db, ctx.cuentaId, periodo, config);
      soloDueno = {
        alertas_margen: alertas,
        utilidad_mes: utilidad,
        margen_minimo_porcentaje: config.margen_minimo_porcentaje,
        limite_campanas_dia: config.limite_campanas_dia,
        campanas_hoy: aNumero(campanasHoyFila[0]?.n),
      };
    }

    res.json({
      rol: ctx.rol,
      nombre: ctx.nombre,
      cuenta_nombre: ctx.cuentaNombre,
      hoy,
      semana: {
        ...caja,
        // El inicio no necesita el detalle completo de movimientos y fiados.
        movimientos: undefined,
        fiados: undefined,
      },
      meta: esDueno ? meta : null,
      pedidos_en_cola: {
        total: aNumero(pedidosTotalFila[0]?.n),
        por_confirmar: aNumero(pedidosPorConfirmarFila[0]?.n),
        items: pedidosFilas.map((p) => ({
          id: p.id,
          codigo: p.codigo,
          cliente_nombre: p.cliente_nombre,
          fecha_recogida: textoFecha(p.fecha_recogida),
          hora_recogida: p.hora_recogida,
          estado: p.estado,
          pago_estado: p.pago_estado,
          medio_pago: p.medio_pago,
          total: aNumero(p.total),
          origen: p.origen,
        })),
      },
      encargos_proximos: {
        total: aNumero(encargosTotalFila[0]?.n),
        items: encargosFilas.map((e) => ({
          id: e.id,
          cliente_nombre: e.cliente_nombre,
          descripcion: e.descripcion,
          fecha_entrega: textoFecha(e.fecha_entrega),
          hora_entrega: e.hora_entrega,
          valor: aNumero(e.valor),
          abono: aNumero(e.abono),
          saldo: aNumero(e.valor) - aNumero(e.abono),
          estado: e.estado,
          dias_para_entrega: diferenciaDias(textoFecha(e.fecha_entrega), hoy),
        })),
      },
      b2b_hoy: b2bHoy,
      solo_dueno: soloDueno,
    });
  });

  return router;
}
