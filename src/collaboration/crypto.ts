import type {
  EncryptedWorkspaceEvent,
  VerifiedWorkspaceEvent,
  WorkspaceEventBase,
  WorkspaceEventType
} from "./model";
import {
  base64UrlToBytes,
  bytesToBase64Url,
  canonicalBytes,
  concatBytes,
  randomBase64Url,
  randomBytes,
  sha256,
  text,
  utf8
} from "./encoding";

const EVENT_PROTOCOL = 1;
const AES_IV_BYTES = 12;
const WORKSPACE_KEY_BYTES = 32;
const PBKDF2_ITERATIONS = 600_000;
const RECOVERY_MAGIC = "FTRK1";
const RECOVERY_CODE = /^FTRK1-[A-Za-z0-9_-]{43}$/;
const EVENT_TYPES = new Set<WorkspaceEventType>([
  "entity.create", "entity.amend", "entity.reverse",
  "capture.submit", "capture.accept", "capture.reject",
  "membership.add", "membership.role", "membership.revoke",
  "key.rotate", "workspace.close"
]);

export interface DeviceKeyMaterial {
  signingPrivateKey: CryptoKey;
  signingPublicKey: CryptoKey;
  signingPublicJwk: JsonWebKey;
  agreementPrivateKey: CryptoKey;
  agreementPublicKey: CryptoKey;
  agreementPublicJwk: JsonWebKey;
}

export interface SealedWorkspaceKeyForDevice {
  version: 1;
  workspaceId: string;
  keyVersion: number;
  recipientDeviceId: string;
  ephemeralPublicJwk: JsonWebKey;
  salt: string;
  iv: string;
  ciphertext: string;
}

export interface RecoveryEnvelope {
  magic: typeof RECOVERY_MAGIC;
  workspaceId: string;
  keyVersion: number;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

const eventAad = (event: WorkspaceEventBase) => ({
  protocol: EVENT_PROTOCOL,
  eventId: event.eventId,
  workspaceId: event.workspaceId,
  deviceId: event.deviceId,
  stamp: event.stamp,
  deviceSequence: event.deviceSequence,
  previousDeviceEventId: event.previousDeviceEventId ?? null,
  keyVersion: event.keyVersion
});

const signableEnvelope = (event: EncryptedWorkspaceEvent) => ({
  ...eventAad(event),
  ciphertext: event.ciphertext,
  contentHash: event.contentHash
});

export async function generateDeviceKeyMaterial(): Promise<DeviceKeyMaterial> {
  const signingGenerated = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]
  ) as CryptoKeyPair;
  const agreementGenerated = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]
  ) as CryptoKeyPair;
  const [signingPublicJwk, signingPrivateJwk, agreementPublicJwk, agreementPrivateJwk] = await Promise.all([
    crypto.subtle.exportKey("jwk", signingGenerated.publicKey),
    crypto.subtle.exportKey("jwk", signingGenerated.privateKey),
    crypto.subtle.exportKey("jwk", agreementGenerated.publicKey),
    crypto.subtle.exportKey("jwk", agreementGenerated.privateKey)
  ]);
  const [signingPublicKey, signingPrivateKey, agreementPublicKey, agreementPrivateKey] = await Promise.all([
    importSigningPublicKey(signingPublicJwk),
    crypto.subtle.importKey("jwk", signingPrivateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]),
    importAgreementPublicKey(agreementPublicJwk),
    crypto.subtle.importKey("jwk", agreementPrivateJwk, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"])
  ]);
  return { signingPrivateKey, signingPublicKey, signingPublicJwk, agreementPrivateKey, agreementPublicKey, agreementPublicJwk };
}

export const importSigningPublicKey = (jwk: JsonWebKey): Promise<CryptoKey> =>
  crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);

export const importAgreementPublicKey = (jwk: JsonWebKey): Promise<CryptoKey> =>
  crypto.subtle.importKey("jwk", jwk, { name: "ECDH", namedCurve: "P-256" }, true, []);

export const generateWorkspaceKeyBytes = (): Uint8Array<ArrayBuffer> => randomBytes(WORKSPACE_KEY_BYTES);

export const importWorkspaceKey = (raw: Uint8Array): Promise<CryptoKey> =>
  crypto.subtle.importKey("raw", raw as BufferSource, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);

export function clearSensitiveBytes(bytes: Uint8Array): void {
  bytes.fill(0);
}

/* El contenido de un evento se comprime antes de cifrar (Y1): cada evento del
   sync personal y de la casa lleva el documento ENTERO, y el relay no acepta
   más de 256 KiB por evento; sin comprimir, un libro de ~840 movimientos ya no
   subía nunca más. El JSON de un libro se comprime ~10×. Al leer, lo que
   empieza con la firma de gzip (1f 8b) se descomprime; lo demás es un evento
   escrito antes de esto, en JSON plano, y se lee como siempre. */
const GZIP_MAGIC = [0x1f, 0x8b];
const puedeComprimir = () => typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined";

async function transformar(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  const salida = new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(salida).arrayBuffer());
}

const comprimir = async (bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> =>
  puedeComprimir() ? transformar(bytes, new CompressionStream("gzip")) : bytes;

const descomprimirSiHaceFalta = async (bytes: Uint8Array): Promise<Uint8Array> =>
  bytes[0] === GZIP_MAGIC[0] && bytes[1] === GZIP_MAGIC[1] ? transformar(bytes, new DecompressionStream("gzip")) : bytes;

export async function encryptWorkspaceEvent<T>(
  event: WorkspaceEventBase & { actorPersonId: string; type: WorkspaceEventType; payload: T },
  workspaceKey: CryptoKey,
  signingPrivateKey: CryptoKey
): Promise<EncryptedWorkspaceEvent> {
  if (!EVENT_TYPES.has(event.type)) throw new Error("Tipo de evento de colaboración desconocido.");
  const iv = randomBytes(AES_IV_BYTES);
  const aad = canonicalBytes(eventAad(event));
  const plaintext = await comprimir(canonicalBytes({ type: event.type, actorPersonId: event.actorPersonId, payload: event.payload }));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad, tagLength: 128 }, workspaceKey, plaintext
  ));
  const packed = concatBytes(iv, encrypted);
  const unsigned: EncryptedWorkspaceEvent = {
    eventId: event.eventId,
    workspaceId: event.workspaceId,
    deviceId: event.deviceId,
    stamp: event.stamp,
    deviceSequence: event.deviceSequence,
    ...(event.previousDeviceEventId ? { previousDeviceEventId: event.previousDeviceEventId } : {}),
    keyVersion: event.keyVersion,
    ciphertext: bytesToBase64Url(packed),
    contentHash: await sha256(packed),
    signature: ""
  };
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, signingPrivateKey, canonicalBytes(signableEnvelope(unsigned))
  );
  return { ...unsigned, signature: bytesToBase64Url(new Uint8Array(signature)) };
}

export async function verifyAndDecryptWorkspaceEvent<T = unknown>(
  encrypted: EncryptedWorkspaceEvent,
  workspaceKey: CryptoKey,
  signingPublicKey: CryptoKey
): Promise<VerifiedWorkspaceEvent<T>> {
  const packed = base64UrlToBytes(encrypted.ciphertext);
  if ((await sha256(packed)) !== encrypted.contentHash) throw new Error("El evento cifrado no coincide con su hash.");
  const signatureOk = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" }, signingPublicKey,
    base64UrlToBytes(encrypted.signature), canonicalBytes(signableEnvelope(encrypted))
  );
  if (!signatureOk) throw new Error("La firma del evento no es válida.");
  if (packed.byteLength <= AES_IV_BYTES) throw new Error("El evento cifrado está incompleto.");
  const iv = packed.slice(0, AES_IV_BYTES);
  const ciphertext = packed.slice(AES_IV_BYTES);
  let decrypted: ArrayBuffer;
  try {
    decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: canonicalBytes(eventAad(encrypted)), tagLength: 128 },
      workspaceKey,
      ciphertext
    );
  } catch {
    throw new Error("No se pudo autenticar o descifrar el evento.");
  }
  const decoded = JSON.parse(text(await descomprimirSiHaceFalta(new Uint8Array(decrypted)) as BufferSource)) as { type?: WorkspaceEventType; actorPersonId?: string; payload?: T };
  if (!decoded.type || !EVENT_TYPES.has(decoded.type) || !decoded.actorPersonId || !("payload" in decoded)) throw new Error("El contenido del evento no es válido.");
  return {
    eventId: encrypted.eventId,
    workspaceId: encrypted.workspaceId,
    actorPersonId: decoded.actorPersonId,
    deviceId: encrypted.deviceId,
    type: decoded.type,
    stamp: encrypted.stamp,
    deviceSequence: encrypted.deviceSequence,
    ...(encrypted.previousDeviceEventId ? { previousDeviceEventId: encrypted.previousDeviceEventId } : {}),
    keyVersion: encrypted.keyVersion,
    payload: decoded.payload as T,
    signatureVerified: true
  };
}

async function deriveAgreementKey(
  privateKey: CryptoKey,
  publicKey: CryptoKey,
  salt: Uint8Array,
  workspaceId: string,
  keyVersion: number
): Promise<CryptoKey> {
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: publicKey }, privateKey, 256);
  const hkdfKey = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: utf8(`flowtracker-workspace-wrap-v1:${workspaceId}:${keyVersion}`) },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function sealWorkspaceKeyForDevice(
  rawWorkspaceKey: Uint8Array,
  workspaceId: string,
  keyVersion: number,
  recipientDeviceId: string,
  recipientAgreementPublicJwk: JsonWebKey
): Promise<SealedWorkspaceKeyForDevice> {
  if (rawWorkspaceKey.byteLength !== WORKSPACE_KEY_BYTES) throw new Error("La clave del espacio debe tener 256 bits.");
  const recipientPublicKey = await importAgreementPublicKey(recipientAgreementPublicJwk);
  const ephemeral = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const ephemeralPublicJwk = await crypto.subtle.exportKey("jwk", ephemeral.publicKey);
  const salt = randomBytes(16);
  const iv = randomBytes(AES_IV_BYTES);
  const wrappingKey = await deriveAgreementKey(ephemeral.privateKey, recipientPublicKey, salt, workspaceId, keyVersion);
  const aad = canonicalBytes({ version: 1, workspaceId, keyVersion, recipientDeviceId, ephemeralPublicJwk });
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad }, wrappingKey, rawWorkspaceKey as BufferSource
  );
  return {
    version: 1,
    workspaceId,
    keyVersion,
    recipientDeviceId,
    ephemeralPublicJwk,
    salt: bytesToBase64Url(salt),
    iv: bytesToBase64Url(iv),
    ciphertext: bytesToBase64Url(new Uint8Array(ciphertext))
  };
}

export async function openWorkspaceKeyForDevice(
  sealed: SealedWorkspaceKeyForDevice,
  recipientDeviceId: string,
  recipientAgreementPrivateKey: CryptoKey
): Promise<Uint8Array<ArrayBuffer>> {
  if (sealed.version !== 1 || sealed.recipientDeviceId !== recipientDeviceId) throw new Error("La clave sellada pertenece a otro dispositivo.");
  const ephemeralPublicKey = await importAgreementPublicKey(sealed.ephemeralPublicJwk);
  const wrappingKey = await deriveAgreementKey(
    recipientAgreementPrivateKey,
    ephemeralPublicKey,
    base64UrlToBytes(sealed.salt),
    sealed.workspaceId,
    sealed.keyVersion
  );
  const aad = canonicalBytes({
    version: sealed.version,
    workspaceId: sealed.workspaceId,
    keyVersion: sealed.keyVersion,
    recipientDeviceId: sealed.recipientDeviceId,
    ephemeralPublicJwk: sealed.ephemeralPublicJwk
  });
  try {
    const raw = new Uint8Array(await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64UrlToBytes(sealed.iv), additionalData: aad },
      wrappingKey,
      base64UrlToBytes(sealed.ciphertext)
    ));
    if (raw.byteLength !== WORKSPACE_KEY_BYTES) throw new Error("longitud");
    return raw;
  } catch {
    throw new Error("No se pudo abrir la clave para este dispositivo.");
  }
}

/** 256-bit printable secret; UI must show it once and encourage an offline copy. */
export const generateRecoveryCode = (): string => `${RECOVERY_MAGIC}-${randomBase64Url(32)}`;

async function recoveryKey(recoveryCode: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  if (!RECOVERY_CODE.test(recoveryCode)) throw new Error("El código de recuperación no tiene el formato seguro esperado.");
  const material = await crypto.subtle.importKey("raw", utf8(recoveryCode), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function createRecoveryEnvelope(
  rawWorkspaceKey: Uint8Array,
  recoveryCode: string,
  workspaceId: string,
  keyVersion: number
): Promise<RecoveryEnvelope> {
  const salt = randomBytes(16);
  const iv = randomBytes(AES_IV_BYTES);
  const metadata = { magic: RECOVERY_MAGIC, workspaceId, keyVersion, kdf: "PBKDF2-SHA256" as const, iterations: PBKDF2_ITERATIONS } as const;
  const key = await recoveryKey(recoveryCode, salt, PBKDF2_ITERATIONS);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: canonicalBytes(metadata) }, key, rawWorkspaceKey as BufferSource
  );
  return { ...metadata, salt: bytesToBase64Url(salt), iv: bytesToBase64Url(iv), ciphertext: bytesToBase64Url(new Uint8Array(ciphertext)) };
}

export async function openRecoveryEnvelope(envelope: RecoveryEnvelope, recoveryCode: string): Promise<Uint8Array<ArrayBuffer>> {
  if (envelope.magic !== RECOVERY_MAGIC || envelope.kdf !== "PBKDF2-SHA256" || envelope.iterations < PBKDF2_ITERATIONS) {
    throw new Error("Formato de recuperación no reconocido o demasiado débil.");
  }
  const metadata = {
    magic: envelope.magic,
    workspaceId: envelope.workspaceId,
    keyVersion: envelope.keyVersion,
    kdf: envelope.kdf,
    iterations: envelope.iterations
  };
  const key = await recoveryKey(recoveryCode, base64UrlToBytes(envelope.salt), envelope.iterations);
  try {
    const raw = new Uint8Array(await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64UrlToBytes(envelope.iv), additionalData: canonicalBytes(metadata) },
      key,
      base64UrlToBytes(envelope.ciphertext)
    ));
    if (raw.byteLength !== WORKSPACE_KEY_BYTES) throw new Error("longitud");
    return raw;
  } catch {
    throw new Error("No se pudo recuperar la clave: código incorrecto o respaldo alterado.");
  }
}

/** Un sobre pequeño cifrado CON la clave del espacio, para lo que acompaña a la
 *  clave y no es la clave.
 *
 *  La invitación a la casa viaja copiada y pegada, y además de la clave —que va
 *  sellada contra el dispositivo de quien entra— tiene que llevar los tokens
 *  del relay, sin los cuales no puede ni leer ni escribir. En claro dentro del
 *  código de invitación, cualquiera que lo interceptara podría descargar el
 *  cifrado del relay y empujarle basura; no descifrar nada, pero tampoco hace
 *  falta que pueda hacer eso.
 *
 *  `sealWorkspaceKeyForDevice` no sirve aquí: exige exactamente 256 bits, y esa
 *  restricción es la que impide confundir un sobre con otro. Éste lleva su
 *  `purpose` dentro del AAD por la misma razón: un sobre de tokens no se puede
 *  hacer pasar por otra cosa.
 */
export interface WorkspaceSealedPayload {
  version: 1;
  purpose: string;
  keyVersion: number;
  iv: string;
  ciphertext: string;
}

export async function sealWithWorkspaceKey(
  workspaceKey: CryptoKey,
  payload: unknown,
  purpose: string,
  workspaceId: string,
  keyVersion: number
): Promise<WorkspaceSealedPayload> {
  const iv = randomBytes(AES_IV_BYTES);
  const aad = canonicalBytes({ version: 1, purpose, workspaceId, keyVersion });
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad as BufferSource },
    workspaceKey,
    canonicalBytes(payload) as BufferSource
  );
  return { version: 1, purpose, keyVersion, iv: bytesToBase64Url(iv), ciphertext: bytesToBase64Url(new Uint8Array(ciphertext)) };
}

export async function openWithWorkspaceKey<T>(
  workspaceKey: CryptoKey,
  sealed: WorkspaceSealedPayload,
  purpose: string,
  workspaceId: string
): Promise<T> {
  if (sealed.version !== 1 || sealed.purpose !== purpose) throw new Error("La respuesta no corresponde a este código.");
  const aad = canonicalBytes({ version: 1, purpose, workspaceId, keyVersion: sealed.keyVersion });
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64UrlToBytes(sealed.iv) as BufferSource, additionalData: aad as BufferSource },
    workspaceKey,
    base64UrlToBytes(sealed.ciphertext) as BufferSource
  );
  return JSON.parse(text(plain)) as T;
}
