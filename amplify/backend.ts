import { defineBackend } from '@aws-amplify/backend';
import { FunctionUrlAuthType, HttpMethod } from 'aws-cdk-lib/aws-lambda';
import type { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import { auth } from './auth/resource';
import { api } from './functions/api/resource';

/**
 * Backend de YMRO-FLOUR (Amplify Gen 2):
 * - auth: Cognito User Pool con ingreso por correo y contraseña.
 * - api:  una función Lambda (Express + PostgreSQL) con Function URL pública.
 *
 * No se usa Aurora ni DataStore: la base de datos es un PostgreSQL gestionado
 * externo (RDS, Neon, Supabase, etc.) cuya cadena de conexión vive en el
 * secreto DATABASE_URL.
 */
const backend = defineBackend({ auth, api });

// `defineFunction` crea un NodejsFunction de CDK; lo tratamos como tal para usar sus métodos.
const apiLambda = backend.api.resources.lambda as NodejsFunction;

// La API valida los ID tokens de Cognito y administra usuarios con el SDK de admin.
apiLambda.addEnvironment('COGNITO_USER_POOL_ID', backend.auth.resources.userPool.userPoolId);
apiLambda.addEnvironment('COGNITO_CLIENT_ID', backend.auth.resources.userPoolClient.userPoolClientId);

backend.auth.resources.userPool.grant(
  apiLambda,
  'cognito-idp:AdminCreateUser',
  'cognito-idp:AdminDisableUser',
  'cognito-idp:AdminEnableUser',
  'cognito-idp:AdminSetUserPassword',
  'cognito-idp:AdminGetUser',
);

// Function URL pública: el frontend la llama con Authorization: Bearer <ID token>.
// El backend siempre deriva la cuenta y el rol del token, nunca de datos del cliente.
const apiUrl = apiLambda.addFunctionUrl({
  authType: FunctionUrlAuthType.NONE,
  cors: {
    allowedOrigins: ['*'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
    allowedMethods: [HttpMethod.ALL],
  },
});

// El frontend lee `custom.api_url` desde amplify_outputs.json (ver src/lib/api.ts).
backend.addOutput({
  custom: {
    api_url: apiUrl.url,
  },
});
