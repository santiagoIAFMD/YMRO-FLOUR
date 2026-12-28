import type { Consultable } from '../db/tipos';
import { iso, textoFecha } from '../db/tipos';
import { aNumero, badRequest, conflict, notFound, redondear } from '../lib/errores';
import { diferenciaDias, hoyBogota } from '../lib/fechas';
import type { ContextoUsuario } from '../lib/contexto';
import { auditar, auditorDesdeUsuario } from './auditoria';
import { crearVenta, type MedioPago } from './caja';

export type EstadoEncargo = 'pendiente' | 'listo' | 'entregado' | 'cancelado';

export interface EncargoDetalle {
  id: string;
  cliente_nombre: string;
  cliente_whatsapp: string | null;
  descripcion: string;
  fecha_entrega: string;
  hora_entrega: string | null;
  valor: number;
  abono: number;
  saldo: number;
  costo_estimado: number;
  utilidad_estimada: number;
  estado: EstadoEncargo;
  nota: string | null;
  venta_abono_id: string | null;
  venta_saldo_id: string | null;
  registrado_por_nombre: string | null;
  creado_en: string | null;
  actualizado_en: string | null;
  entregado_en: string | null;
  dias_para_entrega: number;
  atrasado: boolean;
}

function mapearEncargo(fila: Record<string, any>): EncargoDetalle {
  const valor = redondear(aNumero(fila.valor), 2);
  const abono = redondear(aNumero(fila.abono), 2);
  const costo = redondear(aNumero(fila.costo_estimado), 2);
  const fecha = textoFecha(fila.fecha_entrega);
  const hoy = hoyBogota();
  const dias = diferenciaDias(fecha, hoy);
  const estado = fila.estado as EstadoEncargo;
  return {
    id: fila.id,
    cliente_nombre: fila.cliente_nombre,
    cliente_whatsapp: fila.cliente_whatsapp ?? null,
    descripcion: fila.descripcion,
    fecha_entrega: fecha,
    hora_entrega: fila.hora_entrega ?? null,
    valor,
    abono,
    saldo: redondear(Math.max(0, valor - abono), 2),
    costo_estimado: costo,
    utilidad_estimada: redondear(valor - costo, 2),
    estado,
    nota: fila.nota ?? null,
    venta_abono_id: fila.venta_abono_id ?? null,
    venta_saldo_id: fila.venta_saldo_id ?? null,
    registrado_por_nombre: fila.registrado_por_nombre ?? null,
    creado_en: iso(fila.creado_en),
    actualizado_en: iso(fila.actualizado_en),
    entregado_en: iso(fila.entregado_en),
    dias_para_entrega: dias,
    atrasado: (estado === 'pendiente' || estado === 'listo') && dias < 0,
  };
}

export async function listarEncargos(q: Consultable, cuentaId: string, filtroEstado = 'activos') {
  let where = 'f.cuenta_id = $1';
  if (filtroEstado === 'activos') where += ` AND f.estado IN ('pendiente', 'listo')`;
  else if (filtroEstado && filtroEstado !== 'todos') where += ` AND f.estado = $2`;
  const filas = await q.query(
    `SELECT f.*, u.nombre AS registrado_por_nombre
     FROM encargos f LEFT JOIN usuarios u ON u.id = f.registrado_por
     WHERE ${where}
     ORDER BY CASE f.estado WHEN 'pendiente' THEN 0 WHEN 'listo' THEN 1 WHEN 'entregado' THEN 2 ELSE 3 END,
              f.fecha_entrega ASC, f.hora_entrega ASC NULLS LAST, f.creado_en DESC
     LIMIT 300`,
    filtroEstado && filtroEstado !== 'activos' && filtroEstado !== 'todos' ? [cuentaId, filtroEstado] : [cuentaId],
  );
  const encargos = filas.map(mapearEncargo);
  const conteo = await q.query(`SELECT estado, COUNT(*)::int AS n FROM encargos WHERE cuenta_id = $1 GROUP BY estado`, [cuentaId]);
  const contadores: Record<string, number> = { pendiente: 0, listo: 0, entregado: 0, cancelado: 0, activos: 0 };
  for (const c of conteo) contadores[c.estado] = Number(c.n);
  contadores.activos = contadores.pendiente + contadores.listo;
  return { encargos, contadores };
}

export async function obtenerEncargo(q: Consultable, cuentaId: string, encargoId: string): Promise<EncargoDetalle> {
  const [fila] = await q.query(
    `SELECT f.*, u.nombre AS registrado_por_nombre
     FROM encargos f LEFT JOIN usuarios u ON u.id = f.registrado_por
     WHERE f.cuenta_id = $1 AND f.id = $2`,
    [cuentaId, encargoId],
  );
  if (!fila) throw notFound('No encontramos ese encargo en tu panadería.');
  return mapearEncargo(fila);
}

export interface EntradaNuevoEncargo {
  cliente_nombre: string;
  cliente_whatsapp: string | null;
  descripcion: string;
  fecha_entrega: string;
  hora_entrega: string | null;
  valor: number;
  abono: number;
  costo_estimado: number;
  nota?: string | null;
  medio_abono?: MedioPago;
}

export async function crearEncargo(q: Consultable, ctx: ContextoUsuario, datos: EntradaNuevoEncargo): Promise<EncargoDetalle> {
  const abono = redondear(datos.abono, 2);
  const valor = redondear(datos.valor, 2);
  if (abono > valor) throw badRequest('El abono no puede ser mayor que el valor del encargo.');
  const [enc] = await q.query(
    `INSERT INTO encargos (cuenta_id, cliente_nombre, cliente_whatsapp, descripcion, fecha_entrega, hora_entrega,
                           valor, abono, costo_estimado, estado, nota, registrado_por)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pendiente',$10,$11) RETURNING id`,
    [
      ctx.cuentaId,
      datos.cliente_nombre,
      datos.cliente_whatsapp,
      datos.descripcion,
      datos.fecha_entrega,
      datos.hora_entrega,
      valor,
      abono,
      redondear(datos.costo_estimado, 2),
      datos.nota ?? null,
      ctx.usuarioId,
    ],
  );
  let ventaAbonoId: string | null = null;
  if (abono > 0) {
    const medio = datos.medio_abono ?? 'efectivo';
    const venta = await crearVenta(q, {
      cuentaId: ctx.cuentaId,
      usuarioId: ctx.usuarioId,
      fecha: hoyBogota(),
      medioPago: medio,
      origen: 'encargo_abono',
      referenciaId: enc.id,
      descripcion: `Abono de encargo: ${datos.descripcion}`,
      monto: abono,
    });
    ventaAbonoId = venta.id;
    await q.query('UPDATE encargos SET venta_abono_id = $3 WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, enc.id, ventaAbonoId]);
  }
  await auditar(q, auditorDesdeUsuario(ctx), {
    categoria: 'encargos',
    accion: 'encargo.creado',
    entidad: 'encargo',
    entidadId: enc.id,
    descripcion: `Registró el encargo "${datos.descripcion}" para ${datos.cliente_nombre}: $${Math.round(valor).toLocaleString('es-CO')}${abono > 0 ? `, abono de $${Math.round(abono).toLocaleString('es-CO')}` : ', sin abono'}. Entrega ${datos.fecha_entrega}.`,
    datos: { valor, abono, costo_estimado: datos.costo_estimado, fecha_entrega: datos.fecha_entrega },
  });
  return obtenerEncargo(q, ctx.cuentaId, enc.id as string);
}

export type EntradaEditarEncargo = Partial<Omit<EntradaNuevoEncargo, 'abono' | 'medio_abono'>>;

export async function actualizarEncargo(
  q: Consultable,
  ctx: ContextoUsuario,
  encargoId: string,
  cambios: EntradaEditarEncargo,
): Promise<EncargoDetalle> {
  const [actual] = await q.query('SELECT * FROM encargos WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, encargoId]);
  if (!actual) throw notFound('No encontramos ese encargo en tu panadería.');
  if (actual.estado === 'entregado' || actual.estado === 'cancelado') {
    throw conflict('Este encargo ya está cerrado y no se puede editar.');
  }
  const valor = cambios.valor !== undefined ? redondear(cambios.valor, 2) : aNumero(actual.valor);
  if (valor < aNumero(actual.abono)) throw badRequest('El valor no puede ser menor que el abono ya recibido.');
  await q.query(
    `UPDATE encargos SET cliente_nombre = $3, cliente_whatsapp = $4, descripcion = $5, fecha_entrega = $6,
                          hora_entrega = $7, valor = $8, costo_estimado = $9, nota = $10, actualizado_en = now()
     WHERE cuenta_id = $1 AND id = $2`,
    [
      ctx.cuentaId,
      encargoId,
      cambios.cliente_nombre ?? actual.cliente_nombre,
      cambios.cliente_whatsapp !== undefined ? cambios.cliente_whatsapp : (actual.cliente_whatsapp ?? null),
      cambios.descripcion ?? actual.descripcion,
      cambios.fecha_entrega ?? textoFecha(actual.fecha_entrega),
      cambios.hora_entrega !== undefined ? cambios.hora_entrega : (actual.hora_entrega ?? null),
      valor,
      cambios.costo_estimado !== undefined ? redondear(cambios.costo_estimado, 2) : aNumero(actual.costo_estimado),
      cambios.nota !== undefined ? cambios.nota : (actual.nota ?? null),
    ],
  );
  await auditar(q, auditorDesdeUsuario(ctx), {
    categoria: 'encargos',
    accion: 'encargo.actualizado',
    entidad: 'encargo',
    entidadId: encargoId,
    descripcion: `Actualizó el encargo "${actual.descripcion}" de ${actual.cliente_nombre}.`,
    datos: { valor_anterior: aNumero(actual.valor), valor_nuevo: valor },
  });
  return obtenerEncargo(q, ctx.cuentaId, encargoId);
}

export async function marcarEncargoListo(q: Consultable, ctx: ContextoUsuario, encargoId: string): Promise<void> {
  const [actual] = await q.query('SELECT * FROM encargos WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, encargoId]);
  if (!actual) throw notFound('No encontramos ese encargo en tu panadería.');
  if (actual.estado === 'entregado') throw conflict('Este encargo ya fue entregado.');
  if (actual.estado === 'cancelado') throw conflict('Este encargo está cancelado.');
  if (actual.estado === 'listo') return;
  await q.query(`UPDATE encargos SET estado = 'listo', actualizado_en = now() WHERE cuenta_id = $1 AND id = $2`, [ctx.cuentaId, encargoId]);
  await auditar(q, auditorDesdeUsuario(ctx), {
    categoria: 'encargos',
    accion: 'encargo.listo',
    entidad: 'encargo',
    entidadId: encargoId,
    descripcion: `Marcó como listo el encargo "${actual.descripcion}" para ${actual.cliente_nombre}.`,
  });
}

export async function entregarEncargo(
  q: Consultable,
  ctx: ContextoUsuario,
  encargoId: string,
  opciones: { medio_pago?: MedioPago; fecha_entrega?: string } = {},
): Promise<EncargoDetalle> {
  const [actual] = await q.query('SELECT * FROM encargos WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, encargoId]);
  if (!actual) throw notFound('No encontramos ese encargo en tu panadería.');
  if (actual.estado === 'entregado') throw conflict('Este encargo ya fue entregado.');
  if (actual.estado === 'cancelado') throw conflict('Este encargo está cancelado; no se puede entregar.');
  const valor = aNumero(actual.valor);
  const abono = aNumero(actual.abono);
  const saldo = redondear(valor - abono, 2);
  const medio = opciones.medio_pago ?? 'efectivo';
  let ventaSaldoId: string | null = actual.venta_saldo_id ?? null;
  if (saldo > 0.009) {
    const venta = await crearVenta(q, {
      cuentaId: ctx.cuentaId,
      usuarioId: ctx.usuarioId,
      fecha: opciones.fecha_entrega ?? hoyBogota(),
      medioPago: medio,
      origen: 'encargo',
      referenciaId: encargoId,
      descripcion: `Saldo de encargo: ${actual.descripcion}`,
      monto: saldo,
    });
    ventaSaldoId = venta.id;
  }
  await q.query(
    `UPDATE encargos SET estado = 'entregado', venta_saldo_id = $3, entregado_en = now(), actualizado_en = now()
     WHERE cuenta_id = $1 AND id = $2`,
    [ctx.cuentaId, encargoId, ventaSaldoId],
  );
  await auditar(q, auditorDesdeUsuario(ctx), {
    categoria: 'encargos',
    accion: 'encargo.entregado',
    entidad: 'encargo',
    entidadId: encargoId,
    descripcion: `Entregó el encargo "${actual.descripcion}" a ${actual.cliente_nombre}. Saldo cobrado: $${Math.round(saldo).toLocaleString('es-CO')} (${medio}).`,
    datos: { valor, abono, saldo, medio_pago: medio, venta_saldo_id: ventaSaldoId },
  });
  return obtenerEncargo(q, ctx.cuentaId, encargoId);
}

export async function cancelarEncargo(q: Consultable, ctx: ContextoUsuario, encargoId: string, motivo?: string | null): Promise<EncargoDetalle> {
  const [actual] = await q.query('SELECT * FROM encargos WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, encargoId]);
  if (!actual) throw notFound('No encontramos ese encargo en tu panadería.');
  if (actual.estado === 'entregado') throw conflict('No puedes cancelar un encargo que ya fue entregado.');
  if (actual.estado === 'cancelado') return obtenerEncargo(q, ctx.cuentaId, encargoId);
  const nota = motivo
    ? `${actual.nota ? `${actual.nota} · ` : ''}Cancelado: ${motivo}`.slice(0, 500)
    : actual.nota;
  await q.query(
    `UPDATE encargos SET estado = 'cancelado', nota = $3, actualizado_en = now() WHERE cuenta_id = $1 AND id = $2`,
    [ctx.cuentaId, encargoId, nota],
  );
  await auditar(q, auditorDesdeUsuario(ctx), {
    categoria: 'encargos',
    accion: 'encargo.cancelado',
    entidad: 'encargo',
    entidadId: encargoId,
    descripcion: `Canceló el encargo "${actual.descripcion}" de ${actual.cliente_nombre}${motivo ? ` (${motivo})` : ''}.${aNumero(actual.abono) > 0 ? ` Tenía un abono de $${Math.round(aNumero(actual.abono)).toLocaleString('es-CO')}; si se devolvió, regístralo como gasto.` : ''}`,
    datos: { abono: aNumero(actual.abono), motivo: motivo ?? null },
  });
  return obtenerEncargo(q, ctx.cuentaId, encargoId);
}
