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

export function rutasAuth(db: BaseDatos, modo: ModoAuth): Router {
  const router = Router();

  router.post('/login', async (req, res) => {
    if (modo === 'cognito') {
      throw badRequest('En este entorno el ingreso se hace directamente con Cognito.');
    }
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) throw badRequest('Escribe tu correo y tu contraseña.');

    const [fila] = await db.query(
      `SELECT u.id, u.cuenta_id, u.nombre, u.email, u.rol, u.activo,
              c.nombre AS cuenta_nombre, c.estado AS cuenta_estado,
              cl.password_hash
       FROM usuarios u
       LEFT JOIN cuentas c ON c.id = u.cuenta_id
       JOIN credenciales_locales cl ON cl.usuario_id = u.id
       WHERE lower(u.email) = $1`,
      [email],
    );
    if (!fila || !verificarPassword(password, fila.password_hash)) {
      throw new HttpError(401, 'Correo o contraseña incorrectos.', 'CREDENCIALES_INVALIDAS');
    }
    if (!fila.activo) throw forbidden('Tu usuario está inactivo. Pídele al dueño de la panadería que lo reactive.');
    if (fila.rol !== 'superadmin') {
      if (fila.cuenta_estado === 'pausada') throw forbidden('Esta panadería está pausada por el administrador de YMRO-FLOUR.');
      if (fila.cuenta_estado === 'eliminada') throw forbidden('Esta cuenta fue eliminada. Comunícate con YMRO-FLOUR.');
      if (fila.cuenta_estado !== 'activa') throw forbidden('La cuenta no está disponible.');
    }

    const { token, expira } = await crearSesionLocal(db, fila.id);
    res.cookie(COOKIE_SESION, token, opcionesCookieSesion(expira, false));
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
    if (modo === 'local') {
      await cerrarSesionLocal(db, leerCookie(req, COOKIE_SESION));
    }
    res.clearCookie(COOKIE_SESION, { path: '/' });
    res.json({ ok: true });
  });

  router.get('/me', (req, res) => {
    if (!req.usuario) throw unauthorized('No hay una sesión activa.');
    res.json({ usuario: serializarUsuario(req.usuario) });
  });

  return router;
}
