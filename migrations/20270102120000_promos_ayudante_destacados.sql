-- El ayudante puede armar promociones. La cantidad de clientes es opcional (0 = sin tope).
-- Un cliente destacado solo sube al inicio de la lista; no queda seleccionado solo.
ALTER TABLE campanas DROP CONSTRAINT IF EXISTS campanas_cupos_check;
ALTER TABLE campanas ADD CONSTRAINT campanas_cupos_check CHECK (cupos >= 0);
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS destacado boolean NOT NULL DEFAULT false;
