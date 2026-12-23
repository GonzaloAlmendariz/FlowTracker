import Dexie, { type Table } from "dexie";
import type { PersonalReplicaRecord, PersonalSyncConfig } from "./types";

class PersonalSyncDB extends Dexie {
  configs!: Table<PersonalSyncConfig, string>;
  replicas!: Table<PersonalReplicaRecord, string>;

  constructor() {
    super("flowtracker-personal-sync");
    this.version(1).stores({ configs: "id", replicas: "id" });
  }
}

const db = new PersonalSyncDB();

export const loadPersonalConfig = (): Promise<PersonalSyncConfig | undefined> => db.configs.get("active");
export const savePersonalConfig = (config: PersonalSyncConfig): Promise<string> => db.configs.put(config);
export const loadPersonalReplica = (workspaceId: string): Promise<PersonalReplicaRecord | undefined> => db.replicas.get(workspaceId);
export const savePersonalReplica = (record: PersonalReplicaRecord): Promise<string> => db.replicas.put(record);

export async function updatePersonalReplica(
  workspaceId: string,
  update: (current: PersonalReplicaRecord) => PersonalReplicaRecord
): Promise<PersonalReplicaRecord> {
  return db.transaction("rw", db.replicas, async () => {
    const current = await db.replicas.get(workspaceId);
    if (!current) throw new Error("El perfil no está conectado en este aparato.");
    const next = update(current);
    await db.replicas.put(next);
    return next;
  });
}

export async function clearPersonalSync(): Promise<void> {
  await db.transaction("rw", db.configs, db.replicas, async () => {
    await db.configs.clear();
    await db.replicas.clear();
  });
}
