import { Router } from 'express';
import type { BaseDatos } from '../../db/tipos';
import { contextoUsuario, requiereDueno } from '../../lib/auth';
import { badRequest, booleano, conflict, forbidden, notFound, textoRequerido } from '../../lib/errores';
import { emailValido, generarPasswordTemporal } from '../../lib/seguridad';
import { auditar, auditorDesdeUsuario } from '../../services/auditoria';
import { cambiarEstadoIdentidad, registrarIdentidad } from '../../services/identidad';
import { param } from '../../lib/http';

function mapearUsuario(u: Record<string, any>) {
  return {
    id: u.id,
    nombre: u.nombre,
    email: u.email,
    rol: u.rol,
    activo: Boolean(u.activo),
    creado_en: u.creado_en instanceof Date ? u.creado_en.toISOString() : u.creado_en,
  };
}

export function rutasEquipo(db: BaseDatos): Router {
  const router = Router();

  router.get('/equipo', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const filas = await db.query(
      `SELECT id, nombre, email, rol, activo, creado_en FROM usuarios
       WHERE cuenta_id = $1 ORDER BY (rol = 'dueno') DESC, creado_en ASC`,
      [ctx.cuentaId],
    );
    res.json({ usuarios: filas.map(mapearUsuario) });
  });

  router.post('/equipo', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const nombre = textoRequerido(body.nombre, 'el nombre del ayudante', 2, 80);
    const email = textoRequerido(body.email, 'el correo del ayudante', 5, 120).toLowerCase();
    if (!emailValido(email)) throw badRequest('Escribe un correo electrónico válido.');
    const passwordTemporal = typeof body.password_temporal === 'string' && body.password_temporal
      ? body.password_temporal
      : generarPasswordTemporal();
    if (passwordTemporal.length < 8) throw badRequest('La contraseña temporal debe tener al menos 8 caracteres.');
    if (body.rol !== undefined && body.rol !== 'ayudante') {
      throw badRequest('Desde aquí solo puedes crear usuarios ayudantes.');
    }

    try {
      const usuario = await db.tx(async (tx) => {
        const [existe] = await tx.query('SELECT 1 FROM usuarios WHERE lower(email) = $1', [email]);
        if (existe) throw conflict('Ya existe un usuario con ese correo.');
        const [nuevo] = await tx.query(
          `INSERT INTO usuarios (cuenta_id, email, nombre, rol, activo) VALUES ($1,$2,$3,'ayudante',true) RETURNING *`,
          [ctx.cuentaId, email, nombre],
        );
        await registrarIdentidad(tx, nuevo.id, { email, nombre, passwordTemporal });
        await auditar(tx, auditorDesdeUsuario(ctx), {
          categoria: 'equipo',
          accion: 'equipo.usuario_creado',
          entidad: 'usuario',
          entidadId: nuevo.id,
          descripcion: `Creó el usuario ayudante ${nombre} (${email}).`,
          datos: { rol: 'ayudante', email },
        });
        return mapearUsuario(nuevo);
      });
      res.status(201).json({ usuario, password_temporal: passwordTemporal });
    } catch (error: any) {
      if (error?.code === '23505') throw conflict('Ya existe un usuario con ese correo.');
      throw error;
    }
  });

  router.patch('/equipo/:id', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const activo = booleano(body.activo, 'El estado del usuario');
    const resultado = await db.tx(async (tx) => {
      const [objetivo] = await tx.query('SELECT * FROM usuarios WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, param(req, 'id')]);
      if (!objetivo) throw notFound('No encontramos ese usuario en tu panadería.');
      if (objetivo.id === ctx.usuarioId) throw badRequest('No puedes desactivar tu propio usuario.');
      if (objetivo.rol !== 'ayudante') throw forbidden('Solo puedes activar o desactivar usuarios ayudantes.');
      if (Boolean(objetivo.activo) === activo) return { usuario: mapearUsuario(objetivo), cambio: false, authUserId: objetivo.auth_user_id ?? null };
      const [actualizado] = await tx.query(
        'UPDATE usuarios SET activo = $3 WHERE cuenta_id = $1 AND id = $2 RETURNING *',
        [ctx.cuentaId, param(req, 'id'), activo],
      );
      if (!activo) {
        await tx.query('DELETE FROM sesiones_locales WHERE usuario_id = $1', [objetivo.id]);
      }
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'equipo',
        accion: activo ? 'equipo.usuario_reactivado' : 'equipo.usuario_desactivado',
        entidad: 'usuario',
        entidadId: objetivo.id,
        descripcion: `${activo ? 'Reactivó' : 'Desactivó'} al ayudante ${objetivo.nombre} (${objetivo.email}).`,
      });
      return { usuario: mapearUsuario(actualizado), cambio: true, authUserId: actualizado.auth_user_id ?? null };
    });
    if (resultado.cambio) {
      await cambiarEstadoIdentidad(resultado.authUserId, activo);
    }
    res.json({ usuario: resultado.usuario });
  });

  return router;
}
