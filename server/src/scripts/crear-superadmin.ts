import 'dotenv/config';
import { crearBasePg } from '../db/pg';

/**
 * Registra (o repara) el usuario superadmin de YMRO-FLOUR en el PostgreSQL de producción,
 * enlazándolo con su usuario de Cognito mediante `cognito_sub`.
 *
 * Antes debes crear el usuario en Cognito (consola de AWS o `aws cognito-idp admin-create-user`)
 * y copiar su "sub" (Atributo sub / Username en el pool con ingreso por correo).
 *
 * Uso:
 *   DATABASE_URL=postgres://... npm run db:superadmin -- admin@ymroflour.co <cognito_sub> "Administrador YMRO-FLOUR"
 */
async function main() {
  const [emailArg, subArg, nombreArg] = process.argv.slice(2);
  const email = (emailArg ?? '').trim().toLowerCase();
  const cognitoSub = (subArg ?? '').trim();
  const nombre = (nombreArg ?? 'Administrador YMRO-FLOUR').trim() || 'Administrador YMRO-FLOUR';

  if (!process.env.DATABASE_URL) {
    console.error('Falta DATABASE_URL. Este script escribe en el PostgreSQL de producción, no en la base local PGlite.');
    process.exit(1);
  }
  if (!email || !cognitoSub) {
    console.error('Uso: npm run db:superadmin -- <email> <cognito_sub> ["Nombre"]');
    process.exit(1);
  }

  const db = crearBasePg({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'disable' ? false : undefined,
    max: 1,
  });
  try {
    const [existente] = await db.query<{ id: string; rol: string }>(
      'SELECT id, rol FROM usuarios WHERE lower(email) = $1 OR cognito_sub = $2 LIMIT 1',
      [email, cognitoSub],
    );
    if (existente) {
      if (existente.rol !== 'superadmin') {
        console.error(`El correo ${email} ya pertenece a un usuario con rol "${existente.rol}". No se modificó.`);
        process.exit(1);
      }
      await db.query(
        `UPDATE usuarios SET email = $2, cognito_sub = $3, nombre = $4, activo = true WHERE id = $1`,
        [existente.id, email, cognitoSub, nombre],
      );
      console.log(`Superadmin actualizado: ${email} (usuario ${existente.id}).`);
    } else {
      const [creado] = await db.query<{ id: string }>(
        `INSERT INTO usuarios (cuenta_id, cognito_sub, email, nombre, rol, activo)
         VALUES (NULL, $1, $2, $3, 'superadmin', true) RETURNING id`,
        [cognitoSub, email, nombre],
      );
      console.log(`Superadmin creado: ${email} (usuario ${creado.id}).`);
    }
    console.log('Ya puedes entrar a /login con ese correo y la contraseña de Cognito; verás el panel /admin.');
  } finally {
    await db.cerrar();
  }
}

main().catch((error) => {
  console.error('No se pudo registrar el superadmin:', error);
  process.exit(1);
});
