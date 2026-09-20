import Dexie, { type Table } from "dexie";
import type { HouseholdReplicaRecord, HouseholdSyncConfig } from "./types";

/* Base propia, separada de la del sync personal a propósito: son dos espacios
 * distintos con dos claves distintas, y mezclarlos en una tabla invita a que un
 * día una consulta traiga el que no era. */
class HouseholdSyncDB extends Dexie {
  configs!: Table<HouseholdSyncConfig, string>;
  replicas!: Table<HouseholdReplicaRecord, string>;

  constructor() {
    super("flowtracker-household-sync");
    this.version(1).stores({ configs: "id", replicas: "id" });
  }
}

const db = new HouseholdSyncDB();

export const loadHouseholdConfig = (): Promise<HouseholdSyncConfig | undefined> => db.configs.get("active");
export const saveHouseholdConfig = (config: HouseholdSyncConfig): Promise<string> => db.configs.put(config);
export const loadHouseholdReplica = (workspaceId: string): Promise<HouseholdReplicaRecord | undefined> => db.replicas.get(workspaceId);
export const saveHouseholdReplica = (record: HouseholdReplicaRecord): Promise<string> => db.replicas.put(record);

export async function updateHouseholdReplica(
  workspaceId: string,
  update: (current: HouseholdReplicaRecord) => HouseholdReplicaRecord
): Promise<HouseholdReplicaRecord> {
  return db.transaction("rw", db.replicas, async () => {
    const current = await db.replicas.get(workspaceId);
    if (!current) throw new Error("La réplica de la casa no está inicializada.");
    const next = update(current);
    await db.replicas.put(next);
    return next;
  });
}

export async function clearHouseholdSync(): Promise<void> {
  await db.transaction("rw", db.configs, db.replicas, async () => {
    await db.configs.clear();
    await db.replicas.clear();
  });
}
