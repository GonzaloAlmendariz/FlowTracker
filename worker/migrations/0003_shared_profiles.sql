-- Compartir un perfil entre dos cuentas (amplía ADR-0010).
--
-- Lo que faltaba para que Rocco exista en la app: Gonzalo tiene su cuenta y su
-- perfil «Hogar», pero no había forma de que otra persona entrara en él. El
-- sync entre aparatos de ADR-0005/0006 lo resuelve con dos códigos pasados en
-- mano, y eso es para los aparatos de UNA persona; lo que él pidió es otra
-- cosa: «le envío un link de invitación a Rocco y él desde su navegador lo
-- abre y además de su perfil personal tiene el compartido también».
--
-- El documento NO se duplica. Sigue viviendo en la fila del DUEÑO
-- (`account_documents`, con su `revision`), y compartir es dar permiso de
-- lectura y escritura sobre esa fila. Duplicarlo habría creado dos verdades
-- que después hay que reconciliar, cuando el problema ya está resuelto: dos
-- aparatos escribiendo el mismo documento es exactamente lo que `mergeDocuments`
-- hace desde ADR-0003.

CREATE TABLE IF NOT EXISTS account_profile_shares (
  owner_account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL,
  member_account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (owner_account_id, profile_id, member_account_id)
);
CREATE INDEX IF NOT EXISTS idx_shares_member ON account_profile_shares(member_account_id);

CREATE TABLE IF NOT EXISTS account_invitations (
  -- Se guarda el hash, nunca el código: robar la base no da invitaciones.
  token_hash TEXT PRIMARY KEY,
  owner_account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL,
  -- El nombre del espacio en el momento de invitar, para poder decir a QUÉ te
  -- invitan antes de aceptar. Congelado a propósito: si el dueño lo renombra
  -- después, la invitación ya dijo lo que dijo.
  label TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_invitations_owner ON account_invitations(owner_account_id);
