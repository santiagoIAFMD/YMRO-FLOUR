-- Fase 1 de pedidos remotos por enlace público (/p/{cuenta_id}).
-- 1) La panadería configura el WhatsApp donde quiere recibir pedidos y activa o pausa el enlace.
-- 2) Un pedido hecho desde el enlace público entra como 'por_confirmar' hasta que la panadería
--    lo confirma (pasa a 'pendiente') o lo rechaza ('cancelado').

ALTER TABLE configuracion_cuenta ADD COLUMN IF NOT EXISTS whatsapp_pedidos text;
ALTER TABLE configuracion_cuenta
  ADD COLUMN IF NOT EXISTS pedidos_remotos_activo boolean NOT NULL DEFAULT false;

ALTER TABLE pedidos DROP CONSTRAINT IF EXISTS pedidos_estado_check;
ALTER TABLE pedidos
  ADD CONSTRAINT pedidos_estado_check
  CHECK (estado IN ('por_confirmar', 'pendiente', 'listo', 'entregado', 'cancelado'));
