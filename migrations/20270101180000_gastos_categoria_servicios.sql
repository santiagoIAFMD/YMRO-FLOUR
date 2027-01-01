-- La categoría "gas" pasa a "servicios" para agrupar energía, gas, agua y similares.
ALTER TABLE gastos DROP CONSTRAINT IF EXISTS gastos_categoria_check;
UPDATE gastos SET categoria = 'servicios' WHERE categoria = 'gas';
ALTER TABLE gastos ADD CONSTRAINT gastos_categoria_check
  CHECK (categoria IN ('insumos', 'servicios', 'arriendo', 'sueldos', 'otros'));
