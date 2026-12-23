/* Plan 2027, fase 4: abrir la app con Face ID (o Touch ID, o el PIN del
 * aparato) mediante una llave de acceso (WebAuthn), que Safari ofrece también
 * a las webs añadidas a la pantalla de inicio.
 *
 * Es un CERROJO de la pantalla, no un cifrado: los datos siguen en el
 * almacenamiento del navegador como hasta hoy, y así lo dice Ajustes. La llave
 * vive en el aparato; aquí sólo se guarda su identificador para pedirla. */

const KEY = "flowtracker.passkeyLock";
const UNLOCKED_AT = "flowtracker.unlockedAt";
/** Volver tras más de esto en segundo plano pide la llave otra vez. */
export const RELOCK_AFTER_MS = 5 * 60_000;

const toB64 = (buffer: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64 = (text: string) => {
  const normal = text.replace(/-/g, "+").replace(/_/g, "/");
  const bytes = atob(normal + "===".slice((normal.length + 3) % 4));
  return Uint8Array.from(bytes, (char) => char.charCodeAt(0));
};
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));

export function lockCredentialId(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}
export const lockEnabled = () => Boolean(lockCredentialId());

export async function lockSupported(): Promise<boolean> {
  if (typeof window === "undefined" || !window.PublicKeyCredential || !navigator.credentials) return false;
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}

/** Crea la llave y enciende el cerrojo. Lanza si la persona cancela. */
export async function enableLock(): Promise<void> {
  const credential = await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: "FlowTracker" },
      user: { id: random(16), name: "FlowTracker", displayName: "FlowTracker en este aparato" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
      timeout: 60_000
    }
  }) as PublicKeyCredential | null;
  if (!credential) throw new Error("No se pudo activar Face ID.");
  localStorage.setItem(KEY, toB64(credential.rawId));
  markUnlocked();
}

export function disableLock() {
  try { localStorage.removeItem(KEY); sessionStorage.removeItem(UNLOCKED_AT); } catch { /* nada que borrar */ }
}

/** Pide la llave. Devuelve true si la persona se verificó. */
export async function unlock(): Promise<boolean> {
  const id = lockCredentialId();
  if (!id) return true;
  try {
    const assertion = await navigator.credentials.get({
      publicKey: { challenge: random(32), allowCredentials: [{ type: "public-key", id: fromB64(id) }], userVerification: "required", timeout: 60_000 }
    });
    if (!assertion) return false;
    markUnlocked();
    return true;
  } catch {
    return false;
  }
}

export function markUnlocked(at = Date.now()) { try { sessionStorage.setItem(UNLOCKED_AT, String(at)); } catch { /* sin sesión */ } }
export function needsUnlock(now = Date.now()): boolean {
  if (!lockEnabled()) return false;
  try {
    const at = Number(sessionStorage.getItem(UNLOCKED_AT));
    return !(at > 0 && now - at < RELOCK_AFTER_MS);
  } catch { return true; }
}
