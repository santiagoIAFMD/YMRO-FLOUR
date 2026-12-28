import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearApp } from './app';
import { crearBasePg } from './db/pg';
import { crearBasePglite } from './db/pglite';
import type { BaseDatos } from './db/tipos';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(__dirname, '../..');

async function main() {
  const modoAuth = (process.env.AUTH_MODE ?? 'local') === 'cognito' ? 'cognito' : 'local';
  let db: BaseDatos;

  if (process.env.DATABASE_URL) {
    db = crearBasePg({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_SSL === 'disable' ? false : undefined,
    });
    console.log('Base de datos: PostgreSQL (DATABASE_URL).');
  } else {
    const dataDir = process.env.PGLITE_DATA_DIR ?? 'server/data/ymro-flour';
    db = await crearBasePglite({ dataDir });
    console.log(`Base de datos local: PGlite en ${dataDir}.`);
  }

  const app = crearApp(db, { modoAuth, distDir: path.join(raiz, 'dist') });
  const puerto = Number(process.env.PORT ?? 3001);
  const servidor = app.listen(puerto, () => {
    console.log(`YMRO-FLOUR API lista en http://localhost:${puerto} (auth: ${modoAuth}).`);
    if (modoAuth === 'local' && !process.env.DATABASE_URL) {
      console.log('Datos de demostración: maria@laespiga.co / Panaderia2026! · admin@ymroflour.co / Admin2026!');
    }
  });

  const cerrar = async () => {
    servidor.close(async () => {
      await db.cerrar().catch(() => undefined);
      process.exit(0);
    });
  };
  process.on('SIGINT', cerrar);
  process.on('SIGTERM', cerrar);
}

main().catch((error) => {
  console.error('No se pudo iniciar el servidor:', error);
  process.exit(1);
});
