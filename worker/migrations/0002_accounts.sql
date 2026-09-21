-- Cuentas con correo y contraseña (ADR-0010).
--
-- Cambia la premisa del relay: hasta aquí guardaba sobres que no sabía abrir;
-- desde aquí custodia documentos legibles. La decisión y su precio están en
-- `docs/adr/0010-cuentas-con-correo-y-datos-en-servidor.md`.
--
-- La contraseña NO se guarda. Se guarda un verificador derivado con PBKDF2, su
-- sal y el número de iteraciones, para poder subir el coste más adelante sin
-- invalidar lo ya guardado.

CREATE TABLE IF NOT EXISTS accounts (
  account_id TEXT PRIMARY KEY,
  -- Normalizado (minúsculas, sin espacios) para que la identidad sea una sola.
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_iterations INTEGER NOT NULL CHECK (password_iterations >= 100000),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Un documento por perfil y por cuenta. El servidor lo guarda tal cual: es lo
-- que ADR-0010 acepta a cambio de poder reponer una contraseña olvidada.
CREATE TABLE IF NOT EXISTS account_documents (
  account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  -- `updated_at` del propio documento, para resolver quién llegó después sin
  -- confiar en el reloj del servidor.
  document_updated_at INTEGER NOT NULL,
  -- Cambia en cada escritura aceptada: es lo que permite detectar que alguien
  -- más escribió entre que leíste y guardaste.
  revision INTEGER NOT NULL DEFAULT 1,
  stored_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, profile_id)
);

-- El registro de perfiles de la cuenta: nombres, tipo, enlaces y foto. Va
-- aparte del documento porque se lee al entrar, antes de bajar nada más.
CREATE TABLE IF NOT EXISTS account_registry (
  account_id TEXT PRIMARY KEY REFERENCES accounts(account_id) ON DELETE CASCADE,
  payload TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS account_sessions (
  -- Se guarda el hash del token, nunca el token: robar la base no da sesiones.
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_sessions_account ON account_sessions(account_id);
CREATE INDEX IF NOT EXISTS idx_account_sessions_expiry ON account_sessions(expires_at);

-- Reposición de contraseña: un solo uso y caducidad corta.
CREATE TABLE IF NOT EXISTS account_resets (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_account_resets_account ON account_resets(account_id);

-- Intentos fallidos, para frenar la fuerza bruta. Se cuenta por correo y no
-- por IP: una IP compartida castigaría a inocentes, y el objetivo es proteger
-- una cuenta concreta.
CREATE TABLE IF NOT EXISTS account_attempts (
  email TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  blocked_until INTEGER
);
