# MEMORY.md — Diario de YMRO-FLOUR

Memoria del proyecto entre sesiones. Máximo ~50 líneas: resume o elimina lo que ya no aporte.

## Estado actual
- App YMRO-FLOUR (Astro SSR + Express embebido + React SPA) desplegada en Amplify Gen 3; último commit en `origin/main`: `b49bdd3`.
- Rediseño de interfaz completo (Material claro, KPIs semánticos, secciones plegables) está en el working tree, **sin commit ni push**.
- Login de dos paneles (marca + formulario, sin textos de marketing) con logo nuevo: croissant artesanal en capas marrón/naranja/dorado vectorizado de la referencia del usuario, sin el texto “YMRO-FLOUR” (`src/componentes/Logo.tsx`, favicon y guía actualizados), controles de accesibilidad (modo claro/oscuro y zoom A−/100 %/A+, 90–150 %, persistidos) en login, sidebar, hoja Más y barra admin; modo oscuro global con variables CSS.
- `AGENTS.md` y `MEMORY.md` creados; `@fontsource-variable/fraunces` eliminado de `package.json`; guía PDF/HTML regenerada (10 páginas).
- Ajustes de la última ronda (working tree): Inicio con chulito verde en Disponible y triángulo de alerta rojo en Faltante, gráfica con tooltip y `Hoja` de detalle del día (tap/clic), encargos con semáforo Atrasado/Hoy/Próximo, plegable de Inicio sin clientes ni QR y grises con más contraste en claro/oscuro. Pedidos pasó a ser registro interno (mostrador/llamada/WhatsApp); `/r/{cuenta_id}` quedó solo para registro de promociones (sin catálogo ni pedidos) y se eliminó `POST /api/public/.../pedidos`. Guía HTML/PDF y docs actualizadas.
- El usuario está probando la app en local antes de autorizar el push.

## Decisiones (y por qué)
- No hacer `git push` ni commit de publicación hasta que el usuario pruebe todo en local y lo pida (regla explícita del usuario).
- Pruebas locales de UI con `npm run dev` (`http://localhost:4321`): el build `dist/server/entry.mjs` no sirve `/_astro/*`.
- Colores semánticos fijos: verde ingresos, rojo gastos, azul utilidad/disponible; copy en español colombiano, sin jerga.
- Explicaciones largas van en `Plegable`/`Truco` en vez de texto visible saturado.

## Aprendizajes y errores a evitar
- `node dist/server/entry.mjs` devuelve HTML para `/_astro/*`; para el build local hace falta proxy estático o usar `npm run dev`.
- Reescribir archivos desde PowerShell sin `-Encoding UTF8` corrompe tildes (`?`); usar herramientas de edición y escanear antes de cerrar.
- `Boton` es `type="button"` por defecto: en formularios pasar `type="submit"`.
- El build en Windows depende de `postinstall` (parche del adaptador Astro); en Linux/AWS es no-op.
- Capturas con Chrome headless: `?` en consola de PowerShell es solo encoding de salida, no del archivo.

## Próximos pasos
- Esperar la retroalimentación del usuario tras probar en local y corregir lo que reporte.
- Con su visto bueno: commit y push a `main`, esperar despliegue y verificar `/api/health` (`modo_auth: "gen3"`), `/login` y `/r/c_01H` en vivo.
