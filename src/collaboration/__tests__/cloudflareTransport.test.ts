import { describe, expect, it, vi } from "vitest";
import { generateRelayCapabilities, rotateRelayCapabilities } from "../capabilities";
import { CloudflareD1Transport, RelayHttpError } from "../cloudflareTransport";
import type { EncryptedWorkspaceEvent } from "../model";

const capabilities = () => generateRelayCapabilities("workspace_1234567890", 1, 1);
const encryptedEvent = (workspaceId: string): EncryptedWorkspaceEvent => ({
  eventId: "event_1234567890123456",
  workspaceId,
  deviceId: "device_123456789012",
  stamp: { wallTime: 1_784_480_000_000, counter: 0, deviceId: "device_123456789012" },
  deviceSequence: 1,
  keyVersion: 1,
  ciphertext: "c".repeat(64),
  contentHash: "h".repeat(43),
  signature: "s".repeat(86)
});

describe("Cloudflare D1 transport", () => {
  it("pushes only the public encrypted envelope with the write capability", async () => {
    const creds = capabilities();
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ accepted: ["event_1234567890123456"], duplicates: [], rejected: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    }));
    const transport = new CloudflareD1Transport("https://relay.example/", creds, fetchMock as typeof fetch);
    await transport.push([encryptedEvent(creds.workspaceId)]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(`https://relay.example/api/sync/v1/workspaces/${creds.workspaceId}/events`);
    expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${creds.writeToken}`);
    const body = JSON.parse(String(init?.body));
    expect(body.events[0].workspaceId).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("actorPersonId");
    expect(JSON.stringify(body)).not.toContain("amountMinor");
  });

  it("reconstructs the workspace boundary on pull", async () => {
    const creds = capabilities();
    const stored = { ...encryptedEvent(creds.workspaceId), relaySequence: 4, receivedAt: 1_784_480_000_100 };
    const { workspaceId: _workspaceId, ...publicStored } = stored;
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ events: [publicStored], nextCursor: 4, hasMore: false }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    }));
    const result = await new CloudflareD1Transport("https://relay.example", creds, fetchMock as typeof fetch).pull(0);
    expect(result.events[0]).toMatchObject({ workspaceId: creds.workspaceId, relaySequence: 4 });
  });

  it("acknowledges with the read capability so viewers can advance safely", async () => {
    const creds = capabilities();
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 204 }));
    const transport = new CloudflareD1Transport("https://relay.example", creds, fetchMock as typeof fetch);
    await transport.acknowledge("device_123456789012", 4);
    const [, init] = fetchMock.mock.calls[0];
    expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${creds.readToken}`);
  });

  it("switches to the new capabilities only after a successful rotation", async () => {
    const current = capabilities();
    const next = rotateRelayCapabilities(current, 2);
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ events: [], nextCursor: 0, hasMore: false }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    }));
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ capabilityEpoch: 2, currentKeyVersion: 2 }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    }));
    const transport = new CloudflareD1Transport("https://relay.example", current, fetchMock as typeof fetch);
    await transport.rotate(next);
    await transport.pull(0);
    const [, pullInit] = fetchMock.mock.calls[1];
    expect((pullInit?.headers as Record<string, string>).Authorization).toBe(`Bearer ${next.readToken}`);
  });

  it("returns stable relay errors without exposing response bodies", async () => {
    const creds = capabilities();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: { code: "invalid-capability", message: "El permiso de sincronización no es válido." } }), {
      status: 401,
      headers: { "Content-Type": "application/json" }
    }));
    const transport = new CloudflareD1Transport("https://relay.example", creds, fetchMock as typeof fetch);
    await expect(transport.pull(0)).rejects.toEqual(expect.objectContaining<Partial<RelayHttpError>>({
      status: 401,
      code: "invalid-capability",
      message: "El permiso de sincronización no es válido."
    }));
  });
});

/* Y6 · El sobre de recuperación también en el relay. */
describe("bóveda de recuperación en el relay", () => {
  it("se deposita con la capability de administración", async () => {
    const creds = capabilities();
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 204 }));
    await new CloudflareD1Transport("https://relay.example", creds, fetchMock as typeof fetch).depositRecoveryVault("L".repeat(43), "sobre");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(`https://relay.example/api/sync/v1/workspaces/${creds.workspaceId}/recovery`);
    expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${creds.adminToken}`);
    expect(JSON.parse(String(init?.body))).toEqual({ lookupId: "L".repeat(43), vault: "sobre" });
  });

  it("se pide sin capability; si no existe, devuelve null", async () => {
    const { fetchRecoveryVault } = await import("../cloudflareTransport");
    const hay = vi.fn(async () => new Response(JSON.stringify({ workspaceId: "w", vault: "sobre" }), { status: 200, headers: { "Content-Type": "application/json" } }));
    expect(await fetchRecoveryVault("https://relay.example/", "L".repeat(43), hay as unknown as typeof fetch)).toEqual({ workspaceId: "w", vault: "sobre" });
    expect(String((hay.mock.calls[0] as unknown[])[0])).toBe(`https://relay.example/api/sync/v1/recovery/${"L".repeat(43)}`);
    const no = vi.fn(async () => new Response(JSON.stringify({ error: { code: "vault-not-found", message: "x" } }), { status: 404 }));
    expect(await fetchRecoveryVault("https://relay.example", "L".repeat(43), no as unknown as typeof fetch)).toBeNull();
  });
});
