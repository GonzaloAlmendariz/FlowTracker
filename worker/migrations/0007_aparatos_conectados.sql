-- Los aparatos con la sesión abierta, para la lista de Ajustes › Cuenta.
--
-- `device` dice sólo el tipo de aparato y el navegador («iPhone, Safari»): lo
-- justo para reconocer el teléfono perdido. No se guarda la dirección IP ni el
-- lugar. Las sesiones que ya había quedan sin nombre hasta que se usen.
--
-- La 0006 es la del buzón de los atajos, que va en su propio PR: las dos son
-- independientes y se pueden aplicar en cualquier orden.
ALTER TABLE account_sessions ADD COLUMN device TEXT;
ALTER TABLE account_sessions ADD COLUMN last_seen_at INTEGER;
