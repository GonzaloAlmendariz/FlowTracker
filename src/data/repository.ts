// Persistence seam (ADR-0001). All storage goes through StorageAdapter so sync
// transports (ADR-0002) and tests can swap the backend without touching the UI.

import { REGISTRY_KEY, profileKey, type ProfileDocument, type Registry } from "./model";

export interface StorageAdapter {
  read(key: string): string | null;
  write(key: string, value: string): void;
  remove(key: string): void;
  keys(): string[];
}

export class LocalStorageAdapter implements StorageAdapter {
  read(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  write(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* quota or unavailable: fail soft; the in-memory store remains source of truth */
    }
  }
  remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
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
  write(key: string, value: string) {
    this.map.set(key, value);
  }
  remove(key: string) {
    this.map.delete(key);
  }
  keys() {
    return [...this.map.keys()];
  }
}

export class Repository {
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

  saveRegistry(registry: Registry): void {
    this.adapter.write(REGISTRY_KEY, JSON.stringify(registry));
  }

  loadProfile(id: string): ProfileDocument | null {
    const raw = this.adapter.read(profileKey(id));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as ProfileDocument;
    } catch {
      return null;
    }
  }

  saveProfile(doc: ProfileDocument): void {
    this.adapter.write(profileKey(doc.profileId), JSON.stringify(doc));
  }

  rawKeys(): string[] {
    return this.adapter.keys();
  }

  readRaw(key: string): string | null {
    return this.adapter.read(key);
  }
}
