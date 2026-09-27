/* Y1 · Cada evento lleva el documento ENTERO y el relay acepta hasta 256 KiB
 * por evento: con unos 840 movimientos la sincronización moría para siempre
 * (409 payload-too-large y después sequence-gap). El contenido se comprime
 * antes de cifrar; lo que ya estaba escrito sin comprimir se sigue leyendo. */
import { describe, expect, it, vi } from "vitest";
import { encryptWorkspaceEvent, generateDeviceKeyMaterial, generateWorkspaceKeyBytes, importWorkspaceKey, verifyAndDecryptWorkspaceEvent } from "../crypto";
import { base64UrlToBytes } from "../encoding";
// El tope del relay por evento (worker/relay/util.js LIMITS.maxCiphertextBytes).
const TOPE_DEL_RELAY = 256 * 1024;

const header = (eventId = "e-grande") => ({
  eventId, workspaceId: "ws-personal-0000001", deviceId: "dev-laptop-0000001",
  stamp: { wallTime: 1_700_000_000_000, counter: 0, deviceId: "dev-laptop-0000001" }, deviceSequence: 1, keyVersion: 1
});
const libro = (n: number) => ({
  profileId: "p1",
  movements: Array.from({ length: n }, (_, i) => ({
    id: `mov-${i}-xk3j9q`, kind: "expense", amountMinor: 1_000 + i, date: `2026-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`,
    paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", note: `Mercado ${i % 40}`, createdAt: 1_700_000_000_000 + i, updatedAt: 1_700_000_000_000 + i
  }))
});

describe("tamaño de un evento", () => {
  it("un libro de 3 000 movimientos cabe en un evento del relay y se lee igual", async () => {
    const device = await generateDeviceKeyMaterial();
    const key = await importWorkspaceKey(generateWorkspaceKeyBytes());
    const payload = { protocol: 1, profileId: "p1", document: libro(3_000) };
    const event = await encryptWorkspaceEvent({ ...header(), actorPersonId: "person-1", type: "entity.amend", payload }, key, device.signingPrivateKey);

    expect(base64UrlToBytes(event.ciphertext).byteLength).toBeLessThanOrEqual(TOPE_DEL_RELAY);
    const leido = await verifyAndDecryptWorkspaceEvent<typeof payload>(event, key, device.signingPublicKey);
    expect(leido.payload.document.movements).toHaveLength(3_000);
  });

  it("un evento escrito sin comprimir (versión anterior) se sigue leyendo", async () => {
    const device = await generateDeviceKeyMaterial();
    const key = await importWorkspaceKey(generateWorkspaceKeyBytes());
    vi.stubGlobal("CompressionStream", undefined);
    const viejo = await encryptWorkspaceEvent({ ...header("e-viejo"), actorPersonId: "person-1", type: "entity.amend", payload: { nota: "de antes" } }, key, device.signingPrivateKey);
    vi.unstubAllGlobals();

    const leido = await verifyAndDecryptWorkspaceEvent<{ nota: string }>(viejo, key, device.signingPublicKey);
    expect(leido.payload.nota).toBe("de antes");
  });
});
