import Dexie, { type Table } from "dexie";
import type { HouseholdReplicaRecord, HouseholdSyncConfig } from "./types";
import { protegerClaveGuardada } from "./keyAtRest";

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

/* Y12: la clave del espacio nunca se escribe en claro; una config guardada
   antes de esto se migra la primera vez que se lee. */
export const saveHouseholdConfig = async (config: HouseholdSyncConfig): Promise<string> =>
  db.configs.put(await protegerClaveGuardada(config) as HouseholdSyncConfig);
export async function loadHouseholdConfig(): Promise<HouseholdSyncConfig | undefined> {
  const config = await db.configs.get("active");
  if (config?.rawWorkspaceKey) {
    const protegida = await protegerClaveGuardada(config) as HouseholdSyncConfig;
    await db.configs.put(protegida);
    return protegida;
  }
  return config;
}
export const loadHouseholdReplica = (workspaceId: string): Promise<HouseholdReplicaRecord | undefined> => db.replicas.get(workspaceId);
export const saveHouseholdReplica = (record: HouseholdReplicaRecord): Promise<string> => db.replicas.put(record);

export async function updateHouseholdReplica(
  workspaceId: string,
  update: (current: HouseholdReplicaRecord) => HouseholdReplicaRecord
): Promise<HouseholdReplicaRecord> {
  return db.transaction("rw", db.replicas, async () => {
    const current = await db.replicas.get(workspaceId);
    if (!current) throw new Error("La copia de la casa no está lista en este aparato.");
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
