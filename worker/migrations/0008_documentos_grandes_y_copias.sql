-- Perfiles más grandes y copias de días anteriores (ADR-0010, enmienda 4).
--
-- Una fila de D1 admite hasta 2 MB. Lo que cabe sigue entero en
-- `account_documents.payload`, como siempre: nada de lo guardado se toca ni se
-- vuelve a escribir. Lo que no cabe va en trozos, atados por `carga`, el
-- identificador de esa subida; la fila del documento dice cuál es la vigente.
ALTER TABLE account_documents ADD COLUMN carga TEXT;

CREATE TABLE IF NOT EXISTS account_document_parts (
  carga TEXT NOT NULL,
  part INTEGER NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (carga, part)
);
CREATE INDEX IF NOT EXISTS idx_document_parts_owner ON account_document_parts(account_id, profile_id);

-- Cómo estaba cada perfil antes del primer cambio de cada día. Quien borra por
-- error los gastos de la casa se los borra a los dos; de aquí se vuelve.
CREATE TABLE IF NOT EXISTS account_document_copies (
  account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL,
  -- El día (en Lima) en que se hizo la copia, AAAA-MM-DD.
  dia TEXT NOT NULL,
  payload TEXT NOT NULL,
  carga TEXT,
  document_updated_at INTEGER NOT NULL,
  revision INTEGER NOT NULL,
  -- Cuándo se había guardado lo que contiene.
  stored_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, profile_id, dia)
);
