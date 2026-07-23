import { describe, expect, it } from "vitest";
import type { WorkspaceEventBase } from "../model";
import {
  createRecoveryEnvelope,
  encryptWorkspaceEvent,
  generateDeviceKeyMaterial,
  generateRecoveryCode,
  generateWorkspaceKeyBytes,
  importWorkspaceKey,
  openRecoveryEnvelope,
  openWorkspaceKeyForDevice,
  sealWorkspaceKeyForDevice,
  verifyAndDecryptWorkspaceEvent
} from "../crypto";
import { base64UrlToBytes, bytesToBase64Url } from "../encoding";

const header = (): WorkspaceEventBase => ({
  eventId: "event_1234567890123456",
  workspaceId: "workspace_1234567890",
  deviceId: "device_123456789012",
  stamp: { wallTime: 1_784_480_000_000, counter: 0, deviceId: "device_123456789012" },
  deviceSequence: 1,
  keyVersion: 1
});

describe("workspace event cryptography", () => {
  it("hides actor, type and financial payload while preserving authenticated round-trip", async () => {
    const device = await generateDeviceKeyMaterial();
    const raw = generateWorkspaceKeyBytes();
    const key = await importWorkspaceKey(raw);
    const encrypted = await encryptWorkspaceEvent({
      ...header(),
      actorPersonId: "person-a",
      type: "entity.create",
      payload: { entity: "movement", amountMinor: 12_345, note: "Cena" }
    }, key, device.signingPrivateKey);

    const publicJson = JSON.stringify(encrypted);
    expect(publicJson).not.toContain("person-a");
    expect(publicJson).not.toContain("entity.create");
    expect(publicJson).not.toContain("amountMinor");
    expect(publicJson).not.toContain("Cena");

    const verified = await verifyAndDecryptWorkspaceEvent(encrypted, key, device.signingPublicKey);
    expect(verified).toMatchObject({
      actorPersonId: "person-a",
      type: "entity.create",
      payload: { entity: "movement", amountMinor: 12_345, note: "Cena" },
      signatureVerified: true
    });
  });

  it("rejects tampered ciphertext and the wrong signing device", async () => {
    const device = await generateDeviceKeyMaterial();
    const attacker = await generateDeviceKeyMaterial();
    const key = await importWorkspaceKey(generateWorkspaceKeyBytes());
    const encrypted = await encryptWorkspaceEvent({
      ...header(), actorPersonId: "person-a", type: "capture.submit", payload: { draftId: "draft-1" }
    }, key, device.signingPrivateKey);

    const tamperedBytes = base64UrlToBytes(encrypted.ciphertext);
    tamperedBytes[0] ^= 1;
    const tampered = { ...encrypted, ciphertext: bytesToBase64Url(tamperedBytes) };
    await expect(verifyAndDecryptWorkspaceEvent(tampered, key, device.signingPublicKey)).rejects.toThrow(/hash/);
    await expect(verifyAndDecryptWorkspaceEvent(encrypted, key, attacker.signingPublicKey)).rejects.toThrow(/firma/);
  });
});

describe("workspace key distribution and recovery", () => {
  it("seals a workspace key to one recipient device using ephemeral ECDH", async () => {
    const recipient = await generateDeviceKeyMaterial();
    const raw = generateWorkspaceKeyBytes();
    const sealed = await sealWorkspaceKeyForDevice(raw, "workspace_1234567890", 1, "device_123456789012", recipient.agreementPublicJwk);
    const opened = await openWorkspaceKeyForDevice(sealed, "device_123456789012", recipient.agreementPrivateKey);
    expect([...opened]).toEqual([...raw]);
    await expect(openWorkspaceKeyForDevice(sealed, "another_device_12345", recipient.agreementPrivateKey)).rejects.toThrow(/otro dispositivo/);
  });

  it("creates a 256-bit recovery-code envelope and rejects weak or wrong codes", async () => {
    const raw = generateWorkspaceKeyBytes();
    const recoveryCode = generateRecoveryCode();
    const wrongCode = generateRecoveryCode();
    const envelope = await createRecoveryEnvelope(raw, recoveryCode, "workspace_1234567890", 1);
    expect(envelope.iterations).toBe(600_000);
    expect(JSON.stringify(envelope)).not.toContain([...raw].join(","));
    expect(recoveryCode).toMatch(/^FTRK1-[A-Za-z0-9_-]{43}$/);
    expect([...(await openRecoveryEnvelope(envelope, recoveryCode))]).toEqual([...raw]);
    await expect(openRecoveryEnvelope(envelope, wrongCode)).rejects.toThrow(/código incorrecto/);
    await expect(createRecoveryEnvelope(raw, "frase memorizable", "workspace_1234567890", 1)).rejects.toThrow(/formato seguro/);
  });
});
