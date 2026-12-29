import 'dotenv/config';
import { crearBasePg } from '../db/pg';
import { hashPassword } from '../lib/seguridad';

/**
 * Registra (o repara) el usuario superadmin de YMRO-FLOUR en un PostgreSQL accesible
 * por DATABASE_URL. En Amplify Gen 3 la base gestionada no acepta conexiones directas
 * sin token de AWS, así que lo normal es que el superadmin de demostración ya venga
 * sembrado; este script sirve para un PostgreSQL propio o para recuperar el acceso.
 *
 * Uso:
 *   DATABASE_URL=postgres://... npm run db:superadmin -- admin@ymroflour.co "ClaveSegura2026!" "Administrador YMRO-FLOUR"
 */
async function main() {
  const [emailArg, passwordArg, nombreArg] = process.argv.slice(2);
  const email = (emailArg ?? '').trim().toLowerCase();
  const password = passwordArg ?? '';
  const nombre = (nombreArg ?? 'Administrador YMRO-FLOUR').trim() || 'Administrador YMRO-FLOUR';

  if (!process.env.DATABASE_URL) {
    console.error('Falta DATABASE_URL. Para la base local PGlite usa "npm run db:reset".');
    process.exit(1);
  }
  if (!email || password.length < 8) {
    console.error('Uso: npm run db:superadmin -- <email> <contraseña (mínimo 8 caracteres)> ["Nombre"]');
    process.exit(1);
  }

  const db = crearBasePg({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'disable' ? false : undefined,
    max: 1,
  });
  try {
    const [existente] = await db.query<{ id: string; rol: string }>(
      'SELECT id, rol FROM usuarios WHERE lower(email) = $1 LIMIT 1',
      [email],
    );
    let usuarioId: string;
    if (existente) {
      if (existente.rol !== 'superadmin') {
        console.error(`El correo ${email} ya pertenece a un usuario con rol "${existente.rol}". No se modificó.`);
        process.exit(1);
      }
      usuarioId = existente.id;
      await db.query(`UPDATE usuarios SET nombre = $2, activo = true WHERE id = $1`, [usuarioId, nombre]);
      console.log(`Superadmin actualizado: ${email} (usuario ${usuarioId}).`);
    } else {
      const [creado] = await db.query<{ id: string }>(
        `INSERT INTO usuarios (cuenta_id, email, nombre, rol, activo)
         VALUES (NULL, $1, $2, 'superadmin', true) RETURNING id`,
        [email, nombre],
      );
      usuarioId = creado.id;
      console.log(`Superadmin creado: ${email} (usuario ${usuarioId}).`);
    }
    await db.query(
      `INSERT INTO credenciales_locales (usuario_id, password_hash) VALUES ($1, $2)
       ON CONFLICT (usuario_id) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
      [usuarioId, hashPassword(password)],
    );
    console.log('Listo. Entra a /login con ese correo y contraseña; verás el panel /admin.');
  } finally {
    await db.cerrar();
  }
}

main().catch((error) => {
  console.error('No se pudo registrar el superadmin:', error);
  process.exit(1);
});
