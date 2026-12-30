# YMRO-FLOUR

Aplicación web responsive para panaderías de barrio en Colombia. Una sola aplicación y una sola base de datos PostgreSQL para varias panaderías, con la información de cada una **aislada por `cuenta_id`**.

> Documento de diseño: [`docs/ARQUITECTURA-MVP.md`](docs/ARQUITECTURA-MVP.md) (modelo de datos, pantallas, reglas de filtrado por cuenta y arquitectura de despliegue).

## Qué incluye

**Para la panadería (dueño/a; el ayudante ve un subconjunto sin costos, recetas ni finanzas):**

- **Inicio**: saludo, plata de la semana (chulito en Disponible, alerta en Faltante), gráfica por día con detalle al tocar, meta, pedidos y encargos con semáforo (Atrasado, Hoy, Próximo), alertas de margen y utilidad atribuible del mes.
- **Caja**: ventas por medio de pago, gastos, fiados y abonos, corte de caja, exportación a CSV y corte en PDF, por semana.
- **Pedidos para recoger**: cola de pedidos internos anotados en mostrador, llamada o WhatsApp (pendiente → listo → entregado), pago al recoger o ya pagó. El QR no recibe pedidos.
- **Encargos**: tortas, roscones y otros pedidos especiales con abono, saldo, fecha/hora de entrega y estados.
- **Clientes fijos (B2B)**: planes recurrentes por día/hora y entregas semanales generadas automáticamente.
- **Clientes y QR**: enlace público `/r/{cuenta_id}` solo para registro y promociones, QR descargable, consentimiento obligatorio, baja y reactivación de promociones.
- **Promociones de sobrantes**: asistente de campaña → mensaje → destinatarios → enlaces `wa.me` listos para enviar a mano. **No** usa la API de WhatsApp ni envía mensajes automáticamente; cada envío se confirma con “Ya envié”.
- **Costos y precios**: insumos (precio por kilo/litro/unidad), recetas, gas, margen en pesos y % por producto, cambios de precio con motivo.
- **Reporte de margen**, **Utilidad atribuible** (los cinco rubros del acuerdo), **Meta semanal**, **Mi cobro** (cobro mensual: infraestructura, mantenimiento y cargo variable), **Equipo**, **Turnos y auditoría**, **Ajustes**.

**Para el superadmin de YMRO-FLOUR:**

- `/admin`: crear panaderías (con su dueño y contraseña temporal), pausar, reactivar, eliminar (irreversible) y generar nueva contraseña temporal.
- `/admin/cobro`: registrar el costo real mensual de Amplify/PostgreSQL, repartirlo entre cuentas activas, generar los cobros del mes y marcar pagos (`pagado` / `debe`).

**Público (sin sesión):** `/login`, `/r/{cuenta_id}` (registro para recibir promociones), `/baja/{token}`.

## Tecnología

- **Aplicación:** [Astro 7](https://astro.build) en modo servidor (`output: "server"`) con el adaptador oficial `@aws-amplifygen3/adapter-astro`. Astro atiende todas las rutas en el mismo origen: las páginas entregan el cascarón HTML con React 19 (React Router 7, TanStack Query, `lucide-react`, `qrcode.react`, CSS propio con Fuentes Fraunces y Manrope) y `src/pages/api/[...ruta].ts` atiende `/api/*`.
- **API:** el mismo backend Express 5 + TypeScript de siempre (`server/src/`), montado dentro de la ruta SSR de Astro mediante un puente local Fetch→Express. No hay Lambda, Function URL, CORS ni JWT de Cognito: navegador y API comparten origen (`https://<url-de-amplify>`), y la sesión es la cookie `httpOnly` `ymro_session`.
- **Base de datos:** en local/pruebas usa **PGlite** (PostgreSQL embebido en `server/data/ymro-flour`, sin Docker ni psql). En AWS Amplify Gen 3 usa el **PostgreSQL gestionado** del backend con `@aws-amplifygen3/db-js` (`createDatabaseConnector().pgConfig()`) y `pg`.
- **Autenticación:** en AWS la identidad la administra **Better Auth** del backend Gen 3 (correo + contraseña) mediante `@aws-amplifygen3/auth-js`. El hash `scrypt` local se conserva como respaldo y para aprovisionar de forma perezosa a los usuarios sembrados en el primer ingreso. Las altas, cambios de contraseña y bloqueos usan `createServerAdmin`.
- **Esquema:** `migrations/` contiene las migraciones SQL que Amplify Gen 3 aplica en cada despliegue; `server/src/db/schema.sql` es el mismo esquema para PGlite y pruebas.

## Cómo correr en local

Requisitos: Node.js 20 o superior y npm. No necesitas Docker, PostgreSQL ni credenciales de AWS.

```bash
npm install
npm run dev
```

- Aplicación (páginas + API): http://localhost:4321

En el primer arranque se crea la base PGlite con datos de demostración. Para dejarla limpia cuando quieras:

```bash
npm run db:reset
```

Si solo quieres la API Express suelta (sin Astro), `npm run dev:api` la levanta en http://localhost:3001.

### Credenciales de demostración

| Rol | Correo | Contraseña | Dónde entra |
|---|---|---|---|
| Dueña · Panadería La Espiga (`c_01H`) | `maria@laespiga.co` | `Panaderia2026!` | `/app` |
| Ayudante · Panadería La Espiga | `ayudante@laespiga.co` | `Ayudante2026!` | `/app` (sin costos ni finanzas) |
| Dueño · Panadería El Trigal (`c_02H`) | `carlos@eltrigal.co` | `Panaderia2026!` | `/app` |
| Superadmin YMRO-FLOUR | `admin@ymroflour.co` | `Admin2026!` | `/admin` |

En la pantalla de ingreso también hay botones para entrar con cada perfil de demostración. Enlace público de ejemplo para clientes: http://localhost:4321/r/c_01H (y `/r/c_02H` para El Trigal).

### Probarlo como en producción, en local

```bash
npm run build
# PowerShell:
$env:HOST='127.0.0.1'; $env:PORT='4321'; node dist\server\entry.mjs
# bash:
HOST=127.0.0.1 PORT=4321 node dist/server/entry.mjs
```

Eso levanta el mismo paquete de servidor que genera `astro build` (el adaptador no implementa `astro preview`). En http://127.0.0.1:4321 quedan las páginas, `/api/*` y la base PGlite local.

> **Nota Windows:** `@aws-amplifygen3/adapter-astro` rastrea dependencias con `base: "C:\\"`, lo que en Windows no termina. El script `postinstall` (`scripts/parche-adapter-astro-win.mjs`) ajusta ese paquete en `node_modules` solo en Windows para que `npm run build` funcione en local; en Linux/macOS no hace nada y Amplify compila en Linux con el adaptador sin modificar.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Astro en desarrollo (páginas + `/api/*` con recarga en caliente) en `localhost:4321`, con PGlite local. |
| `npm run dev:api` | Solo la API Express en `localhost:3001` (PGlite local o `DATABASE_URL` si existe). |
| `npm run build` | Verifica tipos del frontend y del backend, y compila la app y el paquete de despliegue en `.amplify/`. |
| `npm start` | API Express suelta con `tsx` (sin servir el frontend). |
| `npm run db:reset` | Borra y vuelve a crear la base PGlite local con los datos de demostración. |
| `npm test` | Pruebas automatizadas (reglas de negocio y API con PGlite en memoria). |
| `npm run db:init` | Aplica `schema.sql` a un PostgreSQL propio (`DATABASE_URL`). No se usa con la base gestionada de Gen 3 (allí mandan las migraciones). |
| `npm run db:superadmin -- <email> <contraseña> ["Nombre"]` | Registra o repara el superadmin en un PostgreSQL propio (`DATABASE_URL`). |

## Reglas de negocio clave

- **Aislamiento por cuenta:** todas las tablas de negocio tienen `cuenta_id`. El backend deriva la cuenta y el rol de la sesión (cookie `ymro_session`), nunca del cuerpo, la URL o parámetros enviados por el cliente. Las llaves foráneas de negocio son compuestas `(cuenta_id, id)`.
- **Roles:** `superadmin` (gestión de panaderías y cobros), `dueno` (todo lo de su panadería) y `ayudante` (día a día: caja, pedidos, encargos, clientes fijos, clientes/QR; ve productos sin costos ni recetas y no accede a promociones, finanzas, equipo, auditoría ni ajustes). El backend valida el rol en cada ruta con `requiereDueno` / `requiereSuperadmin`.
- **Costo unitario:** `(Σ cantidad de receta × precio del insumo + gas estimado) ÷ rendimiento`, calculado al vuelo; cada venta guarda una foto del costo de sus ítems.
- **Utilidad atribuible:** solo estos cinco rubros cuentan para el cargo variable del 20 % (tope $200.000/mes):
  1. Sobrantes vendidos: `unidades vendidas × (precio promocional por unidad − costo unitario)`.
  2. Pedidos para recoger entregados: `total − costo`.
  3. Entregas B2B entregadas: `total − costo`.
  4. Encargos entregados: `valor − costo estimado` (sin contar abonos por separado).
  5. Corrección de margen: `(margen nuevo − margen anterior) × unidades vendidas` en el mismo mes, después del cambio de precio marcado con motivo `correccion_margen` y antes del siguiente cambio de precio del producto.
- **Cobro mensual de cada panadería:** parte igual del costo real de infraestructura del mes entre cuentas activas + mantenimiento de $250.000 (configurable) cada 4 meses contados desde el mes de creación (meses 4, 8, 12…) + cargo variable (20 % de la utilidad atribuible positiva, tope $200.000/mes).
- **Fechas:** zona horaria `America/Bogota`; las fechas de negocio se guardan como `date` (AAAA-MM-DD) y las semanas van de lunes a domingo.
- **Auditoría:** cada mutación relevante deja un registro con usuario, rol, cuenta, categoría y descripción.
- **Promociones:** el enlace de baja (`/baja/{token}`) siempre se agrega al mensaje; el límite diario de campañas y el aviso por más de 10 destinatarios son advertencias suaves, nunca bloqueos.

Detalles completos en [`docs/ARQUITECTURA-MVP.md`](docs/ARQUITECTURA-MVP.md).

## Estructura del proyecto

```
amplify.jsonc                 Configuración de AWS Amplify Gen 3 (app `ymro-flouur`)
astro.config.mjs              Astro en modo servidor con el adaptador de Amplify Gen 3
migrations/                   Migraciones SQL que Amplify Gen 3 aplica en cada despliegue
scripts/
  parche-adapter-astro-win.mjs  Ajuste local del adaptador para compilar en Windows (no-op en Linux)
docs/ARQUITECTURA-MVP.md      Diseño aprobado
server/
  src/app.ts                  App Express: monta `/api/*`
  src/index.ts                Servidor Express suelto (desarrollo/API)
  src/db/                     schema.sql, adaptadores pg y pglite, semilla
  src/lib/                    auth (cookie de sesión), fechas, errores, seguridad
  src/services/               costos, caja, utilidad, cobro, b2b, meta, pedidos, encargos, identidad, auditoría
  src/routes/                 publico, auth, app/*, superadmin
  src/scripts/                reset-db, db-init, crear-superadmin
  tests/                      Pruebas con node:test
src/
  pages/
    [...slug].astro           Cascarón HTML de la SPA React (React Router, client:only)
    api/[...ruta].ts          Ruta SSR `/api/*`: base de datos, semilla y puente hacia Express
  App.tsx                     Rutas y guardas por rol
  PuntoMontaje.tsx            Providers (QueryClient, Router, Auth, Toast) + App
  componentes/                Layout de la app, layout admin, UI compartida, diálogos y avisos
  lib/                        api (mismo origen `/api`), auth, fechas, formato, hooks, tipos
  paginas/                    Login, Publica, Baja, app/* y admin/*
  styles/global.css           Sistema de diseño responsive (mobile-first)
```

## Pruebas

```bash
npm test
```

Cubren las reglas de costos/márgenes, utilidad atribuible, cobro (mantenimiento, reparto, topes), aislamiento entre cuentas, permisos por rol, validaciones del formulario público y principales flujos de la API (PGlite en memoria).

## Despliegue en AWS (Amplify Gen 3)

### Cómo está montado

- **App de Amplify Gen 3:** `ymro-flouur` (cuenta `617394173865`, región `us-east-2`).
  - URL pública: **https://ymro-flouur.amplify.app** (sin dominio propio; el QR y los enlaces públicos usan `https://ymro-flouur.amplify.app/r/{cuenta_id}`).
  - Backend: `https://ymro-flouur.backend.amplify.app` (PostgreSQL gestionado + Better Auth), aprovisionado por la misma app.
  - Variables que inyecta Gen 3 en el entorno: `AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLIC_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY`, `AMPLIFY_BACKEND_BRANCH_ARN`, `AMPLIFY_APP_URL` y las del PostgreSQL gestionado. La app usa `AMPLIFY_BACKEND_BRANCH_ARN` para reconocer que corre en AWS y activar el modo `gen3`.
- **`amplify.jsonc`:** `install: npm ci`, `build: npm run build`, `output_directory: .amplify` (lo genera `@aws-amplifygen3/adapter-astro`). El bloque `backend.auth` define la app de identidad con correo y contraseña y `disableSignUp: true` (solo el servidor crea usuarios).
- **Despliegue:** hacer push a la rama `main` dispara el despliegue en Amplify (instala, compila y publica el paquete `.amplify/` con estáticos + cómputo SSR + manifiesto de rutas). No hay pasos manuales de backend.
- **Base de datos:** Amplify aplica en orden alfabético las migraciones de `migrations/` (cada una en su propia transacción; una migración ya aplicada no se edita nunca: los cambios nuevos van en un archivo nuevo con marca de tiempo mayor). Al primer arranque de la API, si la tabla `cuentas` está vacía, se siembran los datos de demostración con un candado de PostgreSQL (`pg_advisory_lock`) para que dos instancias no siembren a la vez. Así las fechas de la demo quedan relativas al día de uso.
- **Ingreso en AWS:** el login prueba primero contra Better Auth (`POST {AMPLIFY_BACKEND_URL}/auth/sign-in/email` con la llave publicable y el origen de la app). Si el usuario todavía no existe en Better Auth (caso de los usuarios sembrados), valida contra el hash `scrypt` local y lo aprovisiona en Better Auth con `createServerAdmin`; luego emite la cookie `ymro_session`. Las altas y cambios de contraseña hechos desde `/admin` o `/app/equipo` se sincronizan igual, y si el servicio de identidad no responde el acceso sigue funcionando con el respaldo local.
- **Tamaño del paquete:** el paquete de cómputo queda alrededor de 40 MB (límite de Amplify: 250 MB). Los SDK `@aws-amplifygen3/db-js` y `@aws-amplifygen3/auth-js` se incluyen en el bundle del servidor (`vite.ssr.noExternal` en `astro.config.mjs`) porque el adaptador no los copia como dependencias externas.

### Pasos para un despliegue

1. `npm ci && npm run build && npm test` en local.
2. Commit y push a `main`.
3. Seguir el despliegue en la consola de Amplify Gen 3 (o esperar a que el workflow termine). Si se agrega una tabla o columna, crear primero la migración en `migrations/` y actualizar `server/src/db/schema.sql` para que PGlite y las pruebas queden al día.
4. Verificar en **https://ymro-flouur.amplify.app**: `/api/health` debe responder `{"ok":true,"modo_auth":"gen3"}`, el ingreso con los usuarios de demostración debe funcionar y `/r/c_01H` debe mostrar el formulario de registro para promociones (sin catálogo ni pedidos).

### Notas de operación

- **Cobro real:** el día que cierres el mes, mira el costo real de Amplify y de la base de datos en AWS Cost Explorer y regístralo en `/admin/cobro`; genera los cobros y márcalos como pagados a medida que te paguen. Ese valor real (no uno fijo) es el que se reparte entre las panaderías activas.
- **Respaldos:** los respaldos del PostgreSQL gestionado los administra Amplify; la aplicación no los maneja.
- **Datos de demostración:** al ser un despliegue de demostración, la base arranca con las panaderías de ejemplo y el superadmin `admin@ymroflour.co`. Antes de producción real hay que cambiar las contraseñas de demostración y valorar sembrar solo el superadmin.
- **Sin dominio propio, sin Lambda ni Cognito:** todo el backend vive en el mismo proyecto Astro que se despliega con Amplify Gen 3.

## Seguridad y privacidad (resumen)

- La sesión de la app es una cookie `httpOnly` (`ymro_session`) con token aleatorio guardado como hash SHA-256, `SameSite=Lax`, `Secure` cuando hay HTTPS y caducidad de 7 días. En local y en AWS se usa el mismo mecanismo; la cookie solo la emite el servidor.
- Las contraseñas locales se guardan con `scrypt` y sal aleatoria; nunca se devuelven en consultas. En AWS la fuente principal de identidad es Better Auth del backend Gen 3.
- El formulario público `/r/{cuenta_id}` solo puede crear clientes (con consentimiento explícito para promociones); nunca lee clientes, caja, costos, productos ni campañas. Solo expone el nombre de la panadería activa.
- Los mensajes de error no filtran detalles internos; los errores de validación se muestran en español.
- Desactivar un ayudante bloquea su ingreso (y su usuario en Better Auth si está sincronizado); pausar o eliminar una panadería bloquea a todos sus usuarios y su página pública.
