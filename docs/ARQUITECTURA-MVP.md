# YMRO-FLOUR · Arquitectura del MVP

> Documento de diseño previo a la implementación. Resume el modelo de datos, las pantallas, el filtrado por cuenta y las reglas de negocio del MVP.

## 1. Resumen

- **Producto:** YMRO-FLOUR, una sola aplicación web responsive para panaderías de barrio en Colombia.
- **Escala:** 2 panaderías en operación normal; máximo esperado 6–10. No se diseña para cientos de cuentas ni para una base por panadería.
- **URL:** la URL de AWS Amplify (`https://ymro-flouur.amplify.app`). No hay dominio propio. El QR de promociones usa `https://<url-de-amplify>/r/{cuenta_id}` y el enlace público de pedidos usa `https://<url-de-amplify>/p/{cuenta_id}` (son dos enlaces distintos).
- **Stack:** Astro 7 en modo servidor (`output: "server"`) con el adaptador oficial `@aws-amplifygen3/adapter-astro` + islas React 19 (React Router 7, TanStack Query) como frontend; API REST en Express 5 + TypeScript montada en la misma ruta SSR `/api/*`; autenticación con Better Auth del backend de Amplify Gen 3 (respaldo `scrypt` local) y sesión propia por cookie; PostgreSQL para datos. En desarrollo local corre con PGlite (PostgreSQL en WebAssembly) para no exigir Docker ni credenciales de AWS; en AWS usa el PostgreSQL gestionado de Gen 3 a través de `@aws-amplifygen3/db-js` y `pg`.
- **Zona horaria:** `America/Bogota`. Las fechas de negocio se guardan como `date` (AAAA-MM-DD) calculado en Bogotá. Los instantes se guardan como `timestamptz`.
- **Aislamiento:** toda tabla de negocio tiene `cuenta_id NOT NULL`. El servidor obtiene la cuenta desde la sesión (usuario de `sesiones_locales` identificado por la cookie `ymro_session`), nunca desde el cuerpo, query o parámetros del cliente.

### Modos de ejecución

| Modo | Aplicación | API | Base de datos | Autenticación |
|---|---|---|---|---|
| Local / demo | Astro dev en `localhost:4321` (páginas + `/api/*`) | Express interno montado en `src/pages/api/[...ruta].ts` | PGlite persistente en `server/data/ymro-flour` | Hash `scrypt` en `credenciales_locales` + cookie httpOnly `ymro_session` |
| AWS (Amplify Gen 3) | Paquete SSR de `.amplify/` servido por Amplify Compute | El mismo Express dentro de la ruta SSR `/api/*` | PostgreSQL gestionado por Gen 3 (`createDatabaseConnector().pgConfig()` + `pg`) | Better Auth del backend Gen 3 + respaldo `scrypt` local; misma cookie `ymro_session` |

En ambos modos la sesión de la app es la misma cookie `httpOnly` `ymro_session` (token aleatorio guardado como hash en `sesiones_locales`): el navegador y la API comparten origen, así que no hay CORS ni tokens en `Authorization`. En AWS la contraseña se valida primero contra Better Auth (`POST {AMPLIFY_BACKEND_URL}/auth/sign-in/email`); si el usuario aún no existe allí (caso de los usuarios sembrados) o el servicio no responde, se valida contra el hash `scrypt` de `credenciales_locales` y se aprovisiona/sincroniza en Better Auth con `createServerAdmin`. El id de identidad se guarda en `usuarios.auth_user_id`.

## 2. Modelo de datos

Convenciones:

- `cuenta_id` es `text` con formato `c_XXXXXX` (los demos usan `c_01H` y `c_02H`).
- Los IDs de negocio son `uuid` generados con `gen_random_uuid()`.
- El dinero se guarda en `numeric`; las sumas se redondean a pesos colombianos en la API.
- Las llaves foráneas de negocio son compuestas `(cuenta_id, id)` para que la base impida mezclar filas de dos panaderías.
- `▲` marca tablas globales del sistema (no pertenecen a una panadería).

### 2.1 Sistema y acceso

| Tabla | Campos principales | cuenta_id |
|---|---|---|
| `cuentas` | `id` (PK, el `cuenta_id`), `nombre`, `ciudad`, `estado` (`activa`/`pausada`/`eliminada`), `creada_en`, `actualizada_en`, `eliminada_en` | Es el propio `cuenta_id` |
| `configuracion_cuenta` | `cuenta_id` (PK/FK), `margen_minimo_porcentaje` (30), `limite_campanas_dia` (1), `whatsapp_pedidos` (nulo; número normalizado `57…` donde se reciben pedidos), `pedidos_remotos_activo` (bool, `false`), `porcentaje_cargo_variable` (20), `tope_cargo_variable_cop` (200000), `mantenimiento_cop` (250000), `actualizado_en` | PK |
| `usuarios` | `id`, `cuenta_id` (nulo solo para superadmin), `auth_user_id` (id en Better Auth, único, opcional), `email`, `nombre`, `rol` (`superadmin`/`dueno`/`ayudante`), `activo`, `creado_en` | Nulo solo en superadmin |
| `credenciales_locales` ▲ | `usuario_id` (PK/FK), `password_hash` (scrypt) | Ambos modos: fuente única en local, respaldo/aprovisionamiento en Gen 3 |
| `sesiones_locales` ▲ | `token_hash` (PK), `usuario_id`, `expira_en` | Ambos modos: sesión de la app emitida por el servidor |
| `costos_infraestructura` ▲ | `periodo` (PK, `YYYY-MM`), `monto_cop`, `monto_usd`, `tasa_cambio`, `notas`, `registrado_por`, `actualizado_en` | Global: lo administra el superadmin |

### 2.2 Costos y productos

| Tabla | Campos principales | cuenta_id |
|---|---|---|
| `insumos` | `id`, `cuenta_id`, `nombre`, `unidad_base` (`g`/`ml`/`unidad`), `precio_base` (COP por g/ml/unidad), `creado_en`, `actualizado_en`. Único `(cuenta_id, nombre)` | Sí |
| `productos` | `id`, `cuenta_id`, `nombre`, `categoria`, `precio_venta`, `rendimiento` (unidades que salen de la receta), `costo_gas_estimado` (gas/horno de ese hornado), `activo`, `creado_en`, `actualizado_en` | Sí |
| `receta_items` | `id`, `cuenta_id`, `producto_id`, `insumo_id`, `cantidad` (en unidad base). Único `(cuenta_id, producto_id, insumo_id)` | Sí |
| `cambios_precio` | `id`, `cuenta_id`, `producto_id`, `precio_anterior`, `precio_nuevo`, `costo_momento`, `margen_anterior`, `margen_nuevo`, `motivo` (`correccion_margen`/`otro`), `usuario_id`, `creado_en` | Sí |

**Cálculo de costo (siempre en servidor):**

```
costo_unitario = (Σ(receta.cantidad × insumo.precio_base) + producto.costo_gas_estimado) / producto.rendimiento
margen_pesos   = precio_venta − costo_unitario
margen_%       = margen_pesos / precio_venta × 100      (si precio_venta > 0)
```

El costo no se guarda en `productos`: se recalcula con el precio vigente de los insumos. Si un insumo sube, todos los productos que lo usan quedan actualizados de inmediato. Un producto sin `receta_items` se marca como **“Sin receta”** (costo incompleto) en la interfaz.

### 2.3 Caja, gastos y fiados

| Tabla | Campos principales | cuenta_id |
|---|---|---|
| `ventas` | `id`, `cuenta_id`, `fecha` (date Bogotá), `medio_pago` (`efectivo`/`nequi`/`daviplata`/`transferencia`), `total`, `origen` (`caja`/`pedido`/`b2b`/`encargo`/`encargo_abono`/`fiado_pago`), `referencia_id`, `descripcion`, `nota`, `registrado_por`, `creado_en` | Sí |
| `venta_items` | `id`, `cuenta_id`, `venta_id`, `producto_id`, `cantidad`, `precio_unitario`, `costo_unitario` (foto del costo al momento de la venta) | Sí |
| `gastos` | `id`, `cuenta_id`, `fecha`, `categoria` (`insumos`/`servicios`/`arriendo`/`sueldos`/`otros`; `servicios` agrupa energía, gas y agua), `descripcion`, `monto`, `medio_pago`, `registrado_por`, `creado_en` | Sí |
| `fiados` | `id`, `cuenta_id`, `cliente_nombre`, `whatsapp`, `monto`, `fecha`, `estado` (`pendiente`/`pagado`), `nota`, `registrado_por`, `creado_en`, `actualizado_en` | Sí |
| `fiado_abonos` | `id`, `cuenta_id`, `fiado_id`, `monto`, `medio_pago`, `fecha`, `venta_id`, `registrado_por`, `creado_en` | Sí |

**Reglas de caja:**

- Semana = lunes a domingo en Bogotá.
- `vendido` = suma de `ventas.total` de la semana.
- `gastado` = suma de `gastos.monto` de la semana.
- `disponible` = `vendido − gastado`.
- `fiados por cobrar` = Σ(`monto − abonado`) de fiados pendientes (no entra en `vendido` hasta que se cobra).
- Un fiado se crea como cuenta por cobrar. Cada abono genera una `venta` de origen `fiado_pago` y un registro en `fiado_abonos`; cuando el saldo llega a cero, el fiado pasa a `pagado`.
- Los pedidos para recoger, entregas B2B y saldos de encargos generan su `venta` al entregarse. El abono de un encargo genera una `venta` de origen `encargo_abono` al crearse.
- Al registrar un gasto, el servidor calcula el disponible de la semana antes del gasto. Si el gasto supera ese disponible, responde con una **alerta suave** (no bloquea): “Este gasto supera lo disponible de la semana…”.
- **Registro ágil de venta (caja):** `GET /api/app/caja/productos-venta` devuelve los productos activos de la cuenta (id, nombre, categoría, precio), agrupados por categoría en pantalla. La venta se arma en dos pasos: productos o solo monto → **Confirmar** → **Cobrar venta** (medio de pago, monto recibido opcional para calcular el cambio, fecha y nota) → **Registrar venta**. Los montos se muestran con separador de miles (`5.000`) y se envían como número. La opción “Dejar abierta para varias ventas” se guarda en `localStorage` (`ymro_venta_seguir_abierta`).
- **Validaciones de venta:** la fecha de una venta de caja solo puede ser **hoy** en Bogotá (pasada o futura se rechaza); monto entre 1 y 999.999.999; descripción opcional de 4 a 100 caracteres (si falta se guarda “Venta sin detalle”); nota opcional de 3 a 200 caracteres; entre 1 y 60 productos por venta y cantidades de 1 a 999. La nota del fiado también es opcional de 3 a 200 caracteres.
- **Estadísticas del dueño (`GET /api/app/estadisticas?vista=dia|semana|mes&fecha=AAAA-MM-DD`):** `ingresos` = suma de `ventas.total` del periodo; `gastos` = suma de `gastos.monto`; `utilidad` = `ingresos − gastos` (puede ser negativa, `en_rojo`). Vista `dia` = esa fecha; `semana` = lunes a domingo; `mes` = mes calendario. Devuelve además `ventas_registradas`, `gastos_registrados`, `ticket_promedio`, `ventas_por_dia`, `ventas_por_medio` (4 medios) y `gastos_por_categoria` (5 categorías). Solo rol `dueno` (`requiereDueno`); el ayudante recibe 403. No es la “Utilidad atribuible” del acuerdo (sección 2.7), que se calcula aparte.

### 2.4 Clientes, consentimiento y campañas

| Tabla | Campos principales | cuenta_id |
|---|---|---|
| `clientes` | `id`, `cuenta_id`, `nombre`, `whatsapp` (normalizado a `57XXXXXXXXXX`), `acepta_promociones` (bool), `fecha_consentimiento`, `fecha_baja`, `token_baja` (único, aleatorio), `creado_en`, `actualizado_en`. Único `(cuenta_id, whatsapp)` | Sí |
| `campanas` | `id`, `cuenta_id`, `producto_id`, `texto` (plantilla, puede incluir `{nombre}`), `unidades_ofrecidas`, `cupos`, `cantidad_por_paquete`, `precio_paquete`, `precio_promocional_unidad`, `unidades_vendidas`, `creado_por`, `creado_en`, `actualizado_en` | Sí |
| `campana_destinatarios` | `id`, `cuenta_id`, `campana_id`, `cliente_id`, `ya_enviado` (bool), `enviado_en`. Único `(campana_id, cliente_id)` | Sí |

**Reglas de promociones:**

- El formulario público solo crea clientes con `acepta_promociones = true`; la fecha de consentimiento la pone el servidor.
- La baja se hace con un enlace único `/baja/{token_baja}` o manualmente desde la panadería. Nunca se incluyen clientes sin consentimiento ni dados de baja.
- El sistema **no envía mensajes**: guarda la plantilla y, por cada destinatario, el frontend arma el enlace `https://wa.me/57...?text=...` con el mensaje personalizado, el enlace de baja y —si los pedidos por enlace están activos— el enlace de pedidos. El panadero abre el chat y pulsa Enviar; luego marca manualmente “Ya envié”.
- `{nombre}` se reemplaza por el primer nombre del cliente. El enlace de baja (`/baja/{token}`) se agrega siempre al final del mensaje. Antes de ese enlace, si `pedidos_remotos_activo = true` y hay `whatsapp_pedidos`, se agrega automáticamente: “¿Quieres apartar productos para recoger? Pide aquí: {url}/p/{cuenta_id}”. El enlace `/p/` también se comparte por otros medios (estados de WhatsApp, bio de redes, Google Maps, respuestas rápidas, recibo o bolsa con texto, y botones Copiar/Compartir en Clientes y Promociones); nunca se usa el QR de promociones para pedir.
- Límite recomendado configurable (`limite_campanas_dia`, por defecto 1). Si ya se generó una campaña hoy, se muestra un aviso suave; no se bloquea. Si hay más de 10 destinatarios, se advierte que se abrirán muchos chats.
- `precio_promocional_unidad = precio_paquete / cantidad_por_paquete`. La utilidad del sobrante es `unidades_vendidas × (precio_promocional_unidad − costo_unitario_actual)`.

### 2.5 Pedidos para recoger, B2B y encargos

| Tabla | Campos principales | cuenta_id |
|---|---|---|
| `pedidos` | `id`, `cuenta_id`, `codigo` (`P-XXXX`), `cliente_nombre`, `cliente_whatsapp`, `fecha_recogida`, `hora_recogida`, `pago_estado` (`al_recoger`/`pagado`), `medio_pago`, `estado` (`por_confirmar`/`pendiente`/`listo`/`entregado`/`cancelado`), `nota`, `total`, `origen` (`mostrador`/`publico`), `venta_id`, `creado_por` (nulo en pedidos públicos), `creado_en`, `actualizado_en`, `entregado_en`. Único `(cuenta_id, codigo)` | Sí |
| `pedido_items` | `id`, `cuenta_id`, `pedido_id`, `producto_id`, `nombre_producto`, `cantidad`, `precio_unitario`, `costo_unitario` | Sí |
| `pedidos_b2b` | `id`, `cuenta_id`, `cliente_nombre`, `tipo` (`cafe`/`fonda`/`oficina`/`iglesia`/`otro`), `contacto`, `whatsapp`, `nota`, `dias_semana` (`smallint[]`, 1=lunes…7=domingo), `hora_entrega`, `activo`, `creado_por`, `creado_en`, `actualizado_en` | Sí |
| `pedidos_b2b_items` | `id`, `cuenta_id`, `pedido_b2b_id`, `producto_id`, `cantidad`, `precio_unitario` | Sí |
| `entregas_b2b` | `id`, `cuenta_id`, `pedido_b2b_id`, `fecha`, `estado` (`programada`/`entregada`/`omitida`), `pago_estado` (`pendiente`/`pagada`), `total`, `venta_id`, `entregado_en`, `creado_en`, `actualizado_en`. Único `(pedido_b2b_id, fecha)` | Sí |
| `entrega_b2b_items` | `id`, `cuenta_id`, `entrega_b2b_id`, `producto_id`, `nombre_producto`, `cantidad`, `precio_unitario`, `costo_unitario` | Sí |
| `encargos` | `id`, `cuenta_id`, `cliente_nombre`, `cliente_whatsapp`, `descripcion`, `fecha_entrega`, `hora_entrega`, `valor`, `abono`, `costo_estimado`, `estado` (`pendiente`/`listo`/`entregado`/`cancelado`), `nota`, `venta_abono_id`, `venta_saldo_id`, `registrado_por`, `creado_en`, `actualizado_en`, `entregado_en` | Sí |

**Reglas:**

- **Pedidos (Fase 1 de pedidos remotos):** hay dos orígenes. `mostrador` es el pedido que anota la panadería (mostrador, llamada o WhatsApp) y entra directo como `pendiente`. `publico` es el que hace el cliente desde el enlace `/p/{cuenta_id}`: entra como `por_confirmar`, siempre con pago `al_recoger` y medio `efectivo`, sin cobro en línea. La panadería ve el pedido en `/app/pedidos` (pestaña “Por confirmar”, con el WhatsApp del cliente visible) y puede **Confirmar** (`por_confirmar` → `pendiente`; auditoría `pedido.confirmado`) o **Rechazar** (`por_confirmar` → `cancelado`; la nota queda con “Rechazado: …” y auditoría `pedido.rechazado`). Mientras esté `por_confirmar` no se puede marcar listo ni entregar. Al confirmar sigue la cola normal `pendiente` → `listo` → `entregado`; al entregar se crea la venta (`origen = pedido`) que suma a Caja. Si falta un producto (p. ej. una gaseosa personal), la panadería puede abrir el chat del cliente con un mensaje prearmado (“Escribir por WhatsApp”) para ofrecer cambio o quitar el ítem antes de confirmar o rechazar. También puede pausar los pedidos (`pedidos_remotos_activo = false`): el enlace muestra un aviso y no recibe pedidos nuevos, pero los existentes se conservan. El servidor valida productos **activos** de esa cuenta y calcula precios, subtotales y total con la base; ignora precios, total, estado, origen y medio de pago enviados por el cliente. El QR `/r/{cuenta_id}` no cambia: solo registra clientes para promociones y no muestra productos ni precios.
- **B2B:** cada fila de `pedidos_b2b` es un cliente fijo con su pedido recurrente. Al consultar una semana, el servidor genera de forma idempotente las entregas que faltan según `dias_semana` (una entrega por plan y fecha). Si el plan se edita o pausa, se eliminan las entregas futuras aún `programada` y se regeneran al consultar. Marcar `entregada` crea la venta (`origen = b2b`) una sola vez. `pago_estado` es manual por entrega.
- **Encargos:** el abono se registra como venta al crear el encargo; al entregar se registra el saldo (`valor − abono`) como venta (`origen = encargo`) si es mayor que cero. Un encargo con abono no se puede cancelar desde la app (evita descuadrar caja). Los recordatorios se calculan con la fecha de entrega y se muestran en Inicio y en Encargos.

### 2.6 Meta, cobro y auditoría

| Tabla | Campos principales | cuenta_id |
|---|---|---|
| `metas_semanales` | `id`, `cuenta_id`, `semana_inicio` (lunes), `tipo` (`ventas`/`utilidad`), `monto`, `actualizado_por`, `creado_en`, `actualizado_en`. Único `(cuenta_id, semana_inicio)` | Sí |
| `cobros_mensuales` | `id`, `cuenta_id`, `periodo`, `infraestructura_cop`, `mantenimiento_aplica`, `mantenimiento_cop`, `utilidad_atribuible_cop`, `porcentaje_variable`, `tope_variable_cop`, `cargo_variable_cop`, `total_cop`, `estado_pago` (`pagado`/`debe`), `fecha_pago`, `notas`, `actualizado_por`, `actualizado_en`. Único `(cuenta_id, periodo)` | Sí |
| `auditoria` | `id` (bigserial), `cuenta_id` (nulo en acciones globales del superadmin), `usuario_id`, `usuario_nombre`, `usuario_rol`, `categoria`, `accion`, `entidad`, `entidad_id`, `descripcion`, `datos` (jsonb), `creado_en` | Nulo solo en acciones globales |

**Cobro (reglas, sin pasarela):**

1. **Infraestructura:** se registra el costo real del mes (COP; opcionalmente USD y tasa). Se reparte en partes iguales entre las cuentas con estado `activa`. Una cuenta pausada no paga infraestructura ese mes.
2. **Mantenimiento:** `mantenimiento_cop` (entre 200.000 y 300.000; por defecto 250.000) se incluye cada 4 meses contados desde el mes de creación de la cuenta (meses 4, 8, 12…; no se cobra el mes de alta).
3. **Cargo variable:** `min(tope, max(0, utilidad_atribuible) × porcentaje / 100)`, con 20 % y tope de 200.000 COP por defecto.
4. **Estado manual:** el superadmin marca `pagado` o `debe` por cuenta y mes. El dueño ve su reporte en “Mi cobro”.

### 2.7 Utilidad atribuible (solo lo que está en la lista)

Para un periodo mensual (`YYYY-MM`, fechas en Bogotá):

| Rubro | Fórmula | Universo |
|---|---|---|
| Sobrantes | `unidades_vendidas × (precio_promocional_unidad − costo_unitario_actual)` | Campañas creadas en el mes |
| Pedidos para recoger | `total − Σ(cantidad × costo_unitario)` | Pedidos `entregado` con `entregado_en` en el mes |
| Clientes fijos B2B | `Σ(cantidad × (precio_unitario − costo_unitario))` | Ventas `origen = b2b` con `fecha` en el mes |
| Encargos entregados | `valor − costo_estimado` | Encargos `entregado` con `entregado_en` en el mes |
| Margen corregido | `(margen_nuevo − margen_anterior) × unidades vendidas después del cambio` | Cambios de precio con `motivo = correccion_margen` hechos en el mes; unidades en ventas del mismo mes con `creado_en` posterior al cambio y anterior al siguiente cambio de precio del producto |

- `utilidad_atribuible = A + B + C + D + E` (puede ser negativa; el cargo variable usa `max(0, …)`).
- No se incluye nada distinto a esos cinco rubros. No se afirma que “la panadería ganó más gracias al software”.
- La pantalla de Utilidad atribuible muestra los cinco valores, el total, el 20 % y el tope.

## 3. Pantallas del MVP

### Públicas (sin sesión)

| Ruta | Pantalla | Qué hace |
|---|---|---|
| `/login` | Ingreso | Email y contraseña. En modo local muestra accesos de demostración. |
| `/r/:cuentaId` | Registro para promociones | Un solo formulario: nombre, WhatsApp y casilla obligatoria de consentimiento para recibir promociones de la panadería. No muestra productos, precios ni pedidos; al terminar el registro ofrece el enlace “Pide aquí para recoger”. |
| `/p/:cuentaId` | Pedidos para recoger | Catálogo de esa panadería con fotos genéricas y precios, carrito con cantidades, fecha de recogida obligatoria (hoy a 7 días), hora estimada opcional, nombre, WhatsApp y nota. El pedido entra como “Por confirmar” y se paga al recoger; después de enviarlo, el cliente puede abrir “Enviar pedido por WhatsApp” con el resumen prearmado al número configurado. Si la panadería pausó los pedidos, muestra un aviso amable. |
| `/baja/:token` | Baja de promociones | Confirma la baja con un clic usando el enlace personal del mensaje. |

### Superadmin

| Ruta | Pantalla | Qué hace |
|---|---|---|
| `/admin` | Panaderías | Lista de cuentas con estado, dueño, métricas básicas. Alta de cuenta (genera `cuenta_id`, usuario dueño, contraseña temporal, URL y QR descargable). Pausar, reactivar, eliminar (irreversible) y generar nueva contraseña temporal del dueño. |
| `/admin/cobro` | Cobro e infraestructura | Periodo mensual, registro del costo real de Amplify, reparto entre cuentas activas, generación del reporte, utilidad atribuible, mantenimiento, cargo variable, estado manual pagó/debe. |

### Panadería (rol dueño; el ayudante ve un subconjunto)

| Ruta | Pantalla | Qué hace |
|---|---|---|
| `/app` | Inicio | Saludo, plata de la semana (con chulito en Disponible y alerta en Faltante), gráfica por día con detalle al tocar/hacer clic, meta, pedidos/encargos (con estados Atrasado/Hoy/Próximo y semáforo) y entregas B2B de hoy, alertas de margen y utilidad atribuible del mes. |
| `/app/caja` | Caja de la semana | Semana navegable, vendido/gastado/disponible/fiados, ventas por medio de pago, movimientos, registrar venta (botón principal grande; venta ágil en dos pasos con catálogo completo, buscador con sugerencias por prefijo y X para limpiar, cantidades editables, cálculo de cambio, opción de dejar la ventana abierta y fecha solo de hoy) y gasto, fiados y abonos, y corte descargable en plantilla de Excel (resumen con colores, movimientos y fiados). El dueño ve el enlace a Estadísticas. |
| `/app/estadisticas` | Estadísticas (solo dueño) | Ingresos, gastos y utilidad (ingresos − gastos) de un día específico, una semana o un mes, con navegación de fechas sin futuro, ticket promedio, resumen del día o gráfica día por día, detalle por medio de pago y categoría de gasto, y enlace a Utilidad atribuible. |
| `/app/pedidos` | Pedidos para recoger | Pestañas En cola, Por confirmar, Pendientes, Listos, Entregados, Cancelados y Todos. Los pedidos del enlace público entran como “Por confirmar” (con insignia “Pedido por enlace”, WhatsApp del cliente y botón “Escribir por WhatsApp” con mensaje prearmado): se confirman, se rechazan o, si hay faltantes, se escribe al cliente antes de decidir. Los de mostrador, llamada o WhatsApp entran directo a la cola (pendiente → listo → entregado). Pago al recoger o ya pagó, nuevo pedido de mostrador, entrega y cobro. |
| `/app/encargos` | Encargos | Tortas, roscones y otros: fecha de entrega, abono, saldo, recordatorios, estados y entrega. |
| `/app/b2b` | Clientes fijos | Planes recurrentes por día/hora y lista de entregas de la semana con estado de pago. |
| `/app/clientes` | Clientes del barrio | QR y URL de registro para promociones (`/r/`), enlace aparte de pedidos (`/p/`) con botones Copiar y Compartir, lista de clientes con consentimiento, búsqueda, baja/reactivación manual. |
| `/app/promociones` | Promociones de sobrante | Historial, límite diario recomendado, enlace de pedidos `/p/` con Copiar/Compartir y asistente: mensaje → destinatarios → enlaces wa.me (con el enlace de pedidos antes del de baja si están activos). |
| `/app/promociones/:id` | Detalle de campaña | Enlaces por cliente, check manual “Ya envié”, avisos por volumen y cierre de sobrante con unidades vendidas. |
| `/app/costos` | Costos y precios | Productos con costo, precio, margen $ y %, alertas; insumos con precio por kilo/litro/unidad. |
| `/app/costos/producto/:id` | Editar producto | Receta por gramos/ml/unidades, gas/horno, precio, margen en vivo, motivo de cambio de precio. |
| `/app/margen` | Reporte de margen | Productos ordenados por prioridad de revisión (pérdida, margen bajo, sin receta, saludables): precio, costo, margen $ y %, filtros y resumen. Cada fila enlaza a editar el producto. |
| `/app/utilidad` | Utilidad atribuible | Los cinco rubros, total, 20 %, tope y cargo variable del mes. |
| `/app/meta` | Meta semanal | Meta de ventas o de utilidad de caja, con avance real de la semana. |
| `/app/cobro` | Mi cobro | Reportes mensuales generados por el superadmin y estado de pago. |
| `/app/equipo` | Equipo | Usuarios de la panadería; el dueño crea ayudantes con contraseña temporal y puede activarlos/desactivarlos. |
| `/app/auditoria` | Turnos y auditoría | Quién registró ventas, gastos, cambios de precio, campañas y demás, agrupado por día y filtrable por categoría y rango de fechas. |

### Navegación móvil

- Barra inferior con **Inicio, Caja, Pedidos, Clientes** y **Más** (hoja con todos los módulos agrupados).
- En escritorio, barra lateral fija.
- Formularios en hojas inferiores (bottom sheets) o páginas completas; botones grandes para el mostrador.

## 4. Cómo se filtra cada consulta por cuenta

### 4.1 Identidad y contexto

```
Request (mismo origen, cookie ymro_session) → middleware de autenticación
  └─ token → hash SHA-256 → sesiones_locales (vigente) → usuarios (activo) + cuentas
→ ctx = { usuarioId, cuentaId, rol, nombre, email }
```

- `cuentaId` sale **solo** de `usuarios.cuenta_id` (nunca de `req.body`, `req.query` ni `req.params`).
- Si el usuario está inactivo, o su cuenta está `pausada`/`eliminada`, el middleware responde 401/403.
- `requireDueno` y `requireSuperadmin` se aplican por ruta. El superadmin no tiene `cuentaId` y no puede llamar a los endpoints de negocio.

### 4.2 Patrón obligatorio en SQL

Toda consulta de negocio usa el `cuentaId` del contexto como primer parámetro:

```sql
-- Lectura
SELECT * FROM productos WHERE cuenta_id = $1 AND id = $2;

-- Actualización
UPDATE productos SET precio_venta = $3, actualizado_en = now()
WHERE cuenta_id = $1 AND id = $2 RETURNING *;

-- Hijos: siempre con cuenta_id también
SELECT * FROM receta_items WHERE cuenta_id = $1 AND producto_id = $2;

-- Inserción: el cuenta_id lo pone el servidor
INSERT INTO gastos (cuenta_id, fecha, categoria, descripcion, monto, registrado_por)
VALUES ($1, $2, $3, $4, $5, $6) RETURNING *;
```

- Los `JOIN` de negocio incluyen `cuenta_id` en ambos lados: `ON vi.venta_id = v.id AND vi.cuenta_id = v.cuenta_id`.
- Las llaves foráneas compuestas `(cuenta_id, producto_id) → productos(cuenta_id, id)` impiden que una receta, venta o entrega apunte a un producto de otra panadería aunque hubiera un error de código.
- Los IDs recibidos del cliente se buscan siempre con `WHERE cuenta_id = $1 AND id = ANY($2)`; si algún ID no pertenece a la cuenta, la operación completa se rechaza.
- Los reportes agregados (`margen`, `utilidad`, `caja`, `inicio`, `cobro`) filtran por `cuenta_id = $1` en cada subconsulta.
- Las operaciones que tocan varias tablas (entrega de pedido, abono de fiado, entrega B2B, alta de cuenta, generación de cobros) corren en una transacción.

### 4.3 Endpoints públicos `/r/{cuenta_id}` y `/p/{cuenta_id}`

El `cuenta_id` de la URL identifica la panadería, pero cada endpoint solo permite lo siguiente:

| Método y ruta | Permitido | Campos expuestos / validados |
|---|---|---|
| `GET /api/public/cuentas/:cuentaId` | Leer datos mínimos de la cuenta para el registro `/r/` | Solo `cuenta.id`, `cuenta.nombre`, `cuenta.activa`. Nada de productos, precios, costos, recetas, clientes, ventas, caja, campañas ni configuración. |
| `POST /api/public/cuentas/:cuentaId/clientes` | Crear un cliente | Solo `nombre`, `whatsapp`, `acepta_promociones` (debe ser `true`). El servidor normaliza el teléfono, guarda `fecha_consentimiento = now()` y genera `token_baja`. No devuelve la lista ni datos de otros clientes. |
| `GET /api/public/cuentas/:cuentaId/pedidos` | Leer el catálogo público de pedidos `/p/` | Solo si la cuenta está activa y `pedidos_remotos_activo` con `whatsapp_pedidos`: `cuenta` (id, nombre, activa), `pedidos_remotos_activo`, `whatsapp_pedidos`, `fecha_min` (hoy en Bogotá), `fecha_max` (hoy + 7 días) y `productos` activos con `id`, `nombre`, `categoria`, `precio_venta` y `foto` (`/fotos/{archivo}.jpg` genérica). Nunca costos, márgenes, recetas, insumos ni productos inactivos. Si está pausado devuelve `productos: []`. |
| `POST /api/public/cuentas/:cuentaId/pedidos` | Crear un pedido público | Exige cuenta activa y pedidos activos (si no, 409). Valida `cliente_nombre` (2–80), `cliente_whatsapp` obligatorio (normalizado), `fecha_recogida` ISO entre hoy y hoy + 7 días, `hora_recogida` opcional `HH:MM` (si es hoy, debe ser futura), `nota` opcional (se recorta a 240) e `items` (1–120 entradas, producto activo de la cuenta, cantidad entera 1–99, máx. 30 distintos, máx. 200 unidades, total ≤ $1.500.000). El pedido se crea en una transacción como `por_confirmar`, `origen = publico`, `pago_estado = al_recoger`, `medio_pago = efectivo`, `creado_por = NULL`, con precios y costos congelados del servidor y auditoría `pedido.creado_publico`. Devuelve 201 con `pedido` (sin costos) y `whatsapp_pedidos`. Límites anti-abuso: 15 pedidos por IP cada 10 min (contador en memoria por instancia), 3 `por_confirmar` por WhatsApp y cuenta, y 30 `por_confirmar` por cuenta en 24 h. |
| `GET /api/public/baja/:token` | Consultar el token de baja | Devuelve solo el nombre de la panadería y si ya está dado de baja. |
| `POST /api/public/baja/:token` | Dar de baja | Marca `acepta_promociones = false` y `fecha_baja = now()`. No devuelve datos del cliente. |

El enlace `/r/{cuenta_id}` (QR) no consulta ni crea pedidos: solo muestra el nombre de la panadería y el formulario de registro para promociones. El catálogo y la creación de pedidos viven únicamente en `/p/{cuenta_id}`. Si la cuenta está pausada o eliminada, los endpoints públicos responden 404 con un mensaje genérico (“Esta panadería no está disponible por ahora”).

### 4.4 Matriz de permisos

| Módulo / acción | Dueño | Ayudante | Superadmin |
|---|---|---|---|
| Inicio, Caja, Fiados, Pedidos, Encargos, B2B | Sí | Sí | No |
| Ver catálogo (sin costos) y clientes (sin campañas) | Sí | Sí | No |
| Costos, recetas, insumos, cambiar precios, margen | Sí | No | No |
| Campañas de promoción (crear, enviar y anotar vendidas) | Sí | Sí | No |
| Baja y reactivación de clientes | Sí | Sí | No |
| Estadísticas, utilidad atribuible, meta, cobro, equipo, auditoría | Sí | No | No |
| Cuentas, pausa/eliminación, costo de infraestructura y cobros | No | No | Sí |

La UI oculta lo que no corresponde y **la API lo vuelve a verificar** en cada ruta.

### 4.5 Auditoría

Cada mutación relevante escribe en `auditoria` dentro de la misma transacción, con `cuenta_id` del contexto, usuario, rol, categoría (`ventas`, `gastos`, `precios`, `campanas`, `clientes`, `pedidos`, `b2b`, `encargos`, `meta`, `equipo`, `config`, `fiados`, `cuenta`) y una descripción legible. Las acciones del formulario público se registran con usuario “Formulario público”.

## 5. Arquitectura de despliegue

```
Navegador / celular
   │  HTTPS (mismo origen)
   ▼
AWS Amplify Gen 3 · app `ymro-flouur`
   ├─ Estáticos (/_astro/*)         ← paquete .amplify/static
   └─ Cómputo SSR (.amplify/compute/default)
        ├─ src/pages/[...slug].astro   → cascarón HTML de la SPA React
        └─ src/pages/api/[...ruta].ts  → puente local Fetch→Express
             └─ Express 5 (server/src, el mismo de local)
                  ├─ PostgreSQL gestionado (createDatabaseConnector().pgConfig() + pg)
                  └─ Backend Gen 3 · Better Auth (createServerAdmin / sign-in)
```

- **Un solo proyecto:** `astro.config.mjs` usa `output: "server"` y `@aws-amplifygen3/adapter-astro`. `npm run build` genera `.amplify/` con `static/`, `compute/default/` y `deployment-manifest.json` (rutas `/api/*` y el resto van a cómputo; `/_astro/*` y `favicon.svg` a estáticos). No hay Lambda, Function URL, CORS, Cognito ni `amplify_outputs.json`.
- **`amplify.jsonc`:** `install: npm ci`, `build: npm run build`, `output_directory: .amplify` y bloque `backend.auth` (Better Auth con correo y contraseña, `disableSignUp: true`). El backend Gen 3 (PostgreSQL gestionado + Better Auth) lo aprovisiona Amplify al desplegar; Gen 3 inyecta `AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY`, `AMPLIFY_BACKEND_BRANCH_ARN` y los datos de conexión. La app detecta `AMPLIFY_BACKEND_BRANCH_ARN` para activar el modo `gen3`.
- **Bundle del servidor:** `@aws-amplifygen3/db-js`, `@aws-amplifygen3/auth-js` y `cookie` van incluidos en el bundle SSR (`vite.ssr.noExternal`) porque el adaptador no copia paquetes `@aws-amplifygen3/*` como dependencias externas y la raíz tiene `cookie@0.7` (la de Express) mientras Astro 7 necesita `cookie@2`. El resto de dependencias (`express`, `pg`, `@electric-sql/pglite`, `react`, etc.) las rastrea y copia el adaptador. El paquete pesa ~42 MB (límite de Amplify: 250 MB).
- **Esquema y datos:** las migraciones de `migrations/` se aplican en orden en cada despliegue (una transacción por archivo; nunca se edita una ya aplicada). La API siembra los datos de demostración la primera vez que arranca si `cuentas` está vacía, con `pg_advisory_lock` para evitar duplicados entre instancias. En local, PGlite crea el esquema desde `server/src/db/schema.sql`.
- **Despliegue:** push a `main` → Amplify instala, compila y publica. No hay pasos manuales de backend.
- La URL pública del QR se toma de `window.location.origin` (la URL `*.amplify.app` de la app; en local `http://localhost:4321`). No hay dominio propio.
- Plan de Amplify: el costo real mensual (hosting/SSR + PostgreSQL gestionado) se consulta en AWS Cost Explorer y se registra en `/admin/cobro`; nunca se usa un monto fijo inventado.

## 6. Fuera de alcance del MVP

Dominio propio, app nativa, WhatsApp Business API o envío automático, pagos en línea, facturación electrónica/DIAN, códigos de barras, domicilios con mapa, base por panadería y microservicios.

**Fase 2 (solo si la Fase 1 de pedidos remotos demuestra tracción):** bot de WhatsApp con Cloud API. Un solo bot multiusuario enruta por `phone_number_id` hacia la cuenta correspondiente; dentro de la ventana de 24 h las respuestas son gratis, y fuera de ella se usan plantillas aprobadas. Implica ser Tech Provider de Meta, verificación de negocio, posible migración del número de la panadería y una bandeja/chat propio. No forma parte de esta entrega.

**Catálogo compartido (evolución recomendada, no implementada en esta fase):** hoy cada panadería tiene sus propios `productos` y `precio_venta`. Como varias venden los mismos productos base (p. ej. gaseosa personal, pandebono), se puede evolucionar a un catálogo común de productos con un precio por panadería (`producto_base` + `producto_precio(cuenta_id, producto_base_id, precio_venta)`) y fotos genéricas reutilizables; las recetas y costos siguen siendo de cada panadería. No se implementó para no mezclar datos entre cuentas ni tocar recetas/costos en esta ronda.
