import serverless from 'serverless-http';
import { crearApp } from './app';
import { crearBasePg } from './db/pg';

let handlerCache: ReturnType<typeof serverless> | null = null;

/**
 * Punto de entrada de AWS Lambda (Function URL detrás de Amplify Hosting).
 * Reutiliza la instancia de la app entre invocaciones para aprovechar el pool de PostgreSQL.
 */
export async function handler(event: object, context: object) {
  if (!handlerCache) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('Falta la variable DATABASE_URL.');
    const db = crearBasePg({
      connectionString,
      ssl: process.env.DATABASE_SSL === 'disable' ? false : undefined,
      max: 3,
    });
    const app = crearApp(db, { modoAuth: 'cognito' });
    handlerCache = serverless(app);
  }
  return handlerCache(event, context);
}
