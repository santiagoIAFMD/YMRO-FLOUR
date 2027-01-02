import { Router } from 'express';
import { textoFecha, type BaseDatos } from '../../db/tipos';
import { contextoUsuario, requiereSesion } from '../../lib/auth';
import {
  badRequest,
  conflict,
  notFound,
  numeroRequerido,
  redondear,
  textoOpcionalEstricto,
  textoRequerido,
  unoDe,
} from '../../lib/errores';
import { esFechaISO, hoyBogota, lunesDe } from '../../lib/fechas';
import { armarCorteExcel } from '../../services/corte-excel';
import { normalizarWhatsapp } from '../../lib/seguridad';
import { auditar, auditorDesdeUsuario } from '../../services/auditoria';
import { param } from '../../lib/http';
import {
  CATEGORIAS_GASTO,
  MEDIOS_PAGO,
  crearVenta,
  obtenerCorteRango,
  obtenerFiado,
  obtenerFiados,
  resumenCajaSemana,
  totalesSemana,
  type ItemVentaEntrada,
  type MedioPago,
} from '../../services/caja';

function fechaDeCuerpo(valor: unknown, nombre = 'La fecha'): string {
  const hoy = hoyBogota();
  const fecha = valor === undefined || valor === null || valor === '' ? hoy : valor;
  if (!esFechaISO(fecha)) throw badRequest(`${nombre} no es válida.`);
  if (fecha > hoy) throw badRequest(`${nombre} no puede ser futura.`);
  return fecha;
}

/**
 * La venta de mostrador se registra el mismo día (hora de Bogotá): no se aceptan
 * fechas anteriores ni futuras. Si no viene, se usa hoy.
 */
function fechaVenta(valor: unknown): string {
  const hoy = hoyBogota();
  if (valor === undefined || valor === null || valor === '') return hoy;
  if (!esFechaISO(valor)) throw badRequest('La fecha de la venta no es válida.');
  if (valor < hoy) throw badRequest('La fecha de la venta no puede ser anterior a hoy.');
  if (valor > hoy) throw badRequest('La fecha de la venta no puede ser futura; debe ser la de hoy.');
  return valor;
}

export function mapearGasto(g: Record<string, any>) {
  return {
    id: g.id,
    fecha: textoFecha(g.fecha),
    categoria: g.categoria,
    descripcion: g.descripcion,
    monto: redondear(Number(g.monto), 2),
    medio_pago: g.medio_pago,
    registrado_por_nombre: g.registrado_por_nombre ?? null,
    creado_en: g.creado_en instanceof Date ? g.creado_en.toISOString() : g.creado_en,
  };
}

function celdaCsv(valor: unknown): string {
  let s = valor === null || valor === undefined ? '' : String(valor);
  // Evita que Excel interprete texto como fórmula.
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  if (/[";\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function dineroCsv(n: number): string {
  return redondear(n, 2).toFixed(2).replace('.', ',');
}

function slugArchivo(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'panaderia';
}

const ETIQUETA_ORIGEN: Record<string, string> = {
  caja: 'Venta de mostrador',
  pedido: 'Pedido para recoger',
  b2b: 'Cliente fijo B2B',
  encargo: 'Saldo de encargo',
  encargo_abono: 'Abono de encargo',
  fiado_pago: 'Abono de fiado',
};

export function rutasCaja(db: BaseDatos): Router {
  const router = Router();

  router.get('/caja/resumen', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const ref = typeof req.query.semana === 'string' && req.query.semana ? req.query.semana : hoyBogota();
    if (!esFechaISO(ref)) throw badRequest('La fecha de la semana no es válida.');
    const resumen = await resumenCajaSemana(db, ctx.cuentaId, ref);
    res.json(resumen);
  });

  // Catálogo completo (solo productos activos) para el registro ágil de ventas.
  router.get('/caja/productos-venta', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const filas = await db.query(
      `SELECT id, nombre, categoria, precio_venta
       FROM productos
       WHERE cuenta_id = $1 AND activo = true
       ORDER BY CASE categoria
                  WHEN 'panaderia' THEN 0
                  WHEN 'reposteria' THEN 1
                  WHEN 'bebida' THEN 2
                  ELSE 3
                END, nombre ASC`,
      [ctx.cuentaId],
    );
    res.json({
      productos: filas.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        categoria: p.categoria,
        precio_venta: redondear(Number(p.precio_venta), 2),
      })),
    });
  });

  router.post('/caja/ventas', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const fecha = fechaVenta(body.fecha);
    const medioPago = unoDe(body.medio_pago, MEDIOS_PAGO, 'El medio de pago');
    const nota = textoOpcionalEstricto(body.nota, 'La nota de la venta', 3, 200);
    let items: ItemVentaEntrada[] | undefined;
    if (Array.isArray(body.items) && body.items.length > 0) {
      if (body.items.length > 60) throw badRequest('La venta tiene demasiados productos (máximo 60).');
      items = body.items.map((i: any) => {
        const productoId = typeof i?.producto_id === 'string' ? i.producto_id : '';
        if (!productoId) throw badRequest('Hay un producto que no es válido.');
        const cantidad = Number(i?.cantidad);
        if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > 9999) {
          throw badRequest('Revisa las cantidades de la venta.');
        }
        return { producto_id: productoId, cantidad };
      });
    }
    const monto = items ? undefined : numeroRequerido(body.monto, 'El monto de la venta', { min: 1, max: 999999999 });
    const descripcion = items
      ? null
      : textoOpcionalEstricto(body.descripcion, 'La descripción de la venta', 4, 100) ?? 'Venta sin detalle';

    const resultado = await db.tx(async (tx) => {
      const venta = await crearVenta(tx, {
        cuentaId: ctx.cuentaId,
        usuarioId: ctx.usuarioId,
        fecha,
        medioPago: medioPago as MedioPago,
        origen: 'caja',
        descripcion,
        nota,
        items,
        monto,
      });
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'ventas',
        accion: 'venta.registrada',
        entidad: 'venta',
        entidadId: venta.id,
        descripcion: `Registró una venta de $${Math.round(venta.total).toLocaleString('es-CO')} (${medioPago}). ${venta.descripcion}`,
        datos: { origen: 'caja', medio_pago: medioPago, total: venta.total, items: venta.items.length },
      });
      const totales = await totalesSemana(tx, ctx.cuentaId, lunesDe(fecha));
      return {
        venta,
        alerta: totales.en_rojo
          ? `La semana sigue con los gastos por encima de lo vendido: faltan $${Math.round(totales.faltante).toLocaleString('es-CO')}.`
          : null,
      };
    });
    res.status(201).json(resultado);
  });

  router.post('/caja/gastos', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const fecha = fechaDeCuerpo(body.fecha);
    const categoria = unoDe(body.categoria, CATEGORIAS_GASTO, 'La categoría del gasto');
    const descripcion = textoRequerido(body.descripcion, 'la descripción del gasto', 2, 160);
    const monto = redondear(numeroRequerido(body.monto, 'El monto del gasto', { min: 1, max: 999999999 }), 2);
    const medioPago = body.medio_pago === undefined || body.medio_pago === ''
      ? 'efectivo'
      : unoDe(body.medio_pago, MEDIOS_PAGO, 'El medio de pago');

    const resultado = await db.tx(async (tx) => {
      const semanaInicio = lunesDe(fecha);
      const antes = await totalesSemana(tx, ctx.cuentaId, semanaInicio);
      const [fila] = await tx.query(
        `INSERT INTO gastos (cuenta_id, fecha, categoria, descripcion, monto, medio_pago, registrado_por)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [ctx.cuentaId, fecha, categoria, descripcion, monto, medioPago, ctx.usuarioId],
      );
      const despues = await totalesSemana(tx, ctx.cuentaId, semanaInicio);
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'gastos',
        accion: 'gasto.registrado',
        entidad: 'gasto',
        entidadId: fila.id,
        descripcion: `Registró un gasto de $${Math.round(monto).toLocaleString('es-CO')} en ${categoria}: ${descripcion}.`,
        datos: { categoria, monto, medio_pago: medioPago, fecha },
      });
      let alerta: string | null = null;
      if (despues.en_rojo) {
        if (antes.disponible >= 0) {
          alerta = `Este gasto de $${Math.round(monto).toLocaleString('es-CO')} supera lo disponible de la semana ($${Math.round(antes.disponible).toLocaleString('es-CO')}). Te faltan $${Math.round(despues.faltante).toLocaleString('es-CO')} para cubrirlo.`;
        } else {
          alerta = `Con este gasto, la semana queda en rojo: los gastos superan lo vendido por $${Math.round(despues.faltante).toLocaleString('es-CO')}.`;
        }
      }
      return { gasto: mapearGasto(fila), alerta, semana: despues };
    });
    res.status(201).json(resultado);
  });

  router.get('/fiados', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const estado = typeof req.query.estado === 'string' ? req.query.estado : 'todos';
    const fiados = await obtenerFiados(db, ctx.cuentaId, estado);
    res.json({ fiados });
  });

  router.post('/caja/fiados', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const clienteNombre = textoRequerido(body.cliente_nombre, 'el nombre del cliente', 2, 80);
    let whatsapp: string | null = null;
    if (body.whatsapp !== undefined && body.whatsapp !== null && String(body.whatsapp).trim() !== '') {
      try {
        whatsapp = normalizarWhatsapp(body.whatsapp);
      } catch (error) {
        throw badRequest((error as Error).message);
      }
    }
    const monto = redondear(numeroRequerido(body.monto, 'El monto del fiado', { min: 1, max: 999999999 }), 2);
    const fecha = fechaDeCuerpo(body.fecha);
    const nota = textoOpcionalEstricto(body.nota, 'La nota del fiado', 3, 200);

    const fiadoId = await db.tx(async (tx) => {
      const [fila] = await tx.query(
        `INSERT INTO fiados (cuenta_id, cliente_nombre, whatsapp, monto, fecha, nota, registrado_por)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [ctx.cuentaId, clienteNombre, whatsapp, monto, fecha, nota, ctx.usuarioId],
      );
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'fiados',
        accion: 'fiado.creado',
        entidad: 'fiado',
        entidadId: fila.id,
        descripcion: `Registró un fiado de $${Math.round(monto).toLocaleString('es-CO')} a ${clienteNombre}.`,
        datos: { monto, fecha },
      });
      return fila.id as string;
    });
    res.status(201).json({ fiado: await obtenerFiado(db, ctx.cuentaId, fiadoId) });
  });

  router.post('/fiados/:id/aumentos', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const extra = redondear(numeroRequerido(body.monto, 'El monto adicional', { min: 1, max: 999999999 }), 2);
    const notaNueva = textoOpcionalEstricto(body.nota, 'La nota', 3, 200);

    const fiadoId = await db.tx(async (tx) => {
      const [fiado] = await tx.query('SELECT * FROM fiados WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, param(req, 'id')]);
      if (!fiado) throw notFound('No encontramos ese fiado.');
      if (fiado.estado !== 'pendiente') throw conflict('Este fiado ya está pagado. Si le fías de nuevo, registra uno nuevo.');
      const montoActual = redondear(Number(fiado.monto), 2);
      const montoNuevo = redondear(montoActual + extra, 2);
      if (montoNuevo > 999999999) throw badRequest('El fiado quedaría demasiado alto.');
      const nota = [fiado.nota, notaNueva].filter(Boolean).join(' · ') || null;
      await tx.query('UPDATE fiados SET monto = $3, nota = $4, actualizado_en = now() WHERE cuenta_id = $1 AND id = $2', [
        ctx.cuentaId,
        fiado.id,
        montoNuevo,
        nota,
      ]);
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'fiados',
        accion: 'fiado.aumentado',
        entidad: 'fiado',
        entidadId: fiado.id,
        descripcion: `Aumentó el fiado de ${fiado.cliente_nombre} en $${Math.round(extra).toLocaleString('es-CO')}. El saldo sube sobre el mismo fiado.`,
        datos: { monto_anterior: montoActual, monto_adicional: extra, monto_nuevo: montoNuevo },
      });
      return fiado.id as string;
    });

    res.status(201).json({ fiado: await obtenerFiado(db, ctx.cuentaId, fiadoId) });
  });

  router.post('/fiados/:id/abonos', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const monto = redondear(numeroRequerido(body.monto, 'El monto del abono', { min: 0.01, max: 999999999 }), 2);
    const medioPago = unoDe(body.medio_pago, MEDIOS_PAGO, 'El medio de pago');
    const fecha = fechaDeCuerpo(body.fecha);

    const resultado = await db.tx(async (tx) => {
      const [fiado] = await tx.query('SELECT * FROM fiados WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, param(req, 'id')]);
      if (!fiado) throw notFound('No encontramos ese fiado en tu panadería.');
      const [{ abonado }] = await tx.query<{ abonado: number }>(
        'SELECT COALESCE(SUM(monto), 0)::float8 AS abonado FROM fiado_abonos WHERE cuenta_id = $1 AND fiado_id = $2',
        [ctx.cuentaId, fiado.id],
      );
      const total = Number(fiado.monto);
      const saldo = redondear(total - Number(abonado), 2);
      if (saldo <= 0.009) throw conflict('Este fiado ya está pagado por completo.');
      if (monto > saldo + 0.009) {
        throw badRequest(`El abono no puede ser mayor que el saldo pendiente ($${Math.round(saldo).toLocaleString('es-CO')}).`);
      }
      const [abono] = await tx.query(
        `INSERT INTO fiado_abonos (cuenta_id, fiado_id, monto, medio_pago, fecha, registrado_por)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [ctx.cuentaId, fiado.id, monto, medioPago, fecha, ctx.usuarioId],
      );
      const venta = await crearVenta(tx, {
        cuentaId: ctx.cuentaId,
        usuarioId: ctx.usuarioId,
        fecha,
        medioPago: medioPago as MedioPago,
        origen: 'fiado_pago',
        referenciaId: abono.id,
        descripcion: `Abono de fiado: ${fiado.cliente_nombre}`,
        monto,
      });
      await tx.query('UPDATE fiado_abonos SET venta_id = $3 WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, abono.id, venta.id]);
      const nuevoSaldo = redondear(saldo - monto, 2);
      const nuevoEstado = nuevoSaldo <= 0.009 ? 'pagado' : 'pendiente';
      await tx.query('UPDATE fiados SET estado = $3, actualizado_en = now() WHERE cuenta_id = $1 AND id = $2', [
        ctx.cuentaId,
        fiado.id,
        nuevoEstado,
      ]);
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'fiados',
        accion: 'fiado.abono',
        entidad: 'fiado',
        entidadId: fiado.id,
        descripcion: `Registró un abono de $${Math.round(monto).toLocaleString('es-CO')} al fiado de ${fiado.cliente_nombre} (${medioPago}). ${nuevoEstado === 'pagado' ? 'Quedó pagado.' : `Saldo: $${Math.round(nuevoSaldo).toLocaleString('es-CO')}.`}`,
        datos: { monto, medio_pago: medioPago, saldo: nuevoSaldo, venta_id: venta.id },
      });
      return { fiadoId: fiado.id as string, nuevoSaldo, nuevoEstado };
    });

    const fiado = await obtenerFiado(db, ctx.cuentaId, resultado.fiadoId);
    res.status(201).json({ fiado });
  });

  router.get('/caja/corte', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const hoy = hoyBogota();
    const desde = typeof req.query.desde === 'string' && req.query.desde ? req.query.desde : lunesDe(hoy);
    const hasta = typeof req.query.hasta === 'string' && req.query.hasta ? req.query.hasta : hoy;
    if (!esFechaISO(desde) || !esFechaISO(hasta)) throw badRequest('El rango de fechas del corte no es válido.');
    if (desde > hasta) throw badRequest('La fecha inicial no puede ser posterior a la final.');
    const corte = await obtenerCorteRango(db, ctx.cuentaId, desde, hasta);
    res.json({ cuenta_nombre: ctx.cuentaNombre, generado_en: new Date().toISOString(), ...corte });
  });

  router.get('/caja/corte.csv', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const hoy = hoyBogota();
    const desde = typeof req.query.desde === 'string' && req.query.desde ? req.query.desde : lunesDe(hoy);
    const hasta = typeof req.query.hasta === 'string' && req.query.hasta ? req.query.hasta : hoy;
    if (!esFechaISO(desde) || !esFechaISO(hasta)) throw badRequest('El rango de fechas del corte no es válido.');
    if (desde > hasta) throw badRequest('La fecha inicial no puede ser posterior a la final.');
    const corte = await obtenerCorteRango(db, ctx.cuentaId, desde, hasta);

    const lineas: string[] = [];
    const agregar = (...celdas: unknown[]) => lineas.push(celdas.map(celdaCsv).join(';'));
    agregar('Corte de caja', ctx.cuentaNombre);
    agregar('Periodo', `${desde} a ${hasta}`);
    agregar('Generado (America/Bogota)', new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' }));
    agregar('');
    agregar('RESUMEN');
    agregar('Concepto', 'Valor');
    agregar('Vendido', dineroCsv(corte.totales.ventas_total));
    agregar('Gastado', dineroCsv(corte.totales.gastos_total));
    agregar('Disponible (vendido - gastado)', dineroCsv(corte.totales.disponible));
    agregar('Fiados por cobrar (saldo pendiente)', dineroCsv(corte.totales.fiados_por_cobrar));
    agregar('');
    agregar('VENTAS POR MEDIO DE PAGO');
    agregar('Medio', 'Total');
    for (const p of corte.ventas_por_medio) agregar(p.medio, dineroCsv(p.total));
    agregar('');
    agregar('GASTOS POR CATEGORÍA');
    agregar('Categoría', 'Total');
    for (const g of corte.gastos_por_categoria) agregar(g.categoria, dineroCsv(g.total));
    agregar('');
    agregar('MOVIMIENTOS');
    agregar('Fecha', 'Tipo', 'Descripción', 'Medio / categoría', 'Origen', 'Monto', 'Registrado por');
    for (const m of corte.movimientos) {
      agregar(
        m.fecha,
        m.tipo === 'venta' ? 'Venta' : 'Gasto',
        m.descripcion,
        m.tipo === 'venta' ? m.medio_pago : m.categoria,
        m.tipo === 'venta' ? ETIQUETA_ORIGEN[m.origen ?? ''] ?? m.origen : '',
        dineroCsv(m.tipo === 'venta' ? m.monto : -m.monto),
        m.registrado_por_nombre ?? '',
      );
    }
    agregar('');
    agregar('FIADOS POR COBRAR');
    agregar('Cliente', 'WhatsApp', 'Monto', 'Abonado', 'Saldo', 'Desde', 'Días');
    for (const f of corte.fiados_pendientes) {
      agregar(f.cliente_nombre, f.whatsapp ?? '', dineroCsv(f.monto), dineroCsv(f.abonado), dineroCsv(f.saldo), f.fecha, f.dias_desde);
    }

    const nombre = `corte_${slugArchivo(ctx.cuentaNombre)}_${desde}_${hasta}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.send(`\uFEFF${lineas.join('\r\n')}\r\n`);
  });

  router.get('/caja/corte.xls', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const hoy = hoyBogota();
    const desde = typeof req.query.desde === 'string' && req.query.desde ? req.query.desde : lunesDe(hoy);
    const hasta = typeof req.query.hasta === 'string' && req.query.hasta ? req.query.hasta : hoy;
    if (!esFechaISO(desde) || !esFechaISO(hasta)) throw badRequest('El rango de fechas del corte no es válido.');
    if (desde > hasta) throw badRequest('La fecha inicial no puede ser posterior a la final.');
    const corte = await obtenerCorteRango(db, ctx.cuentaId, desde, hasta);
    const nombre = `corte_${slugArchivo(ctx.cuentaNombre)}_${desde}_${hasta}.xls`;
    res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.send(`\uFEFF${armarCorteExcel({ cuentaNombre: ctx.cuentaNombre, generadoEn: new Date(), corte })}`);
  });

  return router;
}
