import {
  AdminCreateUserCommand,
  AdminDisableUserCommand,
  AdminEnableUserCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import type { Consultable } from '../db/tipos';
import { hashPassword } from '../lib/seguridad';

function esCognito(): boolean {
  return (process.env.AUTH_MODE ?? 'local') === 'cognito';
}

let clienteCognito: CognitoIdentityProviderClient | null = null;

function obtenerClienteCognito(): CognitoIdentityProviderClient {
  if (!clienteCognito) {
    clienteCognito = new CognitoIdentityProviderClient({ region: process.env.AWS_REGION ?? 'us-east-1' });
  }
  return clienteCognito;
}

export interface NuevaIdentidad {
  email: string;
  nombre: string;
  passwordTemporal: string;
}

/**
 * Registra las credenciales del usuario.
 * - Local: guarda el hash scrypt en credenciales_locales.
 * - AWS: crea el usuario en Cognito con contraseña temporal (sin enviar correo) y devuelve su sub.
 */
export async function registrarIdentidad(q: Consultable, usuarioId: string, datos: NuevaIdentidad): Promise<{ cognitoSub: string | null }> {
  if (!esCognito()) {
    await q.query('INSERT INTO credenciales_locales (usuario_id, password_hash) VALUES ($1, $2)', [
      usuarioId,
      hashPassword(datos.passwordTemporal),
    ]);
    return { cognitoSub: null };
  }
  const userPoolId = process.env.COGNITO_USER_POOL_ID;
  if (!userPoolId) throw new Error('Falta COGNITO_USER_POOL_ID.');
  const salida = await obtenerClienteCognito().send(
    new AdminCreateUserCommand({
      UserPoolId: userPoolId,
      Username: datos.email,
      TemporaryPassword: datos.passwordTemporal,
      MessageAction: 'SUPPRESS',
      UserAttributes: [
        { Name: 'email', Value: datos.email },
        { Name: 'email_verified', Value: 'true' },
        { Name: 'name', Value: datos.nombre },
      ],
    }),
  );
  const sub = (salida.User as { Sub?: string } | undefined)?.Sub ?? null;
  if (!sub) throw new Error('Cognito no devolvió el identificador del usuario.');
  await q.query('UPDATE usuarios SET cognito_sub = $2 WHERE id = $1', [usuarioId, sub]);
  return { cognitoSub: sub };
}

/**
 * Guarda una nueva contraseña temporal en la base local y cierra las sesiones abiertas del usuario.
 * Se usa siempre (en modo Cognito la contraseña efectiva vive en Cognito, pero mantener el hash local no estorba).
 */
export async function restablecerPasswordLocal(q: Consultable, usuarioId: string, passwordTemporal: string): Promise<void> {
  await q.query(
    `INSERT INTO credenciales_locales (usuario_id, password_hash) VALUES ($1, $2)
     ON CONFLICT (usuario_id) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [usuarioId, hashPassword(passwordTemporal)],
  );
  await q.query('DELETE FROM sesiones_locales WHERE usuario_id = $1', [usuarioId]);
}

/** Deja una contraseña temporal nueva en Cognito para que el usuario deba cambiarla al entrar. */
export async function restablecerPasswordCognito(cognitoSub: string | null, email: string, passwordTemporal: string): Promise<void> {
  if (!esCognito()) return;
  const userPoolId = process.env.COGNITO_USER_POOL_ID;
  if (!userPoolId) throw new Error('Falta COGNITO_USER_POOL_ID.');
  await obtenerClienteCognito().send(
    new AdminSetUserPasswordCommand({
      UserPoolId: userPoolId,
      Username: cognitoSub ?? email,
      Password: passwordTemporal,
      Permanent: false,
    }),
  );
}

/** Habilita o deshabilita el acceso de un usuario en Cognito (en local el bloqueo lo hace usuarios.activo). */
export async function cambiarEstadoIdentidad(cognitoSub: string | null, activo: boolean): Promise<void> {
  if (!esCognito() || !cognitoSub) return;
  const userPoolId = process.env.COGNITO_USER_POOL_ID;
  if (!userPoolId) return;
  const comando = activo
    ? new AdminEnableUserCommand({ UserPoolId: userPoolId, Username: cognitoSub })
    : new AdminDisableUserCommand({ UserPoolId: userPoolId, Username: cognitoSub });
  try {
    await obtenerClienteCognito().send(comando);
  } catch (error) {
    // Si Cognito falla, el bloqueo en la base (usuarios.activo) sigue protegiendo el acceso.
    console.error('No se pudo actualizar el estado en Cognito:', error);
  }
}
