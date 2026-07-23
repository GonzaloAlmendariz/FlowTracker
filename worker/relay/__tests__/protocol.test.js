import { describe, expect, it } from "vitest";
import { MemoryRelayStore } from "../memory-store.js";
import { handleSyncRequest } from "../protocol.js";
import { bytesToBase64Url, capabilityHash, sha256Base64Url } from "../util.js";

const origin = "https://flowtracker.example";
const env = { SYNC_PROVISIONING_SECRET: "provision-secret-which-is-not-a-capability", SYNC_ALLOWED_ORIGINS: origin };
const workspaceId = "workspace_1234567890";
const deviceId = "device_123456789012";
const readToken = "read_" + "r".repeat(43);
const writeToken = "write_" + "w".repeat(43);
const adminToken = "admin_" + "a".repeat(43);

const request = (path, init = {}) => new Request(`https://flowtracker.example/api/sync/v1${path}`, {
  ...init,
  headers: { Origin: origin, ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers }
});

async function provision(store) {
  const response = await handleSyncRequest(request("/workspaces", {
    method: "POST",
    headers: { "X-FlowTracker-Provisioning": env.SYNC_PROVISIONING_SECRET },
    body: JSON.stringify({
      workspaceId,
      readTokenHash: await capabilityHash(readToken),
      writeTokenHash: await capabilityHash(writeToken),
      adminTokenHash: await capabilityHash(adminToken),
      currentKeyVersion: 1
    })
  }), env, store);
  expect(response.status).toBe(201);
}

async function envelope(sequence = 1, patch = {}) {
  const ciphertextBytes = new TextEncoder().encode(`opaque-ciphertext-${sequence}`);
  return {
    eventId: `event_${String(sequence).padStart(16, "0")}`,
    deviceId,
    stamp: { wallTime: 1_784_480_000_000 + sequence, counter: 0, deviceId },
    deviceSequence: sequence,
    ...(sequence > 1 ? { previousDeviceEventId: `event_${String(sequence - 1).padStart(16, "0")}` } : {}),
    keyVersion: 1,
    ciphertext: bytesToBase64Url(ciphertextBytes),
    contentHash: await sha256Base64Url(ciphertextBytes),
    signature: "s".repeat(86),
    ...patch
  };
}

describe("sync relay protocol", () => {
  it("requires a separate provisioning secret and stores only capability hashes", async () => {
    const store = new MemoryRelayStore();
    const denied = await handleSyncRequest(request("/workspaces", {
      method: "POST",
      headers: { "X-FlowTracker-Provisioning": "wrong" },
      body: "{}"
    }), env, store);
    expect(denied.status).toBe(401);

    await provision(store);
    const stored = await store.workspace(workspaceId);
    expect(stored.readTokenHash).toBe(await capabilityHash(readToken));
    expect(JSON.stringify(stored)).not.toContain(readToken);
  });

  it("pushes, pulls and retries an opaque event idempotently", async () => {
    const store = new MemoryRelayStore();
    await provision(store);
    const event = await envelope();
    const push = () => handleSyncRequest(request(`/workspaces/${workspaceId}/events`, {
      method: "POST",
      headers: { Authorization: `Bearer ${writeToken}` },
      body: JSON.stringify({ events: [event] })
    }), env, store);

    const first = await push();
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ accepted: [event.eventId], duplicates: [], rejected: [] });
    const retry = await push();
    expect(await retry.json()).toMatchObject({ accepted: [], duplicates: [event.eventId], rejected: [] });

    const pull = await handleSyncRequest(request(`/workspaces/${workspaceId}/events?after=0&limit=10`, {
      headers: { Authorization: `Bearer ${readToken}` }
    }), env, store);
    const result = await pull.json();
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({ eventId: event.eventId, ciphertext: event.ciphertext, relaySequence: 1 });
    expect(JSON.stringify(result)).not.toContain("amountMinor");
  });

  it("quarantines a device-sequence fork and a broken content hash", async () => {
    const store = new MemoryRelayStore();
    await provision(store);
    const first = await envelope();
    await handleSyncRequest(request(`/workspaces/${workspaceId}/events`, {
      method: "POST",
      headers: { Authorization: `Bearer ${writeToken}` },
      body: JSON.stringify({ events: [first] })
    }), env, store);

    const fork = await envelope(1, { eventId: "event_fork_123456789", ciphertext: bytesToBase64Url(new TextEncoder().encode("different")) });
    fork.contentHash = await sha256Base64Url(new TextEncoder().encode("different"));
    const brokenHash = await envelope(2, { contentHash: "x".repeat(43) });
    const response = await handleSyncRequest(request(`/workspaces/${workspaceId}/events`, {
      method: "POST",
      headers: { Authorization: `Bearer ${writeToken}` },
      body: JSON.stringify({ events: [fork, brokenHash] })
    }), env, store);
    expect(response.status).toBe(409);
    expect((await response.json()).rejected).toEqual(expect.arrayContaining([
      { eventId: fork.eventId, code: "device-sequence-fork" },
      { eventId: brokenHash.eventId, code: "content-hash-mismatch" }
    ]));
  });

  it("rotates read/write/admin capabilities and advances the key epoch", async () => {
    const store = new MemoryRelayStore();
    await provision(store);
    const nextRead = "next_read_" + "n".repeat(43);
    const nextWrite = "next_write_" + "m".repeat(43);
    const nextAdmin = "next_admin_" + "z".repeat(43);
    const rotate = await handleSyncRequest(request(`/workspaces/${workspaceId}/capabilities/rotate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        expectedEpoch: 1,
        currentKeyVersion: 2,
        readTokenHash: await capabilityHash(nextRead),
        writeTokenHash: await capabilityHash(nextWrite),
        adminTokenHash: await capabilityHash(nextAdmin)
      })
    }), env, store);
    expect(await rotate.json()).toEqual({ capabilityEpoch: 2, currentKeyVersion: 2 });

    const oldRead = await handleSyncRequest(request(`/workspaces/${workspaceId}/events`, {
      headers: { Authorization: `Bearer ${readToken}` }
    }), env, store);
    expect(oldRead.status).toBe(401);

    const stale = await handleSyncRequest(request(`/workspaces/${workspaceId}/events`, {
      method: "POST",
      headers: { Authorization: `Bearer ${nextWrite}` },
      body: JSON.stringify({ events: [await envelope()] })
    }), env, store);
    expect(stale.status).toBe(409);
    expect((await stale.json()).rejected[0].code).toBe("stale-key");
  });

  it("keeps acknowledgements monotonic and deletes only with admin", async () => {
    const store = new MemoryRelayStore();
    await provision(store);
    const writeOnlyAck = await handleSyncRequest(request(`/workspaces/${workspaceId}/acks`, {
      method: "POST",
      headers: { Authorization: `Bearer ${writeToken}` },
      body: JSON.stringify({ deviceId, cursor: 1 })
    }), env, store);
    expect(writeOnlyAck.status).toBe(401);
    for (const cursor of [9, 4]) {
      const ack = await handleSyncRequest(request(`/workspaces/${workspaceId}/acks`, {
        method: "POST",
        headers: { Authorization: `Bearer ${readToken}` },
        body: JSON.stringify({ deviceId, cursor })
      }), env, store);
      expect(ack.status).toBe(204);
    }
    expect(store.acks.get(`${workspaceId}:${deviceId}`).cursor).toBe(9);

    const denied = await handleSyncRequest(request(`/workspaces/${workspaceId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${writeToken}` }
    }), env, store);
    expect(denied.status).toBe(401);
    const removed = await handleSyncRequest(request(`/workspaces/${workspaceId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` }
    }), env, store);
    expect(removed.status).toBe(204);
    expect(await store.workspace(workspaceId)).toBeNull();
  });

  it("rejects cross-origin access outside the explicit allowlist", async () => {
    const store = new MemoryRelayStore();
    const response = await handleSyncRequest(new Request("https://flowtracker.example/api/sync/v1/workspaces", {
      method: "POST",
      headers: { Origin: "https://evil.example", "Content-Type": "application/json", "X-FlowTracker-Provisioning": env.SYNC_PROVISIONING_SECRET },
      body: "{}"
    }), env, store);
    expect(response.status).toBe(403);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("allows same-origin access without an explicit allowlist entry", async () => {
    const store = new MemoryRelayStore();
    const response = await handleSyncRequest(new Request("https://flowtracker.example/api/sync/v1/health", {
      headers: { Origin: "https://flowtracker.example" }
    }), { ...env, SYNC_ALLOWED_ORIGINS: "" }, store);

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("https://flowtracker.example");
  });

  it("allows the exact packaged Electron origin and answers its preflight", async () => {
    const store = new MemoryRelayStore();
    const electronEnv = { ...env, SYNC_ALLOWED_ORIGINS: "flowtracker://app" };
    const response = await handleSyncRequest(new Request("https://flowtracker.example/api/sync/v1/health", {
      method: "OPTIONS",
      headers: {
        Origin: "flowtracker://app",
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "authorization"
      }
    }), electronEnv, store);

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("flowtracker://app");
    expect(response.headers.get("access-control-allow-methods")).toContain("GET");
  });
});
