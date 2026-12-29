import type { ServerAdmin } from '@aws-amplifygen3/auth-js/server';
import type { Consultable } from '../db/tipos';
import { hashPassword, verificarPassword } from '../lib/seguridad';

/**
 * Identidad de usuarios en YMRO-FLOUR.
 *
 * - Modo `local` (PGlite / pruebas): la contraseña vive solo como hash scrypt en
 *   `credenciales_locales`.
 * - Modo `gen3` (Amplify Gen 3): la fuente principal es el servicio de identidad del
 *   backend (Better Auth). El hash scrypt local se conserva como respaldo para
 *   aprovisionar usuarios sembrados o creados antes del despliegue, y para que un
 *   fallo temporal del servicio de identidad no bloquee el ingreso. Las operaciones
 *   administrativas usan `createServerAdmin` (firmadas con el rol de la aplicación).
 */

export function esModoGen3(): boolean {
  return process.env.AUTH_MODE === 'gen3';
}

function urlBackend(): string {
  const url = (process.env.AMPLIFY_BACKEND_URL ?? '').replace(/\/+$/, '');
  if (!url) throw new Error('Falta AMPLIFY_BACKEND_URL.');
  return url;
}

function origenConfiable(): string {
  return (process.env.AMPLIFY_APP_URL || 'https://ymro-flouur.amplify.app').replace(/\/+$/, '');
}

let adminGen3: ServerAdmin | null = null;
let adminPromesa: Promise<ServerAdmin> | null = null;

async function obtenerAdmin(): Promise<ServerAdmin> {
  if (adminGen3) return adminGen3;
  if (!adminPromesa) {
    adminPromesa = (async () => {
      const { createServerAdmin } = await import('@aws-amplifygen3/auth-js/server');
      adminGen3 = createServerAdmin({ baseUrl: `${urlBackend()}/auth` });
      return adminGen3;
    })().catch((error) => {
      adminPromesa = null;
      throw error;
    });
  }
  return adminPromesa;
}

async function buscarUsuarioAuthPorEmail(email: string): Promise<{ id: string } | null> {
  const admin = await obtenerAdmin();
  const objetivo = email.trim().toLowerCase();
  const { data, error } = await admin.listUsers({
    limit: 100,
    search: { field: 'email', value: objetivo, operator: 'contains' },
    sortBy: 'email',
  });
  if (error) {
    console.error('[identidad] No se pudo listar usuarios del servicio de identidad:', error);
    return null;
  }
  const encontrado = data.users.find((u) => (u.email ?? '').trim().toLowerCase() === objetivo);
  return encontrado ? { id: encontrado.id } : null;
}

/**
 * Garantiza que el usuario exista en el servicio de identidad de Gen 3 con la
 * contraseña indicada y sin bloqueo. Devuelve su id o `null` si no se pudo
 * (por ejemplo, si el rol de la aplicación no tiene permisos administrativos).
 */
async function asegurarUsuarioGen3(datos: {
  email: string;
  nombre: string;
  password: string;
  authUserId?: string | null;
}): Promise<string | null> {
  try {
    const admin = await obtenerAdmin();
    let userId: string | null = datos.authUserId ?? null;
    if (userId) {
      const { data, error } = await admin.getUser({ id: userId });
      if (error || !data.user) userId = null;
    }
    if (!userId) userId = (await buscarUsuarioAuthPorEmail(datos.email))?.id ?? null;
    if (!userId) {
      const creado = await admin.createUser({
        email: datos.email,
        password: datos.password,
        name: datos.nombre || datos.email,
      });
      if (!creado.error && creado.data.user?.id) {
        userId = creado.data.user.id;
      } else {
        const existente = await buscarUsuarioAuthPorEmail(datos.email);
        if (!existente) {
          console.error('[identidad] No se pudo crear el usuario en el servicio de identidad:', creado.error);
          return null;
        }
        userId = existente.id;
      }
    }
    const clave = await admin.setUserPassword({ userId, newPassword: datos.password });
    if (clave.error) {
      console.error('[identidad] No se pudo sincronizar la contraseña en el servicio de identidad:', clave.error);
    }
    // Si el usuario estaba bloqueado en el servicio de identidad, se levanta el bloqueo.
    // Si no estaba bloqueado, el servicio puede responder error; se ignora.
    await admin.unbanUser({ userId }).catch(() => undefined);
    return userId;
  } catch (error) {
    console.error('[identidad] Error sincronizando el usuario con el servicio de identidad:', error);
    return null;
  }
}

export interface NuevaIdentidad {
  email: string;
  nombre: string;
  passwordTemporal: string;
}

/**
 * Registra las credenciales del usuario al crearlo (dueño o ayudante).
 * - Local: guarda el hash scrypt en credenciales_locales.
 * - Gen 3: además crea el usuario en el servicio de identidad y guarda su id en
 *   `usuarios.auth_user_id`. Si el servicio de identidad no responde, el hash local
 *   permite entrar y la sincronización se reintenta en el primer ingreso.
 */
export async function registrarIdentidad(
  q: Consultable,
  usuarioId: string,
  datos: NuevaIdentidad,
): Promise<{ authUserId: string | null }> {
  await q.query(
    `INSERT INTO credenciales_locales (usuario_id, password_hash) VALUES ($1, $2)
     ON CONFLICT (usuario_id) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [usuarioId, hashPassword(datos.passwordTemporal)],
  );
  if (!esModoGen3()) return { authUserId: null };
  const authUserId = await asegurarUsuarioGen3({
    email: datos.email,
    nombre: datos.nombre,
    password: datos.passwordTemporal,
  });
  if (authUserId) {
    await q.query('UPDATE usuarios SET auth_user_id = $2 WHERE id = $1', [usuarioId, authUserId]);
  }
  return { authUserId };
}

/** Guarda una nueva contraseña temporal en la base local y cierra las sesiones abiertas del usuario. */
export async function restablecerPasswordLocal(q: Consultable, usuarioId: string, passwordTemporal: string): Promise<void> {
  await q.query(
    `INSERT INTO credenciales_locales (usuario_id, password_hash) VALUES ($1, $2)
     ON CONFLICT (usuario_id) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [usuarioId, hashPassword(passwordTemporal)],
  );
  await q.query('DELETE FROM sesiones_locales WHERE usuario_id = $1', [usuarioId]);
}

/**
 * Deja la nueva contraseña temporal en el servicio de identidad de Gen 3.
 * Nunca lanza: si el servicio falla, la contraseña local ya quedó actualizada y el
 * primer ingreso reintenta la sincronización.
 */
export async function restablecerPasswordRemoto(datos: {
  authUserId: string | null;
  email: string;
  nombre: string;
  passwordTemporal: string;
}): Promise<void> {
  if (!esModoGen3()) return;
  const userId = await asegurarUsuarioGen3({
    email: datos.email,
    nombre: datos.nombre,
    password: datos.passwordTemporal,
    authUserId: datos.authUserId,
  });
  if (userId) {
    console.log(`[identidad] Contraseña temporal sincronizada para ${datos.email}.`);
  }
}

/** Habilita o deshabilita el acceso de un usuario en el servicio de identidad de Gen 3. */
export async function cambiarEstadoIdentidad(authUserId: string | null, activo: boolean): Promise<void> {
  if (!esModoGen3() || !authUserId) return;
  try {
    const admin = await obtenerAdmin();
    const resultado = activo
      ? await admin.unbanUser({ userId: authUserId })
      : await admin.banUser({ userId: authUserId, reason: 'Usuario desactivado en YMRO-FLOUR' });
    if (resultado.error) {
      console.error('[identidad] No se pudo actualizar el estado en el servicio de identidad:', resultado.error);
    }
  } catch (error) {
    // El bloqueo en la base (usuarios.activo) sigue protegiendo el acceso.
    console.error('[identidad] No se pudo actualizar el estado en el servicio de identidad:', error);
  }
}

/**
 * Verifica correo y contraseña en modo Gen 3.
 * 1. Intenta el ingreso contra el servicio de identidad (Better Auth).
 * 2. Si falla, compara con el hash scrypt local; si coincide, sincroniza el usuario
 *    en el servicio de identidad (alta perezosa o contraseña) y permite el ingreso.
 */
export async function verificarCredencialesGen3(
  fila: { email: string; nombre: string; password_hash?: string | null; auth_user_id?: string | null },
  password: string,
): Promise<{ ok: boolean; authUserId: string | null }> {
  try {
    const clave = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? '';
    if (!clave) console.error('[identidad] Falta AMPLIFY_BACKEND_PUBLISHABLE_KEY; se usará el respaldo local.');
    const respuesta = await fetch(`${urlBackend()}/auth/sign-in/email`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        apikey: clave,
        origin: origenConfiable(),
      },
      body: JSON.stringify({ email: fila.email, password }),
    });
    if (respuesta.ok) {
      const cuerpo = (await respuesta.json().catch(() => null)) as { user?: { id?: string } } | null;
      return { ok: true, authUserId: cuerpo?.user?.id ?? fila.auth_user_id ?? null };
    }
    if (respuesta.status >= 500) {
      console.error('[identidad] El servicio de identidad respondió con estado', respuesta.status);
    }
  } catch (error) {
    console.error('[identidad] No se pudo consultar el servicio de identidad:', error);
  }

  const localOk = typeof fila.password_hash === 'string' && verificarPassword(password, fila.password_hash);
  if (!localOk) return { ok: false, authUserId: null };
  const authUserId = await asegurarUsuarioGen3({
    email: fila.email,
    nombre: fila.nombre,
    password,
    authUserId: fila.auth_user_id ?? null,
  });
  return { ok: true, authUserId };
}
