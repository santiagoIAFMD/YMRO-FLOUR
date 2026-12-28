import { defineAuth } from '@aws-amplify/backend';

/**
 * Autenticación con correo y contraseña (Amazon Cognito User Pool).
 *
 * Los usuarios NO se registran solos:
 * - El superadmin crea las panaderías y el usuario dueño.
 * - El dueño crea a sus ayudantes desde la pantalla Equipo.
 * En ambos casos la API crea el usuario en Cognito con una contraseña temporal
 * (AdminCreateUser con MessageAction SUPPRESS) y la muestra una sola vez.
 */
export const auth = defineAuth({
  loginWith: {
    email: {
      verificationEmailStyle: 'CODE',
      verificationEmailSubject: 'Tu código de verificación de YMRO-FLOUR',
      verificationEmailBody: (crearCodigo) =>
        `Tu código de verificación de YMRO-FLOUR es ${crearCodigo()}. No lo compartas con nadie.`,
    },
  },
});
