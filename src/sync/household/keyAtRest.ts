/* La clave del espacio de la casa, en reposo (Y12).
 *
 * El anfitrión necesita los bytes de la clave para sellar invitaciones a
 * quien entre después, y antes los guardaba en base64 dentro de la config en
 * IndexedDB: cualquier volcado (devtools, una extensión, un respaldo) la
 * entregaba. Ahora se guardan sellados con una llave AES-GCM NO exportable,
 * que IndexedDB conserva como CryptoKey: se puede usar para abrir, pero no
 * leer. No protege de quien controle el navegador; sí de que la clave viaje
 * en claro en cualquier copia de los datos. */
import { base64UrlToBytes, bytesToBase64Url, randomBytes } from "../../collaboration/encoding";

export interface ClaveEnReposo {
  llave: CryptoKey;
  iv: string;
  ciphertext: string;
}

type ConClave = { rawWorkspaceKey?: string; workspaceKeyAtRest?: ClaveEnReposo };

const AAD = new TextEncoder().encode("flowtracker-household-key-at-rest-v1");

async function sellar(raw: Uint8Array): Promise<ClaveEnReposo> {
  const llave = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const iv = randomBytes(12);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: AAD }, llave, raw as BufferSource);
  return { llave, iv: bytesToBase64Url(iv), ciphertext: bytesToBase64Url(new Uint8Array(ciphertext)) };
}

/** Quita la clave en claro de una config (nueva o guardada antes de esto). */
export async function protegerClaveGuardada<C extends ConClave>(config: C): Promise<Omit<C, "rawWorkspaceKey"> & { workspaceKeyAtRest?: ClaveEnReposo }> {
  const { rawWorkspaceKey, ...resto } = config;
  if (!rawWorkspaceKey) return resto;
  return { ...resto, workspaceKeyAtRest: await sellar(base64UrlToBytes(rawWorkspaceKey)) };
}

/** Los bytes de la clave, sólo en memoria y sólo para sellar una invitación. */
export async function claveParaInvitar(config: ConClave): Promise<Uint8Array | null> {
  if (config.workspaceKeyAtRest) {
    const { llave, iv, ciphertext } = config.workspaceKeyAtRest;
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: base64UrlToBytes(iv), additionalData: AAD }, llave, base64UrlToBytes(ciphertext)));
  }
  return config.rawWorkspaceKey ? base64UrlToBytes(config.rawWorkspaceKey) : null;
}
