PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sync_workspaces (
  workspace_id TEXT PRIMARY KEY,
  read_token_hash TEXT NOT NULL,
  write_token_hash TEXT NOT NULL,
  admin_token_hash TEXT NOT NULL,
  capability_epoch INTEGER NOT NULL DEFAULT 1 CHECK (capability_epoch > 0),
  current_key_version INTEGER NOT NULL DEFAULT 1 CHECK (current_key_version > 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_events (
  relay_sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id TEXT NOT NULL REFERENCES sync_workspaces(workspace_id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  wall_time INTEGER NOT NULL,
  clock_counter INTEGER NOT NULL CHECK (clock_counter >= 0),
  device_sequence INTEGER NOT NULL CHECK (device_sequence > 0),
  previous_device_event_id TEXT,
  key_version INTEGER NOT NULL CHECK (key_version > 0),
  ciphertext TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  signature TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  UNIQUE (workspace_id, event_id),
  UNIQUE (workspace_id, device_id, device_sequence)
);

CREATE INDEX IF NOT EXISTS sync_events_workspace_cursor
  ON sync_events(workspace_id, relay_sequence);

CREATE TABLE IF NOT EXISTS sync_device_heads (
  workspace_id TEXT NOT NULL REFERENCES sync_workspaces(workspace_id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  device_sequence INTEGER NOT NULL,
  event_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, device_id)
);

CREATE TABLE IF NOT EXISTS sync_acks (
  workspace_id TEXT NOT NULL REFERENCES sync_workspaces(workspace_id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  cursor INTEGER NOT NULL CHECK (cursor >= 0),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, device_id)
);
