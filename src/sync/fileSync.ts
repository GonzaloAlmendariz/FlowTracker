// FileSync adapter (ADR-0002, option B). The user picks a file inside their own
// Dropbox/iCloud/Drive folder; their existing cloud does the transport. The file
// holds an AES-GCM envelope, so the cloud provider only ever sees ciphertext.
// The file handle is persisted in IndexedDB so sync survives reloads. Where the
// File System Access API is missing (Firefox/Safari), callers fall back to the
// manual encrypted export/import path instead of using this adapter.

import type { ProfileDocument } from "../data/model";
import { decryptJSON, encryptJSON, isEnvelope, type Envelope } from "./crypto";
import { supportsFileSystemAccess, type SyncAdapter } from "./adapter";

const DB_NAME = "flowtracker.sync";
const STORE = "handles";
const HANDLE_KEY = "fileSync.handle";

// Minimal structural type for the File System Access handle (avoids depending on
// lib.dom's optional FileSystemFileHandle typings across TS targets).
export interface FileHandleLike {
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
  getFile(): Promise<File>;
  queryPermission?(descriptor: { mode: "read" | "readwrite" }): Promise<PermissionState>;
  requestPermission?(descriptor: { mode: "read" | "readwrite" }): Promise<PermissionState>;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
    tx.onsuccess = () => resolve((tx.result as T) ?? null);
    tx.onerror = () => reject(tx.error);
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function persistHandle(handle: FileHandleLike): Promise<void> {
  await idbSet(HANDLE_KEY, handle);
}

export async function loadPersistedHandle(): Promise<FileHandleLike | null> {
  return idbGet<FileHandleLike>(HANDLE_KEY);
}

async function ensurePermission(handle: FileHandleLike): Promise<boolean> {
  if (!handle.queryPermission) return true;
  const opts = { mode: "readwrite" as const };
  if ((await handle.queryPermission(opts)) === "granted") return true;
  return (await handle.requestPermission?.(opts)) === "granted";
}

export class FileSyncAdapter implements SyncAdapter {
  readonly kind = "filesystem" as const;
  readonly label = "Archivo en tu nube";

  constructor(
    private handle: FileHandleLike,
    private passphrase: string
  ) {}

  isAvailable(): boolean {
    return supportsFileSystemAccess();
  }

  async pull(): Promise<ProfileDocument | null> {
    if (!(await ensurePermission(this.handle))) throw new Error("Permiso de archivo denegado.");
    const file = await this.handle.getFile();
    const text = (await file.text()).trim();
    if (!text) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("El archivo de sincronización no contiene JSON válido.");
    }
    if (!isEnvelope(parsed)) throw new Error("El archivo de sincronización no está cifrado por FlowTracker.");
    return decryptJSON<ProfileDocument>(parsed as Envelope, this.passphrase);
  }

  async push(doc: ProfileDocument): Promise<void> {
    if (!(await ensurePermission(this.handle))) throw new Error("Permiso de archivo denegado.");
    const envelope = await encryptJSON(doc, this.passphrase);
    const writable = await this.handle.createWritable();
    await writable.write(`${JSON.stringify(envelope, null, 2)}\n`);
    await writable.close();
  }
}

// Manual encrypted export/import — the universal fallback (no File System Access).
export async function exportEncrypted(doc: ProfileDocument, passphrase: string): Promise<Blob> {
  const envelope = await encryptJSON(doc, passphrase);
  return new Blob([`${JSON.stringify(envelope, null, 2)}\n`], { type: "application/json" });
}

export async function importEncrypted(file: File, passphrase: string): Promise<ProfileDocument> {
  const parsed = JSON.parse(await file.text());
  if (!isEnvelope(parsed)) throw new Error("El archivo no es un respaldo cifrado de FlowTracker.");
  return decryptJSON<ProfileDocument>(parsed as Envelope, passphrase);
}
