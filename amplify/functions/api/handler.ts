/**
 * Punto de entrada de la función Lambda de Amplify.
 * Reutiliza exactamente la misma app Express del backend local (`server/src/lambda.ts`),
 * cambiando PGlite por PostgreSQL gestionado a través de DATABASE_URL.
 */
export { handler } from '../../../server/src/lambda';
