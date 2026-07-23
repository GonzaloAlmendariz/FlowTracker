import type { EncryptedWorkspaceEvent } from "./model";
import type { RelayCapabilities, RelayCapabilityHashes } from "./capabilities";

export interface RelayEvent extends EncryptedWorkspaceEvent {
  relaySequence: number;
  receivedAt: number;
}

export interface PushResult {
  accepted: string[];
  duplicates: string[];
  rejected: Array<{ eventId: string | null; code: string }>;
}

export interface PullResult {
  events: RelayEvent[];
  nextCursor: number;
  hasMore: boolean;
}

export interface SyncTransport {
  provision(hashes: RelayCapabilityHashes, provisioningSecret: string): Promise<{ capabilityEpoch: number; currentKeyVersion: number }>;
  push(events: EncryptedWorkspaceEvent[]): Promise<PushResult>;
  pull(after: number, limit?: number): Promise<PullResult>;
  acknowledge(deviceId: string, cursor: number): Promise<void>;
  rotate(next: RelayCapabilities): Promise<{ capabilityEpoch: number; currentKeyVersion: number }>;
  deleteRemote(): Promise<void>;
}
