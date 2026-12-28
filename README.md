# YMRO-FLOUR

Aplicación web responsive para panaderías de barrio en Colombia. Una sola aplicación y una sola base de datos PostgreSQL para varias panaderías, con la información de cada una **aislada por `cuenta_id`**.

> Documento de diseño aprobado: [`docs/ARQUITECTURA-MVP.md`](docs/ARQUITECTURA-MVP.md) (modelo de datos, pantallas, reglas de filtrado por cuenta y arquitectura de despliegue).

## Qué incluye

**Para la panadería (dueño/a; el ayudante ve un subconjunto sin costos, recetas ni finanzas):**

- **Inicio**: saludo, plata de la semana, meta, pedidos/encargos/entregas de hoy, alertas de margen y utilidad atribuible del mes.
- **Caja**: ventas por medio de pago, gastos, fiados y abonos, corte de caja, exportación a CSV y corte en PDF, por semana.
- **Pedidos para recoger**: cola de pedidos (pendiente → listo → entregado), pago al recoger o ya pagó, pedidos de mostrador.
- **Encargos**: tortas, roscones y otros pedidos especiales con abono, saldo, fecha/hora de entrega y estados.
- **Clientes fijos (B2B)**: planes recurrentes por día/hora y entregas semanales generadas automáticamente.
- **Clientes y QR**: enlace público `/r/{cuenta_id}`, QR descargable, consentimiento obligatorio, baja y reactivación de promociones.
- **Promociones de sobrantes**: asistente de campaña → mensaje → destinatarios → enlaces `wa.me` listos para enviar a mano. **No** usa la API de WhatsApp ni envía mensajes automáticamente; cada envío se confirma con “Ya envié”.
- **Costos y precios**: insumos (precio por kilo/litro/unidad), recetas, gas, margen en pesos y % por producto, cambios de precio con motivo.
- **Reporte de margen**, **Utilidad atribuible** (los cinco rubros del acuerdo), **Meta semanal**, **Mi cobro** (cobro mensual: infraestructura, mantenimiento y cargo variable), **Equipo**, **Turnos y auditoría**, **Ajustes**.

**Para el superadmin de YMRO-FLOUR:**

- `/admin`: crear panaderías (con su dueño y contraseña temporal), pausar, reactivar, eliminar (irreversible) y generar nueva contraseña temporal.
- `/admin/cobro`: registrar el costo real mensual de Amplify/PostgreSQL, repartirlo entre cuentas activas, generar los cobros del mes y marcar pagos (`pagado` / `debe`).

**Público (sin sesión):** `/login`, `/r/{cuenta_id}` (hacer pedido o recibir promociones), `/baja/{token}`.

## Tecnología

- **Frontend:** React 19, Vite 8, TypeScript, React Router 7, TanStack Query, `lucide-react`, `qrcode.react`, `aws-amplify` (solo en modo Cognito). CSS propio (sin librería de UI) con Fuentes Fraunces y Manrope.
- **Backend:** Node.js + Express 5 + TypeScript. En local usa **PGlite** (PostgreSQL embebido en `server/data/ymro-flour`, no requiere Docker ni psql). En producción usa `pg` contra un PostgreSQL gestionado y se empaqueta como función Lambda con `serverless-http`.
- **AWS:** El frontend se publica en **AWS Amplify Gen 3** (`amplify.jsonc`). El backend previsto es Cognito (login por correo) + una función Lambda (`amplify/functions/api`) con Function URL (definida en `amplify/` para Amplify Gen 2 o desplegable con SAM) contra PostgreSQL gestionado.

## Cómo correr en local

Requisitos: Node.js 20 o superior y npm. No necesitas Docker, PostgreSQL ni credenciales de AWS.

```bash
npm install
npm run dev
```

- Aplicación: http://localhost:5173
- API: http://localhost:3001 (Vite hace proxy de `/api` hacia la API)

En el primer arranque se crea la base PGlite con datos de demostración. Para dejarla limpia cuando quieras:

```bash
npm run db:reset
```

### Credenciales de demostración

| Rol | Correo | Contraseña | Dónde entra |
|---|---|---|---|
| Dueña · Panadería La Espiga (`c_01H`) | `maria@laespiga.co` | `Panaderia2026!` | `/app` |
| Ayudante · Panadería La Espiga | `ayudante@laespiga.co` | `Ayudante2026!` | `/app` (sin costos ni finanzas) |
| Dueño · Panadería El Trigal (`c_02H`) | `carlos@eltrigal.co` | `Panaderia2026!` | `/app` |
| Superadmin YMRO-FLOUR | `admin@ymroflour.co` | `Admin2026!` | `/admin` |

En la pantalla de ingreso también hay botones para entrar con cada perfil de demostración. Enlace público de ejemplo para clientes: http://localhost:5173/r/c_01H (y `/r/c_02H` para El Trigal).

### Probarlo como en producción, en local

```bash
npm run build
npm start
```

`npm start` levanta la API en el puerto 3001 y sirve el frontend compilado desde `dist/` en http://localhost:3001.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Levanta API (3001) y Vite (5173) a la vez con recarga en caliente. |
| `npm run dev:api` / `npm run dev:web` | Levanta solo la API o solo el frontend. |
| `npm run build` | Verifica tipos del frontend, de `amplify/` y del backend, y compila `dist/`. |
| `npm start` | Corre el servidor Express con la base local y sirve `dist/`. |
| `npm run db:reset` | Borra y vuelve a crear la base PGlite local con los datos de demostración. |
| `npm test` | Pruebas automatizadas (reglas de negocio y API). |
| `npm run db:init` | Aplica `schema.sql` a un PostgreSQL real (`DATABASE_URL`). Solo para AWS/producción. |
| `npm run db:superadmin -- <email> <cognito_sub> "<nombre>"` | Registra el superadmin en PostgreSQL de producción. |
| `npm run sandbox` | `ampx sandbox` para desplegar un entorno de desarrollo en AWS (requiere credenciales). |

## Reglas de negocio clave

- **Aislamiento por cuenta:** todas las tablas de negocio tienen `cuenta_id`. El backend deriva la cuenta y el rol de la sesión (cookie local o JWT de Cognito), nunca del cuerpo, la URL o parámetros enviados por el cliente. Las llaves foráneas de negocio son compuestas `(cuenta_id, id)`.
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
amplify/                      Backend previsto para Amplify Gen 2 (Cognito + Lambda API)
  backend.ts                  Auth + función API, permisos de Cognito, Function URL y salida custom.api_url
  auth/resource.ts            Cognito User Pool (ingreso por correo)
  functions/api/resource.ts   Definición de la función Lambda `api`
  functions/api/handler.ts    Reexporta server/src/lambda.ts
amplify.jsonc                 Build y ruteo SPA para AWS Amplify Gen 3 (app `ymro-flouur`)
amplify.yml                   Build de Amplify Gen 2/Hosting (no la usa la app Gen 3)
amplify_outputs.json          Stub local; en AWS lo genera Amplify al desplegar el backend
docs/ARQUITECTURA-MVP.md      Diseño aprobado
server/
  src/app.ts                  App Express: API + sirve dist/ en local
  src/lambda.ts               Entrada Lambda (serverless-http) con PostgreSQL
  src/index.ts                Servidor local (PGlite o PostgreSQL)
  src/db/                     schema.sql, adaptadores pg y pglite, semilla
  src/lib/                    auth (cookie local / JWT Cognito), fechas, errores, seguridad
  src/services/               costos, caja, utilidad, cobro, b2b, meta, pedidos, encargos, identidad, auditoría
  src/routes/                 publico, auth, app/*, superadmin
  src/scripts/                reset-db, db-init, crear-superadmin
  tests/                      Pruebas con node:test
src/
  App.tsx                     Rutas y guardas por rol
  componentes/                Layout de la app, layout admin, UI compartida, diálogos y avisos
  lib/                        api, auth, fechas, formato, hooks, tipos
  paginas/                    Login, Publica, Baja, app/* y admin/*
  styles/global.css           Sistema de diseño responsive (mobile-first)
```

## Pruebas

```bash
npm test
```

Cubren las reglas de costos/márgenes, utilidad atribuible, cobro (mantenimiento, reparto, topes), aislamiento entre cuentas, permisos por rol, validaciones del formulario público y principales flujos de la API (PGlite en memoria).

## Despliegue en AWS

### Estado actual (28/12/2026)

- La app **`ymro-flouur`** (cuenta `617394173865`, región `us-east-2`) existe en **AWS Amplify Gen 3** y su frontend ya está publicado en **https://ymro-flouur.amplify.app** desde la rama `main`.
- La primera implementación falló en `npm ci` porque `package-lock.json` no estaba sincronizado con `package.json`; se regeneró el lockfile, se agregó `amplify.jsonc` (`npm ci` → `npm run build` → `dist`, con `spa_fallback: /index.html`) y la siguiente implementación quedó exitosa.
- **Pendiente para que la app funcione de verdad:** desplegar el backend (Cognito + Lambda `ymroFlourApi` + PostgreSQL gestionado con esquema y superadmin) y conectar el frontend con él (`VITE_AUTH_MODE=cognito` y `VITE_API_URL` o `amplify_outputs.json`). Mientras eso no esté, `/api/*` en el dominio de Amplify devuelve el `index.html` y el ingreso no funciona.
- El backend está definido para **Amplify Gen 2** (`amplify/` + `amplify.yml`). La app creada en la consola es **Gen 3**, que usa `amplify.jsonc` y un backend propio distinto (PostgreSQL gestionado + Better Auth + Data API); el backend Express actual todavía no está desplegado en AWS.

### Arquitectura prevista para el backend (Gen 2 / Lambda)

> **Nota:** Esta parte **no se ejecutó** todavía porque este entorno no tiene credenciales de AWS. La configuración de Amplify Gen 2 (`amplify/backend.ts`, `amplify/auth/resource.ts`, `amplify/functions/api/*`, `amplify.yml`) y este procedimiento quedan listos para ejecutarse con una cuenta real.

Arquitectura prevista:

```
Navegador / celular
   │ HTTPS
   ▼
AWS Amplify Hosting (frontend React estático)  ──  Cognito User Pool (login por correo)
   │ Authorization: Bearer <ID token>
   ▼
Lambda ymroFlourApi (Express + serverless-http)  ──  PostgreSQL gestionado (RDS / Neon / Supabase)
   │
   └── Function URL pública (HTTPS) con CORS
```

Pasos pendientes para habilitar el backend (no ejecutados todavía):

1. **PostgreSQL gestionado.** Crea una base PostgreSQL (por ejemplo RDS PostgreSQL con acceso público y SSL, o Neon/Supabase). Guarda la cadena de conexión; debe incluir el usuario, la clave, el host, la base y SSL (`sslmode=require`). Aplica el esquema desde tu máquina:
   ```bash
   DATABASE_URL="postgres://usuario:clave@host:5432/ymro_flour?sslmode=require" npm run db:init
   ```
2. **Desplegar el backend Gen 2.** Crea un backend/app de **Amplify Gen 2** independiente (el hosting Gen 3 no ejecuta `ampx pipeline-deploy`) y usa `amplify.yml`: `npx ampx pipeline-deploy --branch $AWS_BRANCH --app-id $AWS_APP_ID` crea Cognito, la función `ymroFlourApi`, su Function URL y genera `amplify_outputs.json`. Registra el secreto `DATABASE_URL` en ese backend (consola de Amplify Gen 2 o `npx ampx sandbox secret set DATABASE_URL`); `amplify/functions/api/resource.ts` ya fija `AUTH_MODE=cognito` y `DATABASE_SSL=require`.
3. **Conectar el frontend de `ymro-flouur`.** En las variables de entorno `production` de la app Gen 3 define `VITE_API_URL=<Function URL del backend>` y `VITE_AUTH_MODE=cognito` (y, si quieres, `VITE_PUBLIC_APP_URL=https://ymro-flouur.amplify.app`), y cambia el build de `amplify.jsonc` a `VITE_AUTH_MODE=cognito npm run build`; luego haz push o redespliega.
4. **Primer superadmin.** Cuando el backend esté desplegado, crea en la consola de Cognito (User Pool de la app) un usuario con el correo del administrador (por ejemplo `admin@ymroflour.co`), sin enviar invitación, y copia su **sub** (atributo `sub`). Luego regístralo en la base:
   ```bash
   DATABASE_URL="postgres://..." npm run db:superadmin -- admin@ymroflour.co "<sub-de-cognito>" "Administrador YMRO-FLOUR"
   ```
   Entra a `https://ymro-flouur.amplify.app/login` con ese correo y la contraseña temporal; Cognito pedirá cambiarla en el primer ingreso.
5. **Alta de panaderías.** Desde `/admin` crea cada panadería con los datos de su dueño/a. La API crea el usuario en Cognito con `AdminCreateUser` (contraseña temporal mostrada una sola vez), la cuenta, su configuración y el enlace público `/r/{cuenta_id}`. El dueño crea a sus ayudantes desde `/app/equipo`.
6. **Cobro real.** El día que cierres el mes, mira el costo real de Amplify y de la base de datos en AWS Cost Explorer y regístralo en `/admin/cobro`; genera los cobros y márcalos como pagados a medida que te paguen. Ese valor real (no uno fijo) es el que se reparte entre las panaderías activas.

Notas para producción:

- **No se aprovisiona Aurora en CDK** a propósito: evita NAT Gateway y capacidad mínima fija. Cualquier PostgreSQL gestionado con SSL funciona porque el esquema y el código son los mismos.
- **CORS:** la Function URL se crea con `AuthType: NONE` y CORS abierto (`*`) porque la API no usa cookies en modo Cognito: cada petición lleva `Authorization: Bearer <ID token>` y el backend valida firma, emisor, cliente y expiración con `aws-jwt-verify`. Si más adelante quieres restringir orígenes, edita `allowedOrigins` en `amplify/backend.ts` o agrega el middleware `cors` en Express.
- **Permisos:** `amplify/backend.ts` concede a la función solo las acciones de Cognito que necesita (`AdminCreateUser`, `AdminDisableUser`, `AdminEnableUser`, `AdminSetUserPassword`, `AdminGetUser`) sobre su User Pool.
- **Costos de Amplify:** el plan gratuito de Amplify Hosting alcanza para desarrollar; con tráfico real el costo lo determina tu factura de AWS, que es exactamente lo que el superadmin registra cada mes para repartir.
- **Respaldos:** activa respaldos automáticos en tu PostgreSQL gestionado; la aplicación no los administra.

## Seguridad y privacidad (resumen)

- En modo local la sesión es una cookie `httpOnly` (`ymro_session`) con token aleatorio guardado como hash y caducidad de 7 días.
- En modo Cognito el frontend envía el ID token de Cognito y el backend lo verifica con `aws-jwt-verify`; el usuario se busca por `usuarios.cognito_sub`. Las cookies locales y `credenciales_locales` no se usan en AWS.
- Las contraseñas locales se guardan con `scrypt` y sal aleatoria; nunca se devuelven en consultas.
- El formulario público `/r/{cuenta_id}` solo puede crear clientes (con consentimiento explícito) y pedidos; nunca lee clientes, caja, costos ni campañas. Solo expone el nombre de la panadería activa y sus productos activos.
- Los mensajes de error no filtran detalles internos; los errores de validación se muestran en español.
- Desactivar un ayudante bloquea su ingreso (en Cognito se usa `AdminDisableUser`); pausar o eliminar una panadería bloquea a todos sus usuarios y su página pública.
