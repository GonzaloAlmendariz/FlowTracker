// Tiny external store over the repository (ADR-0001/0003), consumed with React 19's
// useSyncExternalStore. No state library. Every mutation routes through boundary
// validation, stamps `updatedAt`, persists through the repository, and (best-effort)
// notifies other tabs. Deletes are tombstones (the sync substrate). Integrity guards
// live here: accounts with movements are archive-only, cards with debt can't be
// deleted, earmark reservations can't exceed a real balance.

import {
  SCHEMA_VERSION,
  demoDocument,
  seedDocument,
  type Account,
  type Category,
  type CategoryGroup,
  type CreditCard,
  type IncomeSource,
  type Movement,
  type Preferences,
  type Profile,
  type ProfileKind,
  type ProfileDocument,
  type RecurringRule,
  type Registry,
  type SavingsAllocation,
  type SavingsGoal
} from "../data/model";
import { bootstrap, freshProfileDocument, type QuarantineItem } from "../data/migrate";
import { LocalStorageAdapter, Repository, type StorageAdapter } from "../data/repository";
import { validateMovement, type MovementInput } from "../data/validate";
import { accountBalance, cardDebt, earmarkedForAccount } from "../data/selectors";
import { todayISO } from "../data/dates";
import { mergeDocuments } from "../sync/merge";

export interface StoreNotice {
  kind: "quota" | "quarantine" | "blocked" | "info";
  message: string;
}

export interface StoreSnapshot {
  registry: Registry;
  document: ProfileDocument;
  migratedFromV1: boolean;
  quarantine: QuarantineItem[];
  notice: StoreNotice | null;
  canUndo: boolean;
}

const now = () => Date.now();
const uid = (p: string) => `${p}-${now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

const makeChannel = (): BroadcastChannel | null => {
  try {
    // Cross-tab sync is a browser concern; skip it under Node/tests (no window).
    return typeof window !== "undefined" && typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("flowtracker.sync") : null;
  } catch {
    return null;
  }
};

interface CommitOpts {
  registry?: Registry;
  pushUndo?: boolean;
  notice?: StoreNotice | null;
}

export class FlowStore {
  private repo: Repository;
  private snapshot: StoreSnapshot;
  private listeners = new Set<() => void>();
  private undoStack: ProfileDocument[] = [];
  private channel: BroadcastChannel | null;

  constructor(adapter: StorageAdapter = new LocalStorageAdapter()) {
    this.repo = new Repository(adapter);
    const boot = bootstrap(this.repo, now(), todayISO());
    this.snapshot = {
      registry: boot.registry,
      document: boot.document,
      migratedFromV1: boot.migratedFromV1,
      quarantine: boot.quarantine,
      notice: boot.quarantine.length ? { kind: "quarantine", message: `${boot.quarantine.length} registro(s) no se pudieron importar y quedaron en cuarentena.` } : null,
      canUndo: false
    };
    this.channel = makeChannel();
    if (this.channel) this.channel.onmessage = (e) => this.onRemoteChange(e.data);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): StoreSnapshot => this.snapshot;

  private emit() {
    for (const l of this.listeners) l();
  }

  private broadcast(profileId: string, updatedAt: number) {
    try {
      this.channel?.postMessage({ profileId, updatedAt });
    } catch {
      /* channel closed; ignore */
    }
  }

  // Another tab wrote the active profile: reload from storage if it's newer.
  private onRemoteChange(data: { profileId: string; updatedAt: number }) {
    if (!data || data.profileId !== this.snapshot.document.profileId) return;
    if (data.updatedAt <= this.snapshot.document.meta.updatedAt) return;
    const doc = this.repo.loadProfile(data.profileId);
    if (!doc) return;
    this.undoStack = [];
    this.snapshot = { ...this.snapshot, document: doc, canUndo: false };
    this.emit();
  }

  private commit(document: ProfileDocument, opts: CommitOpts = {}) {
    const registry = opts.registry ?? this.snapshot.registry;
    const stamped: ProfileDocument = { ...document, meta: { updatedAt: now(), schemaVersion: SCHEMA_VERSION } };
    if (opts.pushUndo !== false) {
      this.undoStack.push(this.snapshot.document);
      if (this.undoStack.length > 25) this.undoStack.shift();
    }
    const write = this.repo.saveProfile(stamped);
    this.repo.saveRegistry(registry);
    const notice: StoreNotice | null =
      opts.notice !== undefined
        ? opts.notice
        : write.ok
          ? null
          : { kind: "quota", message: write.quota ? "No hay espacio de almacenamiento; los cambios no se guardaron." : "No se pudo guardar en este navegador." };
    this.snapshot = {
      registry,
      document: stamped,
      migratedFromV1: false,
      quarantine: this.snapshot.quarantine,
      notice,
      canUndo: this.undoStack.length > 0
    };
    this.emit();
    this.broadcast(stamped.profileId, stamped.meta.updatedAt);
  }

  private setNotice(notice: StoreNotice | null) {
    this.snapshot = { ...this.snapshot, notice };
    this.emit();
  }
  clearNotice() {
    if (this.snapshot.notice) this.setNotice(null);
  }

  undo() {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.repo.saveProfile(prev);
    this.snapshot = { ...this.snapshot, document: prev, notice: null, canUndo: this.undoStack.length > 0 };
    this.emit();
    this.broadcast(prev.profileId, prev.meta.updatedAt);
  }

  // ---- movements ----
  addMovement(input: MovementInput): boolean {
    const res = validateMovement(input, this.snapshot.document);
    if (!res.ok) return this.reject(res.errors[0]);
    const t = now();
    const movement = { ...input, id: uid("mov"), createdAt: t, updatedAt: t } as Movement;
    const doc = this.snapshot.document;
    this.commit({ ...doc, movements: [movement, ...doc.movements] });
    return true;
  }

  editMovement(id: string, input: MovementInput): boolean {
    const doc = this.snapshot.document;
    const existing = doc.movements.find((m) => m.id === id);
    if (!existing) return false;
    const res = validateMovement(input, doc);
    if (!res.ok) return this.reject(res.errors[0]);
    const movement = { ...input, id, createdAt: existing.createdAt, updatedAt: now(), deletedAt: existing.deletedAt } as Movement;
    this.commit({ ...doc, movements: doc.movements.map((m) => (m.id === id ? movement : m)) });
    return true;
  }

  removeMovement(id: string) {
    const doc = this.snapshot.document;
    this.commit({ ...doc, movements: tombstone(doc.movements, id) });
  }

  restoreMovement(id: string) {
    const doc = this.snapshot.document;
    this.commit({ ...doc, movements: doc.movements.map((m) => (m.id === id ? { ...m, deletedAt: undefined, updatedAt: now() } : m)) });
  }

  // ---- accounts ----
  upsertAccount(account: Partial<Account> & { name: string; currency: string; id?: string }): void {
    const doc = this.snapshot.document;
    const t = now();
    if (account.id && doc.accounts.some((a) => a.id === account.id)) {
      this.commit({ ...doc, accounts: doc.accounts.map((a) => (a.id === account.id ? { ...a, ...account, name: account.name.trim(), updatedAt: t } : a)) });
      return;
    }
    const created: Account = {
      id: account.id ?? uid("acc"),
      name: account.name.trim(),
      bankName: account.bankName,
      kind: account.kind ?? "bank",
      liquidity: account.liquidity,
      currency: account.currency,
      openingBalanceMinor: account.openingBalanceMinor ?? 0,
      openingAsOf: account.openingAsOf ?? todayISO(),
      colorRole: account.colorRole ?? "custom",
      iconKey: account.iconKey ?? "bank",
      emoji: account.emoji,
      updatedAt: t
    };
    this.commit({ ...doc, accounts: [...doc.accounts, created] });
  }

  // Accounts referenced by any live movement are archive-only, never hard-deleted.
  removeAccount(id: string) {
    const doc = this.snapshot.document;
    if (accountInUse(doc, id)) {
      this.commit({ ...doc, accounts: doc.accounts.map((a) => (a.id === id ? { ...a, archived: true, updatedAt: now() } : a)) }, { notice: { kind: "blocked", message: "La cuenta tiene movimientos: se archivó en vez de borrarse." } });
      return;
    }
    this.commit({ ...doc, accounts: tombstone(doc.accounts, id) });
  }

  // ---- credit cards ----
  upsertCard(card: Partial<CreditCard> & { name: string; currency: string; id?: string }): void {
    const doc = this.snapshot.document;
    const t = now();
    if (card.id && doc.creditCards.some((c) => c.id === card.id)) {
      this.commit({ ...doc, creditCards: doc.creditCards.map((c) => (c.id === card.id ? { ...c, ...card, name: card.name.trim(), updatedAt: t } : c)) });
      return;
    }
    const created: CreditCard = {
      id: card.id ?? uid("card"),
      name: card.name.trim(),
      issuerName: card.issuerName,
      currency: card.currency,
      creditLimitMinor: card.creditLimitMinor ?? 0,
      closingDay: card.closingDay ?? 1,
      dueDay: card.dueDay ?? 15,
      openingDebtMinor: card.openingDebtMinor ?? 0,
      openingAsOf: card.openingAsOf ?? todayISO(),
      colorRole: card.colorRole ?? "debt",
      iconKey: card.iconKey ?? "card",
      emoji: card.emoji,
      updatedAt: t
    };
    this.commit({ ...doc, creditCards: [...doc.creditCards, created] });
  }

  // A card with non-zero debt cannot be deleted (its debt would silently vanish).
  removeCard(id: string): boolean {
    const doc = this.snapshot.document;
    if (cardDebt(doc, id) !== 0) return this.reject("La tarjeta tiene deuda distinta de cero; salda la deuda antes de borrarla.", "blocked");
    this.commit({ ...doc, creditCards: tombstone(doc.creditCards, id) });
    return true;
  }

  // ---- savings ----
  upsertGoal(goal: Partial<SavingsGoal> & { name: string; currency: string; id?: string }): void {
    const doc = this.snapshot.document;
    const t = now();
    if (goal.id && doc.savingsGoals.some((g) => g.id === goal.id)) {
      this.commit({ ...doc, savingsGoals: doc.savingsGoals.map((g) => (g.id === goal.id ? { ...g, ...goal, name: goal.name.trim(), updatedAt: t } : g)) });
      return;
    }
    const created: SavingsGoal = {
      id: goal.id ?? uid("goal"),
      name: goal.name.trim(),
      currency: goal.currency,
      targetAmountMinor: goal.targetAmountMinor ?? 0,
      targetMode: goal.targetMode ?? "fixed",
      monthsOfExpenses: goal.monthsOfExpenses,
      targetDate: goal.targetDate,
      funding: goal.funding ?? "earmark",
      backingAccountId: goal.backingAccountId,
      shared: goal.shared,
      ownerProfileId: goal.ownerProfileId,
      participantProfileIds: goal.participantProfileIds,
      colorRole: goal.colorRole ?? "savings",
      iconKey: goal.iconKey ?? "goal",
      emoji: goal.emoji,
      updatedAt: t
    };
    this.commit({ ...doc, savingsGoals: [...doc.savingsGoals, created] });
  }

  // Earmark reservation can't exceed the backing account's real balance.
  allocateSavings(goalId: string, amountMinor: number, date: string): boolean {
    const doc = this.snapshot.document;
    const goal = doc.savingsGoals.find((g) => g.id === goalId && g.deletedAt == null);
    if (!goal) return false;
    if (goal.funding === "earmark" && amountMinor > 0 && goal.backingAccountId) {
      const already = earmarkedForAccount(doc, goal.backingAccountId);
      const balance = accountBalance(doc, goal.backingAccountId);
      if (already + amountMinor > balance) return this.reject("La reserva supera el saldo real de la cuenta.", "blocked");
    }
    const alloc: SavingsAllocation = { id: uid("alloc"), goalId, amountMinor, date, updatedAt: now() };
    this.commit({ ...doc, savingsAllocations: [alloc, ...doc.savingsAllocations] });
    return true;
  }

  removeGoal(id: string) {
    const doc = this.snapshot.document;
    this.commit({ ...doc, savingsGoals: tombstone(doc.savingsGoals, id) });
  }

  // ---- categories & groups ----
  upsertCategory(category: Partial<Category> & { name: string; id?: string }): void {
    const doc = this.snapshot.document;
    const t = now();
    if (category.id && doc.categories.some((c) => c.id === category.id)) {
      this.commit({ ...doc, categories: doc.categories.map((c) => (c.id === category.id ? { ...c, ...category, name: category.name.trim(), updatedAt: t } : c)) });
      return;
    }
    const created: Category = {
      id: category.id ?? uid("cat"),
      name: category.name.trim(),
      groupId: category.groupId,
      colorRole: category.colorRole ?? "custom",
      iconKey: category.iconKey ?? "custom",
      emoji: category.emoji,
      budgetMinor: category.budgetMinor,
      sortOrder: category.sortOrder,
      updatedAt: t
    };
    this.commit({ ...doc, categories: [...doc.categories, created] });
  }

  removeCategory(id: string): boolean {
    const doc = this.snapshot.document;
    if (categoryInUse(doc, id)) return this.reject("La categoría tiene movimientos; reasígnalos o archívala.", "blocked");
    this.commit({ ...doc, categories: tombstone(doc.categories, id) });
    return true;
  }

  upsertCategoryGroup(group: Partial<CategoryGroup> & { name: string; id?: string }): void {
    const doc = this.snapshot.document;
    const t = now();
    if (group.id && doc.categoryGroups.some((g) => g.id === group.id)) {
      this.commit({ ...doc, categoryGroups: doc.categoryGroups.map((g) => (g.id === group.id ? { ...g, ...group, name: group.name.trim(), updatedAt: t } : g)) });
      return;
    }
    const created: CategoryGroup = {
      id: group.id ?? uid("grp"),
      name: group.name.trim(),
      colorRole: group.colorRole ?? "custom",
      emoji: group.emoji,
      budgetMinor: group.budgetMinor,
      sortOrder: group.sortOrder,
      updatedAt: t
    };
    this.commit({ ...doc, categoryGroups: [...doc.categoryGroups, created] });
  }

  // Tombstone a group; its categories keep their groupId (they surface as ungrouped).
  removeCategoryGroup(id: string) {
    const doc = this.snapshot.document;
    this.commit({ ...doc, categoryGroups: tombstone(doc.categoryGroups, id) });
  }

  // ---- income sources ----
  upsertIncomeSource(source: Partial<IncomeSource> & { name: string; id?: string }): void {
    const doc = this.snapshot.document;
    const t = now();
    if (source.id && doc.incomeSources.some((s) => s.id === source.id)) {
      this.commit({ ...doc, incomeSources: doc.incomeSources.map((s) => (s.id === source.id ? { ...s, ...source, name: source.name.trim(), updatedAt: t } : s)) });
      return;
    }
    const created: IncomeSource = { id: source.id ?? uid("src"), name: source.name.trim(), colorRole: source.colorRole, iconKey: source.iconKey, emoji: source.emoji, updatedAt: t };
    this.commit({ ...doc, incomeSources: [...doc.incomeSources, created] });
  }

  // ---- recurring rules ----
  upsertRecurringRule(rule: Partial<RecurringRule> & { label: string; type: RecurringRule["type"]; id?: string }): void {
    const doc = this.snapshot.document;
    const t = now();
    if (rule.id && doc.recurringRules.some((r) => r.id === rule.id)) {
      this.commit({ ...doc, recurringRules: doc.recurringRules.map((r) => (r.id === rule.id ? { ...r, ...rule, label: rule.label.trim(), updatedAt: t } : r)) });
      return;
    }
    const created: RecurringRule = {
      id: rule.id ?? uid("rule"),
      label: rule.label.trim(),
      type: rule.type,
      amountMinor: rule.amountMinor ?? 0,
      cadence: rule.cadence ?? "monthly",
      dueDay: rule.dueDay,
      categoryId: rule.categoryId,
      sourceId: rule.sourceId,
      paymentMethod: rule.paymentMethod,
      accountId: rule.accountId,
      cardId: rule.cardId,
      behavior: rule.behavior,
      startDate: rule.startDate ?? todayISO(),
      endDate: rule.endDate,
      updatedAt: t
    };
    this.commit({ ...doc, recurringRules: [...doc.recurringRules, created] });
  }

  removeRecurringRule(id: string) {
    const doc = this.snapshot.document;
    this.commit({ ...doc, recurringRules: tombstone(doc.recurringRules, id) });
  }

  // ---- preferences ----
  setPreference<K extends keyof Omit<Preferences, "updatedAt">>(key: K, value: Preferences[K]): void {
    const doc = this.snapshot.document;
    this.commit({ ...doc, preferences: { ...doc.preferences, [key]: value, updatedAt: now() } }, { pushUndo: false });
  }

  // ---- profiles ----
  createProfile(name: string, kind: ProfileKind = "personal"): Profile {
    const { profile, document } = freshProfileDocument(now(), todayISO(), name.trim() || "Nuevo perfil", kind);
    this.repo.saveProfile(document);
    const registry: Registry = { ...this.snapshot.registry, activeProfileId: profile.id, profiles: [...this.snapshot.registry.profiles, profile] };
    this.undoStack = [];
    this.commit(document, { registry, pushUndo: false });
    return profile;
  }

  switchProfile(id: string): void {
    if (id === this.snapshot.registry.activeProfileId) return;
    const doc = this.repo.loadProfile(id);
    if (!doc) return;
    const registry: Registry = { ...this.snapshot.registry, activeProfileId: id };
    this.repo.saveRegistry(registry);
    this.undoStack = [];
    this.snapshot = { ...this.snapshot, registry, document: doc, notice: null, canUndo: false };
    this.emit();
  }

  upsertProfile(patch: Partial<Profile> & { id: string }): void {
    const registry: Registry = { ...this.snapshot.registry, profiles: this.snapshot.registry.profiles.map((p) => (p.id === patch.id ? { ...p, ...patch, updatedAt: now() } : p)) };
    this.repo.saveRegistry(registry);
    this.snapshot = { ...this.snapshot, registry };
    this.emit();
  }

  // ---- sync integration ----
  mergeRemote(remote: ProfileDocument): void {
    const merged = mergeDocuments(this.snapshot.document, remote);
    this.commit(merged);
  }

  replaceActive(document: ProfileDocument): void {
    this.commit({ ...document, profileId: this.snapshot.document.profileId });
  }

  // Reset the active profile to a fresh seeded document (demo / start over).
  resetActiveToSeed(): void {
    this.undoStack = [];
    this.commit(seedDocument(this.snapshot.document.profileId, now(), todayISO()), { pushUndo: false });
  }

  // Explicit only: replaces the active profile with rich fictional data for review.
  loadDemoData(): void {
    this.undoStack = [];
    this.commit(demoDocument(this.snapshot.document.profileId, now(), todayISO()), { pushUndo: false });
  }

  // ---- helper: reject an action with a notice, return false ----
  private reject(message: string, kind: StoreNotice["kind"] = "info"): false {
    this.setNotice({ kind, message });
    return false;
  }
}

// ---- pure local helpers --------------------------------------------------------

function tombstone<T extends { id: string; updatedAt: number; deletedAt?: number }>(list: T[], id: string): T[] {
  const t = now();
  return list.map((r) => (r.id === id ? { ...r, deletedAt: t, updatedAt: t } : r));
}

function accountInUse(doc: ProfileDocument, accountId: string): boolean {
  return doc.movements.some((m) => {
    if (m.deletedAt != null) return false;
    if (m.kind === "income") return m.accountId === accountId;
    if (m.kind === "expense") return m.accountId === accountId;
    return (m.from.kind === "account" && m.from.id === accountId) || (m.to.kind === "account" && m.to.id === accountId);
  });
}

function categoryInUse(doc: ProfileDocument, categoryId: string): boolean {
  return doc.movements.some((m) => {
    if (m.deletedAt != null) return false;
    if (m.kind === "income") return m.categoryId === categoryId;
    if (m.kind === "expense") return m.categoryId === categoryId || (m.splits?.some((s) => s.categoryId === categoryId) ?? false);
    return false;
  });
}
