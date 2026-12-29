-- Migración inicial de YMRO-FLOUR para Amplify Gen 3 (PostgreSQL gestionado).
-- Crea el esquema completo de negocio. No toca el esquema auth: las cuentas de
-- identidad las administra el backend de Amplify (Better Auth) vía createServerAdmin.
-- Los datos de demostración se siembran al primer arranque de la API si no hay cuentas.

-- YMRO-FLOUR · esquema PostgreSQL del MVP
-- Todas las tablas de negocio llevan cuenta_id. Las llaves foráneas de negocio
-- son compuestas (cuenta_id, id) para impedir cruces entre panaderías.

-- ============================================================
-- Sistema y acceso
-- ============================================================

CREATE TABLE IF NOT EXISTS cuentas (
  id text PRIMARY KEY CHECK (id ~ '^c_[A-Za-z0-9]+$'),
  nombre text NOT NULL CHECK (char_length(nombre) BETWEEN 2 AND 100),
  ciudad text,
  estado text NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa', 'pausada', 'eliminada')),
  creada_en timestamptz NOT NULL DEFAULT now(),
  actualizada_en timestamptz NOT NULL DEFAULT now(),
  eliminada_en timestamptz
);

CREATE TABLE IF NOT EXISTS configuracion_cuenta (
  cuenta_id text PRIMARY KEY REFERENCES cuentas(id) ON DELETE CASCADE,
  margen_minimo_porcentaje numeric(6,2) NOT NULL DEFAULT 30,
  limite_campanas_dia integer NOT NULL DEFAULT 1 CHECK (limite_campanas_dia BETWEEN 0 AND 10),
  porcentaje_cargo_variable numeric(6,2) NOT NULL DEFAULT 20,
  tope_cargo_variable_cop numeric(14,2) NOT NULL DEFAULT 200000,
  mantenimiento_cop numeric(14,2) NOT NULL DEFAULT 250000,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text REFERENCES cuentas(id) ON DELETE CASCADE,
  -- Identificador del usuario en el servicio de identidad de Amplify Gen 3 (Better Auth).
  -- Puede ser nulo mientras el usuario se aprovisiona en el primer ingreso.
  auth_user_id text UNIQUE,
  email text NOT NULL,
  nombre text NOT NULL,
  rol text NOT NULL CHECK (rol IN ('superadmin', 'dueno', 'ayudante')),
  activo boolean NOT NULL DEFAULT true,
  creado_en timestamptz NOT NULL DEFAULT now(),
  CHECK ((rol = 'superadmin' AND cuenta_id IS NULL) OR (rol <> 'superadmin' AND cuenta_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS usuarios_email_uq ON usuarios (lower(email));

-- Hash scrypt de la contraseña. Se usa siempre (local y Gen 3): en Gen 3 el
-- servicio de identidad de Amplify es la fuente principal y este hash es el
-- respaldo para aprovisionar o sincronizar usuarios creados antes del despliegue.
CREATE TABLE IF NOT EXISTS credenciales_locales (
  usuario_id uuid PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  password_hash text NOT NULL
);

-- Sesiones del servidor (cookie httpOnly ymro_session). Aplica igual en local y en Gen 3.
CREATE TABLE IF NOT EXISTS sesiones_locales (
  token_hash text PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira_en timestamptz NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now()
);

-- Costo real mensual de infraestructura (lo registra el superadmin).
CREATE TABLE IF NOT EXISTS costos_infraestructura (
  periodo text PRIMARY KEY CHECK (periodo ~ '^[0-9]{4}-[0-9]{2}$'),
  monto_cop numeric(14,2) NOT NULL CHECK (monto_cop >= 0),
  monto_usd numeric(12,2) CHECK (monto_usd IS NULL OR monto_usd >= 0),
  tasa_cambio numeric(12,2) CHECK (tasa_cambio IS NULL OR tasa_cambio > 0),
  notas text,
  registrado_por uuid REFERENCES usuarios(id),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- Costos, productos y recetas
-- ============================================================

CREATE TABLE IF NOT EXISTS insumos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  nombre text NOT NULL CHECK (char_length(nombre) BETWEEN 2 AND 80),
  unidad_base text NOT NULL CHECK (unidad_base IN ('g', 'ml', 'unidad')),
  precio_base numeric(14,4) NOT NULL CHECK (precio_base >= 0),
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cuenta_id, id),
  UNIQUE (cuenta_id, nombre)
);

CREATE TABLE IF NOT EXISTS productos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  nombre text NOT NULL CHECK (char_length(nombre) BETWEEN 2 AND 80),
  categoria text NOT NULL DEFAULT 'panaderia',
  precio_venta numeric(14,2) NOT NULL CHECK (precio_venta >= 0),
  rendimiento integer NOT NULL DEFAULT 1 CHECK (rendimiento > 0),
  costo_gas_estimado numeric(14,2) NOT NULL DEFAULT 0 CHECK (costo_gas_estimado >= 0),
  activo boolean NOT NULL DEFAULT true,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cuenta_id, id)
);

CREATE TABLE IF NOT EXISTS receta_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  producto_id uuid NOT NULL,
  insumo_id uuid NOT NULL,
  cantidad numeric(14,3) NOT NULL CHECK (cantidad > 0),
  UNIQUE (cuenta_id, producto_id, insumo_id),
  FOREIGN KEY (cuenta_id, producto_id) REFERENCES productos(cuenta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (cuenta_id, insumo_id) REFERENCES insumos(cuenta_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS cambios_precio (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  producto_id uuid NOT NULL,
  precio_anterior numeric(14,2) NOT NULL,
  precio_nuevo numeric(14,2) NOT NULL,
  costo_momento numeric(14,4) NOT NULL,
  margen_anterior numeric(14,4) NOT NULL,
  margen_nuevo numeric(14,4) NOT NULL,
  motivo text NOT NULL CHECK (motivo IN ('correccion_margen', 'otro')),
  usuario_id uuid REFERENCES usuarios(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (cuenta_id, producto_id) REFERENCES productos(cuenta_id, id)
);

-- ============================================================
-- Caja, gastos y fiados
-- ============================================================

CREATE TABLE IF NOT EXISTS ventas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  fecha date NOT NULL,
  medio_pago text NOT NULL CHECK (medio_pago IN ('efectivo', 'nequi', 'daviplata', 'transferencia')),
  total numeric(14,2) NOT NULL CHECK (total >= 0),
  origen text NOT NULL DEFAULT 'caja' CHECK (origen IN ('caja', 'pedido', 'b2b', 'encargo', 'encargo_abono', 'fiado_pago')),
  referencia_id uuid,
  descripcion text NOT NULL,
  nota text,
  registrado_por uuid REFERENCES usuarios(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cuenta_id, id)
);
CREATE INDEX IF NOT EXISTS ventas_cuenta_fecha_idx ON ventas (cuenta_id, fecha);
CREATE INDEX IF NOT EXISTS ventas_cuenta_creado_idx ON ventas (cuenta_id, creado_en);

CREATE TABLE IF NOT EXISTS venta_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  venta_id uuid NOT NULL,
  producto_id uuid NOT NULL,
  cantidad numeric(12,3) NOT NULL CHECK (cantidad > 0),
  precio_unitario numeric(14,2) NOT NULL CHECK (precio_unitario >= 0),
  costo_unitario numeric(14,4) NOT NULL CHECK (costo_unitario >= 0),
  FOREIGN KEY (cuenta_id, venta_id) REFERENCES ventas(cuenta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (cuenta_id, producto_id) REFERENCES productos(cuenta_id, id)
);
CREATE INDEX IF NOT EXISTS venta_items_cuenta_venta_idx ON venta_items (cuenta_id, venta_id);
CREATE INDEX IF NOT EXISTS venta_items_cuenta_producto_idx ON venta_items (cuenta_id, producto_id);

CREATE TABLE IF NOT EXISTS gastos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  fecha date NOT NULL,
  categoria text NOT NULL CHECK (categoria IN ('insumos', 'gas', 'arriendo', 'sueldos', 'otros')),
  descripcion text NOT NULL,
  monto numeric(14,2) NOT NULL CHECK (monto > 0),
  medio_pago text NOT NULL DEFAULT 'efectivo' CHECK (medio_pago IN ('efectivo', 'nequi', 'daviplata', 'transferencia')),
  registrado_por uuid REFERENCES usuarios(id),
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gastos_cuenta_fecha_idx ON gastos (cuenta_id, fecha);

CREATE TABLE IF NOT EXISTS fiados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  cliente_nombre text NOT NULL,
  whatsapp text,
  monto numeric(14,2) NOT NULL CHECK (monto > 0),
  fecha date NOT NULL,
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'pagado')),
  nota text,
  registrado_por uuid REFERENCES usuarios(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cuenta_id, id)
);

CREATE TABLE IF NOT EXISTS fiado_abonos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  fiado_id uuid NOT NULL,
  monto numeric(14,2) NOT NULL CHECK (monto > 0),
  medio_pago text NOT NULL CHECK (medio_pago IN ('efectivo', 'nequi', 'daviplata', 'transferencia')),
  fecha date NOT NULL,
  venta_id uuid,
  registrado_por uuid REFERENCES usuarios(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (cuenta_id, fiado_id) REFERENCES fiados(cuenta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (cuenta_id, venta_id) REFERENCES ventas(cuenta_id, id)
);
CREATE INDEX IF NOT EXISTS fiado_abonos_cuenta_fiado_idx ON fiado_abonos (cuenta_id, fiado_id);

-- ============================================================
-- Clientes del barrio y campañas
-- ============================================================

CREATE TABLE IF NOT EXISTS clientes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  nombre text NOT NULL CHECK (char_length(nombre) BETWEEN 2 AND 80),
  whatsapp text NOT NULL,
  acepta_promociones boolean NOT NULL DEFAULT true,
  fecha_consentimiento timestamptz NOT NULL,
  fecha_baja timestamptz,
  token_baja text NOT NULL UNIQUE,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cuenta_id, whatsapp),
  UNIQUE (cuenta_id, id)
);

CREATE TABLE IF NOT EXISTS campanas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  producto_id uuid NOT NULL,
  texto text NOT NULL CHECK (char_length(texto) BETWEEN 5 AND 1200),
  unidades_ofrecidas integer NOT NULL CHECK (unidades_ofrecidas > 0),
  cupos integer NOT NULL CHECK (cupos > 0),
  cantidad_por_paquete integer NOT NULL CHECK (cantidad_por_paquete > 0),
  precio_paquete numeric(14,2) NOT NULL CHECK (precio_paquete >= 0),
  precio_promocional_unidad numeric(14,4) NOT NULL CHECK (precio_promocional_unidad >= 0),
  unidades_vendidas integer NOT NULL DEFAULT 0 CHECK (unidades_vendidas >= 0),
  creado_por uuid REFERENCES usuarios(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cuenta_id, id),
  FOREIGN KEY (cuenta_id, producto_id) REFERENCES productos(cuenta_id, id)
);
CREATE INDEX IF NOT EXISTS campanas_cuenta_creado_idx ON campanas (cuenta_id, creado_en);

CREATE TABLE IF NOT EXISTS campana_destinatarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  campana_id uuid NOT NULL,
  cliente_id uuid NOT NULL,
  ya_enviado boolean NOT NULL DEFAULT false,
  enviado_en timestamptz,
  UNIQUE (campana_id, cliente_id),
  FOREIGN KEY (cuenta_id, campana_id) REFERENCES campanas(cuenta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (cuenta_id, cliente_id) REFERENCES clientes(cuenta_id, id) ON DELETE CASCADE
);

-- ============================================================
-- Pedidos para recoger
-- ============================================================

CREATE TABLE IF NOT EXISTS pedidos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  codigo text NOT NULL,
  cliente_nombre text NOT NULL,
  cliente_whatsapp text,
  fecha_recogida date NOT NULL,
  hora_recogida text,
  pago_estado text NOT NULL DEFAULT 'al_recoger' CHECK (pago_estado IN ('al_recoger', 'pagado')),
  medio_pago text NOT NULL CHECK (medio_pago IN ('efectivo', 'nequi', 'daviplata', 'transferencia')),
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'listo', 'entregado', 'cancelado')),
  nota text,
  total numeric(14,2) NOT NULL CHECK (total >= 0),
  origen text NOT NULL DEFAULT 'mostrador' CHECK (origen IN ('publico', 'mostrador')),
  venta_id uuid,
  creado_por uuid REFERENCES usuarios(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  entregado_en timestamptz,
  UNIQUE (cuenta_id, id),
  UNIQUE (cuenta_id, codigo),
  FOREIGN KEY (cuenta_id, venta_id) REFERENCES ventas(cuenta_id, id)
);
CREATE INDEX IF NOT EXISTS pedidos_cuenta_estado_idx ON pedidos (cuenta_id, estado, fecha_recogida);

CREATE TABLE IF NOT EXISTS pedido_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  pedido_id uuid NOT NULL,
  producto_id uuid NOT NULL,
  nombre_producto text NOT NULL,
  cantidad numeric(12,3) NOT NULL CHECK (cantidad > 0),
  precio_unitario numeric(14,2) NOT NULL CHECK (precio_unitario >= 0),
  costo_unitario numeric(14,4) NOT NULL CHECK (costo_unitario >= 0),
  FOREIGN KEY (cuenta_id, pedido_id) REFERENCES pedidos(cuenta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (cuenta_id, producto_id) REFERENCES productos(cuenta_id, id)
);
CREATE INDEX IF NOT EXISTS pedido_items_cuenta_pedido_idx ON pedido_items (cuenta_id, pedido_id);

-- ============================================================
-- Clientes fijos B2B
-- ============================================================

CREATE TABLE IF NOT EXISTS pedidos_b2b (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  cliente_nombre text NOT NULL CHECK (char_length(cliente_nombre) BETWEEN 2 AND 100),
  tipo text NOT NULL DEFAULT 'otro' CHECK (tipo IN ('cafe', 'fonda', 'oficina', 'iglesia', 'otro')),
  contacto text,
  whatsapp text,
  nota text,
  dias_semana smallint[] NOT NULL CHECK (array_length(dias_semana, 1) > 0),
  hora_entrega text NOT NULL,
  activo boolean NOT NULL DEFAULT true,
  creado_por uuid REFERENCES usuarios(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cuenta_id, id)
);

CREATE TABLE IF NOT EXISTS pedidos_b2b_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  pedido_b2b_id uuid NOT NULL,
  producto_id uuid NOT NULL,
  cantidad numeric(12,3) NOT NULL CHECK (cantidad > 0),
  precio_unitario numeric(14,2) NOT NULL CHECK (precio_unitario >= 0),
  UNIQUE (cuenta_id, pedido_b2b_id, producto_id),
  FOREIGN KEY (cuenta_id, pedido_b2b_id) REFERENCES pedidos_b2b(cuenta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (cuenta_id, producto_id) REFERENCES productos(cuenta_id, id)
);

CREATE TABLE IF NOT EXISTS entregas_b2b (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  pedido_b2b_id uuid NOT NULL,
  fecha date NOT NULL,
  estado text NOT NULL DEFAULT 'programada' CHECK (estado IN ('programada', 'entregada', 'omitida')),
  pago_estado text NOT NULL DEFAULT 'pendiente' CHECK (pago_estado IN ('pendiente', 'pagada')),
  total numeric(14,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  venta_id uuid,
  entregado_en timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cuenta_id, id),
  UNIQUE (pedido_b2b_id, fecha),
  FOREIGN KEY (cuenta_id, pedido_b2b_id) REFERENCES pedidos_b2b(cuenta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (cuenta_id, venta_id) REFERENCES ventas(cuenta_id, id)
);
CREATE INDEX IF NOT EXISTS entregas_b2b_cuenta_fecha_idx ON entregas_b2b (cuenta_id, fecha);

CREATE TABLE IF NOT EXISTS entrega_b2b_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  entrega_b2b_id uuid NOT NULL,
  producto_id uuid NOT NULL,
  nombre_producto text NOT NULL,
  cantidad numeric(12,3) NOT NULL CHECK (cantidad > 0),
  precio_unitario numeric(14,2) NOT NULL CHECK (precio_unitario >= 0),
  costo_unitario numeric(14,4) NOT NULL CHECK (costo_unitario >= 0),
  FOREIGN KEY (cuenta_id, entrega_b2b_id) REFERENCES entregas_b2b(cuenta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (cuenta_id, producto_id) REFERENCES productos(cuenta_id, id)
);

-- ============================================================
-- Encargos
-- ============================================================

CREATE TABLE IF NOT EXISTS encargos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  cliente_nombre text NOT NULL,
  cliente_whatsapp text,
  descripcion text NOT NULL,
  fecha_entrega date NOT NULL,
  hora_entrega text,
  valor numeric(14,2) NOT NULL CHECK (valor > 0),
  abono numeric(14,2) NOT NULL DEFAULT 0 CHECK (abono >= 0),
  costo_estimado numeric(14,2) NOT NULL DEFAULT 0 CHECK (costo_estimado >= 0),
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'listo', 'entregado', 'cancelado')),
  nota text,
  venta_abono_id uuid,
  venta_saldo_id uuid,
  registrado_por uuid REFERENCES usuarios(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  entregado_en timestamptz,
  UNIQUE (cuenta_id, id),
  CHECK (abono <= valor),
  FOREIGN KEY (cuenta_id, venta_abono_id) REFERENCES ventas(cuenta_id, id),
  FOREIGN KEY (cuenta_id, venta_saldo_id) REFERENCES ventas(cuenta_id, id)
);
CREATE INDEX IF NOT EXISTS encargos_cuenta_fecha_idx ON encargos (cuenta_id, fecha_entrega);

-- ============================================================
-- Meta semanal, cobros y auditoría
-- ============================================================

CREATE TABLE IF NOT EXISTS metas_semanales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  semana_inicio date NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('ventas', 'utilidad')),
  monto numeric(14,2) NOT NULL CHECK (monto > 0),
  actualizado_por uuid REFERENCES usuarios(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cuenta_id, semana_inicio)
);

CREATE TABLE IF NOT EXISTS cobros_mensuales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id text NOT NULL REFERENCES cuentas(id),
  periodo text NOT NULL CHECK (periodo ~ '^[0-9]{4}-[0-9]{2}$'),
  infraestructura_cop numeric(14,2) NOT NULL DEFAULT 0 CHECK (infraestructura_cop >= 0),
  mantenimiento_aplica boolean NOT NULL DEFAULT false,
  mantenimiento_cop numeric(14,2) NOT NULL DEFAULT 0 CHECK (mantenimiento_cop >= 0),
  utilidad_atribuible_cop numeric(14,2) NOT NULL DEFAULT 0,
  porcentaje_variable numeric(6,2) NOT NULL DEFAULT 20,
  tope_variable_cop numeric(14,2) NOT NULL DEFAULT 200000,
  cargo_variable_cop numeric(14,2) NOT NULL DEFAULT 0 CHECK (cargo_variable_cop >= 0),
  total_cop numeric(14,2) NOT NULL DEFAULT 0 CHECK (total_cop >= 0),
  estado_pago text NOT NULL DEFAULT 'debe' CHECK (estado_pago IN ('pagado', 'debe')),
  fecha_pago date,
  notas text,
  actualizado_por uuid REFERENCES usuarios(id),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cuenta_id, periodo),
  UNIQUE (cuenta_id, id)
);

CREATE TABLE IF NOT EXISTS auditoria (
  id bigserial PRIMARY KEY,
  cuenta_id text REFERENCES cuentas(id),
  usuario_id uuid REFERENCES usuarios(id),
  usuario_nombre text NOT NULL,
  usuario_rol text NOT NULL,
  categoria text NOT NULL,
  accion text NOT NULL,
  entidad text,
  entidad_id text,
  descripcion text NOT NULL,
  datos jsonb,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auditoria_cuenta_creado_idx ON auditoria (cuenta_id, creado_en DESC);
