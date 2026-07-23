import { classifyAgainstDeviceHead } from "./rules.js";

const workspaceRow = (row) => row ? {
  workspaceId: row.workspace_id,
  readTokenHash: row.read_token_hash,
  writeTokenHash: row.write_token_hash,
  adminTokenHash: row.admin_token_hash,
  capabilityEpoch: row.capability_epoch,
  currentKeyVersion: row.current_key_version
} : null;

const eventFromRow = (row) => ({
  relaySequence: row.relay_sequence,
  eventId: row.event_id,
  deviceId: row.device_id,
  stamp: { wallTime: row.wall_time, counter: row.clock_counter, deviceId: row.device_id },
  deviceSequence: row.device_sequence,
  ...(row.previous_device_event_id ? { previousDeviceEventId: row.previous_device_event_id } : {}),
  keyVersion: row.key_version,
  ciphertext: row.ciphertext,
  contentHash: row.content_hash,
  signature: row.signature,
  receivedAt: row.received_at
});

export class D1RelayStore {
  constructor(db) {
    this.db = db;
  }

  async createWorkspace(record) {
    try {
      await this.db.prepare(`INSERT INTO sync_workspaces
        (workspace_id, read_token_hash, write_token_hash, admin_token_hash, capability_epoch, current_key_version, created_at, updated_at)
        VALUES (?, ?, ?, ?, 1, ?, ?, ?)`)
        .bind(record.workspaceId, record.readTokenHash, record.writeTokenHash, record.adminTokenHash, record.currentKeyVersion, record.createdAt, record.createdAt)
        .run();
      return true;
    } catch (error) {
      if (String(error?.message ?? error).toLowerCase().includes("unique")) return false;
      throw error;
    }
  }

  async workspace(workspaceId) {
    return workspaceRow(await this.db.prepare("SELECT * FROM sync_workspaces WHERE workspace_id = ?").bind(workspaceId).first());
  }

  async pushEvents(workspaceId, events, receivedAt) {
    const workspace = await this.workspace(workspaceId);
    const accepted = [];
    const duplicates = [];
    const rejected = [];
    const ordered = [...events].sort((a, b) => a.deviceId.localeCompare(b.deviceId) || a.deviceSequence - b.deviceSequence);

    for (const event of ordered) {
      const existingEventRow = await this.db.prepare(
        "SELECT event_id, content_hash FROM sync_events WHERE workspace_id = ? AND event_id = ?"
      ).bind(workspaceId, event.eventId).first();
      const existingSequenceRow = await this.db.prepare(
        "SELECT event_id, content_hash FROM sync_events WHERE workspace_id = ? AND device_id = ? AND device_sequence = ?"
      ).bind(workspaceId, event.deviceId, event.deviceSequence).first();
      const headRow = await this.db.prepare(
        "SELECT device_sequence, event_id FROM sync_device_heads WHERE workspace_id = ? AND device_id = ?"
      ).bind(workspaceId, event.deviceId).first();
      const result = classifyAgainstDeviceHead(
        event,
        workspace,
        existingEventRow && { eventId: existingEventRow.event_id, contentHash: existingEventRow.content_hash },
        existingSequenceRow && { eventId: existingSequenceRow.event_id, contentHash: existingSequenceRow.content_hash },
        headRow && { deviceSequence: headRow.device_sequence, eventId: headRow.event_id }
      );
      if (result === "duplicate") {
        duplicates.push(event.eventId);
        continue;
      }
      if (result !== "accept") {
        rejected.push({ eventId: event.eventId, code: result });
        continue;
      }

      try {
        await this.db.batch([
          this.db.prepare(`INSERT INTO sync_events
            (workspace_id, event_id, device_id, wall_time, clock_counter, device_sequence,
             previous_device_event_id, key_version, ciphertext, content_hash, signature, received_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .bind(workspaceId, event.eventId, event.deviceId, event.stamp.wallTime, event.stamp.counter,
              event.deviceSequence, event.previousDeviceEventId ?? null, event.keyVersion,
              event.ciphertext, event.contentHash, event.signature, receivedAt),
          this.db.prepare(`INSERT INTO sync_device_heads
            (workspace_id, device_id, device_sequence, event_id, updated_at) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(workspace_id, device_id) DO UPDATE SET
              device_sequence = excluded.device_sequence,
              event_id = excluded.event_id,
              updated_at = excluded.updated_at`)
            .bind(workspaceId, event.deviceId, event.deviceSequence, event.eventId, receivedAt)
        ]);
        accepted.push(event.eventId);
      } catch (error) {
        // A concurrent request may have won after the reads above. Reclassify rather than
        // returning a false 500 or accepting a device-sequence fork.
        const winner = await this.db.prepare(
          "SELECT event_id, content_hash FROM sync_events WHERE workspace_id = ? AND device_id = ? AND device_sequence = ?"
        ).bind(workspaceId, event.deviceId, event.deviceSequence).first();
        if (winner?.event_id === event.eventId && winner?.content_hash === event.contentHash) {
          duplicates.push(event.eventId);
        } else if (winner) {
          rejected.push({ eventId: event.eventId, code: "device-sequence-fork" });
        } else {
          // No concurrent winner exists: propagate a genuine storage failure so the
          // client retries it instead of treating it as a malicious history fork.
          throw error;
        }
      }
    }
    return { accepted, duplicates, rejected };
  }

  async pullEvents(workspaceId, after, limit) {
    const result = await this.db.prepare(`SELECT * FROM sync_events
      WHERE workspace_id = ? AND relay_sequence > ? ORDER BY relay_sequence ASC LIMIT ?`)
      .bind(workspaceId, after, limit + 1).all();
    const rows = result.results ?? [];
    const selected = rows.slice(0, limit).map(eventFromRow);
    return {
      events: selected,
      nextCursor: selected.at(-1)?.relaySequence ?? after,
      hasMore: rows.length > limit
    };
  }

  async acknowledge(workspaceId, deviceId, cursor, updatedAt) {
    await this.db.prepare(`INSERT INTO sync_acks (workspace_id, device_id, cursor, updated_at)
      VALUES (?, ?, ?, ?) ON CONFLICT(workspace_id, device_id) DO UPDATE SET
      cursor = MAX(sync_acks.cursor, excluded.cursor), updated_at = excluded.updated_at`)
      .bind(workspaceId, deviceId, cursor, updatedAt).run();
  }

  async rotateCapabilities(workspaceId, expectedEpoch, next) {
    const result = await this.db.prepare(`UPDATE sync_workspaces SET
      read_token_hash = ?, write_token_hash = ?, admin_token_hash = ?,
      capability_epoch = capability_epoch + 1, current_key_version = ?, updated_at = ?
      WHERE workspace_id = ? AND capability_epoch = ? AND current_key_version <= ?`)
      .bind(next.readTokenHash, next.writeTokenHash, next.adminTokenHash, next.currentKeyVersion,
        next.updatedAt, workspaceId, expectedEpoch, next.currentKeyVersion).run();
    return result.meta?.changes === 1 ? expectedEpoch + 1 : null;
  }

  async deleteWorkspace(workspaceId) {
    await this.db.batch([
      this.db.prepare("DELETE FROM sync_acks WHERE workspace_id = ?").bind(workspaceId),
      this.db.prepare("DELETE FROM sync_device_heads WHERE workspace_id = ?").bind(workspaceId),
      this.db.prepare("DELETE FROM sync_events WHERE workspace_id = ?").bind(workspaceId),
      this.db.prepare("DELETE FROM sync_workspaces WHERE workspace_id = ?").bind(workspaceId)
    ]);
  }
}
