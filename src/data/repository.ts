// Persistence seam (ADR-0001). All storage goes through StorageAdapter so sync
// transports (ADR-0002) and tests can swap the backend without touching the UI.

import { DIRECTORY_KEY_V4, REGISTRY_KEY, profileKey, replicaKeyV4, workspaceKeysKeyV4, type ProfileDocument, type Registry } from "./model";
import type { CollaborationDirectory } from "../collaboration/model";
import type { SealedWorkspaceKeyForDevice } from "../collaboration/crypto";

// A write may fail on quota; the caller surfaces that instead of losing data silently.
export interface WriteResult {
  ok: boolean;
  quota?: boolean;
}

export interface StorageAdapter {
  read(key: string): string | null;
  write(key: string, value: string): WriteResult;
  remove(key: string): WriteResult;
  keys(): string[];
}

const isQuotaError = (e: unknown): boolean =>
  e instanceof DOMException && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED" || e.code === 22);

export class LocalStorageAdapter implements StorageAdapter {
  read(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  write(key: string, value: string): WriteResult {
    try {
      localStorage.setItem(key, value);
      return { ok: true };
    } catch (e) {
      // Surface quota so the store can warn instead of silently losing later writes.
      return { ok: false, quota: isQuotaError(e) };
    }
  }
  remove(key: string): WriteResult {
    try {
      localStorage.removeItem(key);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }
  keys(): string[] {
    try {
      return Object.keys(localStorage);
    } catch {
      return [];
    }
  }
}

// In-memory adapter for tests / SSR.
export class MemoryAdapter implements StorageAdapter {
  private map = new Map<string, string>();
  read(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  write(key: string, value: string): WriteResult {
    this.map.set(key, value);
    return { ok: true };
  }
  remove(key: string) {
    this.map.delete(key);
    return { ok: true };
  }
  keys() {
    return [...this.map.keys()];
  }
}

export class Repository {
  /* El último texto leído de cada perfil con su lectura. Guardar un gasto
     personal leía el libro de la casa siete veces, sin que hubiera cambiado.
     Los documentos no se modifican: cada cambio crea otro. */
  private read = new Map<string, { raw: string; doc: ProfileDocument }>();

  constructor(private adapter: StorageAdapter) {}

  loadRegistry(): Registry | null {
    const raw = this.adapter.read(REGISTRY_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Registry;
    } catch {
      return null;
    }
  }

  saveRegistry(registry: Registry): WriteResult {
    return this.adapter.write(REGISTRY_KEY, JSON.stringify(registry));
  }

  // The v4 collaboration directory: who the people are, which devices they authorised,
  // which workspaces exist and who belongs to them. Stored apart from the v3 registry and
  // never derived from it.
  loadDirectory(): CollaborationDirectory | null {
    const raw = this.adapter.read(DIRECTORY_KEY_V4);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as CollaborationDirectory;
      // A directory that cannot name its people is not a directory. Returning null lets
      // the caller create a fresh one rather than run on a shape nobody can trust.
      if (!Array.isArray(parsed?.people) || !Array.isArray(parsed?.devices) || !Array.isArray(parsed?.workspaces)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  saveDirectory(directory: CollaborationDirectory): WriteResult {
    return this.adapter.write(DIRECTORY_KEY_V4, JSON.stringify(directory));
  }

  // The sync replica of a workspace. Parsed but not validated here: the shape rules
  // belong to `WorkspaceReplicaStore`, which knows what a usable replica is.
  loadReplica(workspaceId: string): unknown {
    const raw = this.adapter.read(replicaKeyV4(workspaceId));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return { corrupt: true };
    }
  }

  saveReplica(workspaceId: string, record: unknown): WriteResult {
    return this.adapter.write(replicaKeyV4(workspaceId), JSON.stringify(record));
  }

  removeReplica(workspaceId: string): WriteResult {
    return this.adapter.remove(replicaKeyV4(workspaceId));
  }

  // Content keys, each one sealed to this device. Nothing readable without the agreement
  // private key in IndexedDB, so this is plain storage on purpose.
  loadSealedWorkspaceKeys(workspaceId: string): SealedWorkspaceKeyForDevice[] {
    const raw = this.adapter.read(workspaceKeysKeyV4(workspaceId));
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? parsed as SealedWorkspaceKeyForDevice[] : [];
    } catch {
      return [];
    }
  }

  saveSealedWorkspaceKeys(workspaceId: string, sealed: SealedWorkspaceKeyForDevice[]): WriteResult {
    return this.adapter.write(workspaceKeysKeyV4(workspaceId), JSON.stringify(sealed));
  }

  loadProfile(id: string): ProfileDocument | null {
    const raw = this.adapter.read(profileKey(id));
    if (!raw) return null;
    const last = this.read.get(id);
    if (last?.raw === raw) return last.doc;
    try {
      const doc = JSON.parse(raw) as ProfileDocument;
      this.read.set(id, { raw, doc });
      return doc;
    } catch {
      return null;
    }
  }

  saveProfile(doc: ProfileDocument): WriteResult {
    return this.adapter.write(profileKey(doc.profileId), JSON.stringify(doc));
  }

  removeProfile(id: string): WriteResult {
    this.read.delete(id);
    return this.adapter.remove(profileKey(id));
  }

  rawKeys(): string[] {
    return this.adapter.keys();
  }

  writeRaw(key: string, value: string): WriteResult {
    return this.adapter.write(key, value);
  }

  readRaw(key: string): string | null {
    return this.adapter.read(key);
  }
}
