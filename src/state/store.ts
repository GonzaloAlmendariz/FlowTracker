// Tiny external store over the repository (ADR-0001), consumed with React 19's
// useSyncExternalStore. No state library. Every mutation stamps `updatedAt` and
// persists through the repository; deletes are tombstones (sync substrate).

import {
  SCHEMA_VERSION,
  seedCategories,
  type Category,
  type MovementType,
  type Preferences,
  type Profile,
  type ProfileDocument,
  type Registry,
  type Transaction
} from "../data/model";
import { bootstrap, freshProfile } from "../data/migrate";
import { LocalStorageAdapter, Repository, type StorageAdapter } from "../data/repository";
import { mergeDocuments } from "../sync/merge";

export interface StoreSnapshot {
  registry: Registry;
  document: ProfileDocument;
  migratedFromV1: boolean;
}

export interface NewTransactionInput {
  description: string;
  amount: number;
  type: MovementType;
  behavior?: "fixed" | "flexible";
  categoryId: string;
  date: string;
  note?: string;
}

const now = () => Date.now();
const uid = (p: string) => `${p}-${now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

export class FlowStore {
  private repo: Repository;
  private snapshot: StoreSnapshot;
  private listeners = new Set<() => void>();

  constructor(adapter: StorageAdapter = new LocalStorageAdapter()) {
    this.repo = new Repository(adapter);
    const boot = bootstrap(this.repo, now());
    this.snapshot = { registry: boot.registry, document: boot.document, migratedFromV1: boot.migratedFromV1 };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): StoreSnapshot => this.snapshot;

  private emit() {
    for (const l of this.listeners) l();
  }

  private commit(document: ProfileDocument, registry = this.snapshot.registry) {
    const stamped: ProfileDocument = { ...document, meta: { updatedAt: now(), schemaVersion: SCHEMA_VERSION } };
    this.repo.saveProfile(stamped);
    this.repo.saveRegistry(registry);
    this.snapshot = { registry, document: stamped, migratedFromV1: false };
    this.emit();
  }

  // ---- transactions ----
  addTransaction(input: NewTransactionInput): void {
    const t = now();
    const tx: Transaction = {
      id: uid("t"),
      description: input.description.trim(),
      amount: input.amount,
      type: input.type,
      behavior: input.type === "expense" ? (input.behavior ?? "flexible") : undefined,
      categoryId: input.categoryId,
      date: input.date,
      note: input.note?.trim() || undefined,
      createdAt: t,
      updatedAt: t
    };
    const doc = this.snapshot.document;
    this.commit({ ...doc, transactions: [tx, ...doc.transactions] });
  }

  editTransaction(id: string, patch: NewTransactionInput): void {
    const doc = this.snapshot.document;
    const transactions = doc.transactions.map((tx) =>
      tx.id === id
        ? {
            ...tx,
            description: patch.description.trim(),
            amount: patch.amount,
            type: patch.type,
            behavior: patch.type === "expense" ? (patch.behavior ?? "flexible") : undefined,
            categoryId: patch.categoryId,
            date: patch.date,
            note: patch.note?.trim() || undefined,
            updatedAt: now()
          }
        : tx
    );
    this.commit({ ...doc, transactions });
  }

  removeTransaction(id: string): void {
    const doc = this.snapshot.document;
    const transactions = doc.transactions.map((tx) => (tx.id === id ? { ...tx, deletedAt: now(), updatedAt: now() } : tx));
    this.commit({ ...doc, transactions });
  }

  // ---- categories ----
  upsertCategory(category: Partial<Category> & { id?: string; name: string }): void {
    const doc = this.snapshot.document;
    const t = now();
    if (category.id && doc.categories.some((c) => c.id === category.id)) {
      const categories = doc.categories.map((c) =>
        c.id === category.id ? { ...c, ...category, name: category.name.trim(), updatedAt: t } : c
      );
      this.commit({ ...doc, categories });
      return;
    }
    const created: Category = {
      id: category.id ?? uid("custom"),
      name: category.name.trim(),
      colorRole: category.colorRole ?? "custom",
      iconKey: category.iconKey ?? "custom",
      budget: category.budget,
      updatedAt: t
    };
    this.commit({ ...doc, categories: [...doc.categories, created] });
  }

  removeCategory(id: string): void {
    const doc = this.snapshot.document;
    const inUse = doc.transactions.some((t) => t.deletedAt == null && t.categoryId === id);
    if (inUse || !id.startsWith("custom-")) return; // guard: never orphan transactions
    const categories = doc.categories.map((c) => (c.id === id ? { ...c, deletedAt: now(), updatedAt: now() } : c));
    this.commit({ ...doc, categories });
  }

  // ---- preferences ----
  setPreference<K extends keyof Omit<Preferences, "updatedAt">>(key: K, value: Preferences[K]): void {
    const doc = this.snapshot.document;
    this.commit({ ...doc, preferences: { ...doc.preferences, [key]: value, updatedAt: now() } });
  }

  // ---- profiles ----
  createProfile(name: string): Profile {
    const { profile, document } = freshProfile(now(), name.trim() || "Nuevo perfil");
    this.repo.saveProfile(document);
    const registry: Registry = {
      ...this.snapshot.registry,
      activeProfileId: profile.id,
      profiles: [...this.snapshot.registry.profiles, profile]
    };
    this.commit(document, registry);
    return profile;
  }

  switchProfile(id: string): void {
    if (id === this.snapshot.registry.activeProfileId) return;
    const doc = this.repo.loadProfile(id);
    if (!doc) return;
    const registry: Registry = { ...this.snapshot.registry, activeProfileId: id };
    this.snapshot = { registry, document: doc, migratedFromV1: false };
    this.repo.saveRegistry(registry);
    this.emit();
  }

  // ---- reset (demo) ----
  resetActiveToSeed(): void {
    const doc = this.snapshot.document;
    this.commit({
      ...doc,
      transactions: [],
      categories: seedCategories(now()),
      preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now() }
    });
  }

  // ---- sync integration ----
  mergeRemote(remote: ProfileDocument): void {
    const merged = mergeDocuments(this.snapshot.document, remote);
    this.commit(merged);
  }

  replaceActive(document: ProfileDocument): void {
    this.commit({ ...document, profileId: this.snapshot.document.profileId });
  }
}
