import { Router } from 'express';
import type { BaseDatos } from '../db/tipos';
import { contextoSuperadmin, requiereSuperadmin } from '../lib/auth';
import {
  badRequest,
  conflict,
  notFound,
  numeroRequerido,
  redondear,
  textoOpcional,
  textoRequerido,
  unoDe,
} from '../lib/errores';
import { esFechaISO, esPeriodo, hoyBogota, nombreMes, periodoDe } from '../lib/fechas';
import { emailValido, generarCuentaId, generarPasswordTemporal } from '../lib/seguridad';
import { auditar, auditorDesdeSuperadmin } from '../services/auditoria';
import { generarCobrosPeriodo, obtenerCobroPeriodo } from '../services/cobro';
import { registrarIdentidad, restablecerPasswordLocal, restablecerPasswordRemoto } from '../services/identidad';
import { param } from '../lib/http';

function periodoDeQuery(valor: unknown): string {
  const periodo = typeof valor === 'string' && valor ? valor : periodoDe(hoyBogota());
  if (!esPeriodo(periodo)) throw badRequest('El periodo debe tener el formato AAAA-MM.');
  return periodo;
}

function mapearCuentaAdmin(fila: Record<string, any>) {
  return {
    id: fila.id,
    nombre: fila.nombre,
    ciudad: fila.ciudad ?? null,
    estado: fila.estado as 'activa' | 'pausada' | 'eliminada',
    creada_en: fila.creada_en instanceof Date ? fila.creada_en.toISOString() : fila.creada_en,
    actualizada_en: fila.actualizada_en instanceof Date ? fila.actualizada_en.toISOString() : fila.actualizada_en,
    eliminada_en: fila.eliminada_en ? (fila.eliminada_en instanceof Date ? fila.eliminada_en.toISOString() : fila.eliminada_en) : null,
    propietario_nombre: fila.propietario_nombre ?? null,
    propietario_email: fila.propietario_email ?? null,
    usuarios: Number(fila.usuarios ?? 0),
    clientes: Number(fila.clientes ?? 0),
    pago_periodo_actual: fila.pago_periodo_actual ?? null,
    cobro_periodo_actual: fila.cobro_periodo_actual === null || fila.cobro_periodo_actual === undefined
      ? null
      : redondear(Number(fila.cobro_periodo_actual), 2),
  };
}

export function rutasSuperadmin(db: BaseDatos): Router {
  const router = Router();
  router.use(requiereSuperadmin);

  // ===================== PANADERÍAS (CUENTAS) =====================
  router.get('/cuentas', async (req, res) => {
    const periodo = periodoDe(hoyBogota());
    const filas = await db.query(
      `SELECT c.id, c.nombre, c.ciudad, c.estado, c.creada_en, c.actualizada_en, c.eliminada_en,
              (SELECT u.nombre FROM usuarios u WHERE u.cuenta_id = c.id AND u.rol = 'dueno' ORDER BY u.creado_en LIMIT 1) AS propietario_nombre,
              (SELECT u.email FROM usuarios u WHERE u.cuenta_id = c.id AND u.rol = 'dueno' ORDER BY u.creado_en LIMIT 1) AS propietario_email,
              (SELECT COUNT(*)::int FROM usuarios u WHERE u.cuenta_id = c.id) AS usuarios,
              (SELECT COUNT(*)::int FROM clientes cl WHERE cl.cuenta_id = c.id) AS clientes,
              (SELECT cb.estado_pago FROM cobros_mensuales cb WHERE cb.cuenta_id = c.id AND cb.periodo = $1) AS pago_periodo_actual,
              (SELECT cb.total_cop FROM cobros_mensuales cb WHERE cb.cuenta_id = c.id AND cb.periodo = $1) AS cobro_periodo_actual
       FROM cuentas c
       ORDER BY (c.estado = 'activa') DESC, c.creada_en DESC`,
      [periodo],
    );
    const cuentas = filas.map(mapearCuentaAdmin);
    res.json({
      cuentas,
      periodo_actual: periodo,
      resumen: {
        total: cuentas.length,
        activas: cuentas.filter((c) => c.estado === 'activa').length,
        pausadas: cuentas.filter((c) => c.estado === 'pausada').length,
        eliminadas: cuentas.filter((c) => c.estado === 'eliminada').length,
      },
    });
  });

  router.post('/cuentas', async (req, res) => {
    const admin = contextoSuperadmin(req);
    const body = req.body ?? {};
    const nombre = textoRequerido(body.nombre, 'el nombre de la panadería', 2, 100);
    const ciudad = textoOpcional(body.ciudad, 80);
    const propietarioNombre = textoRequerido(body.propietario_nombre, 'el nombre del dueño', 2, 80);
    const propietarioEmail = textoRequerido(body.propietario_email, 'el correo del dueño', 5, 120).toLowerCase();
    if (!emailValido(propietarioEmail)) throw badRequest('Escribe un correo electrónico válido para el dueño.');
    const passwordTemporal = typeof body.password_temporal === 'string' && body.password_temporal
      ? body.password_temporal
      : generarPasswordTemporal();
    if (passwordTemporal.length < 8) throw badRequest('La contraseña temporal debe tener al menos 8 caracteres.');

    try {
      const resultado = await db.tx(async (tx) => {
        const [existe] = await tx.query('SELECT 1 FROM usuarios WHERE lower(email) = $1', [propietarioEmail]);
        if (existe) throw conflict('Ya existe un usuario con ese correo.');
        let cuentaId = '';
        for (let intento = 0; intento < 12; intento++) {
          const candidato = generarCuentaId();
          const [ocupado] = await tx.query('SELECT 1 FROM cuentas WHERE id = $1', [candidato]);
          if (!ocupado) {
            cuentaId = candidato;
            break;
          }
        }
        if (!cuentaId) throw new Error('No se pudo generar el identificador de la panadería.');
        const [cuenta] = await tx.query(
          `INSERT INTO cuentas (id, nombre, ciudad, estado) VALUES ($1,$2,$3,'activa') RETURNING *`,
          [cuentaId, nombre, ciudad],
        );
        await tx.query('INSERT INTO configuracion_cuenta (cuenta_id) VALUES ($1)', [cuentaId]);
        const [dueno] = await tx.query(
          `INSERT INTO usuarios (cuenta_id, email, nombre, rol, activo) VALUES ($1,$2,$3,'dueno',true) RETURNING *`,
          [cuentaId, propietarioEmail, propietarioNombre],
        );
        await registrarIdentidad(tx, dueno.id, { email: propietarioEmail, nombre: propietarioNombre, passwordTemporal });
        await auditar(tx, auditorDesdeSuperadmin(admin, cuentaId), {
          categoria: 'cuenta',
          accion: 'cuenta.creada',
          entidad: 'cuenta',
          entidadId: cuentaId,
          descripcion: `Creó la panadería ${nombre} (${cuentaId}) para ${propietarioNombre} (${propietarioEmail}).`,
          datos: { nombre, ciudad, propietario_email: propietarioEmail },
        });
        return {
          cuenta: mapearCuentaAdmin({ ...cuenta, usuarios: 1, clientes: 0, propietario_nombre: propietarioNombre, propietario_email: propietarioEmail }),
          propietario: { id: dueno.id, nombre: propietarioNombre, email: propietarioEmail },
        };
      });
      res.status(201).json({ ...resultado, password_temporal: passwordTemporal });
    } catch (error: any) {
      if (error?.code === '23505') throw conflict('Ya existe un usuario con ese correo.');
      throw error;
    }
  });

  router.patch('/cuentas/:id/estado', async (req, res) => {
    const admin = contextoSuperadmin(req);
    const estado = unoDe(req.body?.estado, ['activa', 'pausada', 'eliminada'] as const, 'El estado de la panadería');
    const cuenta = await db.tx(async (tx) => {
      const [actual] = await tx.query('SELECT * FROM cuentas WHERE id = $1', [param(req, 'id')]);
      if (!actual) throw notFound('No encontramos esa panadería.');
      if (actual.estado === estado) return mapearCuentaAdmin({ ...actual, usuarios: 0, clientes: 0 });
      if (actual.estado === 'eliminada') {
        throw conflict('Una cuenta eliminada no se puede reactivar. Los datos se conservan solo para consulta histórica y cobros.');
      }
      const [actualizada] = await tx.query(
        `UPDATE cuentas
         SET estado = $2, eliminada_en = CASE WHEN $2 = 'eliminada' THEN now() ELSE NULL END, actualizada_en = now()
         WHERE id = $1 RETURNING *`,
        [param(req, 'id'), estado],
      );
      const accion = estado === 'pausada' ? 'cuenta.pausada' : estado === 'eliminada' ? 'cuenta.eliminada' : 'cuenta.reactivada';
      const descripcion = estado === 'pausada'
        ? `Pausó la panadería ${actual.nombre} (${actual.id}). Sus usuarios no pueden ingresar y no se le generan cobros nuevos.`
        : estado === 'eliminada'
          ? `Eliminó la panadería ${actual.nombre} (${actual.id}). Los datos se conservan, pero la cuenta y su enlace público quedan inactivos.`
          : `Reactivó la panadería ${actual.nombre} (${actual.id}).`;
      await auditar(tx, auditorDesdeSuperadmin(admin, actual.id), {
        categoria: 'cuenta',
        accion,
        entidad: 'cuenta',
        entidadId: actual.id,
        descripcion,
        datos: { estado_anterior: actual.estado, estado_nuevo: estado },
      });
      return mapearCuentaAdmin({ ...actualizada, usuarios: 0, clientes: 0 });
    });
    res.json({ cuenta });
  });

  // Genera una nueva contraseña temporal para el dueño de la panadería (la muestra una sola vez).
  router.post('/cuentas/:id/password-temporal', async (req, res) => {
    const admin = contextoSuperadmin(req);
    const cuentaId = param(req, 'id');
    const [cuenta] = await db.query('SELECT * FROM cuentas WHERE id = $1', [cuentaId]);
    if (!cuenta) throw notFound('No encontramos esa panadería.');
    if (cuenta.estado === 'eliminada') {
      throw conflict('Una cuenta eliminada no se puede reactivar ni cambiar su contraseña.');
    }
    const [dueno] = await db.query(
      `SELECT * FROM usuarios WHERE cuenta_id = $1 AND rol = 'dueno' ORDER BY creado_en LIMIT 1`,
      [cuentaId],
    );
    if (!dueno) throw notFound('Esta panadería no tiene un usuario dueño registrado.');
    const passwordTemporal = typeof req.body?.password_temporal === 'string' && req.body.password_temporal
      ? req.body.password_temporal
      : generarPasswordTemporal();
    if (passwordTemporal.length < 8) throw badRequest('La contraseña temporal debe tener al menos 8 caracteres.');

    // Primero se sincroniza el servicio de identidad (Gen 3) y luego la base local.
    // restablecerPasswordRemoto nunca lanza: si el servicio de identidad falla, el hash
    // local actualizado permite entrar y la sincronización se reintenta en el login.
    await restablecerPasswordRemoto({
      authUserId: dueno.auth_user_id ?? null,
      email: dueno.email,
      nombre: dueno.nombre,
      passwordTemporal,
    });
    await db.tx(async (tx) => {
      await restablecerPasswordLocal(tx, dueno.id, passwordTemporal);
      await auditar(tx, auditorDesdeSuperadmin(admin, cuentaId), {
        categoria: 'cuenta',
        accion: 'cuenta.password_restablecida',
        entidad: 'usuario',
        entidadId: dueno.id,
        descripcion: `Generó una nueva contraseña temporal para el dueño de la panadería ${cuenta.nombre} (${cuentaId}).`,
        datos: { propietario_email: dueno.email },
      });
    });
    res.json({ password_temporal: passwordTemporal, propietario_email: dueno.email });
  });

  // ===================== COBRO MENSUAL =====================
  router.get('/cobro', async (req, res) => {
    const periodo = periodoDeQuery(req.query.periodo);
    res.json({ ...(await obtenerCobroPeriodo(db, periodo)), periodo_nombre: nombreMes(periodo) });
  });

  router.put('/cobro/infraestructura', async (req, res) => {
    const admin = contextoSuperadmin(req);
    const body = req.body ?? {};
    if (!esPeriodo(body.periodo)) throw badRequest('El periodo debe tener el formato AAAA-MM.');
    const periodo = body.periodo;
    const montoCop = redondear(numeroRequerido(body.monto_cop, 'El costo de infraestructura en pesos', { min: 0, max: 999999999 }), 2);
    const montoUsd = body.monto_usd === undefined || body.monto_usd === null || body.monto_usd === ''
      ? null
      : redondear(numeroRequerido(body.monto_usd, 'El costo en dólares', { min: 0, max: 1000000 }), 2);
    const tasa = body.tasa_cambio === undefined || body.tasa_cambio === null || body.tasa_cambio === ''
      ? null
      : redondear(numeroRequerido(body.tasa_cambio, 'La tasa de cambio', { min: 1, max: 1000000 }), 2);
    const notas = textoOpcional(body.notas, 300);

    await db.tx(async (tx) => {
      const [anterior] = await tx.query('SELECT * FROM costos_infraestructura WHERE periodo = $1', [periodo]);
      await tx.query(
        `INSERT INTO costos_infraestructura (periodo, monto_cop, monto_usd, tasa_cambio, notas, registrado_por, actualizado_en)
         VALUES ($1,$2,$3,$4,$5,$6,now())
         ON CONFLICT (periodo) DO UPDATE SET
           monto_cop = EXCLUDED.monto_cop, monto_usd = EXCLUDED.monto_usd, tasa_cambio = EXCLUDED.tasa_cambio,
           notas = EXCLUDED.notas, registrado_por = EXCLUDED.registrado_por, actualizado_en = now()`,
        [periodo, montoCop, montoUsd, tasa, notas, admin.usuarioId],
      );
      await auditar(tx, auditorDesdeSuperadmin(admin, null), {
        categoria: 'cobro',
        accion: 'cobro.infraestructura_registrada',
        entidad: 'costos_infraestructura',
        entidadId: periodo,
        descripcion: `${anterior ? 'Actualizó' : 'Registró'} el costo real de infraestructura de ${periodo}: $${Math.round(montoCop).toLocaleString('es-CO')} COP.`,
        datos: { monto_anterior: anterior ? Number(anterior.monto_cop) : null, monto_cop: montoCop, monto_usd: montoUsd, tasa_cambio: tasa },
      });
    });
    res.json({ ...(await obtenerCobroPeriodo(db, periodo)), periodo_nombre: nombreMes(periodo) });
  });

  router.post('/cobro/generar', async (req, res) => {
    const admin = contextoSuperadmin(req);
    const periodo = req.body?.periodo;
    if (!esPeriodo(periodo)) throw badRequest('El periodo debe tener el formato AAAA-MM.');
    const resultado = await db.tx(async (tx) => {
      const generado = await generarCobrosPeriodo(tx, periodo, admin.usuarioId);
      await auditar(tx, auditorDesdeSuperadmin(admin, null), {
        categoria: 'cobro',
        accion: 'cobro.generado',
        entidad: 'cobros_mensuales',
        entidadId: periodo,
        descripcion: `Generó los cobros de ${periodo}: ${generado.cobros.length} cuenta(s), facturado $${Math.round(generado.totales.facturado).toLocaleString('es-CO')} COP.`,
        datos: { totales: generado.totales, cuentas: generado.cobros.length },
      });
      return generado;
    });
    res.json({ ...resultado, periodo_nombre: nombreMes(periodo) });
  });

  router.patch('/cobro/:cuentaId/:periodo', async (req, res) => {
    const admin = contextoSuperadmin(req);
    const cuentaId = param(req, 'cuentaId');
    const periodo = param(req, 'periodo');
    if (!esPeriodo(periodo)) throw badRequest('El periodo debe tener el formato AAAA-MM.');
    const body = req.body ?? {};
    const estadoPago = unoDe(body.estado_pago, ['pagado', 'debe'] as const, 'El estado de pago');
    let fechaPago: string | null;
    if (estadoPago === 'pagado') {
      if (body.fecha_pago !== undefined && body.fecha_pago !== null && body.fecha_pago !== '') {
        if (!esFechaISO(body.fecha_pago)) throw badRequest('La fecha de pago no es válida.');
        fechaPago = body.fecha_pago;
      } else {
        fechaPago = hoyBogota();
      }
    } else {
      fechaPago = null;
    }
    const notas = body.notas !== undefined ? textoOpcional(body.notas, 300) : undefined;

    await db.tx(async (tx) => {
      const [actual] = await tx.query('SELECT * FROM cobros_mensuales WHERE cuenta_id = $1 AND periodo = $2', [cuentaId, periodo]);
      if (!actual) throw notFound('No hay un cobro generado para esa panadería en ese periodo. Genera primero los cobros.');
      const [actualizado] = await tx.query(
        `UPDATE cobros_mensuales
         SET estado_pago = $3, fecha_pago = $4, notas = $5, actualizado_por = $6, actualizado_en = now()
         WHERE cuenta_id = $1 AND periodo = $2 RETURNING *`,
        [cuentaId, periodo, estadoPago, fechaPago, notas !== undefined ? notas : (actual.notas ?? null), admin.usuarioId],
      );
      await auditar(tx, auditorDesdeSuperadmin(admin, cuentaId), {
        categoria: 'cobro',
        accion: estadoPago === 'pagado' ? 'cobro.marcado_pagado' : 'cobro.marcado_debe',
        entidad: 'cobros_mensuales',
        entidadId: actualizado.id,
        descripcion: estadoPago === 'pagado'
          ? `Marcó como pagado el cobro de ${periodo} de la panadería ${cuentaId} por $${Math.round(Number(actualizado.total_cop)).toLocaleString('es-CO')}${fechaPago ? ` el ${fechaPago}` : ''}.`
          : `Marcó como pendiente de pago (debe) el cobro de ${periodo} de la panadería ${cuentaId} por $${Math.round(Number(actualizado.total_cop)).toLocaleString('es-CO')}.`,
        datos: { estado_anterior: actual.estado_pago, estado_nuevo: estadoPago, fecha_pago: fechaPago },
      });
    });
    res.json({ ...(await obtenerCobroPeriodo(db, periodo)), periodo_nombre: nombreMes(periodo) });
  });

  return router;
}
