# AGENTS.md — YMRO-FLOUR

App web para ~10 panaderías de barrio en Colombia (una sola app multi-panadería, un PostgreSQL, sin microservicios ni Lambdas). Documentación de producto y reglas de negocio: `README.md` y `docs/ARQUITECTURA-MVP.md` (léelos antes de tocar cálculos de costos, utilidad o cobro).

## Comandos

- `npm run dev` — Astro dev en `http://localhost:4321` (SPA + `/api/*` con PGlite). Es la forma fiable de probar UI en local.
- `npm run build` — `tsc` frontend + `tsc` backend + `astro build`; deja `dist/` y `.amplify/`.
- `npx tsc -p tsconfig.json --noEmit` — tipos del frontend (`src/`).
- `npx tsc -p server/tsconfig.json --noEmit` — tipos del backend (`server/src`, `server/tests`).
- `npm test` — `node:test` vía `tsx` con PGlite en memoria (18 pruebas, ~17 s). Una sola suite: `npx tsx --test server/tests/reglas.test.ts` o `npx tsx --test server/tests/api.test.ts`.
- `npm run db:reset` — recrea la base PGlite local (`server/data/ymro-flour`, ignorada por git) con datos demo.
- `npm run db:init` y `npm run db:superadmin` son solo para PostgreSQL propio con `DATABASE_URL`; no se usan con la base gestionada de Amplify.
- Gate antes de commitear: `npx tsc` (ambos), `npm test`, `npm run build`. No hay lint ni formateador configurados.

## Trampas del entorno (Windows / build local)

- El build en Windows depende de `postinstall` (`scripts/parche-adapter-astro-win.mjs`), que parchea `node_modules/@aws-amplifygen3/adapter-astro`. Si se reinstalan dependencias sin `postinstall`, `astro build` se queda colgado rastreando con `base: "C:\\"`. En Linux/AWS es no-op.
- `node dist/server/entry.mjs` **no** sirve `/_astro/*`: devuelve el HTML de la SPA. Los assets viven en `dist/client/_astro/` y `.amplify/static/_astro/`. Para probar el build de producción en local, sirve `dist/client` con un proxy delante del puerto 4321, o usa `npm run dev`. `astro preview` no está soportado por el adaptador.
- Arranque local del build: `HOST=127.0.0.1 PORT=4321 AUTH_MODE=local PGLITE_DATA_DIR=server/data/ymro-flour node dist/server/entry.mjs` (en PowerShell, variables con `$env:`). `/api/health` debe responder `{"ok":true,"modo_auth":"local"}`.
- Archivos en UTF-8 con tildes y `ñ`. No reescribas `.tsx`/`.css` con `Get-Content`/`Set-Content` de PowerShell sin `-Encoding UTF8`: corrompe tildes a `?`. Usa las herramientas de edición; si usas shell, `[Console]::OutputEncoding = [Text.Encoding]::UTF8`. Antes de commitear, escanea con Node que no haya `?` entre letras ni `\uFFFD` en `src/` y `server/`.

## Arquitectura (lo no obvio)

- `src/pages/[...slug].astro` entrega el cascarón y `src/PuntoMontaje.tsx` monta React Router; rutas en `src/App.tsx` y menú en `NAVEGACION` de `src/componentes/LayoutApp.tsx`. Páginas en `src/paginas/` (`app/`, `admin/`, `Login.tsx`, `Publica.tsx`, `Baja.tsx`).
- `src/pages/api/[...ruta].ts` levanta Express en `127.0.0.1:0` (una vez por proceso) y reenvía `/api/*` con un puente Fetch→Express. El modo se decide por `AMPLIFY_BACKEND_BRANCH_ARN`: presente → PostgreSQL gestionado + Better Auth (`gen3`); ausente → PGlite + hash `scrypt` local (`local`). Las menciones a Cognito/`VITE_AUTH_MODE` en `.env.example` son legado: ignóralas.
- La sesión es la cookie httpOnly `ymro_session`; `cuenta_id` y rol se derivan siempre de la sesión en el servidor (`server/src/lib/auth.ts`), nunca del body/URL. Rutas Express en `server/src/routes/` (`publico.ts`, `auth.ts`, `superadmin.ts`, `app/*.ts`), lógica en `server/src/services/`; guards `requiereDueno` / `requiereSuperadmin`.
- Roles: `dueno` (todo), `ayudante` (día a día, sin costos/recetas/finanzas/equipo/auditoría/ajustes/promociones), `superadmin` (`/admin`, `/admin/cobro`).
- Toda tabla de negocio lleva `cuenta_id` y las FKs son compuestas `(cuenta_id, id)`. Cualquier consulta nueva debe filtrar por la cuenta de la sesión.
- Esquema duplicado a propósito: `migrations/*.sql` (Amplify las aplica en orden alfabético en cada despliegue) y `server/src/db/schema.sql` (gemelo para PGlite y pruebas). Cualquier tabla/columna nueva va en ambos. Una migración ya aplicada no se edita: se agrega otro archivo con timestamp mayor.
- En `astro.config.mjs`, `vite.ssr.noExternal` debe incluir `@aws-amplifygen3/db-js`, `@aws-amplifygen3/auth-js` y `cookie`: el adaptador no los copia al cómputo y en producción Node resolvería versiones equivocadas.
- Helpers de frontend: `src/lib/api.ts` (`api.get/post`, `ApiError`, `mensajeError`), `src/lib/fechas.ts` y `server/src/lib/fechas.ts` (zona `America/Bogota`, semanas lunes–domingo), `src/lib/formato.ts` (`pesos`, `porcentaje`).
- Datos demo (`c_01H` La Espiga, `c_02H` El Trigal): dueña `maria@laespiga.co` / `Panaderia2026!`; ayudante `ayudante@laespiga.co` / `Ayudante2026!`; dueño `carlos@eltrigal.co` / `Panaderia2026!`; superadmin `admin@ymroflour.co` / `Admin2026!`.

## UI

- Copy en español colombiano, tono cercano y sin jerga (la usan dueños de panadería no técnicos). Los mensajes de error se muestran en español.
- Sistema de diseño en `src/styles/global.css`: claro, Material sencillo, solo Manrope, primario canela `#b04a1f`. Colores semánticos: ingresos `--verde`, gastos `--rojo`, utilidad/disponible `--azul`. No reintroducir tarjetas oscuras decorativas ni textos explicativos largos visibles: van en `Plegable`/`Truco` (`<details>`).
- Componentes compartidos en `src/componentes/ui.tsx`: `Kpi` (tonos `verde`/`rojo`/`azul`), `BarraProgreso` (props `verde`/`rojo`/`azul`), `Plegable`, `Truco`, `Campo`, `Alerta`, `Boton`, `Badge`, `Hoja`.
- Símbolo de marca en `src/componentes/Logo.tsx` (`LogoSimbolo`: croissant artesanal en capas marrón oscuro / naranja / dorado, sin texto; `viewBox="0 0 740 500"`). Colores por variables `--logo-oscuro`, `--logo-naranja` y `--logo-dorado` (con override en oscuro; el sello del login y el favicon usan la paleta original sobre crema). No reintroducir el icono `Wheat`; el favicon es `public/favicon.svg`.
- Accesibilidad: `src/lib/accesibilidad.ts` guarda tema (`ymro_tema`) y zoom (`ymro_zoom`) en `localStorage`, aplica `data-tema="oscuro"` y `--escala` a `<html>`; `src/componentes/Accesibilidad.tsx` son los controles (login, sidebar, hoja Más y barra admin). El script inline de `src/pages/[...slug].astro` los aplica antes de pintar. En `global.css` usar variables para colores (hay overrides en `:root[data-tema='oscuro']` y `color-scheme`); solo el QR (`.qr-caja`) y el sello del login quedan blancos fijos.
- `Boton` es `type="button"` por defecto: todo botón de envío dentro de `<form>` debe pasar `type="submit"`.
- `GraficaSemana` (`src/componentes/datos.tsx`): cada día es un `<button class="mini-barra">` accesible; en escritorio muestra tooltip propio al pasar el cursor o enfocar, y en móvil/escritorio el clic o toque abre una `Hoja` con ventas, gastos y resultado del día.
- La página pública `/r/{cuenta_id}` es solo registro para promociones por WhatsApp: no muestra productos ni precios y no recibe pedidos (`server/src/routes/publico.ts` solo expone el nombre de la cuenta y el alta de clientes; `POST /api/public/cuentas/:id/pedidos` ya no existe). Los pedidos son internos de la panadería (mostrador, llamada o WhatsApp).
- `Campo` ya agrega `aria-invalid`, `aria-describedby` y `role="alert"` al hijo nativo cuando recibe `error` + `htmlFor`; no dupliques esos atributos a mano.
- Las microcopias de error del login en `src/paginas/Login.tsx` son exactas; no reescribirlas sin pedirlo.

## Despliegue

- **Regla del usuario (prioritaria):** no hagas `git push` a GitHub hasta que el usuario confirme que probó localmente todos los cambios. Primero se valida en local; el push (y su despliegue) solo ocurre cuando el usuario lo pide tras probar. No hagas push por iniciativa propia.
- Remoto `origin` = `https://github.com/santiagoIAFMD/YMRO-FLOUR.git`, rama `main`. Push a `main` dispara el build y despliegue automático en Amplify Gen 3 (`amplify.jsonc`, app `ymro-flouur`, cuenta `617394173865`, región `us-east-2`).
- No hay AWS CLI ni credenciales de AWS en el entorno local: el despliegue es solo por push. No cambies `"name": "ymro-flouur"` en `amplify.jsonc` (el doble `o` es intencional y coincide con la URL).
- URLs: app `https://ymro-flouur.amplify.app`, backend `https://ymro-flouur.backend.amplify.app`. Tras desplegar, verifica `/api/health` → `{"ok":true,"modo_auth":"gen3"}`, que `/login` cargue sus assets y que `/r/c_01H` muestre el formulario de registro para promociones (sin catálogo ni pedidos).
- En este entorno, push no interactivo: `$env:GIT_TERMINAL_PROMPT='0'; $env:GCM_INTERACTIVE='never'`.
- Al primer arranque en Gen 3, si `cuentas` está vacía, la API siembra los datos demo bajo `pg_advisory_lock`; no hay paso manual de seed en producción.
