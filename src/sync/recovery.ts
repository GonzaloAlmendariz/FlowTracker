/* La bóveda de recuperación (Y6, docs/sync/02-recuperacion.md pasos 3 y 4).
 *
 * Es todo lo que un aparato NUEVO necesita para volver a ser el escritorio:
 * la clave del espacio, las capabilities del relay y la identidad firmante.
 * Dos capas, un solo PBKDF2:
 *   1. el sobre de siempre (`createRecoveryEnvelope`): la clave del espacio
 *      cerrada con el código;
 *   2. el paquete de restauración cifrado con ESA clave (AES-GCM), con el
 *      espacio como dato asociado para que no se pueda recombinar.
 * El relay la guarda bajo `recoveryLookupId(código)`: un hash, así que el
 * relay nunca ve el código y sin el código nadie encuentra la bóveda. */
import type { RelayCapabilities } from "../collaboration/capabilities";
import { createRecoveryEnvelope, importWorkspaceKey, openRecoveryEnvelope, type RecoveryEnvelope } from "../collaboration/crypto";
import { base64UrlToBytes, bytesToBase64Url, canonicalBytes, randomBytes, utf8 } from "../collaboration/encoding";
import type { CollaborationDirectory } from "../collaboration/model";

const VAULT_MAGIC = "FTRKV1";

export interface RecoveryBundle {
  protocol: 1;
  relayUrl: string;
  logicalProfileId: string;
  profileName: string;
  personId: string;
  /** El aparato que se restaura: el escritorio, con su misma identidad. */
  deviceId: string;
  capabilities: RelayCapabilities;
  signingPrivateJwk: JsonWebKey;
  signingPublicJwks: Record<string, JsonWebKey>;
  directory: CollaborationDirectory;
  deviceRoles: Record<string, string>;
}

interface Vault {
  magic: typeof VAULT_MAGIC;
  envelope: RecoveryEnvelope;
  iv: string;
  ciphertext: string;
}

/** Al pegarlo suelen venir espacios o un salto de línea. */
const limpio = (code: string) => code.trim();
const aad = (workspaceId: string) => canonicalBytes({ magic: VAULT_MAGIC, workspaceId });

export async function recoveryLookupId(code: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", utf8(`flowtracker-recovery-lookup-v1:${limpio(code)}`));
  return bytesToBase64Url(new Uint8Array(digest));
}

export async function sealRecoveryVault(code: string, rawWorkspaceKey: Uint8Array, bundle: RecoveryBundle): Promise<string> {
  const workspaceId = bundle.capabilities.workspaceId;
  const envelope = await createRecoveryEnvelope(rawWorkspaceKey, limpio(code), workspaceId, bundle.capabilities.currentKeyVersion ?? 1);
  const key = await importWorkspaceKey(rawWorkspaceKey);
  const iv = randomBytes(12);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(workspaceId) }, key, utf8(JSON.stringify(bundle)));
  const vault: Vault = { magic: VAULT_MAGIC, envelope, iv: bytesToBase64Url(iv), ciphertext: bytesToBase64Url(new Uint8Array(ciphertext)) };
  return JSON.stringify(vault);
}

export async function openRecoveryVault(text: string, code: string): Promise<{ rawWorkspaceKey: Uint8Array<ArrayBuffer>; bundle: RecoveryBundle }> {
  let vault: Vault;
  try { vault = JSON.parse(text) as Vault; } catch { throw new Error("El respaldo guardado no se entiende."); }
  if (vault?.magic !== VAULT_MAGIC || !vault.envelope) throw new Error("El respaldo guardado no se entiende.");
  const rawWorkspaceKey = await openRecoveryEnvelope(vault.envelope, limpio(code));
  try {
    const key = await importWorkspaceKey(rawWorkspaceKey);
    const plano = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64UrlToBytes(vault.iv), additionalData: aad(vault.envelope.workspaceId) },
      key,
      base64UrlToBytes(vault.ciphertext)
    );
    const bundle = JSON.parse(new TextDecoder().decode(plano)) as RecoveryBundle;
    if (bundle.protocol !== 1 || bundle.capabilities?.workspaceId !== vault.envelope.workspaceId) throw new Error("forma");
    return { rawWorkspaceKey, bundle };
  } catch {
    throw new Error("El respaldo se abrió con el código pero está dañado.");
  }
}
