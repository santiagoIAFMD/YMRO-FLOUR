import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Consultable } from '../db/tipos';
import { forbidden, unauthorized } from './errores';
import { hashToken } from './seguridad';
import type { ContextoSuperadmin, ContextoUsuario, Rol } from './contexto';

export const COOKIE_SESION = 'ymro_session';
export const DURACION_SESION_DIAS = 7;

export interface UsuarioSesion {
  id: string;
  cuentaId: string | null;
  cuentaNombre: string | null;
  cuentaEstado: string | null;
  rol: Rol;
  nombre: string;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      usuario?: UsuarioSesion | null;
    }
  }
}

/**
 * - `local`: desarrollo y pruebas con PGlite; la contraseña se valida contra el hash scrypt local.
 * - `gen3`: despliegue en Amplify Gen 3; las credenciales se validan contra el servicio de
 *   identidad del backend (Better Auth) y, como respaldo, contra el hash scrypt local.
 * En ambos modos la sesión de la app es la cookie httpOnly `ymro_session` emitida por el servidor.
 */
export type ModoAuth = 'local' | 'gen3';

export function modoAuthDesdeEntorno(): ModoAuth {
  return process.env.AUTH_MODE === 'gen3' ? 'gen3' : 'local';
}

export function leerCookie(req: Request, nombre: string): string | null {
  const cabecera = req.headers.cookie;
  if (!cabecera) return null;
  for (const parte of cabecera.split(';')) {
    const idx = parte.indexOf('=');
    if (idx < 0) continue;
    const clave = parte.slice(0, idx).trim();
    if (clave === nombre) return decodeURIComponent(parte.slice(idx + 1).trim());
  }
  return null;
}

export function serializarUsuario(u: UsuarioSesion) {
  return {
    id: u.id,
    nombre: u.nombre,
    email: u.email,
    rol: u.rol,
    cuenta: u.cuentaId ? { id: u.cuentaId, nombre: u.cuentaNombre } : null,
  };
}

function filaAUsuario(fila: Record<string, any>): UsuarioSesion {
  return {
    id: fila.id,
    cuentaId: fila.cuenta_id ?? null,
    cuentaNombre: fila.cuenta_nombre ?? null,
    cuentaEstado: fila.cuenta_estado ?? null,
    rol: fila.rol as Rol,
    nombre: fila.nombre,
    email: fila.email,
  };
}

export async function crearSesionLocal(q: Consultable, usuarioId: string): Promise<{ token: string; expira: Date }> {
  const token = crypto.randomBytes(32).toString('base64url');
  const expira = new Date(Date.now() + DURACION_SESION_DIAS * 86400000);
  await q.query('INSERT INTO sesiones_locales (token_hash, usuario_id, expira_en) VALUES ($1, $2, $3)', [
    hashToken(token),
    usuarioId,
    expira,
  ]);
  return { token, expira };
}

export async function cerrarSesionLocal(q: Consultable, token: string | null): Promise<void> {
  if (!token) return;
  await q.query('DELETE FROM sesiones_locales WHERE token_hash = $1', [hashToken(token)]);
}

export function opcionesCookieSesion(expira: Date, secure: boolean) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    expires: expira,
  };
}

/**
 * Carga el usuario de la sesión a partir de la cookie httpOnly.
 * No importa el modo de autenticación: la sesión siempre vive en `sesiones_locales`.
 */
export function crearMiddlewareAuth(db: Consultable, _modo?: ModoAuth) {
  async function cargarUsuario(req: Request): Promise<UsuarioSesion | null> {
    const token = leerCookie(req, COOKIE_SESION);
    if (!token) return null;
    const [fila] = await db.query(
      `SELECT u.id, u.cuenta_id, u.nombre, u.email, u.rol, u.activo,
              c.nombre AS cuenta_nombre, c.estado AS cuenta_estado
       FROM sesiones_locales s
       JOIN usuarios u ON u.id = s.usuario_id
       LEFT JOIN cuentas c ON c.id = u.cuenta_id
       WHERE s.token_hash = $1 AND s.expira_en > now()`,
      [hashToken(token)],
    );
    if (!fila || !fila.activo) return null;
    return filaAUsuario(fila);
  }

  return async function cargarUsuarioMiddleware(req: Request, _res: Response, next: NextFunction) {
    try {
      req.usuario = await cargarUsuario(req);
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** Verifica que la cuenta de una panadería siga activa; el superadmin no tiene cuenta. */
function asegurarCuentaActiva(usuario: UsuarioSesion) {
  if (usuario.rol === 'superadmin') return;
  if (!usuario.cuentaId) throw forbidden('Tu usuario no está vinculado a una panadería.');
  if (usuario.cuentaEstado === 'pausada') {
    throw forbidden('Esta panadería está pausada por el administrador. Comunícate con YMRO-FLOUR.');
  }
  if (usuario.cuentaEstado === 'eliminada') {
    throw forbidden('Esta cuenta fue eliminada. Comunícate con YMRO-FLOUR.');
  }
  if (usuario.cuentaEstado !== 'activa') throw forbidden('La cuenta no está disponible.');
}

export function requiereSesion(req: Request, _res: Response, next: NextFunction) {
  const usuario = req.usuario;
  if (!usuario) return next(unauthorized('Tu sesión terminó o no has iniciado sesión.'));
  try {
    asegurarCuentaActiva(usuario);
  } catch (error) {
    return next(error);
  }
  next();
}

export function requiereDueno(req: Request, _res: Response, next: NextFunction) {
  const usuario = req.usuario;
  if (!usuario) return next(unauthorized());
  try {
    asegurarCuentaActiva(usuario);
  } catch (error) {
    return next(error);
  }
  if (usuario.rol !== 'dueno') return next(forbidden('Solo el dueño de la panadería puede usar esta sección.'));
  next();
}

export function requiereSuperadmin(req: Request, _res: Response, next: NextFunction) {
  const usuario = req.usuario;
  if (!usuario) return next(unauthorized());
  if (usuario.rol !== 'superadmin') return next(forbidden('Esta sección es solo para el administrador de YMRO-FLOUR.'));
  next();
}

/** Contexto de negocio: cuenta y usuario salen de la sesión, nunca de la petición. */
export function contextoUsuario(req: Request): ContextoUsuario {
  const u = req.usuario;
  if (!u || u.rol === 'superadmin' || !u.cuentaId) throw unauthorized();
  return {
    usuarioId: u.id,
    cuentaId: u.cuentaId,
    cuentaNombre: u.cuentaNombre ?? '',
    rol: u.rol,
    nombre: u.nombre,
    email: u.email,
  };
}

export function contextoSuperadmin(req: Request): ContextoSuperadmin {
  const u = req.usuario;
  if (!u || u.rol !== 'superadmin') throw unauthorized();
  return { usuarioId: u.id, rol: 'superadmin', nombre: u.nombre, email: u.email };
}
