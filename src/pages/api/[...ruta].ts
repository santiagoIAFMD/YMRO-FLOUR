import type { APIRoute } from 'astro';
import type { Server } from 'node:http';
import pg from 'pg';
import { crearApp } from '../../../server/src/app';
import { crearBasePgPool } from '../../../server/src/db/pg';
import { crearBasePglite } from '../../../server/src/db/pglite';
import { ejecutarSeed } from '../../../server/src/db/seed';
import type { BaseDatos } from '../../../server/src/db/tipos';
import type { ModoAuth } from '../../../server/src/lib/auth';

export const prerender = false;

interface ServidorInterno {
  server: Server;
  puerto: number;
}

let servidorPromesa: Promise<ServidorInterno> | null = null;

/** En Amplify Gen 3 el despliegue define AMPLIFY_BACKEND_BRANCH_ARN; en local no existe. */
function esProduccionGen3(): boolean {
  return Boolean(process.env.AMPLIFY_BACKEND_BRANCH_ARN);
}

/**
 * En la base gestionada de Gen 3 los datos de demostración se siembran la primera vez
 * que arranca la API (si no hay cuentas). Un lock de PostgreSQL evita que dos instancias
 * siembren a la vez. Así las fechas de la demo siempre quedan relativas al día de uso.
 */
async function sembrarSiHaceFalta(db: BaseDatos, pool: pg.Pool): Promise<void> {
  const cliente = await pool.connect();
  try {
    await cliente.query("SELECT pg_advisory_lock(hashtext('ymro_flour_seed'))");
    const res = await cliente.query('SELECT COUNT(*)::int AS n FROM cuentas');
    if (Number(res.rows[0]?.n ?? 0) === 0) {
      await ejecutarSeed(db, { silencioso: true });
      console.log('[ymro] Datos de demostración sembrados en la base gestionada.');
    }
  } catch (error) {
    console.error('[ymro] No se pudieron preparar los datos iniciales:', error);
  } finally {
    await cliente.query("SELECT pg_advisory_unlock(hashtext('ymro_flour_seed'))").catch(() => undefined);
    cliente.release();
  }
}

async function prepararProduccion(): Promise<BaseDatos> {
  const { createDatabaseConnector } = await import('@aws-amplifygen3/db-js');
  const conector = createDatabaseConnector();
  const pool = new pg.Pool(await conector.pgConfig());
  const db = crearBasePgPool(pool);
  await sembrarSiHaceFalta(db, pool);
  return db;
}

async function iniciarServidor(): Promise<ServidorInterno> {
  let db: BaseDatos;
  let modoAuth: ModoAuth;
  if (esProduccionGen3()) {
    db = await prepararProduccion();
    modoAuth = 'gen3';
  } else {
    const dataDir = process.env.PGLITE_DATA_DIR ?? 'server/data/ymro-flour';
    db = await crearBasePglite({ dataDir });
    modoAuth = 'local';
  }
  process.env.AUTH_MODE = modoAuth;
  const app = crearApp(db, { modoAuth });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', () => resolve());
    server.once('error', reject);
  });
  const direccion = server.address();
  if (!direccion || typeof direccion === 'string') {
    throw new Error('No se pudo obtener el puerto interno de la API.');
  }
  return { server, puerto: direccion.port };
}

function obtenerServidor(): Promise<ServidorInterno> {
  if (!servidorPromesa) {
    servidorPromesa = iniciarServidor().catch((error) => {
      servidorPromesa = null;
      throw error;
    });
  }
  return servidorPromesa;
}

/**
 * Puente Fetch→Express: reenvía la petición /api/* al servidor Express interno
 * (127.0.0.1, puerto efímero) y devuelve su respuesta tal cual, incluidas las cookies.
 */
export const ALL: APIRoute = async ({ request }) => {
  let puerto: number;
  try {
    puerto = (await obtenerServidor()).puerto;
  } catch (error) {
    console.error('[ymro] No se pudo iniciar la API:', error);
    return new Response(
      JSON.stringify({ error: 'El servidor no está disponible en este momento. Inténtalo de nuevo.', codigo: 'SIN_CONEXION' }),
      { status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } },
    );
  }

  const url = new URL(request.url);
  const destino = `http://127.0.0.1:${puerto}${url.pathname}${url.search}`;
  const cabecerasEntrada = new Headers();
  for (const [clave, valor] of request.headers.entries()) {
    const k = clave.toLowerCase();
    if (k === 'host' || k === 'connection' || k === 'content-length' || k === 'accept-encoding') continue;
    cabecerasEntrada.set(clave, valor);
  }
  // Express confía en el proxy (trust proxy): así req.secure refleja el HTTPS original
  // y la cookie de sesión se emite con Secure en producción.
  cabecerasEntrada.set('x-forwarded-proto', url.protocol.replace(':', ''));
  cabecerasEntrada.set('x-forwarded-host', url.host);

  let cuerpoEntrada: ArrayBuffer | undefined;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const buffer = await request.arrayBuffer();
    if (buffer.byteLength > 0) cuerpoEntrada = buffer;
  }

  let respuesta: Response;
  try {
    respuesta = await fetch(destino, {
      method: request.method,
      headers: cabecerasEntrada,
      body: cuerpoEntrada,
      redirect: 'manual',
    });
  } catch (error) {
    console.error('[ymro] Error interno del puente /api:', error);
    return new Response(
      JSON.stringify({ error: 'No pudimos conectarnos con el servidor. Inténtalo de nuevo.', codigo: 'SIN_CONEXION' }),
      { status: 502, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } },
    );
  }

  const cabecerasSalida = new Headers();
  respuesta.headers.forEach((valor, clave) => {
    const k = clave.toLowerCase();
    if (k === 'set-cookie' || k === 'content-encoding' || k === 'content-length' || k === 'transfer-encoding' || k === 'connection') return;
    cabecerasSalida.set(clave, valor);
  });
  const galletas = (respuesta.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
  for (const galleta of galletas) cabecerasSalida.append('set-cookie', galleta);

  const sinCuerpo = request.method === 'HEAD' || respuesta.status === 204 || respuesta.status === 304;
  const cuerpo = sinCuerpo ? null : await respuesta.arrayBuffer();
  return new Response(cuerpo, { status: respuesta.status, statusText: respuesta.statusText, headers: cabecerasSalida });
};
