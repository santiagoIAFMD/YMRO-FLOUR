# MEMORY.md — Diario de YMRO-FLOUR

Memoria del proyecto entre sesiones. Máximo ~50 líneas: resume o elimina lo que ya no aporte.

## Estado actual
- App YMRO-FLOUR (Astro SSR + Express embebido + React SPA) desplegada en Amplify Gen 3; último commit en `origin/main` y desplegado: `d38e4d4` (“Rediseña la interfaz, integra logo nuevo y reformula pedidos y QR”).
- **Working tree sin commit ni push (Fase 1 + Ronda 2):**
  - *Fase 1 pedidos remotos:* `/p/{cuenta_id}` separado del QR `/r/{cuenta_id}` (solo registro). Catálogo con fotos genéricas (`public/fotos/`, `server/src/services/fotos.ts`), precios en servidor, carrito, recogida hoy..hoy+7, hora opcional, nombre, WhatsApp y nota; pedido `por_confirmar`/`origen='publico'`/`al_recoger`/`efectivo`; confirmar→`pendiente`, rechazar→`cancelado` (auditoría `pedido.rechazado`); límites por IP/WhatsApp/cuenta/unidades; Ajustes (`whatsapp_pedidos`, `pedidos_remotos_activo`); `/p/` en mensajes de promoción y botones Copiar/Compartir. Migración `migrations/20261231120000_pedidos_remotos_fase1.sql` + `schema.sql`/`pglite.ts`; seed con `P-1046` “Por confirmar” en La Espiga.
  - *Ronda 2 – Caja venta ágil:* botón principal grande `btn-venta-principal`; `HojaVenta` en dos pasos (`Registrar venta` → `Confirmar` → `Cobrar venta` → `Registrar venta`), catálogo completo activo desde `GET /api/app/caja/productos-venta` agrupado por categoría, buscador arriba con sugerencias por prefijo (sin tildes, “alm”→Almojábana) y X roja, stepper − / cantidad editable / +, subtotal, casilla “Dejar abierta para varias ventas” (`localStorage` `ymro_venta_seguir_abierta`), resumen y detalle, `SelectorMedio`, monto recibido opcional con cambio (verde/rojo), fecha `min=max=hoyBogota()` (solo hoy), nota 3–200, descripción 4–100 si “Solo monto”, items máx 60, cantidades 1–999, monto 1–999.999.999. Tras registrar con “dejar abierta” limpia, vuelve al paso 1, alerta de última venta y enfoca buscador; sin ella cierra. `DineroInput` formatea miles (`5.000` → se envía 5000); `aNumeroTexto` interpreta puntos. Backend: `fechaVenta` solo hoy, `textoOpcionalEstricto` (nota fiado 3–200 incluida).
  - *Ronda 2 – Estadísticas (solo dueño):* `GET /api/app/estadisticas?vista=dia|semana|mes&fecha=AAAA-MM-DD` (`finanzas.ts` + `services/estadisticas.ts`, `requiereDueno`; default semana/hoy; rechaza futura, <2020, vista o formato inválido). Devuelve ingresos, gastos, utilidad (ingresos − gastos de caja, `en_rojo`), ventas/gastos registrados, ticket promedio, `ventas_por_dia`, `ventas_por_medio`, `gastos_por_categoria`. Pantalla `src/paginas/app/Estadisticas.tsx` en `/app/estadisticas` (`Requiere roles={['dueno']} soloDueno`), `NAVEGACION` grupo “Números” (`BarChart3`) y botón en Caja solo dueño. No confundir con “Utilidad atribuible” (`/app/utilidad`).
- *Correcciones tras probar en local:* `.hoja-cuerpo > * { flex-shrink: 0 }` y `.hoja-cuerpo > .segmentado` ancho completo (botones `flex:1`, 44 px) para que “Con productos / Solo monto” no se aplaste al hacer scroll; placeholder “Buscar producto”; ayudas “Opcional.”; placeholders neutros; plural real en pie; sugerencias vacías ocultas; errores sin “caracteres” (frontend y `textoOpcionalEstricto`/`textoRequerido` con concordancia de género); regla de copy de producción en `AGENTS.md`.
- Pruebas: `npm test` 23/23; `tsc` frontend/backend OK; `npm run build` OK; QA local Puppeteer de Fase 1, Ronda 2 y correcciones OK. Docs (README, ARQUITECTURA-MVP, AGENTS, guía HTML/PDF 13 páginas) actualizadas. Base local reseteada a la semilla limpia.
- El usuario autorizó el push tras estas correcciones (“cuando ya hagas todo sube los cambios a github”); se hace commit y push a `main`.

## Decisiones (y por qué)
- No hacer commit de publicación ni `git push` hasta que el usuario pruebe todo en local y lo pida (regla explícita del usuario).
- `/r/{cuenta_id}` (QR) es solo registro para promociones; nunca muestra productos, precios ni recibe pedidos. Los pedidos por enlace viven en `/p/{cuenta_id}`.
- Fase 2 (bot WhatsApp Cloud API) queda solo como plan futuro si Fase 1 demuestra tracción: un bot multiusuario con routing por `phone_number_id`, API gratis dentro de la ventana de 24 h, Meta Tech Provider, verificación, posible migración del número y bandeja propia.
- Catálogo compartido (productos base comunes con precio por panadería) se recomienda como evolución, no se implementó en esta fase; las fotos genéricas ya se reutilizan por nombre/categoría.
- Pruebas locales de UI con `npm run dev` (`http://localhost:4321`): el build `dist/server/entry.mjs` no sirve `/_astro/*`.
- Colores semánticos fijos: verde ingresos, rojo gastos, azul utilidad/disponible; copy en español colombiano, sin jerga. Explicaciones largas van en `Plegable`/`Truco`.

## Aprendizajes y errores a evitar
- `node dist/server/entry.mjs` devuelve HTML para `/_astro/*`; para el build local hace falta proxy estático o usar `npm run dev`.
- Reescribir archivos desde PowerShell sin `-Encoding UTF8` corrompe tildes (`?`); usar herramientas de edición y escanear antes de cerrar.
- `Boton` es `type="button"` por defecto: en formularios pasar `type="submit"`.
- `normalizarWhatsapp` deja `57XXXXXXXXXX`; `textoOpcional` recorta al máximo en vez de fallar.
- El limitador de pedidos públicos por IP es un `Map` en memoria del módulo y cuenta también intentos inválidos; en pruebas reiniciar con `reiniciarLimitePedidosPorIp()`.
- Para renombrar productos con tilde, `fotoProducto` normaliza sin tildes: `Almojábana` → `almojbana` (patrón `/almojbana|almojabana/` → `almojabana.jpg`).
- `DineroInput` ahora devuelve texto con puntos (`"5.000"`); usar siempre `aNumeroTexto` (nunca `Number()`) y `miles={false}` para cantidades de receta.
- Las dos `Hoja` de venta se apilan por portal: en QA el paso 2 es el último `div[role="dialog"]`; Escape en paso 2 vuelve a productos. `Boton` de “Registrar venta” del paso 2 usa `type="submit" form="form-venta-pago"`.
- El build en Windows depende de `postinstall` (parche del adaptador Astro); en Linux/AWS es no-op.

## Próximos pasos
- Tras el push: esperar despliegue de Amplify y verificar `/api/health` (`modo_auth: "gen3"`), `/login`, `/r/c_01H` y `/p/c_01H` en vivo.
- Seguir la regla de copy de producción; no hacer push sin que el usuario lo pida tras probar.
