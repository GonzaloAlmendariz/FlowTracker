// End-to-end encryption helper for synced payloads (ADR-0002). WebCrypto only;
// AES-GCM with a key derived from the user's passphrase via PBKDF2. The
// passphrase never leaves the device; a sync transport only ever sees ciphertext.

const SALT_BYTES = 16;
const IV_BYTES = 12;
const PBKDF2_ITERATIONS = 210_000; // OWASP 2023 floor for PBKDF2-SHA256
const MAGIC = "FTX1"; // FlowTracker encrypted envelope v1

const enc = new TextEncoder();
const dec = new TextDecoder();

const toB64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
// Return an ArrayBuffer-backed view (WebCrypto's BufferSource rejects the
// generic Uint8Array<ArrayBufferLike> that Uint8Array.from() infers under TS 7).
const fromB64 = (b64: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

async function deriveKey(passphrase: string, salt: BufferSource): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export interface Envelope {
  magic: string;
  salt: string; // base64
  iv: string; // base64
  ct: string; // base64
}

export async function encryptJSON(value: unknown, passphrase: string): Promise<Envelope> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(passphrase, salt);
  const plaintext = enc.encode(JSON.stringify(value));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return { magic: MAGIC, salt: toB64(salt), iv: toB64(iv), ct: toB64(new Uint8Array(ct)) };
}

export async function decryptJSON<T = unknown>(envelope: Envelope, passphrase: string): Promise<T> {
  if (envelope.magic !== MAGIC) throw new Error("Formato de respaldo cifrado no reconocido.");
  const salt = fromB64(envelope.salt);
  const iv = fromB64(envelope.iv);
  const key = await deriveKey(passphrase, salt);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, fromB64(envelope.ct));
  } catch {
    throw new Error("No se pudo descifrar: la frase de acceso es incorrecta o el archivo está dañado.");
  }
  return JSON.parse(dec.decode(plaintext)) as T;
}

export const isEnvelope = (v: unknown): v is Envelope =>
  Boolean(v) &&
  typeof v === "object" &&
  (v as Record<string, unknown>).magic === MAGIC &&
  typeof (v as Record<string, unknown>).ct === "string";
