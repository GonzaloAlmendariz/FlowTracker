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
      payload: { entity: "movement", amountMinor: 12_345, note: "Cena del viernes" }
    }, key, device.signingPrivateKey);

    const publicJson = JSON.stringify(encrypted);
    expect(publicJson).not.toContain("person-a");
    expect(publicJson).not.toContain("entity.create");
    expect(publicJson).not.toContain("amountMinor");
    // Con espacios: «Cena» sola puede salir por azar en la firma, que va en base64.
    expect(publicJson).not.toContain("Cena del viernes");

    const verified = await verifyAndDecryptWorkspaceEvent(encrypted, key, device.signingPublicKey);
    expect(verified).toMatchObject({
      actorPersonId: "person-a",
      type: "entity.create",
      payload: { entity: "movement", amountMinor: 12_345, note: "Cena del viernes" },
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

  /* El ciclo completo que le importa a una persona: pierdo el equipo, tengo el
   * código apuntado, y con él vuelvo a LEER MIS DATOS. Probar que el sobre abre
   * "unos bytes" no basta: si alguien lo generase con una clave distinta de la
   * que cifra los eventos —un error de una línea en `setupDesktop`— la
   * recuperación devolvería una clave que no descifra nada, y el fallo sería
   * silencioso hasta el día en que hiciera falta. */
  it("la clave recuperada con el código descifra los eventos de verdad", async () => {
    const device = await generateDeviceKeyMaterial();
    const raw = generateWorkspaceKeyBytes();
    const workspaceKey = await importWorkspaceKey(raw);
    const recoveryCode = generateRecoveryCode();
    const envelope = await createRecoveryEnvelope(raw, recoveryCode, "workspace_1234567890", 1);

    const encrypted = await encryptWorkspaceEvent({
      ...header(),
      actorPersonId: "person-a",
      type: "entity.create",
      payload: { entity: "movement", amountMinor: 243_900, note: "Mercado de la semana" }
    }, workspaceKey, device.signingPrivateKey);

    // El equipo se perdió: sólo quedan el sobre, el código y lo que hay en el relay.
    const recoveredRaw = await openRecoveryEnvelope(envelope, recoveryCode);
    const recoveredKey = await importWorkspaceKey(recoveredRaw);
    const verified = await verifyAndDecryptWorkspaceEvent(encrypted, recoveredKey, device.signingPublicKey);

    expect(verified.payload).toEqual({ entity: "movement", amountMinor: 243_900, note: "Mercado de la semana" });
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
