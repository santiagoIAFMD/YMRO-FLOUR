import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import amplify from '@aws-amplifygen3/adapter-astro';

// YMRO-FLOUR en Amplify Gen 3: Astro SSR sirve el cascarón de la SPA de React en todas
// las rutas y monta la API Express en /api/[...ruta]. El adaptador escribe la salida en
// .amplify/ (manifest de despliegue + compute SSR + estáticos), que es lo que despliega Gen 3.
export default defineConfig({
  output: 'server',
  adapter: amplify(),
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: {
    ssr: {
      // El adaptador no copia paquetes @aws-amplifygen3/* al cómputo (los considera de
      // compilación), así que db-js y auth-js deben quedar incluidos en el bundle del servidor.
      // `cookie`: Astro 7 usa cookie@2 (anidado), pero en la raíz queda cookie@0.7 por Express;
      // si se deja externo, Node resolvería la versión equivocada al arrancar el servidor.
      noExternal: ['@aws-amplifygen3/db-js', '@aws-amplifygen3/auth-js', 'cookie'],
    },
  },
});
