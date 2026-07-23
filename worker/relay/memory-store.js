import { classifyAgainstDeviceHead } from "./rules.js";

export class MemoryRelayStore {
  constructor() {
    this.workspaces = new Map();
    this.events = new Map();
    this.heads = new Map();
    this.acks = new Map();
    this.cursor = 0;
  }

  async createWorkspace(record) {
    if (this.workspaces.has(record.workspaceId)) return false;
    this.workspaces.set(record.workspaceId, { ...record, capabilityEpoch: 1 });
    return true;
  }

  async workspace(workspaceId) {
    return this.workspaces.get(workspaceId) ?? null;
  }

  async pushEvents(workspaceId, events, receivedAt) {
    const workspace = await this.workspace(workspaceId);
    const accepted = [];
    const duplicates = [];
    const rejected = [];
    const ordered = [...events].sort((a, b) => a.deviceId.localeCompare(b.deviceId) || a.deviceSequence - b.deviceSequence);
    for (const event of ordered) {
      const all = this.events.get(workspaceId) ?? [];
      const existingEvent = all.find((candidate) => candidate.eventId === event.eventId);
      const existingSequence = all.find((candidate) => candidate.deviceId === event.deviceId && candidate.deviceSequence === event.deviceSequence);
      const head = this.heads.get(`${workspaceId}:${event.deviceId}`);
      const result = classifyAgainstDeviceHead(event, workspace, existingEvent, existingSequence, head);
      if (result === "duplicate") {
        duplicates.push(event.eventId);
        continue;
      }
      if (result !== "accept") {
        rejected.push({ eventId: event.eventId, code: result });
        continue;
      }
      const stored = { ...event, relaySequence: ++this.cursor, receivedAt };
      this.events.set(workspaceId, [...all, stored]);
      this.heads.set(`${workspaceId}:${event.deviceId}`, { deviceSequence: event.deviceSequence, eventId: event.eventId });
      accepted.push(event.eventId);
    }
    return { accepted, duplicates, rejected };
  }

  async pullEvents(workspaceId, after, limit) {
    const all = (this.events.get(workspaceId) ?? []).filter((event) => event.relaySequence > after);
    const selected = all.slice(0, limit);
    return {
      events: selected,
      nextCursor: selected.at(-1)?.relaySequence ?? after,
      hasMore: all.length > selected.length
    };
  }

  async acknowledge(workspaceId, deviceId, cursor, updatedAt) {
    const key = `${workspaceId}:${deviceId}`;
    const current = this.acks.get(key);
    this.acks.set(key, { cursor: Math.max(current?.cursor ?? 0, cursor), updatedAt });
  }

  async rotateCapabilities(workspaceId, expectedEpoch, next) {
    const workspace = await this.workspace(workspaceId);
    if (!workspace || workspace.capabilityEpoch !== expectedEpoch || next.currentKeyVersion < workspace.currentKeyVersion) return null;
    const updated = { ...workspace, ...next, capabilityEpoch: expectedEpoch + 1 };
    this.workspaces.set(workspaceId, updated);
    return updated.capabilityEpoch;
  }

  async deleteWorkspace(workspaceId) {
    this.workspaces.delete(workspaceId);
    this.events.delete(workspaceId);
    for (const key of [...this.heads.keys()]) if (key.startsWith(`${workspaceId}:`)) this.heads.delete(key);
    for (const key of [...this.acks.keys()]) if (key.startsWith(`${workspaceId}:`)) this.acks.delete(key);
  }
}
