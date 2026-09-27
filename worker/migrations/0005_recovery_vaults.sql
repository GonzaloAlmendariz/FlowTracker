-- Y6 · El sobre de recuperación también en el relay (docs/sync/02-recuperacion.md,
-- pasos 3 y 4). Va cifrado con el código de recuperación: el relay lo guarda sin
-- poder abrirlo. `lookup_id` es un hash del código; sólo quien lo tiene lo pide.
CREATE TABLE IF NOT EXISTS recovery_vaults (
  workspace_id TEXT PRIMARY KEY REFERENCES sync_workspaces(workspace_id) ON DELETE CASCADE,
  lookup_id TEXT NOT NULL UNIQUE,
  vault TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
