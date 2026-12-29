import { Router } from 'express';
import type { BaseDatos } from '../db/tipos';
import {
  COOKIE_SESION,
  cerrarSesionLocal,
  crearSesionLocal,
  leerCookie,
  opcionesCookieSesion,
  serializarUsuario,
  type ModoAuth,
} from '../lib/auth';
import { HttpError, badRequest, forbidden, unauthorized } from '../lib/errores';
import { verificarPassword } from '../lib/seguridad';
import { verificarCredencialesGen3 } from '../services/identidad';

export function rutasAuth(db: BaseDatos, modo: ModoAuth): Router {
  const router = Router();

  router.post('/login', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) throw badRequest('Escribe tu correo y tu contraseña.');

    const [fila] = await db.query(
      `SELECT u.id, u.cuenta_id, u.nombre, u.email, u.rol, u.activo, u.auth_user_id,
              c.nombre AS cuenta_nombre, c.estado AS cuenta_estado,
              cl.password_hash
       FROM usuarios u
       LEFT JOIN cuentas c ON c.id = u.cuenta_id
       LEFT JOIN credenciales_locales cl ON cl.usuario_id = u.id
       WHERE lower(u.email) = $1`,
      [email],
    );

    let autenticado = false;
    let authUserId: string | null = null;
    if (fila) {
      if (modo === 'gen3') {
        const resultado = await verificarCredencialesGen3(
          {
            email: fila.email,
            nombre: fila.nombre,
            password_hash: fila.password_hash ?? null,
            auth_user_id: fila.auth_user_id ?? null,
          },
          password,
        );
        autenticado = resultado.ok;
        authUserId = resultado.authUserId;
      } else {
        autenticado = typeof fila.password_hash === 'string' && verificarPassword(password, fila.password_hash);
      }
    }
    if (!fila || !autenticado) {
      throw new HttpError(401, 'Correo o contraseña incorrectos.', 'CREDENCIALES_INVALIDAS');
    }
    if (!fila.activo) throw forbidden('Tu usuario está inactivo. Pídele al dueño de la panadería que lo reactive.');
    if (fila.rol !== 'superadmin') {
      if (fila.cuenta_estado === 'pausada') throw forbidden('Esta panadería está pausada por el administrador de YMRO-FLOUR.');
      if (fila.cuenta_estado === 'eliminada') throw forbidden('Esta cuenta fue eliminada. Comunícate con YMRO-FLOUR.');
      if (fila.cuenta_estado !== 'activa') throw forbidden('La cuenta no está disponible.');
    }

    // En Gen 3 se guarda el id del usuario del servicio de identidad para agilizar
    // restablecimientos de contraseña y bloqueos posteriores.
    if (modo === 'gen3' && authUserId && authUserId !== fila.auth_user_id) {
      await db.query('UPDATE usuarios SET auth_user_id = $2 WHERE id = $1', [fila.id, authUserId]);
    }

    const { token, expira } = await crearSesionLocal(db, fila.id);
    res.cookie(COOKIE_SESION, token, opcionesCookieSesion(expira, req.secure));
    res.json({
      usuario: serializarUsuario({
        id: fila.id,
        cuentaId: fila.cuenta_id ?? null,
        cuentaNombre: fila.cuenta_nombre ?? null,
        cuentaEstado: fila.cuenta_estado ?? null,
        rol: fila.rol,
        nombre: fila.nombre,
        email: fila.email,
      }),
    });
  });

  router.post('/logout', async (req, res) => {
    await cerrarSesionLocal(db, leerCookie(req, COOKIE_SESION));
    res.clearCookie(COOKIE_SESION, { path: '/' });
    res.json({ ok: true });
  });

  router.get('/me', (req, res) => {
    if (!req.usuario) throw unauthorized('No hay una sesión activa.');
    res.json({ usuario: serializarUsuario(req.usuario) });
  });

  return router;
}
