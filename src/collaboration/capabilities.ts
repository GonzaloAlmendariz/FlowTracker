import { randomBase64Url, sha256, utf8 } from "./encoding";

export interface RelayCapabilities {
  workspaceId: string;
  readToken: string;
  writeToken: string;
  adminToken: string;
  capabilityEpoch: number;
  currentKeyVersion: number;
}

export interface RelayCapabilityHashes {
  workspaceId: string;
  readTokenHash: string;
  writeTokenHash: string;
  adminTokenHash: string;
  currentKeyVersion: number;
}

export const relayCapabilityHash = (token: string): Promise<string> =>
  sha256(utf8(`flowtracker-sync-capability-v1:${token}`));

export function generateRelayCapabilities(
  workspaceId = randomBase64Url(24),
  capabilityEpoch = 1,
  currentKeyVersion = 1
): RelayCapabilities {
  return {
    workspaceId,
    readToken: randomBase64Url(32),
    writeToken: randomBase64Url(32),
    adminToken: randomBase64Url(32),
    capabilityEpoch,
    currentKeyVersion
  };
}

export async function capabilityHashes(capabilities: RelayCapabilities): Promise<RelayCapabilityHashes> {
  const [readTokenHash, writeTokenHash, adminTokenHash] = await Promise.all([
    relayCapabilityHash(capabilities.readToken),
    relayCapabilityHash(capabilities.writeToken),
    relayCapabilityHash(capabilities.adminToken)
  ]);
  return {
    workspaceId: capabilities.workspaceId,
    readTokenHash,
    writeTokenHash,
    adminTokenHash,
    currentKeyVersion: capabilities.currentKeyVersion
  };
}

export const rotateRelayCapabilities = (current: RelayCapabilities, nextKeyVersion = current.currentKeyVersion): RelayCapabilities =>
  generateRelayCapabilities(current.workspaceId, current.capabilityEpoch + 1, nextKeyVersion);
