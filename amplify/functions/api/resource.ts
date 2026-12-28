import { defineFunction, secret } from '@aws-amplify/backend';

/**
 * API de YMRO-FLOUR: una sola función Lambda con la app Express + PostgreSQL
 * (adaptador `pg` y `serverless-http`), expuesta mediante Function URL.
 *
 * Variables de entorno:
 * - AUTH_MODE=cognito: la API valida el ID token de Cognito en cada petición.
 * - DATABASE_URL: cadena de conexión de PostgreSQL gestionado (secreto de Amplify).
 * - DATABASE_SSL=require: exige TLS hacia la base de datos.
 *
 * El costo real mensual de esta función y de la base de datos es el que el
 * superadmin registra en la pantalla "Cobro e infraestructura".
 */
export const api = defineFunction({
  name: 'ymroFlourApi',
  entry: './handler.ts',
  timeoutSeconds: 29,
  memoryMB: 1024,
  environment: {
    AUTH_MODE: 'cognito',
    DATABASE_URL: secret('DATABASE_URL'),
    DATABASE_SSL: 'require',
  },
});
