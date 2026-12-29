import pg from 'pg';
import type { BaseDatos, Consultable, Registro } from './tipos';

// Las fechas DATE viajan como cadenas AAAA-MM-DD para no depender de la zona horaria del proceso.
pg.types.setTypeParser(1082, (valor: string) => valor);

export interface OpcionesPg {
  connectionString: string;
  ssl?: boolean;
  max?: number;
}

/** Adaptador de producción: PostgreSQL gestionado (RDS, Neon, Supabase, etc.). */
export function crearBasePg(opciones: OpcionesPg): BaseDatos {
  const pool = new pg.Pool({
    connectionString: opciones.connectionString,
    max: opciones.max ?? 5,
    ssl: opciones.ssl === false ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 10000,
  });

  return crearBasePgPool(pool);
}

/**
 * Envuelve un pool de `pg` ya configurado como BaseDatos.
 * En Amplify Gen 3 el pool se crea con `createDatabaseConnector().pgConfig()`, que
 * renueva el token de AWS Sign-In por cada conexión nueva.
 */
export function crearBasePgPool(pool: pg.Pool): BaseDatos {
  const q: Consultable = {
    async query<T = Registro>(texto: string, params?: unknown[]): Promise<T[]> {
      const res = await pool.query(texto, params as any[]);
      return res.rows as T[];
    },
  };

  return {
    query: q.query,
    async tx<T>(fn: (tx: Consultable) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const txQ: Consultable = {
          async query<R = Registro>(texto: string, params?: unknown[]): Promise<R[]> {
            const res = await client.query(texto, params as any[]);
            return res.rows as R[];
          },
        };
        const resultado = await fn(txQ);
        await client.query('COMMIT');
        return resultado;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    async cerrar() {
      await pool.end();
    },
  };
}
