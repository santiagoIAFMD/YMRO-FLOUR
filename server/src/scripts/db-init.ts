import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearBasePg } from '../db/pg';

/**
 * Aplica el esquema (server/src/db/schema.sql) a un PostgreSQL gestionado.
 * Es idempotente: usa CREATE TABLE IF NOT EXISTS, así que se puede correr varias veces.
 *
 * Uso: DATABASE_URL=postgres://... npm run db:init
 * (En AWS, DATABASE_URL y DATABASE_SSL viven como variables de entorno / secreto de Amplify).
 */
async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('Falta DATABASE_URL. Este script solo aplica el esquema a un PostgreSQL real; para la base local usa "npm run db:reset".');
    process.exit(1);
  }
  const db = crearBasePg({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'disable' ? false : undefined,
    max: 1,
  });
  try {
    const esquema = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../db/schema.sql'), 'utf8');
    await db.query(esquema);
    const tablas = await db.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM information_schema.tables WHERE table_schema = 'public'`,
    );
    console.log(`Esquema aplicado en PostgreSQL. Tablas en public: ${tablas[0]?.n ?? '?'}.`);
  } finally {
    await db.cerrar();
  }
}

main().catch((error) => {
  console.error('No se pudo aplicar el esquema:', error);
  process.exit(1);
});
