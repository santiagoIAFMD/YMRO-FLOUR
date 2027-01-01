import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BaseDatos, Consultable, Registro } from './tipos';
import { ejecutarSeed } from './seed';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function leerEsquema(): string {
  // En desarrollo/pruebas el archivo vive junto a este módulo. Cuando Astro compila el
  // servidor en un chunk, `import.meta.url` apunta a dist/server/chunks; en ese caso se
  // lee el esquema desde la raíz del proyecto (solo aplica al modo local con PGlite).
  const candidatos = [
    path.join(__dirname, 'schema.sql'),
    path.join(process.cwd(), 'server', 'src', 'db', 'schema.sql'),
  ];
  for (const candidato of candidatos) {
    if (fs.existsSync(candidato)) return fs.readFileSync(candidato, 'utf8');
  }
  throw new Error(`No se encontró schema.sql (buscado en: ${candidatos.join(', ')}).`);
}

export interface OpcionesPglite {
  dataDir?: string;
  seed?: boolean;
  silencioso?: boolean;
}

/**
 * PostgreSQL embebido (PGlite) para desarrollo local, pruebas y demo.
 * En AWS se usa PostgreSQL gestionado con el adaptador pg.
 */
export async function crearBasePglite(opciones: OpcionesPglite = {}): Promise<BaseDatos> {
  const dataDir = opciones.dataDir ?? 'server/data/ymro-flour';
  const esMemoria = dataDir === 'memory://' || dataDir === ':memory:';
  let ruta: string | undefined;
  if (!esMemoria) {
    ruta = path.resolve(process.cwd(), dataDir);
    fs.mkdirSync(ruta, { recursive: true });
  }
  const pg = ruta ? new PGlite(ruta) : new PGlite();
  await pg.waitReady;
  await pg.exec(leerEsquema());
  // Bases locales creadas antes de la migración a Amplify Gen 3 tenían `cognito_sub`.
  // Se agrega la columna nueva sin borrar datos para que la demo local siga funcionando.
  await pg.exec('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS auth_user_id text UNIQUE');
  // Fase 1 de pedidos remotos: configuración del enlace público y estado 'por_confirmar'.
  // Refleja migrations/20261231120000_pedidos_remotos_fase1.sql sobre bases ya creadas.
  await pg.exec(`
    ALTER TABLE configuracion_cuenta ADD COLUMN IF NOT EXISTS whatsapp_pedidos text;
    ALTER TABLE configuracion_cuenta
      ADD COLUMN IF NOT EXISTS pedidos_remotos_activo boolean NOT NULL DEFAULT false;
    ALTER TABLE pedidos DROP CONSTRAINT IF EXISTS pedidos_estado_check;
    ALTER TABLE pedidos
      ADD CONSTRAINT pedidos_estado_check
      CHECK (estado IN ('por_confirmar', 'pendiente', 'listo', 'entregado', 'cancelado'));
  `);

  const q: Consultable = {
    async query<T = Registro>(texto: string, params?: unknown[]): Promise<T[]> {
      const res = await pg.query<T>(texto, params as any[]);
      return res.rows;
    },
  };

  const db: BaseDatos = {
    query: q.query,
    async tx<T>(fn: (tx: Consultable) => Promise<T>): Promise<T> {
      return pg.transaction(async (tx) => {
        const txQ: Consultable = {
          async query<R = Registro>(texto: string, params?: unknown[]): Promise<R[]> {
            const res = await tx.query<R>(texto, params as any[]);
            return res.rows;
          },
        };
        return fn(txQ);
      }) as Promise<T>;
    },
    async cerrar() {
      await pg.close();
    },
  };

  const seed = opciones.seed ?? true;
  if (seed) {
    const [{ n }] = await db.query<{ n: number | string }>('SELECT COUNT(*)::int AS n FROM cuentas');
    if (Number(n) === 0) {
      await ejecutarSeed(db, { silencioso: opciones.silencioso });
    }
  }

  return db;
}
