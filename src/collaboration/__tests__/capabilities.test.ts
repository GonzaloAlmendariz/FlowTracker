import { describe, expect, it } from "vitest";
import { capabilityHashes, generateRelayCapabilities, relayCapabilityHash, rotateRelayCapabilities } from "../capabilities";

describe("relay capabilities", () => {
  it("generates independent 256-bit capabilities and exposes only hashes for provisioning", async () => {
    const capabilities = generateRelayCapabilities();
    expect(capabilities.workspaceId.length).toBeGreaterThanOrEqual(32);
    expect(new Set([capabilities.readToken, capabilities.writeToken, capabilities.adminToken]).size).toBe(3);
    const hashes = await capabilityHashes(capabilities);
    expect(hashes.readTokenHash).toBe(await relayCapabilityHash(capabilities.readToken));
    expect(JSON.stringify(hashes)).not.toContain(capabilities.readToken);
    expect(JSON.stringify(hashes)).not.toContain(capabilities.writeToken);
    expect(JSON.stringify(hashes)).not.toContain(capabilities.adminToken);
  });

  it("rotates all tokens while preserving workspace and advancing epochs", () => {
    const current = generateRelayCapabilities("workspace_1234567890", 1, 1);
    const next = rotateRelayCapabilities(current, 2);
    expect(next).toMatchObject({ workspaceId: current.workspaceId, capabilityEpoch: 2, currentKeyVersion: 2 });
    expect(next.readToken).not.toBe(current.readToken);
    expect(next.writeToken).not.toBe(current.writeToken);
    expect(next.adminToken).not.toBe(current.adminToken);
  });
});
