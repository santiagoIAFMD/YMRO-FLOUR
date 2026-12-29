import 'dotenv/config';
import { crearApp } from './app';
import { crearBasePg } from './db/pg';
import { crearBasePglite } from './db/pglite';
import type { BaseDatos } from './db/tipos';
import { modoAuthDesdeEntorno } from './lib/auth';

/**
 * Servidor de API independiente (sin frontend), útil para depurar la API con PGlite
 * o con un PostgreSQL propio vía DATABASE_URL. La app completa se ejecuta con
 * `npm run dev` (Astro SSR, que monta esta misma API en /api).
 */
async function main() {
  const modoAuth = modoAuthDesdeEntorno();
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

  const app = crearApp(db, { modoAuth });
  const puerto = Number(process.env.PORT ?? 3001);
  app.listen(puerto, () => {
    console.log(`YMRO-FLOUR API lista en http://localhost:${puerto} (auth: ${modoAuth}).`);
    if (modoAuth === 'local' && !process.env.DATABASE_URL) {
      console.log('Datos de demostración: maria@laespiga.co / Panaderia2026! · admin@ymroflour.co / Admin2026!');
    }
  });
}

main().catch((error) => {
  console.error('No se pudo iniciar el servidor:', error);
  process.exit(1);
});
