import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { D1RelayStore } from "../d1-store.js";
import { bytesToBase64Url, sha256Base64Url } from "../util.js";

class SqliteStatement {
  constructor(database, sql) {
    this.database = database;
    this.sql = sql;
    this.parameters = [];
  }

  bind(...parameters) {
    this.parameters = parameters;
    return this;
  }

  async first() {
    return this.database.prepare(this.sql).get(...this.parameters) ?? null;
  }

  async run() {
    const result = this.database.prepare(this.sql).run(...this.parameters);
    return { meta: { changes: Number(result.changes) } };
  }

  async all() {
    return { results: this.database.prepare(this.sql).all(...this.parameters) };
  }
}

class SqliteD1TestBinding {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    this.database.exec(readFileSync(new URL("../../migrations/0001_initial_sync_relay.sql", import.meta.url), "utf8"));
  }

  prepare(sql) {
    return new SqliteStatement(this.database, sql);
  }

  async batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

const workspace = {
  workspaceId: "workspace_1234567890",
  readTokenHash: "r".repeat(43),
  writeTokenHash: "w".repeat(43),
  adminTokenHash: "a".repeat(43),
  currentKeyVersion: 1,
  createdAt: 1_784_480_000_000
};

async function event(sequence = 1) {
  const bytes = new TextEncoder().encode(`ciphertext-${sequence}`);
  return {
    eventId: `event_${String(sequence).padStart(16, "0")}`,
    deviceId: "device_123456789012",
    stamp: { wallTime: workspace.createdAt + sequence, counter: 0, deviceId: "device_123456789012" },
    deviceSequence: sequence,
    ...(sequence > 1 ? { previousDeviceEventId: `event_${String(sequence - 1).padStart(16, "0")}` } : {}),
    keyVersion: 1,
    ciphertext: bytesToBase64Url(bytes),
    contentHash: await sha256Base64Url(bytes),
    signature: "s".repeat(86)
  };
}

describe("D1 relay store against SQLite", () => {
  it("persists idempotent chains, cursors, monotonic acks and rotations", async () => {
    const binding = new SqliteD1TestBinding();
    const store = new D1RelayStore(binding);
    expect(await store.createWorkspace(workspace)).toBe(true);
    expect(await store.createWorkspace(workspace)).toBe(false);

    const first = await event(1);
    const second = await event(2);
    expect(await store.pushEvents(workspace.workspaceId, [second, first], workspace.createdAt + 100)).toEqual({
      accepted: [first.eventId, second.eventId], duplicates: [], rejected: []
    });
    expect(await store.pushEvents(workspace.workspaceId, [first], workspace.createdAt + 200)).toEqual({
      accepted: [], duplicates: [first.eventId], rejected: []
    });

    const page = await store.pullEvents(workspace.workspaceId, 0, 1);
    expect(page.events).toHaveLength(1);
    expect(page).toMatchObject({ nextCursor: 1, hasMore: true });
    expect(page.events[0]).toMatchObject({ eventId: first.eventId, relaySequence: 1 });

    await store.acknowledge(workspace.workspaceId, first.deviceId, 9, workspace.createdAt + 300);
    await store.acknowledge(workspace.workspaceId, first.deviceId, 4, workspace.createdAt + 400);
    const ack = binding.database.prepare("SELECT cursor FROM sync_acks").get();
    expect(ack.cursor).toBe(9);

    expect(await store.rotateCapabilities(workspace.workspaceId, 1, {
      readTokenHash: "n".repeat(43), writeTokenHash: "m".repeat(43), adminTokenHash: "z".repeat(43),
      currentKeyVersion: 2, updatedAt: workspace.createdAt + 500
    })).toBe(2);
    expect(await store.rotateCapabilities(workspace.workspaceId, 1, {
      readTokenHash: "q".repeat(43), writeTokenHash: "p".repeat(43), adminTokenHash: "o".repeat(43),
      currentKeyVersion: 3, updatedAt: workspace.createdAt + 600
    })).toBeNull();

    await store.deleteWorkspace(workspace.workspaceId);
    expect(await store.workspace(workspace.workspaceId)).toBeNull();
    expect(binding.database.prepare("SELECT COUNT(*) AS count FROM sync_events").get().count).toBe(0);
  });

  it("propagates a real D1 batch failure instead of inventing a sequence fork", async () => {
    const binding = new SqliteD1TestBinding();
    const store = new D1RelayStore(binding);
    await store.createWorkspace(workspace);
    binding.batch = async () => { throw new Error("D1 unavailable"); };

    await expect(store.pushEvents(workspace.workspaceId, [await event()], workspace.createdAt + 1))
      .rejects.toThrow("D1 unavailable");
  });
});
