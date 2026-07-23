import {
  LIMITS,
  base64UrlToBytes,
  hashIsValid,
  opaqueIdIsValid,
  sha256Base64Url,
  signatureIsValid
} from "./util.js";

const isNonNegativeInteger = (value) => Number.isSafeInteger(value) && value >= 0;
const isPositiveInteger = (value) => Number.isSafeInteger(value) && value > 0;

export async function validatePublicEnvelope(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, code: "invalid-event" };
  const event = {
    eventId: raw.eventId,
    deviceId: raw.deviceId,
    stamp: raw.stamp,
    deviceSequence: raw.deviceSequence,
    previousDeviceEventId: raw.previousDeviceEventId ?? undefined,
    keyVersion: raw.keyVersion,
    ciphertext: raw.ciphertext,
    contentHash: raw.contentHash,
    signature: raw.signature
  };
  if (!opaqueIdIsValid(event.eventId) || !opaqueIdIsValid(event.deviceId)) return { ok: false, code: "invalid-event" };
  if (!event.stamp || typeof event.stamp !== "object" || event.stamp.deviceId !== event.deviceId) return { ok: false, code: "invalid-event" };
  if (!isNonNegativeInteger(event.stamp.wallTime) || !isNonNegativeInteger(event.stamp.counter)) return { ok: false, code: "invalid-event" };
  if (!isPositiveInteger(event.deviceSequence) || !isPositiveInteger(event.keyVersion)) return { ok: false, code: "invalid-event" };
  if (event.previousDeviceEventId != null && !opaqueIdIsValid(event.previousDeviceEventId)) return { ok: false, code: "invalid-event" };
  if (typeof event.ciphertext !== "string" || !event.ciphertext.length) return { ok: false, code: "invalid-event" };
  let ciphertextBytes;
  try {
    ciphertextBytes = base64UrlToBytes(event.ciphertext);
  } catch {
    return { ok: false, code: "invalid-event" };
  }
  if (ciphertextBytes.byteLength > LIMITS.maxCiphertextBytes) return { ok: false, code: "payload-too-large" };
  if (!hashIsValid(event.contentHash) || !signatureIsValid(event.signature)) return { ok: false, code: "invalid-event" };
  if ((await sha256Base64Url(ciphertextBytes)) !== event.contentHash) return { ok: false, code: "content-hash-mismatch" };
  return { ok: true, event };
}

export function classifyAgainstDeviceHead(event, workspace, existingEvent, existingSequence, head) {
  if (event.keyVersion !== workspace.currentKeyVersion) return "stale-key";
  if (existingEvent) return existingEvent.contentHash === event.contentHash ? "duplicate" : "event-id-collision";
  if (existingSequence) return existingSequence.eventId === event.eventId ? "duplicate" : "device-sequence-fork";
  const expectedSequence = (head?.deviceSequence ?? 0) + 1;
  if (event.deviceSequence !== expectedSequence) return "sequence-gap";
  if ((head?.eventId ?? undefined) !== event.previousDeviceEventId) return "broken-device-chain";
  return "accept";
}
