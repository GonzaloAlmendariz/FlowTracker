-- El buzón de Atajos (docs/atajos-ios.md, ADR-0012).
--
-- Un atajo del iPhone (Apple Pay, al cerrar Yape o Plin) manda un gasto aquí
-- con una clave propia de la cuenta. La app lo recoge al abrirse y la persona
-- decide si lo anota o lo descarta: nada de esta tabla toca un saldo.
--
-- Va con la misma confianza que `account_documents` (ADR-0010): el servidor
-- puede leer lo que llega. Se borra al anotarlo o descartarlo, y la limpieza
-- diaria se lleva lo que nadie miró en 60 días.

-- Una clave por cuenta. Se guarda su hash, nunca la clave: robar la base no
-- deja escribir en el buzón de nadie. Crear otra reemplaza a la anterior.
CREATE TABLE IF NOT EXISTS capture_keys (
  account_id TEXT PRIMARY KEY REFERENCES accounts(account_id) ON DELETE CASCADE,
  key_hash TEXT NOT NULL UNIQUE,
  -- Las categorías que el atajo ofrece para elegir con un toque. La app las
  -- sube (las más usadas); el atajo sólo las lee.
  categories TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  -- Cuántos envíos llegaron en la ventana que empezó en window_start: el tope
  -- de envíos seguidos, por si una automatización se dispara sin parar o la
  -- clave se filtró. Va aquí y no contando capture_items porque la app vacía
  -- el buzón al anotar y la cuenta volvería a cero.
  window_start INTEGER NOT NULL DEFAULT 0,
  window_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS capture_items (
  item_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
  payload TEXT NOT NULL,
  received_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_capture_items_account ON capture_items(account_id, received_at);
