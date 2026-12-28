import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { crearBasePglite } from '../db/pglite';

/** Borra la base local de demostración y la vuelve a crear con los datos de ejemplo. */
async function main() {
  if (process.env.DATABASE_URL) {
    console.error('DATABASE_URL está definida: este script solo reinicia la base local PGlite. No se tocó PostgreSQL.');
    process.exit(1);
  }
  const dataDir = process.env.PGLITE_DATA_DIR ?? 'server/data/ymro-flour';
  const ruta = path.resolve(process.cwd(), dataDir);
  fs.rmSync(ruta, { recursive: true, force: true });
  const db = await crearBasePglite({ dataDir });
  await db.cerrar();
  console.log('Base local reiniciada. Cuentas de demostración:');
  console.log('  Dueña La Espiga:   maria@laespiga.co / Panaderia2026!');
  console.log('  Ayudante Espiga:   ayudante@laespiga.co / Ayudante2026!');
  console.log('  Dueño El Trigal:   carlos@eltrigal.co / Panaderia2026!');
  console.log('  Superadmin:        admin@ymroflour.co / Admin2026!');
  console.log('  Enlaces públicos:  /r/c_01H y /r/c_02H');
}

main().catch((error) => {
  console.error('No se pudo reiniciar la base local:', error);
  process.exit(1);
});
