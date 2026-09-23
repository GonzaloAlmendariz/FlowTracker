-- Verificar el correo al crear la cuenta, e invitar a la casa por correo.
--
-- Gonzalo, antes del deploy: «cuando yo creé mi cuenta nunca tuve un código
-- de validación […] cuando trato de enviar una invitación […] no sé si se le
-- envió un correo». Las dos cosas eran ciertas: el alta entraba sin comprobar
-- nada y la invitación era un enlace que había que copiar a mano.

-- Una cuenta sin verificar existe pero no entra. Las cuentas que ya había se
-- dan por verificadas: entraron con la regla de entonces y no se les cierra
-- la puerta por un cambio que no pidieron.
ALTER TABLE accounts ADD COLUMN email_verified_at INTEGER;
UPDATE accounts SET email_verified_at = created_at WHERE email_verified_at IS NULL;

-- El código de seis cifras. Uno vigente por cuenta; se guarda su hash.
CREATE TABLE IF NOT EXISTS account_verifications (
  account_id TEXT PRIMARY KEY REFERENCES accounts(account_id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

-- A quién se invita: su correo (sólo esa cuenta puede aceptarla), su nombre,
-- quién invita, y qué integrante de la casa es, si la casa ya lo nombraba.
ALTER TABLE account_invitations ADD COLUMN invitee_email TEXT;
ALTER TABLE account_invitations ADD COLUMN invitee_name TEXT;
ALTER TABLE account_invitations ADD COLUMN inviter_name TEXT;
ALTER TABLE account_invitations ADD COLUMN member_profile_id TEXT;

-- Quién es cada invitado DENTRO de la casa. El libro compartido nombra a la
-- gente con identificadores de perfil; `house_profile_id` es el que el libro
-- usa para esta persona, y `local_profile_id` el de su propio perfil personal.
ALTER TABLE account_profile_shares ADD COLUMN house_profile_id TEXT;
ALTER TABLE account_profile_shares ADD COLUMN local_profile_id TEXT;
ALTER TABLE account_profile_shares ADD COLUMN member_name TEXT;
