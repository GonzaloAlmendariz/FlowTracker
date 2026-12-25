-- Avisos con la app cerrada (ADR-0015). Sólo tablas nuevas: no toca ningún libro
-- guardado y la versión anterior de la app sigue funcionando igual.

-- La llave con que el servidor se presenta ante Apple, Google y los demás. Se
-- crea sola la primera vez; el repositorio es público y no la nombra.
CREATE TABLE IF NOT EXISTS push_keys (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  public_key TEXT NOT NULL,
  private_jwk TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Un aparato que aceptó recibir avisos. Vive lo que viva su sesión: cerrarla,
-- aquí o desde otro aparato, corta los avisos.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
  session_hash TEXT NOT NULL REFERENCES account_sessions(token_hash) ON DELETE CASCADE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  -- La dirección de la app en ese aparato: a dónde lleva tocar el aviso.
  origin TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_account ON push_subscriptions(account_id);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_session ON push_subscriptions(session_hash);

-- Los próximos pagos de cada persona, calculados por la app: nombre y fechas,
-- sin montos. Sólo existe si la cuenta tiene un aparato con avisos.
CREATE TABLE IF NOT EXISTS push_agendas (
  account_id TEXT PRIMARY KEY REFERENCES accounts(account_id) ON DELETE CASCADE,
  items TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Lo ya avisado, para no repetirlo.
CREATE TABLE IF NOT EXISTS push_sent (
  account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, key)
);
