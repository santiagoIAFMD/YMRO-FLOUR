import { Router } from 'express';
import type { BaseDatos } from '../../db/tipos';
import { contextoUsuario, requiereDueno } from '../../lib/auth';
import { badRequest, unoDe } from '../../lib/errores';
import { esFechaISO, esPeriodo, hoyBogota, nombreMes, periodoDe } from '../../lib/fechas';
import { obtenerMiCobro } from '../../services/cobro';
import { listarProductos, obtenerConfig } from '../../services/costos';
import { VISTAS_ESTADISTICAS, obtenerEstadisticas } from '../../services/estadisticas';
import { calcularUtilidadAtribuible } from '../../services/utilidad';

function periodoDeQuery(valor: unknown): string {
  const periodo = typeof valor === 'string' && valor ? valor : periodoDe(hoyBogota());
  if (!esPeriodo(periodo)) throw badRequest('El periodo debe tener el formato AAAA-MM.');
  return periodo;
}

export function rutasFinanzas(db: BaseDatos): Router {
  const router = Router();

  // Reporte de márgenes por producto (solo dueño).
  router.get('/margen', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const config = await obtenerConfig(db, ctx.cuentaId);
    const productos = await listarProductos(db, ctx.cuentaId, { margenMinimo: config.margen_minimo_porcentaje });
    const activos = productos.filter((p) => p.activo);
    const ordenados = [...productos].sort((a, b) => {
      // Primero los que necesitan atención (pérdida, margen bajo, sin receta), luego por margen ascendente.
      const peso = (estado: string) => (estado === 'perdida' ? 0 : estado === 'bajo' ? 1 : estado === 'sin_receta' ? 2 : 3);
      const diff = peso(a.estado_margen) - peso(b.estado_margen);
      if (diff !== 0) return diff;
      return a.margen_porcentaje - b.margen_porcentaje;
    });
    const resumen = {
      total: productos.length,
      activos: activos.length,
      ok: activos.filter((p) => p.estado_margen === 'ok').length,
      bajo: activos.filter((p) => p.estado_margen === 'bajo').length,
      perdida: activos.filter((p) => p.estado_margen === 'perdida').length,
      sin_receta: activos.filter((p) => p.estado_margen === 'sin_receta').length,
      margen_promedio_porcentaje: activos.length
        ? Math.round((activos.reduce((s, p) => s + p.margen_porcentaje, 0) / activos.length) * 10) / 10
        : 0,
    };
    res.json({ productos: ordenados, margen_minimo_porcentaje: config.margen_minimo_porcentaje, resumen });
  });

  // Utilidad atribuible del mes: solo los cinco rubros del acuerdo comercial.
  router.get('/utilidad', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const periodo = periodoDeQuery(req.query.periodo);
    const config = await obtenerConfig(db, ctx.cuentaId);
    const utilidad = await calcularUtilidadAtribuible(db, ctx.cuentaId, periodo, config);
    res.json({
      ...utilidad,
      periodo_nombre: nombreMes(periodo),
      reglas: {
        sobrantes: 'Unidades vendidas por campaña × (precio promocional por unidad − costo unitario del producto).',
        pedidos: 'Pedidos para recoger entregados: total del pedido − costo de sus productos (precio y costo del momento del pedido).',
        b2b: 'Entregas de clientes fijos entregadas: total − costo de los productos.',
        encargos: 'Encargos entregados: valor − costo estimado (sin contar abonos por separado).',
        margen_corregido: 'Cambios de precio marcados como "corrección de margen": (margen nuevo − margen anterior) × unidades vendidas después del cambio, en el mismo mes y antes del siguiente cambio de precio del producto.',
        cargo_variable: '20 % de la utilidad atribuible positiva, con tope de $200.000 al mes (redondeado al peso).',
      },
    });
  });

  // Estadísticas de caja del dueño: ingresos, gastos y utilidad por día, semana o mes.
  router.get('/estadisticas', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const hoy = hoyBogota();
    const vista =
      req.query.vista === undefined || req.query.vista === ''
        ? 'semana'
        : unoDe(req.query.vista, VISTAS_ESTADISTICAS, 'El tipo de vista');
    const fecha = req.query.fecha === undefined || req.query.fecha === '' ? hoy : req.query.fecha;
    if (!esFechaISO(fecha)) throw badRequest('La fecha no es válida. Usa el formato AAAA-MM-DD.');
    if (fecha > hoy) throw badRequest('No puedes ver estadísticas de fechas futuras.');
    if (fecha < '2020-01-01') throw badRequest('La fecha es demasiado antigua. Elige una desde 2020.');
    const datos = await obtenerEstadisticas(db, ctx.cuentaId, vista, fecha);
    res.json({ ...datos, hoy, periodo: periodoDe(fecha) });
  });

  // Lo que le corresponde pagar a la panadería este mes (mantenimiento solo cada 4 meses).
  router.get('/cobro', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const periodo = periodoDeQuery(req.query.periodo);
    const datos = await obtenerMiCobro(db, ctx.cuentaId, periodo);
    res.json({ ...datos, periodo_nombre: nombreMes(periodo), cuenta_nombre: ctx.cuentaNombre });
  });

  return router;
}
