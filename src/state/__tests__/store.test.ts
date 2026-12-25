import { afterEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter, type StorageAdapter, type WriteResult } from "../../data/repository";
import { householdContributions, accountBalance, availableReal, byCategory, cardDebt, goalReserved, householdPositions, personalMargin, totals, upcomingDues } from "../../data/selectors";
import { normalizeTags, profileKey, type ProfileDocument } from "../../data/model";

// A fresh store boots on a seeded document (accounts: acc-bank; categories: food;
// income sources: src-salary), so tests can reference those ids directly.
const freshStore = () => new FlowStore(new MemoryAdapter());

class FailingProfileAdapter implements StorageAdapter {
  private memory = new MemoryAdapter();
  failNextProfileWrite = false;

  read(key: string): string | null { return this.memory.read(key); }
  write(key: string, value: string): WriteResult {
    if (this.failNextProfileWrite && key.startsWith("flowtracker.v3.profile.")) {
      this.failNextProfileWrite = false;
      return { ok: false, quota: true };
    }
    return this.memory.write(key, value);
  }
  remove(key: string): WriteResult { return this.memory.remove(key); }
  keys(): string[] { return this.memory.keys(); }
}

afterEach(() => vi.unstubAllGlobals());

describe("store boundary validation", () => {
  it("rejects non-positive, non-integer, or dead-reference movements", () => {
    const s = freshStore();
    const bad = { kind: "expense", date: "2026-07-01", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible" } as const;
    expect(s.addMovement({ ...bad, amountMinor: 0 })).toBe(false);
    expect(s.addMovement({ ...bad, amountMinor: -5 })).toBe(false);
    expect(s.addMovement({ ...bad, amountMinor: 1.5 })).toBe(false);
    expect(s.addMovement({ ...bad, amountMinor: 5000, accountId: "nope" })).toBe(false);
    expect(s.getSnapshot().document.movements).toHaveLength(0);
    expect(s.getSnapshot().notice?.kind).toBe("info");
  });

  it("accepts a valid movement and supports single-step undo", () => {
    const s = freshStore();
    expect(s.addMovement({ kind: "income", amountMinor: 100_000, date: "2026-07-01", accountId: "acc-bank", sourceId: "src-salary" })).toBe(true);
    expect(s.getSnapshot().document.movements).toHaveLength(1);
    expect(s.getSnapshot().canUndo).toBe(true);
    s.undo();
    // Deshacer deja una lápida (E2): lo que cuenta es que no quede vivo.
    expect(s.getSnapshot().document.movements.filter((m) => m.deletedAt == null)).toHaveLength(0);
  });

  it("does not publish or enqueue a mutation when the authoritative profile write fails", () => {
    const posted: unknown[] = [];
    class TestBroadcastChannel {
      onmessage: ((event: MessageEvent) => void) | null = null;
      constructor(_name: string) {}
      postMessage(message: unknown) { posted.push(message); }
      close() {}
    }
    vi.stubGlobal("window", {});
    vi.stubGlobal("BroadcastChannel", TestBroadcastChannel);

    const adapter = new FailingProfileAdapter();
    const s = new FlowStore(adapter);
    expect(s.addMovement({ kind: "income", amountMinor: 10_000, date: "2026-07-01", accountId: "acc-bank", sourceId: "src-salary" })).toBe(true);
    const before = s.getSnapshot();
    const postsBeforeFailure = posted.length;
    let notifications = 0;
    s.subscribe(() => { notifications += 1; });

    adapter.failNextProfileWrite = true;
    expect(s.addMovement({ kind: "income", amountMinor: 20_000, date: "2026-07-02", accountId: "acc-bank", sourceId: "src-salary" })).toBe(false);

    const after = s.getSnapshot();
    expect(after.document).toBe(before.document);
    expect(after.registry).toBe(before.registry);
    expect(after.canUndo).toBe(before.canUndo);
    expect(after.notice).toMatchObject({ kind: "quota" });
    expect(notifications).toBe(0);
    expect(posted).toHaveLength(postsBeforeFailure);
    expect(JSON.parse(adapter.read(profileKey(after.document.profileId))!).movements).toHaveLength(1);

    // A failed commit was not pushed onto undo: undo returns to the seeded document.
    expect(s.undo()).toBe(true);
    expect(s.getSnapshot().document.movements.filter((m) => m.deletedAt == null)).toHaveLength(0);
  });
});

describe("shared profiles and account holders", () => {
  it("creates a shared profile from personal members and persists a valid joint account", () => {
    const s = freshStore();
    const first = s.getSnapshot().registry.profiles[0];
    const second = s.createProfile("Alex", "personal")!;

    const shared = s.createProfile("Hogar", "shared", [first.id, second.id])!;
    expect(shared).toMatchObject({ kind: "shared", linkedProfileIds: [first.id, second.id] });
    expect(s.getSnapshot().document.accounts).toHaveLength(0);

    expect(s.upsertAccount({ name: "Cuenta del hogar", currency: "PEN", holderProfileIds: [second.id] })).toBe(true);
    const account = s.getSnapshot().document.accounts[0];
    expect(account.holderProfileIds).toEqual([second.id]);

    expect(s.upsertAccount({ id: account.id, name: account.name, currency: account.currency, colorRole: "food" })).toBe(true);
    expect(s.getSnapshot().document.accounts[0].holderProfileIds).toEqual([second.id]);
  });

  it("rejects non-members and invalid shared-profile membership", () => {
    const s = freshStore();
    const first = s.getSnapshot().registry.profiles[0];
    /* Un integrante que no es un perfil personal de ESTE aparato sigue estando
       prohibido: el libro compartido nombra a la gente con identificadores
       locales y uno inventado no resuelve a nadie. Lo que dejó de estar
       prohibido es una casa con un solo integrante. */
    expect(s.createProfile("Inventado", "shared", [first.id, "no-existe"])).toBeNull();

    const second = s.createProfile("Alex", "personal")!;
    const outsider = s.createProfile("Sam", "personal")!;
    const shared = s.createProfile("Hogar", "shared", [first.id, second.id])!;
    expect(shared).not.toBeNull();
    expect(s.upsertAccount({ name: "Cuenta inválida", currency: "PEN", holderProfileIds: [outsider.id] })).toBe(false);
    expect(s.getSnapshot().document.accounts).toHaveLength(0);
    expect(s.getSnapshot().notice?.message).toContain("no pertenece");
  });

  /* La casa nace contigo dentro y gana integrantes cuando alguien entra por
     invitación: su libro vive en su teléfono, no en el tuyo. Antes había que
     crear aquí un perfil «Rocco» que nunca se abriría, sólo para poder crear
     la casa (Gonzalo, 2026-09-20). */
  it("una casa se crea con un solo integrante, que eres tú", () => {
    const s = freshStore();
    const yo = s.getSnapshot().registry.profiles[0];

    const casa = s.createProfile("La casa", "shared", [yo.id]);

    expect(casa).not.toBeNull();
    expect(casa?.linkedProfileIds).toEqual([yo.id]);
    expect(s.getSnapshot().registry.profiles.filter((profile) => profile.kind === "personal")).toHaveLength(1);
  });

  it("empezar de cero en la casa: fija el corte y el saldo real de la común, y se deshace entero", () => {
    const s = freshStore();
    const yo = s.getSnapshot().registry.profiles[0];
    const otra = s.createProfile("Ale", "personal")!;
    s.createProfile("La casa", "shared", [yo.id, otra.id]);
    expect(s.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [yo.id, otra.id], openingAsOf: "2026-09-01" })).toBe(true);
    const comun = s.getSnapshot().document.accounts[0];

    expect(s.setHouseholdFreshStart({ date: "2026-11-30", commonAccountId: comun.id, commonBalanceMinor: 12_345 })).toBe(true);

    const doc = s.getSnapshot().document;
    expect(doc.preferences.householdFreshStartOn).toBe("2026-11-30");
    expect(doc.accounts[0].checkpoints).toEqual([expect.objectContaining({ date: "2026-11-29", balanceMinor: 12_345 })]);

    expect(s.setHouseholdFreshStart({})).toBe(true);
    expect(s.getSnapshot().document.preferences.householdFreshStartOn).toBeUndefined();
  });

  it("empezar de cero no existe en un libro personal", () => {
    const s = freshStore();
    expect(s.setHouseholdFreshStart({ date: "2026-11-30" })).toBe(false);
  });

  it("strips holder metadata from personal accounts and rejects invalid restored ownership", () => {
    const s = freshStore();
    const first = s.getSnapshot().registry.profiles[0];
    const second = s.createProfile("Alex", "personal")!;
    expect(s.upsertAccount({ name: "Cuenta privada", currency: "PEN", holderProfileIds: [first.id] })).toBe(true);
    expect(s.getSnapshot().document.accounts.at(-1)?.holderProfileIds).toBeUndefined();

    const shared = s.createProfile("Hogar", "shared", [first.id, second.id])!;
    expect(s.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [first.id, second.id] })).toBe(true);
    const current = s.getSnapshot().document;
    const invalid = { ...current, accounts: current.accounts.map((account) => ({ ...account, holderProfileIds: ["perfil-ajeno"] })) };
    expect(s.replaceActive(invalid)).toBe(false);
    expect(s.getSnapshot().registry.activeProfileId).toBe(shared.id);
    expect(s.getSnapshot().document.accounts[0].holderProfileIds).toEqual([first.id, second.id]);
  });
});

describe("store integrity guards", () => {
  const expenseInput = (amountMinor: number, extra: Record<string, unknown> = {}) => ({
    kind: "expense" as const,
    amountMinor,
    date: "2026-07-10",
    paymentMethod: "debit" as const,
    accountId: "acc-bank",
    categoryId: "food",
    behavior: "flexible" as const,
    ...extra
  });

  it("blocks deleting a card that still has debt", () => {
    const s = freshStore();
    s.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 100_000, closingDay: 15, dueDay: 5 });
    const cardId = s.getSnapshot().document.creditCards[0].id;
    s.addMovement({ kind: "expense", amountMinor: 20_000, date: "2026-07-10", paymentMethod: "credit", cardId, categoryId: "food", behavior: "flexible" });
    expect(s.removeCard(cardId)).toBe(false);
    expect(s.getSnapshot().document.creditCards.filter((c) => c.deletedAt == null)).toHaveLength(1);
    expect(s.getSnapshot().notice?.kind).toBe("blocked");
  });

  it("blocks an earmark reservation beyond the real balance", () => {
    const s = freshStore();
    s.addMovement({ kind: "income", amountMinor: 100_000, date: "2026-07-01", accountId: "acc-bank", sourceId: "src-salary" });
    s.upsertGoal({ name: "Viaje", currency: "PEN", funding: "earmark", backingAccountId: "acc-bank" });
    const goalId = s.getSnapshot().document.savingsGoals[0].id;
    expect(s.allocateSavings(goalId, 60_000, "2026-07-05")).toBe(true);
    expect(s.allocateSavings(goalId, 50_000, "2026-07-06")).toBe(false);
  });

  it("merges signed phone movements without accepting phone-owned entity changes", () => {
    const s = freshStore();
    const local = s.getSnapshot().document;
    const remoteMovement = { kind: "expense" as const, id: "phone-expense", amountMinor: 4_001, date: "2026-07-10", paymentMethod: "debit" as const, accountId: "acc-bank", categoryId: "food", behavior: "flexible" as const, createdAt: 10, updatedAt: 10 };
    const remote = { ...local, accounts: [], categories: [], movements: [remoteMovement], meta: { ...local.meta, updatedAt: local.meta.updatedAt + 10 } };

    expect(s.mergeRemoteMovements(remote)).toBe(true);
    expect(s.getSnapshot().document.movements).toContainEqual(remoteMovement);
    expect(s.getSnapshot().document.accounts).toEqual(local.accounts);
    expect(s.getSnapshot().document.categories).toEqual(local.categories);

    const invalid = { ...remote, movements: [{ ...remoteMovement, id: "bad-phone-expense", accountId: "missing", updatedAt: 20 }] };
    // Y7: el lote no se rechaza entero (eso trababa la sync para siempre);
    // el movimiento inválido queda fuera y se avisa.
    expect(s.mergeRemoteMovements(invalid)).toBe(true);
    expect(s.getSnapshot().document.movements.some((movement) => movement.id === "bad-phone-expense")).toBe(false);
    expect(s.getSnapshot().notice?.message).toMatch(/no se pudo aplicar/);
  });

  it("requires goal funding to come from the source account's real available money", () => {
    const s = freshStore();
    s.addMovement({ kind: "income", amountMinor: 100_000, date: "2026-07-01", accountId: "acc-bank", sourceId: "src-salary" });
    s.upsertGoal({ name: "Reserva", currency: "PEN", funding: "earmark", backingAccountId: "acc-bank" });
    const reserveId = s.getSnapshot().document.savingsGoals[0].id;
    expect(s.allocateSavings(reserveId, 60_000, "2026-07-05")).toBe(true);
    expect(s.getSnapshot().document.savingsAllocations[0].accountId).toBe("acc-bank");

    s.upsertGoal({ name: "Aporte", currency: "PEN", funding: "backed", backingAccountId: "acc-bank" });
    const backedId = s.getSnapshot().document.savingsGoals.find((goal) => goal.name === "Aporte")!.id;
    expect(s.addMovement({ kind: "transfer", amountMinor: 50_000, date: "2026-07-05", from: { kind: "account", id: "acc-bank" }, to: { kind: "savings", id: backedId }, goalId: backedId })).toBe(false);
    expect(s.getSnapshot().notice?.message).toContain("disponible real");
  });

  it("retires a funded earmark by releasing it to its traced source account", () => {
    const s = freshStore();
    s.addMovement({ kind: "income", amountMinor: 100_000, date: "2026-07-01", accountId: "acc-bank", sourceId: "src-salary" });
    s.upsertGoal({ name: "Prueba", currency: "PEN", funding: "earmark", backingAccountId: "acc-bank" });
    const goalId = s.getSnapshot().document.savingsGoals[0].id;
    expect(s.allocateSavings(goalId, 60_000, "2026-07-05")).toBe(true);
    // A hoy (D6): el «hoy» de julio que pasaba antes caía antes del ancla de la cuenta del store fresco.
    expect(availableReal(s.getSnapshot().document, "acc-bank")).toBe(40_000);

    expect(s.removeGoal(goalId)).toBe(true);
    const doc = s.getSnapshot().document;
    expect(doc.savingsGoals.find((goal) => goal.id === goalId)?.deletedAt).toBeDefined();
    expect(doc.savingsAllocations.filter((allocation) => allocation.goalId === goalId).map((allocation) => allocation.amountMinor)).toEqual([-60_000, 60_000]);
    expect(doc.savingsAllocations[0].accountId).toBe("acc-bank");
    expect(availableReal(doc, "acc-bank")).toBe(100_000);
  });

  it("retires a funded backed goal by returning money to its traced source account", () => {
    const s = freshStore();
    s.addMovement({ kind: "income", amountMinor: 100_000, date: "2026-07-01", accountId: "acc-bank", sourceId: "src-salary" });
    s.upsertGoal({ name: "Prueba", currency: "PEN", funding: "backed", backingAccountId: "acc-bank" });
    const goalId = s.getSnapshot().document.savingsGoals[0].id;
    expect(s.addMovement({ kind: "transfer", amountMinor: 30_000, date: "2026-07-05", from: { kind: "account", id: "acc-bank" }, to: { kind: "savings", id: goalId }, goalId })).toBe(true);
    expect(accountBalance(s.getSnapshot().document, "acc-bank")).toBe(70_000);

    expect(s.removeGoal(goalId)).toBe(true);
    const doc = s.getSnapshot().document;
    expect(doc.savingsGoals.find((goal) => goal.id === goalId)?.deletedAt).toBeDefined();
    expect(goalReserved(doc, goalId)).toBe(0);
    expect(accountBalance(doc, "acc-bank")).toBe(100_000);
    expect(doc.movements[0]).toMatchObject({ kind: "transfer", amountMinor: 30_000, from: { kind: "savings", id: goalId }, to: { kind: "account", id: "acc-bank" } });
    expect(doc.movements[0].note).toContain("Devolución al eliminar ahorro");
  });

  it("requires an explicit force flag to retire an old backed balance without provenance", () => {
    const s = freshStore();
    s.upsertGoal({ name: "Prueba antigua", currency: "PEN", funding: "backed" });
    const current = s.getSnapshot().document;
    const goalId = current.savingsGoals[0].id;
    expect(s.replaceActive({
      ...current,
      movements: [{
        kind: "transfer",
        id: "legacy-untraceable-goal-funding",
        amountMinor: 30_000,
        date: "2026-07-05",
        from: { kind: "account", id: "cuenta-antigua", profileId: "otro-perfil" },
        to: { kind: "savings", id: goalId },
        goalId,
        createdAt: Date.now(),
        updatedAt: Date.now()
      }]
    })).toBe(true);

    expect(s.removeGoal(goalId)).toBe(false);
    expect(s.removeGoal(goalId, { forceUntraceable: true })).toBe(true);
    expect(s.getSnapshot().document.savingsGoals.find((goal) => goal.id === goalId)?.deletedAt).toBeDefined();
    expect(s.getSnapshot().document.movements[0].deletedAt).toBeUndefined();
    expect(s.getSnapshot().notice?.message).toContain("no tenía cuenta de origen");
  });

  it("blocks card overpayment before it can create negative debt", () => {
    const s = freshStore();
    s.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 100_000, openingDebtMinor: 20_000, closingDay: 15, dueDay: 5 });
    const cardId = s.getSnapshot().document.creditCards[0].id;
    expect(s.addMovement({ kind: "transfer", amountMinor: 20_001, date: "2026-07-10", from: { kind: "account", id: "acc-bank" }, to: { kind: "card", id: cardId } })).toBe(false);
    expect(s.getSnapshot().document.movements).toHaveLength(0);
  });

  it("accepts separate PEN and USD payments for one multi-currency card", () => {
    const s = freshStore();
    s.upsertAccount({ name: "Cuenta USD", currency: "USD" });
    s.upsertCard({ name: "Visa multimoneda", currency: "PEN", currencies: ["PEN", "USD"], creditLineCurrency: "USD", creditLimitMinor: 55_000, closingDay: 15, dueDay: 5 });
    const doc = s.getSnapshot().document;
    const cardId = doc.creditCards[0].id;
    const usdAccountId = doc.accounts.find((account) => account.currency === "USD")!.id;

    expect(s.addMovement({ kind: "expense", amountMinor: 20_000, date: "2026-07-10", paymentMethod: "credit", cardId, cardCurrency: "PEN", categoryId: "food", behavior: "flexible" })).toBe(true);
    expect(s.addMovement({ kind: "expense", amountMinor: 10_000, date: "2026-07-10", paymentMethod: "credit", cardId, cardCurrency: "USD", categoryId: "food", behavior: "flexible" })).toBe(true);
    expect(s.addMovement({ kind: "transfer", amountMinor: 5_000, date: "2026-07-11", from: { kind: "account", id: "acc-bank" }, to: { kind: "card", id: cardId, currency: "PEN" } })).toBe(true);
    expect(s.addMovement({ kind: "transfer", amountMinor: 4_000, date: "2026-07-11", from: { kind: "account", id: usdAccountId }, to: { kind: "card", id: cardId, currency: "USD" } })).toBe(true);
    expect(s.addMovement({ kind: "transfer", amountMinor: 6_001, date: "2026-07-12", from: { kind: "account", id: usdAccountId }, to: { kind: "card", id: cardId, currency: "USD" } })).toBe(false);
  });

  it("rejects a currency lane that the card does not support", () => {
    const s = freshStore();
    s.upsertCard({ name: "Visa multimoneda", currency: "PEN", currencies: ["PEN", "USD"], creditLineCurrency: "USD", creditLimitMinor: 55_000, closingDay: 15, dueDay: 5 });
    const cardId = s.getSnapshot().document.creditCards[0].id;
    expect(s.addMovement({ kind: "expense", amountMinor: 10_000, date: "2026-07-10", paymentMethod: "credit", cardId, cardCurrency: "EUR", categoryId: "food", behavior: "flexible" })).toBe(false);
  });

  it("persists a semantic color selected for a card or account", () => {
    const adapter = new MemoryAdapter();
    const s = new FlowStore(adapter);
    s.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 100_000, closingDay: 15, dueDay: 5 });
    const card = s.getSnapshot().document.creditCards[0];
    const account = s.getSnapshot().document.accounts.find((item) => item.id === "acc-bank")!;

    s.upsertCard({ id: card.id, name: card.name, currency: card.currency, colorRole: "leisure" });
    s.upsertAccount({ id: account.id, name: account.name, currency: account.currency, colorRole: "food" });

    const restored = new FlowStore(adapter).getSnapshot().document;
    expect(restored.creditCards.find((item) => item.id === card.id)?.colorRole).toBe("leisure");
    expect(restored.accounts.find((item) => item.id === account.id)?.colorRole).toBe("food");
  });

  it("blocks unbacked earmarks and over-release", () => {
    const s = freshStore();
    s.upsertGoal({ name: "Sin cuenta", currency: "PEN", funding: "earmark" });
    const unbackedId = s.getSnapshot().document.savingsGoals[0].id;
    expect(s.allocateSavings(unbackedId, 10_000, "2026-07-05")).toBe(false);

    s.upsertGoal({ name: "Con cuenta", currency: "PEN", funding: "earmark", backingAccountId: "acc-bank" });
    const backedId = s.getSnapshot().document.savingsGoals.find((goal) => goal.name === "Con cuenta")!.id;
    expect(s.allocateSavings(backedId, -1, "2026-07-06")).toBe(false);
  });

  it("does not orphan subcategories when removing their parent", () => {
    const s = freshStore();
    s.upsertCategoryGroup({ name: "Padre" });
    const groupId = s.getSnapshot().document.categoryGroups[0].id;
    s.upsertCategory({ name: "Hija", groupId });
    expect(s.removeCategoryGroup(groupId)).toBe(false);
    expect(s.getSnapshot().document.categoryGroups[0].deletedAt).toBeUndefined();
  });

  it("enforces the aggregate refund ceiling while allowing an in-place edit", () => {
    const s = freshStore();
    expect(s.addMovement(expenseInput(10_000))).toBe(true);
    const originalId = s.getSnapshot().document.movements[0].id;
    expect(s.addMovement(expenseInput(6_000, { refundOf: originalId }))).toBe(true);
    const refundId = s.getSnapshot().document.movements[0].id;

    expect(s.addMovement(expenseInput(4_001, { refundOf: originalId }))).toBe(false);
    expect(s.editMovement(refundId, expenseInput(10_000, { refundOf: originalId }))).toBe(true);
    expect(s.addMovement(expenseInput(1, { refundOf: originalId }))).toBe(false);
  });

  it("rejects chained, cross-currency, and recategorized refunds", () => {
    const s = freshStore();
    expect(s.addMovement(expenseInput(10_000))).toBe(true);
    const originalId = s.getSnapshot().document.movements[0].id;
    expect(s.addMovement(expenseInput(2_000, { refundOf: originalId }))).toBe(true);
    const refundId = s.getSnapshot().document.movements[0].id;

    expect(s.addMovement(expenseInput(1_000, { refundOf: refundId }))).toBe(false);
    s.upsertAccount({ name: "Cuenta USD", currency: "USD" });
    const usdAccountId = s.getSnapshot().document.accounts.find((account) => account.currency === "USD")!.id;
    expect(s.addMovement(expenseInput(1_000, { refundOf: originalId, accountId: usdAccountId }))).toBe(false);
    s.upsertCategory({ name: "Otra" });
    const otherCategoryId = s.getSnapshot().document.categories.find((category) => category.name === "Otra")!.id;
    expect(s.addMovement(expenseInput(1_000, { refundOf: originalId, categoryId: otherCategoryId }))).toBe(false);
  });

  it("keeps an original expense while live refunds still depend on it", () => {
    const s = freshStore();
    expect(s.addMovement(expenseInput(10_000))).toBe(true);
    const originalId = s.getSnapshot().document.movements[0].id;
    expect(s.addMovement(expenseInput(2_000, { refundOf: originalId }))).toBe(true);

    expect(s.removeMovement(originalId)).toBe(false);
    expect(s.getSnapshot().document.movements.find((movement) => movement.id === originalId)?.deletedAt).toBeUndefined();
    expect(s.getSnapshot().notice?.kind).toBe("blocked");
  });

  it("blocks editing an original expense when the change would invalidate its refunds", () => {
    const s = freshStore();
    expect(s.addMovement(expenseInput(10_000))).toBe(true);
    const originalId = s.getSnapshot().document.movements[0].id;
    expect(s.addMovement(expenseInput(6_000, { refundOf: originalId }))).toBe(true);

    expect(s.editMovement(originalId, expenseInput(5_999))).toBe(false);
    expect(s.getSnapshot().document.movements.find((movement) => movement.id === originalId)?.amountMinor).toBe(10_000);
    expect(s.getSnapshot().notice?.kind).toBe("blocked");
  });

  it("normalizes ownership metadata for shared and personal goals", () => {
    const s = freshStore();
    s.upsertGoal({ name: "Compartida", currency: "PEN", shared: true, ownerProfileId: "foreign", participantProfileIds: ["p2", "p2"] });
    const shared = s.getSnapshot().document.savingsGoals[0];
    expect(shared.ownerProfileId).toBe(s.getSnapshot().document.profileId);
    expect(shared.participantProfileIds).toEqual([s.getSnapshot().document.profileId, "p2"]);

    s.upsertGoal({ ...shared, shared: false, name: shared.name, currency: shared.currency });
    const personal = s.getSnapshot().document.savingsGoals[0];
    expect(personal.shared).toBeUndefined();
    expect(personal.ownerProfileId).toBeUndefined();
    expect(personal.participantProfileIds).toBeUndefined();
  });

  it("rejects a goal backed by an account in another currency", () => {
    const s = freshStore();
    s.upsertAccount({ name: "Cuenta USD", currency: "USD" });
    const usdAccountId = s.getSnapshot().document.accounts.find((account) => account.currency === "USD")!.id;
    s.upsertGoal({ name: "Meta PEN", currency: "PEN", funding: "earmark", backingAccountId: usdAccountId });
    expect(s.getSnapshot().document.savingsGoals).toHaveLength(0);
    expect(s.getSnapshot().notice?.kind).toBe("blocked");
  });

  it("validates the effective account when a partial goal update changes currency", () => {
    const s = freshStore();
    s.upsertGoal({ name: "Meta PEN", currency: "PEN", funding: "earmark", backingAccountId: "acc-bank" });
    const goal = s.getSnapshot().document.savingsGoals[0];
    s.upsertGoal({ id: goal.id, name: goal.name, currency: "USD" });
    expect(s.getSnapshot().document.savingsGoals[0].currency).toBe("PEN");
    expect(s.getSnapshot().notice?.kind).toBe("blocked");
  });

  it("does not restore a refund when doing so would exceed the original", () => {
    const s = freshStore();
    expect(s.addMovement(expenseInput(10_000))).toBe(true);
    const originalId = s.getSnapshot().document.movements[0].id;
    expect(s.addMovement(expenseInput(6_000, { refundOf: originalId }))).toBe(true);
    const firstRefundId = s.getSnapshot().document.movements[0].id;
    expect(s.removeMovement(firstRefundId)).toBe(true);
    expect(s.addMovement(expenseInput(5_000, { refundOf: originalId }))).toBe(true);

    expect(s.restoreMovement(firstRefundId)).toBe(false);
    expect(s.getSnapshot().document.movements.find((movement) => movement.id === firstRefundId)?.deletedAt).toBeDefined();
  });

  it("rejects an imported document with invalid aggregate refunds", () => {
    const s = freshStore();
    expect(s.addMovement(expenseInput(10_000))).toBe(true);
    const originalId = s.getSnapshot().document.movements[0].id;
    expect(s.addMovement(expenseInput(6_000, { refundOf: originalId }))).toBe(true);
    const current = s.getSnapshot().document;
    const refundId = current.movements[0].id;
    const invalid = { ...current, movements: current.movements.map((movement) => movement.id === refundId ? { ...movement, amountMinor: 10_001 } : movement) };

    expect(s.replaceActive(invalid)).toBe(false);
    expect(s.getSnapshot().document.movements.find((movement) => movement.id === refundId)?.amountMinor).toBe(6_000);
  });

  it("normalizes shared-goal ownership when replacing the active document", () => {
    const s = freshStore();
    const current = s.getSnapshot().document;
    const sharedGoal = { id: "goal-imported", name: "Importada", currency: "PEN", targetAmountMinor: 10_000, targetMode: "fixed" as const, funding: "earmark" as const, shared: true, colorRole: "savings" as const, iconKey: "goal" as const, updatedAt: Date.now() };
    expect(s.replaceActive({ ...current, savingsGoals: [sharedGoal] })).toBe(true);
    expect(s.getSnapshot().document.savingsGoals[0]).toMatchObject({ ownerProfileId: current.profileId, participantProfileIds: [current.profileId] });
  });

  /* Antes se rechazaba el libro ENTERO: si las dos personas de la casa anotaban
     la misma devolución a la vez, ese aparato no volvía a sincronizar. Ahora
     entra todo lo demás y se retira la que no cabe. */
  it("does not let a remote refund that exceeds the original stay alive", () => {
    const s = freshStore();
    expect(s.addMovement(expenseInput(10_000))).toBe(true);
    const originalId = s.getSnapshot().document.movements[0].id;
    expect(s.addMovement(expenseInput(6_000, { refundOf: originalId }))).toBe(true);
    const current = s.getSnapshot().document;
    const remoteRefund = { ...current.movements[0], id: "remote-refund", amountMinor: 5_000, updatedAt: Date.now() + 10_000 };
    const remote = { ...current, movements: [remoteRefund, ...current.movements], meta: { ...current.meta, updatedAt: Date.now() + 10_000 } };

    expect(s.mergeRemote(remote)).toBe(true);
    const refunds = s.getSnapshot().document.movements.filter((movement) => movement.kind === "expense" && movement.refundOf === originalId && movement.deletedAt == null);
    expect(refunds.reduce((sum, movement) => sum + movement.amountMinor, 0)).toBeLessThanOrEqual(10_000);
    expect(refunds).toHaveLength(1);
  });

  it("rejects corrupt prospective documents across ledger, goal, allocation, and recurrence references", () => {
    const corruptions: Array<(document: ProfileDocument) => ProfileDocument> = [
      (document) => ({ ...document, movements: [{ kind: "income", id: "bad-income", amountMinor: 100, date: "2026-07-01", accountId: "missing-account", sourceId: "src-salary", createdAt: 1, updatedAt: 1 }] }),
      (document) => ({ ...document, movements: [{ kind: "expense", id: "bad-expense", amountMinor: 100, date: "2026-07-01", paymentMethod: "debit", accountId: "acc-bank", categoryId: "missing-category", behavior: "flexible", createdAt: 1, updatedAt: 1 }] }),
      (document) => ({ ...document, movements: [{ kind: "transfer", id: "bad-transfer", amountMinor: 100, date: "2026-07-01", from: { kind: "account", id: "acc-bank" }, to: { kind: "card", id: "missing-card" }, createdAt: 1, updatedAt: 1 }] }),
      (document) => ({ ...document, savingsGoals: [{ id: "bad-goal", name: "Meta rota", currency: "PEN", targetAmountMinor: 1_000, targetMode: "fixed", funding: "earmark", backingAccountId: "missing-account", colorRole: "savings", iconKey: "goal", updatedAt: 1 }] }),
      (document) => ({ ...document, savingsAllocations: [{ id: "bad-allocation", goalId: "missing-goal", accountId: "acc-bank", amountMinor: 100, date: "2026-07-01", updatedAt: 1 }] }),
      (document) => ({ ...document, recurringRules: [{ id: "bad-rule", label: "Regla rota", type: "expense", amountMinor: 100, cadence: "monthly", categoryId: "missing-category", paymentMethod: "debit", accountId: "acc-bank", startDate: "2026-07-01", updatedAt: 1 }] }),
      (document) => ({ ...document, movements: [{ kind: "expense", id: "bad-rule-link", amountMinor: 100, date: "2026-07-01", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "fixed", recurringRuleId: "missing-rule", createdAt: 1, updatedAt: 1 }] })
    ];

    for (const corrupt of corruptions) {
      const s = freshStore();
      const before = s.getSnapshot().document;
      expect(s.replaceActive(corrupt(structuredClone(before)))).toBe(false);
      expect(s.getSnapshot().document).toBe(before);
      expect(s.getSnapshot().notice?.kind).toBe("blocked");
      expect(s.getSnapshot().notice?.message).toBeTruthy();
    }
  });
});

// ADR-0005 case 2. The point of the two legs is a privacy boundary, not bookkeeping
// convenience: the shared book must learn who contributed and how much, and nothing
// about the private account the money left.
describe("contribution to a shared profile", () => {
  const setup = () => {
    const store = freshStore();
    const mine = store.getSnapshot().registry.activeProfileId;
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")?.id
      ?? (store.createProfile("Rocco", "personal"), store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id);
    store.createProfile("Casa", "shared", [mine, rocco]);
    const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    expect(store.switchProfile(casa)).toBe(true);
    expect(store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [mine, rocco] })).toBe(true);
    const comun = store.getSnapshot().document.accounts.find((a) => a.name === "Cuenta común")!.id;
    expect(store.switchProfile(mine)).toBe(true);
    return { store, mine, casa, comun };
  };

  it("writes both legs under one id, and the shared leg never names the private account's balance", () => {
    const { store, mine, casa, comun } = setup();
    const from = store.getSnapshot().document.accounts[0].id;

    expect(store.addContribution({ amountMinor: 186_900, date: "2026-09-30", fromAccountId: from, toProfileId: casa, toAccountId: comun })).toBe(true);

    const privateLeg = store.getSnapshot().document.movements[0];
    expect(privateLeg.kind).toBe("transfer");
    expect(privateLeg.kind === "transfer" && privateLeg.to.profileId).toBe(casa);

    expect(store.switchProfile(casa)).toBe(true);
    const sharedDoc = store.getSnapshot().document;
    const sharedLeg = sharedDoc.movements[0];
    expect(sharedLeg.linkId).toBe(privateLeg.linkId);
    expect(sharedLeg.kind === "transfer" && sharedLeg.from.profileId).toBe(mine);
    // The opaque handle: the house learns WHO contributed, never from which account.
    expect(sharedLeg.kind === "transfer" && sharedLeg.from.id).toBe(mine);
    expect(sharedLeg.kind === "transfer" && sharedLeg.from.id).not.toBe(from);
    // The joint account received it; the private account is foreign here and untouched.
    expect(accountBalance(sharedDoc, comun)).toBe(186_900);
    expect(accountBalance(sharedDoc, from)).toBe(0);
  });

  it("can be recorded from the house's own book, for the other member", () => {
    const { store, mine, casa, comun } = setup();
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    expect(store.switchProfile(rocco)).toBe(true);
    const roccoAccount = store.getSnapshot().document.accounts[0].id;
    expect(store.switchProfile(casa)).toBe(true);

    expect(store.addContribution({
      amountMinor: 50_000, date: "2026-09-30", fromAccountId: roccoAccount,
      fromProfileId: rocco, toProfileId: casa, toAccountId: comun
    })).toBe(true);

    const shared = store.getSnapshot().document;
    expect(accountBalance(shared, comun)).toBe(50_000);
    expect(shared.movements[0].kind === "transfer" && shared.movements[0].from.id).toBe(rocco);
    expect(mine).not.toBe(rocco);
  });

  /* Depositar el 28 lo del ciclo que abre el 1 se leía como el doble en
     diciembre y «no llegó» en enero. */
  it("un abono adelantado cuenta para el ciclo que viene, y se puede cambiar", () => {
    const { store, mine, casa, comun } = setup();
    const from = store.getSnapshot().document.accounts[0].id;
    expect(store.switchProfile(casa)).toBe(true);
    const { categories } = store.getSnapshot().document;
    expect(store.upsertRecurringRule({ label: "Alquiler", type: "expense", amountMinor: 200_000, dueDay: 5, cadence: "monthly", startDate: "2026-11-01", categoryId: categories[0].id } as Parameters<typeof store.upsertRecurringRule>[0])).toBeTruthy();
    expect(store.switchProfile(mine)).toBe(true);
    const deposita = (date: string) => expect(store.addContribution({ amountMinor: 100_000, date, fromAccountId: from, toProfileId: casa, toAccountId: comun })).toBe(true);
    deposita("2026-12-02");
    deposita("2026-12-28");
    const libro = () => store.documentOf(casa)!;
    const ids = store.getSnapshot().registry.profiles.find((p) => p.id === casa)!.linkedProfileIds!;
    expect(householdContributions(libro(), "2026-12", ids).map((c) => c.date)).toEqual(["2026-12-02"]);
    const [adelantado] = householdContributions(libro(), "2027-01", ids);
    expect(adelantado).toMatchObject({ date: "2026-12-28", early: true });

    expect(store.switchProfile(casa)).toBe(true);
    const cambia = (over: object) => expect(store.editHouseholdContribution({ movementId: adelantado.movementId, fromAccountId: from, amountMinor: 100_000, date: "2026-12-28", ...over })).toBe(true);
    cambia({ note: "abono" }); // sin decir ciclo, se queda como estaba
    expect(householdContributions(libro(), "2027-01", ids)).toHaveLength(1);
    cambia({ houseCycle: "2026-12" });
    expect(householdContributions(libro(), "2026-12", ids)).toHaveLength(2);
    cambia({ houseCycle: "2027-01" });
    cambia({ date: "2026-12-10" }); // lejos del siguiente, vuelve al de su fecha
    expect(householdContributions(libro(), "2026-12", ids)).toHaveLength(2);
  });

  it("takes the money out of the private account without the shared book seeing it", () => {
    const { store, casa, comun } = setup();
    const from = store.getSnapshot().document.accounts[0].id;
    const before = accountBalance(store.getSnapshot().document, from);

    expect(store.addContribution({ amountMinor: 50_000, date: "2026-09-30", fromAccountId: from, toProfileId: casa, toAccountId: comun })).toBe(true);

    expect(accountBalance(store.getSnapshot().document, from)).toBe(before - 50_000);
  });

  it("refuses a contribution aimed at the profile it is standing in", () => {
    const { store, mine, comun } = setup();
    const from = store.getSnapshot().document.accounts[0].id;

    expect(store.addContribution({ amountMinor: 1_000, date: "2026-09-30", fromAccountId: from, toProfileId: mine, toAccountId: comun })).toBe(false);
  });

  it("refuses when the receiving profile does not exist", () => {
    const { store, comun } = setup();
    const from = store.getSnapshot().document.accounts[0].id;

    expect(store.addContribution({ amountMinor: 1_000, date: "2026-09-30", fromAccountId: from, toProfileId: "p-inexistente", toAccountId: comun })).toBe(false);
  });
});

// ADR-0005 case 3. A house expense someone advanced with their own money: the shared
// book learns who is owed and nothing about how they paid; the payer's own book learns
// what really happened to their money, which is not the same thing for a card as for cash.
describe("household advance", () => {
  const setup = () => {
    const store = freshStore();
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Rocco", "personal");
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    store.createProfile("Casa", "shared", [mine, rocco]);
    const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    expect(store.switchProfile(mine)).toBe(true);
    const myAccount = store.getSnapshot().document.accounts[0].id;
    /* La categoría de la casa se resuelve POR NOMBRE desde el libro de la casa,
       no con un id semilla escrito a mano. Hasta el 2026-09-20 los dos libros
       nacían con los mismos ids (`food`, `housing`…) y estas pruebas pasaban un
       id personal al libro compartido sin enterarse — exactamente el
       acoplamiento que escondía el fallo que arregla F1. Resolverlo por nombre
       las hace fieles y ya no se rompen cuando los ids cambian. */
    const casaCategory = (name: string) => store.householdCategories(casa).find((c) => c.name === name)!.id;
    return { store, mine, rocco, casa, myAccount, casaCategory };
  };
  const cashBoxOf = (doc: ProfileDocument) => doc.accounts.find((a) => a.liquidity === "caja");

  it("leaves the cash box at zero and says who the house owes, without naming the account", () => {
    const { store, mine, casa, myAccount, casaCategory } = setup();

    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 30_000, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    })).toBe(true);

    expect(store.switchProfile(casa)).toBe(true);
    const shared = store.getSnapshot().document;
    const box = cashBoxOf(shared)!;
    expect(accountBalance(shared, box.id)).toBe(0);

    const replenish = shared.movements.find((m) => m.kind === "transfer")!;
    expect(replenish.kind === "transfer" && replenish.from.id).toBe(mine);       // the member, not their account
    expect(replenish.kind === "transfer" && replenish.from.profileId).toBe(mine);
    const expense = shared.movements.find((m) => m.kind === "expense")!;
    expect(expense.paidBy).toBe(mine);
    expect(expense.kind === "expense" && expense.accountId).toBe(box.id);
    expect(expense.linkId).toBe(replenish.linkId);
  });

  /* Las pruebas de arriba pasan porque un perfil recién creado trae las MISMAS
   * categorías semilla en los dos libros, así que "food" existe en ambos. En cuanto
   * la casa crea las suyas —«Antonia», «Limpieza», que es lo que el producto le
   * ofrece hacer— los ids dejan de coincidir, y ahí es donde esto se rompía.
   * Medido en el navegador el 2026-09-19: el gasto de la casa pagado con débito era
   * IMPOSIBLE de registrar, con «La categoría no existe o está archivada». */
  it("acepta una categoría que sólo existe en el libro de la casa", () => {
    const { store, mine, casa, myAccount } = setup();
    expect(store.switchProfile(casa)).toBe(true);
    expect(store.upsertCategory({ name: "Antonia", colorRole: "other", iconKey: "other" })).toBe(true);
    const houseOnly = store.getSnapshot().document.categories.find((c) => c.name === "Antonia")!.id;
    expect(store.switchProfile(mine)).toBe(true);
    expect(store.getSnapshot().document.categories.some((c) => c.id === houseOnly)).toBe(false);

    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 8_800, date: "2026-09-10",
      sharedCategoryId: houseOnly, behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    })).toBe(true);
  });

  /* EL CASO REAL, y el que rompía: la pantalla ofrece MIS categorías porque estoy en
   * mi perfil, y manda ese id como categoría de la casa. Si la casa tiene las suyas,
   * el id no existe allí y el adelanto entero se rechaza. */
  it("una categoría que existe SÓLO en mi libro no puede clasificar el gasto de la casa", () => {
    const { store, mine, casa, myAccount } = setup();
    expect(store.upsertCategory({ name: "Mi hobby", colorRole: "other", iconKey: "other" })).toBe(true);
    const mineOnly = store.getSnapshot().document.categories.find((c) => c.name === "Mi hobby")!.id;
    expect(store.switchProfile(casa)).toBe(true);
    expect(store.getSnapshot().document.categories.some((c) => c.id === mineOnly)).toBe(false);
    expect(store.switchProfile(mine)).toBe(true);

    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 8_800, date: "2026-09-10",
      sharedCategoryId: mineOnly, behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    })).toBe(false);
    expect(store.getSnapshot().notice?.message).toMatch(/categoría/i);
  });

  /* Medido en el navegador el 2026-09-19: borrar el gasto de la casa desde el libro
   * compartido deja viva su pierna de reposición y la pierna del que adelantó. La
   * caja —cuyo invariante madre es valer CERO en toda fecha (ADR-0009)— se queda
   * con el adelanto sin el gasto que lo justificaba, y quien puso la plata sigue
   * figurando como que adelantó algo que la casa ya no reconoce. El aviso dice
   * «el balance y los reportes fueron recalculados», que es tranquilizador y falso. */
  it("borrar el gasto borra el hecho entero y la caja sigue en cero", () => {
    const { store, mine, casa, myAccount, casaCategory } = setup();
    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 5_500, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    })).toBe(true);
    expect(store.switchProfile(casa)).toBe(true);
    const box = store.getSnapshot().document.accounts.find((a) => a.liquidity === "caja")!;
    const spend = store.getSnapshot().document.movements.find((m) => m.kind === "expense")!;

    expect(store.removeMovement(spend.id)).toBe(true);

    const after = store.getSnapshot().document;
    expect(after.movements.filter((m) => m.deletedAt == null)).toHaveLength(0);
    expect(accountBalance(after, box.id)).toBe(0);
  });

  it("y devuelve su plata a quien la puso, en su propio libro", () => {
    const { store, mine, casa, myAccount, casaCategory } = setup();
    const before = accountBalance(store.getSnapshot().document, myAccount);
    store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 5_500, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    });
    expect(store.switchProfile(casa)).toBe(true);
    const spend = store.getSnapshot().document.movements.find((m) => m.kind === "expense")!;
    store.removeMovement(spend.id);

    expect(store.switchProfile(mine)).toBe(true);
    // Si su pierna sobreviviera, habría pagado 55 que la casa ya no reconoce.
    expect(accountBalance(store.getSnapshot().document, myAccount)).toBe(before);
  });

  /* El hermano del borrado: `editMovement` reemplaza el movimiento por el input y
   * no mira `linkId`. Editar el gasto de la casa podía dejar la otra pierna con el
   * monto viejo —caja descuadrada— y de paso perder el vínculo y a quién pagó. */
  it("editar sin tocar el monto conserva quién puso la plata y el vínculo", () => {
    const { store, mine, casa, myAccount, casaCategory } = setup();
    store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 5_500, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    });
    expect(store.switchProfile(casa)).toBe(true);
    const box = store.getSnapshot().document.accounts.find((a) => a.liquidity === "caja")!;
    const spend = store.getSnapshot().document.movements.find((m) => m.kind === "expense")!;

    expect(store.editMovement(spend.id, {
      kind: "expense", amountMinor: 5_500, date: spend.date, note: "Mercado, corregido",
      paymentMethod: "debit", accountId: box.id, categoryId: casaCategory("Mercado"), behavior: "fixed"
    })).toBe(true);

    const edited = store.getSnapshot().document.movements.find((m) => m.id === spend.id)!;
    expect(edited.note).toBe("Mercado, corregido");
    expect(edited.kind === "expense" && edited.behavior).toBe("fixed");
    expect(edited.kind === "expense" && edited.paidBy).toBe(mine);
    expect(edited.linkId).toBe(spend.linkId);
    expect(accountBalance(store.getSnapshot().document, box.id)).toBe(0);
  });

  /* El camino REAL del formulario, que mi primera reparación no cubría:
   * `buildMovementInput` emite `paidBy: form.paidBy || undefined`, así que la
   * clave llega presente y en `undefined`. Un spread la tomaba por buena y
   * borraba el valor. La prueba de arriba pasaba porque omitía la clave. */
  it("un `paidBy: undefined` del formulario no borra a quién puso la plata", () => {
    const { store, mine, casa, myAccount, casaCategory } = setup();
    store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 5_500, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    });
    expect(store.switchProfile(casa)).toBe(true);
    const box = store.getSnapshot().document.accounts.find((a) => a.liquidity === "caja")!;
    const spend = store.getSnapshot().document.movements.find((m) => m.kind === "expense")!;

    expect(store.editMovement(spend.id, {
      kind: "expense", amountMinor: 5_500, date: spend.date, note: "Con nota",
      paymentMethod: "debit", accountId: box.id, categoryId: casaCategory("Mercado"), behavior: "flexible",
      paidBy: undefined, split: undefined
    })).toBe(true);

    const edited = store.getSnapshot().document.movements.find((m) => m.id === spend.id)!;
    expect(edited.kind === "expense" && edited.paidBy).toBe(mine);
    expect(edited.linkId).toBe(spend.linkId);
  });

  it("no deja cambiar el monto de una sola pierna, y dice por dónde ir", () => {
    const { store, mine, casa, myAccount, casaCategory } = setup();
    store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 5_500, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    });
    expect(store.switchProfile(casa)).toBe(true);
    const box = store.getSnapshot().document.accounts.find((a) => a.liquidity === "caja")!;
    const spend = store.getSnapshot().document.movements.find((m) => m.kind === "expense")!;

    expect(store.editMovement(spend.id, {
      kind: "expense", amountMinor: 9_900, date: spend.date,
      paymentMethod: "debit", accountId: box.id, categoryId: casaCategory("Mercado"), behavior: "flexible"
    })).toBe(false);

    expect(store.getSnapshot().notice?.message).toMatch(/en tu perfil y en la casa/);
    expect(accountBalance(store.getSnapshot().document, box.id)).toBe(0);
  });

  it("rechaza una categoría que no existe en NINGUNO de los dos libros", () => {
    const { store, mine, casa, myAccount } = setup();

    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 8_800, date: "2026-09-10",
      sharedCategoryId: "no-existe-en-ningun-lado", behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    })).toBe(false);
  });

  it("takes the money out of the payer's account today when it was debit", () => {
    const { store, mine, casa, myAccount, casaCategory } = setup();
    const before = accountBalance(store.getSnapshot().document, myAccount);

    store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 30_000, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    });

    expect(accountBalance(store.getSnapshot().document, myAccount)).toBe(before - 30_000);
  });

  it("raises the card's debt instead, when it was credit: nothing left the account", () => {
    const { store, mine, casa, myAccount, casaCategory } = setup();
    expect(store.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 800_000, closingDay: 15, dueDay: 5, openingDebtMinor: 0, openingAsOf: "2026-09-01" })).toBe(true);
    const card = store.getSnapshot().document.creditCards[0].id;
    const before = accountBalance(store.getSnapshot().document, myAccount);

    store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 30_000, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", instrument: { method: "credit", cardId: card }
    });

    const mineDoc = store.getSnapshot().document;
    expect(accountBalance(mineDoc, myAccount)).toBe(before);
    expect(cardDebt(mineDoc, card)).toBe(30_000);
    expect(mineDoc.movements.find((m) => m.kind === "expense" && m.advanceFor === casa)).toBeTruthy();
  });

  it("refuses an advance from somebody who is not a member of the house", () => {
    const { store, casa, myAccount, casaCategory } = setup();
    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: "p-ajeno", amountMinor: 1_000, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    })).toBe(false);
  });

  it("refuses to aim an advance at a personal profile", () => {
    const { store, mine, rocco, myAccount, casaCategory } = setup();
    expect(store.addHouseholdAdvance({
      sharedProfileId: rocco, payerProfileId: mine, amountMinor: 1_000, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    })).toBe(false);
  });

  it("keeps the cash box at zero over a run of advances, which is its whole job", () => {
    const { store, mine, casa, myAccount, casaCategory } = setup();
    for (let i = 1; i <= 12; i += 1) {
      store.addHouseholdAdvance({
        sharedProfileId: casa, payerProfileId: mine, amountMinor: i * 733, date: `2026-09-${String(i).padStart(2, "0")}`,
        sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
      });
    }

    store.switchProfile(casa);
    const shared = store.getSnapshot().document;
    const box = cashBoxOf(shared)!;
    expect(accountBalance(shared, box.id)).toBe(0);
    expect(accountBalance(shared, box.id, "2026-09-07")).toBe(0);
  });
});

// ADR-0005 case 4. Paying somebody back is not the house spending money again: it
// already spent it when they fronted it. So it is a transfer, and the month's spending
// must not move at all.
describe("household settlement", () => {
  const setup = () => {
    const store = freshStore();
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Rocco", "personal");
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    store.createProfile("Casa", "shared", [mine, rocco]);
    const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    expect(store.switchProfile(casa)).toBe(true);
    expect(store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [mine, rocco], openingBalanceMinor: 400_000, openingAsOf: "2026-09-01" })).toBe(true);
    const comun = store.getSnapshot().document.accounts.find((a) => a.name === "Cuenta común")!.id;
    expect(store.switchProfile(mine)).toBe(true);
    expect(store.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 800_000, closingDay: 15, dueDay: 5, openingDebtMinor: 200_000, openingAsOf: "2026-09-01" })).toBe(true);
    const card = store.getSnapshot().document.creditCards[0].id;
    const casaCategory = (name: string) => store.householdCategories(casa).find((c) => c.name === name)!.id;
    return { store, mine, casa, comun, card, casaCategory };
  };

  it("pays his card from the joint account as ONE act, and his debt falls", () => {
    const { store, mine, casa, comun, card } = setup();

    expect(store.addHouseholdSettlement({
      sharedProfileId: casa, memberProfileId: mine, amountMinor: 150_000,
      date: "2026-10-05", fromAccountId: comun, target: { kind: "card", id: card }
    })).toBe(true);

    expect(cardDebt(store.getSnapshot().document, card)).toBe(50_000);
    const privateLeg = store.getSnapshot().document.movements[0];

    expect(store.switchProfile(casa)).toBe(true);
    const shared = store.getSnapshot().document;
    expect(accountBalance(shared, comun)).toBe(250_000);
    expect(shared.movements[0].linkId).toBe(privateLeg.linkId);
    // The house learns WHO was paid back, never onto which card it landed.
    const sharedLeg = shared.movements[0];
    expect(sharedLeg.kind === "transfer" && sharedLeg.to.id).toBe(mine);
    expect(sharedLeg.kind === "transfer" && sharedLeg.to.id).not.toBe(card);
    // Settling is not spending: the house's month must not move.
    expect(totals(shared, "2026-10").expenseAccrualMinor.PEN ?? 0).toBe(0);
  });

  it("refuses to settle out of the cash box, which is always zero", () => {
    const { store, mine, casa, card, casaCategory } = setup();
    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 10_000, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", instrument: { method: "credit", cardId: card }
    })).toBe(true);
    expect(store.switchProfile(casa)).toBe(true);
    const box = store.getSnapshot().document.accounts.find((a) => a.liquidity === "caja")!.id;
    expect(store.switchProfile(mine)).toBe(true);

    expect(store.addHouseholdSettlement({
      sharedProfileId: casa, memberProfileId: mine, amountMinor: 1_000,
      date: "2026-10-05", fromAccountId: box, target: { kind: "card", id: card }
    })).toBe(false);
  });

  it("refuses to pay somebody who is not a member", () => {
    const { store, casa, comun, card } = setup();
    expect(store.addHouseholdSettlement({
      sharedProfileId: casa, memberProfileId: "p-ajeno", amountMinor: 1_000,
      date: "2026-10-05", fromAccountId: comun, target: { kind: "card", id: card }
    })).toBe(false);
  });
});

// "El perfil del hogar es sustancialmente diferente a los perfiles personales" — the
// product owner, 2026-09-18. A house is not a person with roommates, and being born
// furnished like one is not a cosmetic problem: it invites exactly the entries the
// household model forbids.
describe("a shared profile is born as a house, not as a person", () => {
  const shared = () => {
    const store = freshStore();
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Rocco", "personal");
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    store.createProfile("Casa", "shared", [mine, rocco]);
    const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    expect(store.switchProfile(casa)).toBe(true);
    return store.getSnapshot().document;
  };

  it("has no income sources, because a house earns no salary", () => {
    // What arrives is a contribution, which is a transfer. Seeding "Sueldo" here is an
    // invitation to record one as income, which silently zeroes everybody's share.
    expect(shared().incomeSources).toEqual([]);
  });

  it("has no payment instruments, because it never pays with anybody's Yape", () => {
    // Under ADR-0009 a member's instruments live in THEIR book and the shared one may
    // not name them. Offering Yape here would offer an entry the model forbids.
    expect(shared().paymentInstruments).toEqual([]);
  });

  it("has categories a home spends on, without the personal ones", () => {
    const names = shared().categories.map((category) => category.name);

    expect(names).toContain("Limpieza");
    expect(names).toContain("Comida de la mascota");
    expect(names).not.toContain("Salud");
    expect(names).not.toContain("Educación");
  });

  /* Los macrogrupos también son suyos. Antes hacía spread del documento
     personal y heredaba «Estilo de vida» y «Finanzas», que en una casa no se
     llenan nunca. Y «Otros» apuntaba a un `g-flexible` que no existía en
     ninguna parte, así que caía al cajón de las huérfanas. */
  it("has its own macrogroups, and none of them is empty or dangling", () => {
    const doc = shared();
    const groupNames = doc.categoryGroups.map((group) => group.name);
    expect(groupNames).toEqual(["Vivienda y servicios", "Alimentación", "Aseo y limpieza", "Muebles y arreglos", "Mascotas"]);

    const declared = new Set(doc.categoryGroups.map((group) => group.id));
    expect(doc.categories.filter((category) => category.groupId && !declared.has(category.groupId))).toEqual([]);
    expect(doc.categoryGroups.filter((group) => !doc.categories.some((category) => category.groupId === group.id))).toEqual([]);
  });

  /* Y los dos libros dejan de compartir ids semilla: esa coincidencia es lo que
     enmascaró durante meses que el diálogo ofrecía categorías de la casa bajo
     macrogrupos del libro personal. */
  it("shares no seed id with a personal book", () => {
    const personal = freshStore().getSnapshot().document;
    const casa = shared();
    const cruce = casa.categories.map((c) => c.id).filter((id) => personal.categories.some((c) => c.id === id));
    const cruceGrupos = casa.categoryGroups.map((g) => g.id).filter((id) => personal.categoryGroups.some((g) => g.id === id));
    expect({ cruce, cruceGrupos }).toEqual({ cruce: [], cruceGrupos: [] });
  });

  it("leaves a personal profile with its own things", () => {
    const store = freshStore();
    const personal = store.getSnapshot().document;

    expect(personal.incomeSources.map((source) => source.name)).toEqual(["Sueldo", "Freelance"]);
    expect(personal.paymentInstruments.length).toBeGreaterThan(0);
    expect(personal.categories.map((category) => category.name)).toContain("Consultas médicas");
  });
});

// A backup that saves one profile out of three is not a backup. This is also the
// prerequisite for the v4 migration: without a way to put everything back, a migration
// that touches stored data has no way home
// (docs/scope-lock-v4-workspaces-2026-09-18.md).
describe("whole-state backup", () => {
  const withThreeProfiles = () => {
    const store = freshStore();
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Rocco", "personal");
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    store.createProfile("Casa", "shared", [mine, rocco]);
    expect(store.switchProfile(mine)).toBe(true);
    expect(store.addMovement({ kind: "income", amountMinor: 290_000, date: "2026-09-05", accountId: store.getSnapshot().document.accounts[0].id, sourceId: "src-salary" })).toBe(true);
    return { store, mine, rocco };
  };

  it("carries every profile, not just the open one", () => {
    const { store, mine, rocco } = withThreeProfiles();

    const backup = store.exportEverything();

    expect(backup.registry.profiles).toHaveLength(3);
    expect(Object.keys(backup.profiles).sort()).toEqual([...backup.registry.profiles.map((p) => p.id)].sort());
    expect(backup.profiles[mine].movements).toHaveLength(1);
    expect(backup.profiles[rocco].movements).toHaveLength(0);
  });

  it("puts all of it back, including which profile was open", () => {
    const { store, mine } = withThreeProfiles();
    const backup = store.exportEverything();
    store.removeMovement(store.getSnapshot().document.movements[0].id);
    expect(store.getSnapshot().document.movements.filter((m) => m.deletedAt == null)).toHaveLength(0);

    expect(store.restoreEverything(backup)).toBe(true);

    expect(store.getSnapshot().registry.activeProfileId).toBe(mine);
    expect(store.getSnapshot().document.movements.filter((m) => m.deletedAt == null)).toHaveLength(1);
    expect(store.getSnapshot().registry.profiles).toHaveLength(3);
  });

  it("refuses a file that is not one of ours, instead of half-applying it", () => {
    const { store } = withThreeProfiles();
    const before = store.getSnapshot().registry.profiles.length;

    expect(store.restoreEverything({ schema: "otra-cosa" } as never)).toBe(false);
    expect(store.getSnapshot().registry.profiles).toHaveLength(before);
  });

  /* Medido: con el segundo perfil fallando al escribirse, el «deshacer» leía el
     primero DESPUÉS de sobrescribirlo y lo volvía a guardar tal cual: quedaba el
     primero del respaldo y los demás de antes. */
  it("leaves the previous state intact when a write fails halfway", () => {
    const memory = new MemoryAdapter();
    let armed = false;
    let profileWrites = 0;
    const adapter: StorageAdapter = {
      read: (key) => memory.read(key),
      write: (key, value) => {
        if (armed && key.startsWith("flowtracker.v3.profile.") && ++profileWrites === 2) return { ok: false, quota: true };
        return memory.write(key, value);
      },
      remove: (key) => memory.remove(key),
      keys: () => memory.keys()
    };
    const store = new FlowStore(adapter);
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Rocco", "personal");
    expect(store.switchProfile(mine)).toBe(true);
    expect(store.addMovement({ kind: "income", amountMinor: 290_000, date: "2026-09-05", accountId: store.getSnapshot().document.accounts[0].id, sourceId: "src-salary" })).toBe(true);
    const backup = store.exportEverything();
    store.removeMovement(store.getSnapshot().document.movements[0].id);
    const storedBefore = memory.read(`flowtracker.v3.profile.${mine}`);

    armed = true;
    expect(store.restoreEverything(backup)).toBe(false);

    expect(memory.read(`flowtracker.v3.profile.${mine}`)).toBe(storedBefore);
  });

  it("refuses a registry whose open profile is not in the list", () => {
    const { store } = withThreeProfiles();
    const backup = store.exportEverything();
    expect(store.restoreEverything({ ...backup, registry: { ...backup.registry, activeProfileId: "nadie" } })).toBe(false);
  });

  it("refuses a backup missing one profile's data rather than restoring the rest", () => {
    const { store, rocco } = withThreeProfiles();
    const backup = store.exportEverything();
    delete backup.profiles[rocco];

    expect(store.restoreEverything(backup)).toBe(false);
    expect(store.getSnapshot().document.movements.filter((m) => m.deletedAt == null)).toHaveLength(1);
  });
});

// A deposit filed as income of the house is not a cosmetic mistake: while it sits there
// it lowers what each member is asked to put in, so money one of them alone put up
// quietly credits both. The notice named that; this is the act that fixes it.
describe("reclassifying an income of the house as somebody's contribution", () => {
  const house = () => {
    const store = freshStore();
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Rocco", "personal");
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    store.createProfile("Casa", "shared", [mine, rocco]);
    const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    expect(store.switchProfile(casa)).toBe(true);
    expect(store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [mine, rocco] })).toBe(true);
    const comun = store.getSnapshot().document.accounts.find((a) => a.name === "Cuenta común")!.id;
    expect(store.upsertIncomeSource({ name: "Abono" })).toBe(true);
    const source = store.getSnapshot().document.incomeSources[0]!.id;
    expect(store.addMovement({ kind: "income", amountMinor: 50_000, date: "2026-09-30", accountId: comun, sourceId: source })).toBe(true);
    const income = store.getSnapshot().document.movements.find((m) => m.kind === "income")!;
    return { store, mine, rocco, casa, comun, income };
  };

  it("replaces the income with a contribution from that member, in one act", () => {
    const { store, rocco, comun, income } = house();

    expect(store.reclassifyHouseIncomeAsContribution({ movementId: income.id, fromProfileId: rocco })).toBe(true);

    const doc = store.getSnapshot().document;
    const live = doc.movements.filter((m) => m.deletedAt == null);
    expect(live).toHaveLength(1);
    expect(live[0]!.kind).toBe("transfer");
    expect(live[0]!.kind === "transfer" && live[0]!.from.id).toBe(rocco);
    // The money arrived once and still counts once: the account balance does not move.
    expect(accountBalance(doc, comun)).toBe(50_000);
  });

  it("leaves the trace instead of erasing the income", () => {
    const { store, rocco, income } = house();

    store.reclassifyHouseIncomeAsContribution({ movementId: income.id, fromProfileId: rocco });

    const doc = store.getSnapshot().document;
    const tombstoned = doc.movements.find((m) => m.id === income.id)!;
    expect(tombstoned.deletedAt).toBeTruthy();
    // Linked, so somebody reading the book later can see what became of it.
    expect(tombstoned.linkId).toBe(doc.movements.find((m) => m.kind === "transfer")!.linkId);
  });

  it("changes what each member is asked to put in, which is the whole point", () => {
    const { store, mine, rocco, comun, income } = house();
    expect(store.addMovement({ kind: "expense", amountMinor: 100_000, date: "2026-09-10", paymentMethod: "debit", accountId: comun, categoryId: store.getSnapshot().document.categories[0]!.id, behavior: "flexible" })).toBe(true);
    const positionOf = (id: string) => householdPositions(store.getSnapshot().document, [mine, rocco])
      .find((entry) => entry.profileId === id)!.positionMinor;
    const before = { mine: positionOf(mine), rocco: positionOf(rocco) };

    store.reclassifyHouseIncomeAsContribution({ movementId: income.id, fromProfileId: rocco });
    const after = { mine: positionOf(mine), rocco: positionOf(rocco) };

    // The claim the notice makes, measured where it is actually implemented
    // (`householdPositions`, not `householdMonth`, which never looks at income): as
    // income of the house the deposit improved BOTH positions; as Rocco's contribution
    // it is credited to Rocco alone.
    expect(before.mine).toBe(before.rocco);
    expect(after.rocco).toBeGreaterThan(after.mine);
    expect(after.rocco - before.rocco).toBe(before.mine - after.mine);
  });

  /* Revamp F10: el aporte se registra DESDE la casa («aquí no es un ingreso,
     es un aporte»), sin pasar por un ingreso que luego hay que declarar. */
  it("records a contribution straight into the common account", () => {
    const { store, rocco, comun } = house();

    expect(store.recordHouseholdContribution({ fromProfileId: rocco, amountMinor: 80_000, date: "2026-09-30", note: "abono del 30" })).toBe(true);

    const doc = store.getSnapshot().document;
    const aporte = doc.movements.find((m) => m.kind === "transfer" && m.deletedAt == null)!;
    expect(aporte.kind === "transfer" && aporte.from.id).toBe(rocco);
    expect(aporte.kind === "transfer" && aporte.to.id).toBe(comun);
    expect(accountBalance(doc, comun)).toBe(50_000 + 80_000);
  });

  it("refuses a contribution from someone outside the house, or of nothing", () => {
    const { store, rocco } = house();
    expect(store.recordHouseholdContribution({ fromProfileId: "alguien-mas", amountMinor: 1_000, date: "2026-09-30" })).toBe(false);
    expect(store.recordHouseholdContribution({ fromProfileId: rocco, amountMinor: 0, date: "2026-09-30" })).toBe(false);
    expect(store.getSnapshot().document.movements.filter((m) => m.kind === "transfer")).toHaveLength(0);
  });

  /* 2026-10-03: el abono registrado desde la casa llegó a la cuenta común y la
     cuenta de origen de Gonzalo siguió con la plata. Con su libro en el aparato,
     el mismo acto lo descuenta de la cuenta que eligió. */
  it("takes it out of the contributor's account too when their book lives here, in one act", () => {
    const { store, mine, comun } = house();
    const from = store.documentOf(mine)!.accounts.find((a) => a.deletedAt == null)!.id;
    const before = accountBalance(store.documentOf(mine)!, from);

    expect(store.recordHouseholdContribution({ fromProfileId: mine, fromAccountId: from, amountMinor: 115_040, date: "2026-10-02", note: "abono del 30" })).toBe(true);

    const shared = store.getSnapshot().document;
    const sharedLeg = shared.movements.find((m) => m.kind === "transfer" && m.deletedAt == null)!;
    const personal = store.documentOf(mine)!;
    const privateLeg = personal.movements.find((m) => m.linkId != null && m.linkId === sharedLeg.linkId);
    expect(privateLeg?.kind === "transfer" && privateLeg.from.id).toBe(from);
    expect(accountBalance(personal, from)).toBe(before - 115_040);
    expect(accountBalance(shared, comun)).toBe(50_000 + 115_040);
    // La casa sigue sabiendo quién, nunca de qué cuenta.
    expect(sharedLeg.kind === "transfer" && sharedLeg.from.id).toBe(mine);
  });

  it("refuses an origin account the contributor does not have, and writes neither book", () => {
    const { store, mine } = house();
    const before = store.documentOf(mine)!.movements.length;

    expect(store.recordHouseholdContribution({ fromProfileId: mine, fromAccountId: "acc-ajena", amountMinor: 1_000, date: "2026-10-02" })).toBe(false);
    expect(store.getSnapshot().document.movements.filter((m) => m.kind === "transfer")).toHaveLength(0);
    expect(store.documentOf(mine)!.movements).toHaveLength(before);
  });

  it("completes an aporte that stayed only in the house, keeping its date, and only once", () => {
    const { store, mine, comun } = house();
    const from = store.documentOf(mine)!.accounts.find((a) => a.deletedAt == null)!.id;
    const before = accountBalance(store.documentOf(mine)!, from);
    // Como quedó el del 2 de octubre: la casa lo tiene, su libro no.
    expect(store.recordHouseholdContribution({ fromProfileId: mine, amountMinor: 115_040, date: "2026-10-02", note: "Abono del 30" })).toBe(true);
    const orphan = store.getSnapshot().document.movements.find((m) => m.kind === "transfer" && m.deletedAt == null)!;
    expect([...store.contributionsWithoutOrigin(mine)]).toEqual([orphan.id]);

    expect(store.editHouseholdContribution({ movementId: orphan.id, fromAccountId: from, amountMinor: 115_040, date: "2026-10-02", note: "Abono del 30" })).toBe(true);

    const shared = store.getSnapshot().document;
    const personal = store.documentOf(mine)!;
    const sharedLeg = shared.movements.find((m) => m.id === orphan.id)!;
    const privateLeg = personal.movements.find((m) => m.linkId != null && m.linkId === sharedLeg.linkId);
    expect(privateLeg?.date).toBe("2026-10-02");
    expect(accountBalance(personal, from)).toBe(before - 115_040);
    // La casa no cuenta el aporte dos veces.
    expect(accountBalance(shared, comun)).toBe(50_000 + 115_040);
    expect(store.contributionsWithoutOrigin(mine).size).toBe(0);
    expect(store.contributionOrigin(orphan.id)).toBe(from);
  });

  it("edits an aporte in both books: amount, date and the account it left from", () => {
    const { store, mine, comun } = house();
    store.switchProfile(mine);
    expect(store.upsertAccount({ name: "Otra", currency: "PEN" })).toBe(true);
    const casa = store.getSnapshot().registry.profiles.find((p) => p.kind === "shared")!.id;
    store.switchProfile(casa);
    const accounts = store.documentOf(mine)!.accounts.filter((a) => a.deletedAt == null);
    const [first, second] = [accounts[0]!.id, accounts.find((a) => a.name === "Otra")!.id];
    const before = { first: accountBalance(store.documentOf(mine)!, first), second: accountBalance(store.documentOf(mine)!, second) };
    expect(store.recordHouseholdContribution({ fromProfileId: mine, fromAccountId: first, amountMinor: 100_000, date: "2026-10-02" })).toBe(true);
    const leg = store.getSnapshot().document.movements.find((m) => m.kind === "transfer" && m.deletedAt == null)!;

    expect(store.editHouseholdContribution({ movementId: leg.id, fromAccountId: second, amountMinor: 120_000, date: "2026-10-03", note: "corregido" })).toBe(true);

    const personal = store.documentOf(mine)!;
    expect(accountBalance(personal, first)).toBe(before.first);
    expect(accountBalance(personal, second)).toBe(before.second - 120_000);
    expect(accountBalance(store.getSnapshot().document, comun)).toBe(50_000 + 120_000);
    const privateLegs = personal.movements.filter((m) => m.linkId === leg.linkId && m.deletedAt == null);
    expect(privateLegs).toHaveLength(1);
    expect(privateLegs[0]!.date).toBe("2026-10-03");
    expect(store.contributionOrigin(leg.id)).toBe(second);
  });

  it("deletes an aporte from both books at once", () => {
    const { store, mine, comun } = house();
    const from = store.documentOf(mine)!.accounts.find((a) => a.deletedAt == null)!.id;
    const before = accountBalance(store.documentOf(mine)!, from);
    expect(store.recordHouseholdContribution({ fromProfileId: mine, fromAccountId: from, amountMinor: 100_000, date: "2026-10-02" })).toBe(true);
    const leg = store.getSnapshot().document.movements.find((m) => m.kind === "transfer" && m.deletedAt == null)!;

    expect(store.removeMovement(leg.id)).toBe(true);

    expect(accountBalance(store.getSnapshot().document, comun)).toBe(50_000);
    expect(accountBalance(store.documentOf(mine)!, from)).toBe(before);
  });

  it("refuses an origin account when that person's book is not on this device", () => {
    const adapter = new MemoryAdapter();
    const store = new FlowStore(adapter);
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Rocco", "personal");
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    const roccoAccount = store.documentOf(rocco)!.accounts[0]!.id;
    store.createProfile("Casa", "shared", [mine, rocco]);
    const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    expect(store.switchProfile(casa)).toBe(true);
    expect(store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [mine, rocco] })).toBe(true);
    // Su libro está en su teléfono: aquí sólo queda el registro que lo nombra.
    adapter.remove(profileKey(rocco));

    expect(store.recordHouseholdContribution({ fromProfileId: rocco, fromAccountId: roccoAccount, amountMinor: 50_000, date: "2026-10-02" })).toBe(false);
    expect(store.getSnapshot().document.movements.filter((m) => m.kind === "transfer")).toHaveLength(0);
  });

  it("refuses a person who is not in the house", () => {
    const { store, income } = house();

    expect(store.reclassifyHouseIncomeAsContribution({ movementId: income.id, fromProfileId: "alguien-mas" })).toBe(false);
    expect(store.getSnapshot().document.movements.filter((m) => m.deletedAt == null)).toHaveLength(1);
  });

  it("refuses to do it twice", () => {
    const { store, rocco, income } = house();
    expect(store.reclassifyHouseIncomeAsContribution({ movementId: income.id, fromProfileId: rocco })).toBe(true);

    expect(store.reclassifyHouseIncomeAsContribution({ movementId: income.id, fromProfileId: rocco })).toBe(false);
    expect(store.getSnapshot().document.movements.filter((m) => m.kind === "transfer")).toHaveLength(1);
  });

  it("refuses a movement that is alive but is not an income", () => {
    const { store, rocco, comun } = house();
    expect(store.addMovement({ kind: "expense", amountMinor: 30_000, date: "2026-09-11", paymentMethod: "debit", accountId: comun, categoryId: store.getSnapshot().document.categories[0]!.id, behavior: "flexible" })).toBe(true);
    const spend = store.getSnapshot().document.movements.find((m) => m.kind === "expense")!;

    // Not covered by "already reclassified": that one is refused for being tombstoned.
    // A live expense reaches the kind check and nothing else.
    expect(store.reclassifyHouseIncomeAsContribution({ movementId: spend.id, fromProfileId: rocco })).toBe(false);
    expect(store.getSnapshot().document.movements.find((m) => m.id === spend.id)?.deletedAt).toBeUndefined();
  });

  // Kept although a mutant survives it: removing the `kind === "shared"` precondition
  // does not turn any of these green, because the member check refuses first. Recorded
  // in the store next to the guard rather than quietly deleted or claimed as covered.
  it("refuses a personal book that a stored registry wrongly marked with members", () => {
    // Unreachable through `createProfile`, which drops `linkedProfileIds` on a personal
    // profile — but the registry is JSON on disk, so a restored or hand-edited backup
    // can present exactly this. Without the kind check, that book would start writing
    // contributions to people it has no house with.
    const adapter = new MemoryAdapter();
    const seeded = new FlowStore(adapter);
    const mine = seeded.getSnapshot().registry.activeProfileId;
    seeded.createProfile("Rocco", "personal");
    const rocco = seeded.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    seeded.upsertIncomeSource({ name: "Sueldo" });
    const own = seeded.getSnapshot().document.accounts[0]!.id;
    seeded.addMovement({ kind: "income", amountMinor: 400_000, date: "2026-09-30", accountId: own, sourceId: seeded.getSnapshot().document.incomeSources[0]!.id });
    const registry = JSON.parse(adapter.read("flowtracker.v3.registry")!);
    // `createProfile` switches the active profile, so the income above landed in the
    // book that is active NOW — that is the one the stored registry has to mislabel.
    const activeId = registry.activeProfileId as string;
    registry.profiles = registry.profiles.map((profile: { id: string }) =>
      (profile.id === activeId ? { ...profile, linkedProfileIds: [mine, rocco] } : profile));
    adapter.write("flowtracker.v3.registry", JSON.stringify(registry));

    const store = new FlowStore(adapter);
    const myIncome = store.getSnapshot().document.movements.find((m) => m.kind === "income")!;

    expect(store.reclassifyHouseIncomeAsContribution({ movementId: myIncome.id, fromProfileId: rocco })).toBe(false);
    expect(store.getSnapshot().document.movements.find((m) => m.id === myIncome.id)?.deletedAt).toBeUndefined();
  });

  it("refuses from a personal book that has an income of its own", () => {
    const { store, mine, rocco } = house();
    expect(store.switchProfile(mine)).toBe(true);
    expect(store.upsertIncomeSource({ name: "Sueldo" })).toBe(true);
    const own = store.getSnapshot().document.accounts[0]!.id;
    expect(store.addMovement({ kind: "income", amountMinor: 400_000, date: "2026-09-30", accountId: own, sourceId: store.getSnapshot().document.incomeSources[0]!.id })).toBe(true);
    const myIncome = store.getSnapshot().document.movements.find((m) => m.kind === "income")!;

    // The income EXISTS here, so only the shared-profile check can refuse it. A salary
    // is not a contribution to a house, and this book has no members to credit.
    expect(store.reclassifyHouseIncomeAsContribution({ movementId: myIncome.id, fromProfileId: rocco })).toBe(false);
    expect(store.getSnapshot().document.movements.find((m) => m.id === myIncome.id)?.deletedAt).toBeUndefined();
  });
});

// Gonzalo, 2026-09-19: «la casa no registra tarjetas, registra sólo una cuenta
// bancaria compartida como fondo». Lo que la casa sí puede es nombrar de QUIÉN era la
// tarjeta que pagó algo suyo — una referencia al medio de un miembro, no una tarjeta
// viviendo en el libro compartido.
describe("a house has no cards of its own", () => {
  const house = () => {
    const store = freshStore();
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Rocco", "personal");
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    store.createProfile("Casa", "shared", [mine, rocco]);
    const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    expect(store.switchProfile(casa)).toBe(true);
    return { store, mine, casa };
  };

  it("refuses a new card in a shared profile, and says why", () => {
    const { store } = house();

    expect(store.upsertCard({ name: "Visa de la casa", currency: "PEN" })).toBe(false);
    expect(store.getSnapshot().document.creditCards).toHaveLength(0);
    expect(store.getSnapshot().notice?.message).toMatch(/no tiene tarjetas propias/);
  });

  it("still lets a personal profile add one", () => {
    const { store, mine } = house();
    expect(store.switchProfile(mine)).toBe(true);

    expect(store.upsertCard({ name: "Visa", currency: "PEN" })).toBe(true);
    expect(store.getSnapshot().document.creditCards).toHaveLength(1);
  });

  it("lets a house that already had one keep editing it, instead of trapping the data", () => {
    const { store, mine, casa } = house();
    // A shared profile created before this rule can already hold cards. Refusing every
    // write would leave somebody unable to rename or close what is already there.
    expect(store.switchProfile(mine)).toBe(true);
    expect(store.upsertCard({ name: "Heredada", currency: "PEN" })).toBe(true);
    const inherited = store.getSnapshot().document.creditCards[0]!;
    const personal = store.getSnapshot().document;
    expect(store.switchProfile(casa)).toBe(true);
    expect(store.replaceActive({ ...store.getSnapshot().document, creditCards: personal.creditCards })).toBe(true);

    expect(store.upsertCard({ id: inherited.id, name: "Heredada (cerrada)", currency: "PEN" })).toBe(true);
    expect(store.getSnapshot().document.creditCards[0]!.name).toBe("Heredada (cerrada)");
  });
});

// ADR-0005 Enmienda 1. La casa puede nombrar el medio — y sólo si se lo piden.
describe("nombrar el medio en el libro de la casa", () => {
  const setup = () => {
    const store = freshStore();
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Rocco", "personal");
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    store.createProfile("Casa", "shared", [mine, rocco]);
    const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    expect(store.switchProfile(mine)).toBe(true);
    const myAccount = store.getSnapshot().document.accounts[0]!.id;
    expect(store.upsertCard({ name: "Visa", currency: "PEN" })).toBe(true);
    const myCard = store.getSnapshot().document.creditCards[0]!.id;
    const casaCategory = (name: string) => store.householdCategories(casa).find((c) => c.name === name)!.id;
    return { store, mine, rocco, casa, myAccount, myCard, casaCategory };
  };
  const sharedExpense = (store: ReturnType<typeof freshStore>, casa: string) => {
    expect(store.switchProfile(casa)).toBe(true);
    return store.getSnapshot().document.movements.find((m) => m.kind === "expense")!;
  };

  it("no dice con qué se pagó si nadie lo pidió", () => {
    const { store, mine, casa, myAccount, casaCategory } = setup();

    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 30_000, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    })).toBe(true);

    // El ADR deja nombrarlo OPCIONAL y exige avisar antes del primero. Un valor por
    // defecto activo haría que ese primer aviso llegara tarde.
    expect(sharedExpense(store, casa).paidWith).toBeUndefined();
  });

  it("nombra la tarjeta cuando se lo piden, y nunca su saldo", () => {
    const { store, mine, casa, myCard, casaCategory } = setup();

    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 30_000, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", shareMedium: true,
      instrument: { method: "credit", cardId: myCard }
    })).toBe(true);

    const paidWith = sharedExpense(store, casa).paidWith!;
    expect(paidWith).toMatchObject({ ownerProfileId: mine, label: "Visa", kind: "card", ref: myCard });
    // Lo que el libro compartido NO aprende: cuánto se debe en esa tarjeta.
    expect(JSON.stringify(sharedExpense(store, casa))).not.toContain("creditLimit");
  });

  it("nombra la cuenta cuando se pagó con débito", () => {
    const { store, mine, casa, myAccount, casaCategory } = setup();
    const accountName = store.getSnapshot().document.accounts.find((a) => a.id === myAccount)!.name;

    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 30_000, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", shareMedium: true,
      instrument: { method: "debit", accountId: myAccount }
    })).toBe(true);

    expect(sharedExpense(store, casa).paidWith).toMatchObject({ label: accountName, kind: "account" });
  });

  it("prefiere el instrumento declarado a la cuenta de la que sale", () => {
    const { store, mine, casa, myAccount, casaCategory } = setup();
    expect(store.upsertInstrument({ name: "Yape", kind: "wallet", accountId: myAccount })).toBe(true);
    const yape = store.getSnapshot().document.paymentInstruments.find((i) => i.name === "Yape")!.id;

    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 30_000, date: "2026-09-10",
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible", shareMedium: true,
      instrument: { method: "debit", accountId: myAccount, instrumentId: yape }
    })).toBe(true);

    // «Lo pagué con Yape» es lo que él diría; «salió del BCP» es la plomería.
    expect(sharedExpense(store, casa).paidWith).toMatchObject({ label: "Yape", kind: "wallet" });
  });
});

// El flujo más común de esta casa: pagar algo suyo con la tarjeta de uno. Estaba roto
// para casi toda categoría de la casa, y el solapamiento de las semillas lo tapaba.
describe("adelantar con tarjeta una categoría que sólo existe en la casa", () => {
  const setup = () => {
    const store = freshStore();
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Rocco", "personal");
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    store.createProfile("Casa", "shared", [mine, rocco]);
    const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    expect(store.switchProfile(casa)).toBe(true);
    const houseIds = store.getSnapshot().document.categories.map((c) => c.id);
    expect(store.switchProfile(mine)).toBe(true);
    const myIds = store.getSnapshot().document.categories.map((c) => c.id);
    const houseOnly = houseIds.find((id) => !myIds.includes(id))!;
    expect(store.upsertCard({ name: "Visa", currency: "PEN" })).toBe(true);
    const card = store.getSnapshot().document.creditCards[0]!.id;
    return { store, mine, casa, card, houseOnly };
  };

  it("ya no rechaza el adelanto entero", () => {
    const { store, mine, casa, card, houseOnly } = setup();

    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 30_000, date: "2026-09-10",
      sharedCategoryId: houseOnly, behavior: "flexible", instrument: { method: "credit", cardId: card }
    })).toBe(true);
  });

  it("ancla su lado en una categoría que su libro sí tiene, y la nombra por lo que es", () => {
    const { store, mine, casa, card, houseOnly } = setup();
    store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 30_000, date: "2026-09-10",
      sharedCategoryId: houseOnly, behavior: "flexible", instrument: { method: "credit", cardId: card }
    });

    const doc = store.getSnapshot().document;
    const leg = doc.movements.find((m) => m.kind === "expense" && m.advanceFor === casa)!;
    const anchor = doc.categories.find((c) => c.id === (leg as { categoryId: string }).categoryId)!;
    expect(anchor.name).toBe("Para la casa");
    // Y no ensucia sus propias cifras por categoría: `isOwnSpend` deja fuera los adelantos.
    expect(byCategory(doc, "2026-09").some((slice) => slice.categoryId === anchor.id)).toBe(false);
  });

  it("crea esa categoría UNA vez, no una por adelanto", () => {
    const { store, mine, casa, card, houseOnly } = setup();
    for (const date of ["2026-09-10", "2026-09-11", "2026-09-12"]) {
      store.addHouseholdAdvance({
        sharedProfileId: casa, payerProfileId: mine, amountMinor: 10_000, date,
        sharedCategoryId: houseOnly, behavior: "flexible", instrument: { method: "credit", cardId: card }
      });
    }

    expect(store.getSnapshot().document.categories.filter((c) => c.name === "Para la casa")).toHaveLength(1);
  });

  it("respeta la categoría personal cuando quien registra elige una", () => {
    const { store, mine, casa, card, houseOnly } = setup();
    const mineFood = store.getSnapshot().document.categories[0]!.id;

    store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 30_000, date: "2026-09-10",
      sharedCategoryId: houseOnly, privateCategoryId: mineFood, behavior: "flexible",
      instrument: { method: "credit", cardId: card }
    });

    const leg = store.getSnapshot().document.movements.find((m) => m.kind === "expense" && m.advanceFor === casa)!;
    expect((leg as { categoryId: string }).categoryId).toBe(mineFood);
    expect(store.getSnapshot().document.categories.some((c) => c.name === "Para la casa")).toBe(false);
  });
});

// Su aclaración del 2026-09-19: «desde el personal debe verse como un gasto para la
// casa, el tipo de gasto de la casa, y de qué cuenta o tarjeta salió».
describe("desde el libro personal se ve para qué casa fue y de qué tipo", () => {
  const setup = () => {
    const store = freshStore();
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Rocco", "personal");
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    store.createProfile("Casa", "shared", [mine, rocco]);
    const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    expect(store.switchProfile(casa)).toBe(true);
    const limpieza = store.getSnapshot().document.categories.find((c) => c.name === "Limpieza")!.id;
    expect(store.switchProfile(mine)).toBe(true);
    const myAccount = store.getSnapshot().document.accounts[0]!.id;
    expect(store.upsertCard({ name: "Visa", currency: "PEN" })).toBe(true);
    const card = store.getSnapshot().document.creditCards[0]!.id;
    return { store, mine, casa, limpieza, myAccount, card };
  };

  it("con débito, la transferencia dice de qué tipo de gasto de la casa fue", () => {
    const { store, mine, casa, limpieza, myAccount } = setup();

    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 32_000, date: "2026-09-10",
      sharedCategoryId: limpieza, behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    })).toBe(true);

    const leg = store.getSnapshot().document.movements[0]!;
    // Antes se leía «moví 320 a la casa» y nada más. El emoji viaja con la
    // etiqueta y por la misma razón: esa categoría no existe en este libro, y
    // sin él la fila salía con un disco gris vacío.
    expect(leg.forHousehold).toEqual({ profileId: casa, categoryLabel: "Limpieza", categoryEmoji: "🧽" });
    // Y sigue SIENDO una transferencia: es lo que hace que `personalMargin` la cuente
    // como plata que se fue a la casa y no como consumo propio.
    expect(leg.kind).toBe("transfer");
    expect(leg.kind === "transfer" && leg.from.id).toBe(myAccount);
  });

  it("con tarjeta también, y conserva la tarjeta de la que salió", () => {
    const { store, mine, casa, limpieza, card } = setup();

    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 32_000, date: "2026-09-10",
      sharedCategoryId: limpieza, behavior: "flexible", instrument: { method: "credit", cardId: card }
    })).toBe(true);

    const leg = store.getSnapshot().document.movements.find((m) => m.kind === "expense")!;
    expect(leg.forHousehold).toEqual({ profileId: casa, categoryLabel: "Limpieza", categoryEmoji: "🧽" });
    expect(leg.kind === "expense" && leg.cardId).toBe(card);
  });

  it("el margen personal lo sigue contando como plata que se fue a la casa", () => {
    const { store, mine, casa, limpieza, myAccount } = setup();
    store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 32_000, date: "2026-09-10",
      sharedCategoryId: limpieza, behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    });

    // La razón de no convertirla en gasto: esta lectura es su «me quedan como 400».
    expect(personalMargin(store.getSnapshot().document, "2026-09").toHouseholdMinor).toBe(32_000);
  });

  it("no marca nada cuando el movimiento no es para una casa", () => {
    const { store, mine, myAccount } = setup();
    expect(store.switchProfile(mine)).toBe(true);

    expect(store.addMovement({ kind: "expense", amountMinor: 5_000, date: "2026-09-10", paymentMethod: "debit",
      accountId: myAccount, categoryId: store.getSnapshot().document.categories[0]!.id, behavior: "flexible" })).toBe(true);

    expect(store.getSnapshot().document.movements[0]!.forHousehold).toBeUndefined();
  });
});

describe("reglas de autocategorización", () => {
  it("una regla por texto: repetirlo cambia su categoría en vez de duplicarla", () => {
    const store = freshStore();
    const [a, b] = store.getSnapshot().document.categories.filter((c) => c.deletedAt == null && !c.archived);
    expect(store.upsertCategoryRule({ match: "Tambo", type: "expense", categoryId: a!.id })).toBe(true);
    expect(store.upsertCategoryRule({ match: "  tambó ", type: "expense", categoryId: b!.id })).toBe(true);
    const rules = store.getSnapshot().document.categoryRules.filter((r) => r.deletedAt == null);
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({ categoryId: b!.id });
    expect(store.removeCategoryRule(rules[0]!.id)).toBe(true);
    expect(store.getSnapshot().document.categoryRules.filter((r) => r.deletedAt == null)).toHaveLength(0);
  });

  it("rechaza un texto demasiado corto o una categoría que no existe", () => {
    const store = freshStore();
    const category = store.getSnapshot().document.categories[0]!.id;
    expect(store.upsertCategoryRule({ match: "a", type: "expense", categoryId: category })).toBe(false);
    expect(store.upsertCategoryRule({ match: "tambo", type: "expense", categoryId: "no-existe" })).toBe(false);
  });
});

// Edición de varios: un acto, un «Deshacer».
describe("editar varios movimientos a la vez", () => {
  const setup = () => {
    const store = freshStore();
    const doc = store.getSnapshot().document;
    const account = doc.accounts[0]!.id;
    const [food, other] = doc.categories.filter((c) => c.deletedAt == null && !c.archived);
    for (const amountMinor of [1_000, 2_000, 3_000]) {
      expect(store.addMovement({ kind: "expense", amountMinor, date: "2026-09-10", paymentMethod: "debit", accountId: account, categoryId: food!.id, behavior: "flexible" })).toBe(true);
    }
    const ids = store.getSnapshot().document.movements.filter((m) => m.deletedAt == null && m.kind === "expense").map((m) => m.id);
    return { store, ids, target: other!.id };
  };

  it("recategoriza todos en un solo acto y un deshacer los devuelve", () => {
    const { store, ids, target } = setup();
    expect(store.recategorizeMovements(ids, target)).toEqual({ changed: 3, skipped: 0 });
    const live = () => store.getSnapshot().document.movements.filter((m) => ids.includes(m.id));
    expect(live().every((m) => m.kind === "expense" && m.categoryId === target)).toBe(true);
    expect(store.undo()).toBe(true);
    expect(live().some((m) => m.kind === "expense" && m.categoryId === target)).toBe(false);
  });

  it("retira varios en un solo acto y omite lo que tiene reembolsos", () => {
    const { store, ids } = setup();
    const doc = store.getSnapshot().document;
    const original = doc.movements.find((m) => m.id === ids[0])!;
    expect(store.addMovement({ kind: "expense", amountMinor: 500, date: "2026-09-11", paymentMethod: "debit", accountId: doc.accounts[0]!.id, categoryId: (original as { categoryId: string }).categoryId, behavior: "flexible", refundOf: original.id })).toBe(true);
    expect(store.removeMovements(ids)).toEqual({ changed: 2, skipped: 1 });
    expect(store.getSnapshot().document.movements.find((m) => m.id === ids[0])?.deletedAt).toBeUndefined();
    expect(store.undo()).toBe(true);
    expect(store.getSnapshot().document.movements.filter((m) => ids.includes(m.id) && m.deletedAt == null)).toHaveLength(3);
  });
});

/* Gonzalo, 2026-10-03: el pasaje de S/ 1 dos veces al día, anotado uno por
   uno, mejor como un solo gasto por día o por semana. */
describe("juntar varios gastos en uno", () => {
  const setup = () => {
    const store = freshStore();
    const doc = store.getSnapshot().document;
    const account = doc.accounts.find((a) => a.deletedAt == null)!.id;
    const category = doc.categories.find((c) => c.deletedAt == null)!.id;
    const pasaje = (date: string, time: string, amountMinor = 100) => store.addMovement({
      kind: "expense", amountMinor, date, time, note: "Pasaje chamba", paymentMethod: "debit", accountId: account, categoryId: category, behavior: "flexible"
    });
    expect(pasaje("2026-09-29", "08:50", 150)).toBe(true);
    expect(pasaje("2026-10-01", "07:00")).toBe(true);
    expect(pasaje("2026-10-02", "16:00")).toBe(true);
    const ids = store.getSnapshot().document.movements.filter((m) => m.deletedAt == null && m.kind === "expense").map((m) => m.id);
    return { store, ids, account, category, before: accountBalance(store.getSnapshot().document, account) };
  };

  it("deja un solo gasto con la suma, la fecha del último y la nota contada, sin mover el saldo", () => {
    const { store, ids, account, category, before } = setup();

    expect(store.mergeMovements(ids)).toEqual({ merged: 3, id: expect.any(String) });

    const doc = store.getSnapshot().document;
    const live = doc.movements.filter((m) => m.deletedAt == null && m.kind === "expense");
    expect(live).toHaveLength(1);
    expect(live[0]).toMatchObject({ amountMinor: 350, date: "2026-10-02", note: "Pasaje chamba ×3", accountId: account, categoryId: category });
    // Varios días: ninguna hora es la de todos.
    expect(live[0]!.time).toBeUndefined();
    expect(accountBalance(doc, account)).toBe(before);
  });

  it("un deshacer devuelve los gastos sueltos", () => {
    const { store, ids } = setup();
    expect(store.mergeMovements(ids, "Pasajes semana")).not.toBeNull();
    expect(store.getSnapshot().document.movements.find((m) => m.deletedAt == null && m.kind === "expense")?.note).toBe("Pasajes semana");

    expect(store.undo()).toBe(true);
    const live = store.getSnapshot().document.movements.filter((m) => m.deletedAt == null && m.kind === "expense");
    expect(live.map((m) => m.id).sort()).toEqual([...ids].sort());
  });

  it("no junta nada si uno no se puede: tarjeta, otra cuenta o por cobrar", () => {
    const { store, ids, category } = setup();
    expect(store.upsertAccount({ name: "Otra", currency: "PEN" })).toBe(true);
    const other = store.getSnapshot().document.accounts.find((a) => a.name === "Otra")!.id;
    expect(store.addMovement({ kind: "expense", amountMinor: 100, date: "2026-10-02", paymentMethod: "debit", accountId: other, categoryId: category, behavior: "flexible" })).toBe(true);
    const otherAccount = store.getSnapshot().document.movements[0]!.id;
    expect(store.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 100_000, closingDay: 15, dueDay: 5 })).toBe(true);
    const card = store.getSnapshot().document.creditCards[0]!.id;
    expect(store.addMovement({ kind: "expense", amountMinor: 100, date: "2026-10-02", paymentMethod: "credit", cardId: card, categoryId: category, behavior: "flexible" })).toBe(true);
    const withCard = store.getSnapshot().document.movements[0]!.id;
    const account = store.getSnapshot().document.movements.find((m) => m.id === ids[0])!;
    expect(store.addMovement({ kind: "expense", amountMinor: 100, date: "2026-10-02", paymentMethod: "debit", accountId: (account as { accountId: string }).accountId, categoryId: category, behavior: "flexible", reimbursable: true, owedBy: "Jun" })).toBe(true);
    const owed = store.getSnapshot().document.movements[0]!.id;
    const count = () => store.getSnapshot().document.movements.filter((m) => m.deletedAt == null).length;
    const before = count();

    expect(store.mergeMovements([...ids, otherAccount])).toBeNull();
    expect(store.mergeMovements([...ids, withCard])).toBeNull();
    expect(store.mergeMovements([...ids, owed])).toBeNull();
    expect(store.mergeMovements([ids[0]!])).toBeNull();
    expect(count()).toBe(before);
  });
});

// Claude, 118 USD al mes en la Visa Oro bimoneda (2026-09-26): la regla nueva
// perdía `cardCurrency` al crearse y el cargo se leía en soles.
describe("un gasto fijo con tarjeta guarda su moneda", () => {
  it("al crearlo, no sólo al editarlo", () => {
    const store = freshStore();
    const category = store.getSnapshot().document.categories[0]!.id;
    expect(store.upsertRecurringRule({
      type: "expense", label: "Claude", amountMinor: 11_800, cadence: "monthly", dueDay: 4, startDate: "2026-10-04",
      categoryId: category, paymentMethod: "credit", cardId: "card-x", cardCurrency: "USD", behavior: "fixed"
    })).toBe(true);
    expect(store.getSnapshot().document.recurringRules.find((r) => r.label === "Claude")?.cardCurrency).toBe("USD");
  });
});

// «Llegó el sueldo»: sin confirmar el ingreso, la proyección lo volvía a sumar en su
// fecha aunque ya hubiera entrado.
describe("confirmar un ingreso fijo", () => {
  it("registra el cobro atado a la regla y deja de preguntarlo", () => {
    const store = freshStore();
    const doc = store.getSnapshot().document;
    const account = doc.accounts[0]!.id;
    const source = doc.incomeSources[0]!.id;
    expect(store.upsertRecurringRule({
      type: "income", label: "Sueldo", amountMinor: 290_000, cadence: "monthly", dueDay: 30,
      startDate: "2026-09-01", accountId: account, sourceId: source
    })).toBe(true);
    const rule = store.getSnapshot().document.recurringRules.find((r) => r.label === "Sueldo")!;
    expect(upcomingDues(store.getSnapshot().document, "2026-09-28", 7, 3, "income").some((due) => due.ruleId === rule.id)).toBe(true);

    expect(store.postRecurrence({ ruleId: rule.id, date: "2026-09-28", amountMinor: 305_000 })).toBe(true);

    const posted = store.getSnapshot().document.movements.find((m) => m.kind === "income" && m.recurringRuleId === rule.id);
    expect(posted).toMatchObject({ amountMinor: 305_000, accountId: account, sourceId: source });
    expect(upcomingDues(store.getSnapshot().document, "2026-09-28", 7, 3, "income").some((due) => due.ruleId === rule.id)).toBe(false);
  });
});

// Su punto 5: cerrar el círculo de las recurrencias. La app PROPONE, una persona
// confirma. Le di las implicancias de que posteara sola y ésta es la mitad segura.
describe("registrar un vencimiento previsto", () => {
  const setup = () => {
    const store = freshStore();
    const account = store.getSnapshot().document.accounts[0]!.id;
    const category = store.getSnapshot().document.categories[0]!.id;
    /* `startDate` explícito: sin él la regla nace HOY, y estas pruebas
       preguntan por los vencimientos al 2026-09-20. El 20 pasaban y el 21
       empezaron a fallar solas, por caducidad y no por un defecto. */
    expect(store.upsertRecurringRule({
      type: "expense", label: "Internet", amountMinor: 12_000, cadence: "monthly", dueDay: 20,
      startDate: "2026-09-01",
      categoryId: category, paymentMethod: "debit", accountId: account
    })).toBe(true);
    const rule = store.getSnapshot().document.recurringRules[0]!;
    return { store, rule };
  };

  it("registra el gasto cuando alguien lo confirma", () => {
    const { store, rule } = setup();

    expect(store.postRecurrence({ ruleId: rule.id, date: "2026-09-20" })).toBe(true);

    const posted = store.getSnapshot().document.movements.find((m) => m.kind === "expense")!;
    expect(posted.amountMinor).toBe(12_000);
    expect(posted.kind === "expense" && posted.recurringRuleId).toBe(rule.id);
  });

  it("acepta un monto distinto, que es el caso normal del agua y la luz", () => {
    const { store, rule } = setup();

    expect(store.postRecurrence({ ruleId: rule.id, date: "2026-09-20", amountMinor: 14_350 })).toBe(true);

    expect(store.getSnapshot().document.movements[0]!.amountMinor).toBe(14_350);
  });

  /* Medido en el navegador el 2026-09-19: con el monto editado, la propuesta seguía
   * en la lista. `upcomingDues` comparaba contra el monto ESPERADO, y el
   * agua nunca llega dos veces igual — que es la razón de que el campo sea editable.
   * El vínculo con la regla es prueba explícita; el monto era una coincidencia. */
  it("deja de proponerlo aunque el monto registrado no sea el esperado", () => {
    const { store, rule } = setup();
    const before = upcomingDues(store.getSnapshot().document, "2026-09-20").some((due) => due.ruleId === rule.id);

    store.postRecurrence({ ruleId: rule.id, date: "2026-09-20", amountMinor: 14_350 });

    const after = upcomingDues(store.getSnapshot().document, "2026-09-20").some((due) => due.ruleId === rule.id);
    expect([before, after]).toEqual([true, false]);
  });

  it("no registra dos veces el mismo vencimiento", () => {
    const { store, rule } = setup();
    expect(store.postRecurrence({ ruleId: rule.id, date: "2026-09-20" })).toBe(true);

    expect(store.postRecurrence({ ruleId: rule.id, date: "2026-09-20" })).toBe(false);
    expect(store.getSnapshot().document.movements.filter((m) => m.kind === "expense")).toHaveLength(1);
    expect(store.getSnapshot().notice?.message).toMatch(/ya está registrado/);
  });

  it("sí registra el mes siguiente", () => {
    const { store, rule } = setup();
    store.postRecurrence({ ruleId: rule.id, date: "2026-09-20" });

    expect(store.postRecurrence({ ruleId: rule.id, date: "2026-10-20" })).toBe(true);
    expect(store.getSnapshot().document.movements.filter((m) => m.kind === "expense")).toHaveLength(2);
  });

  it("deja de proponerlo, porque el movimiento queda atado a la regla", () => {
    const { store, rule } = setup();
    const before = upcomingDues(store.getSnapshot().document, "2026-09-20").some((due) => due.ruleId === rule.id);
    store.postRecurrence({ ruleId: rule.id, date: "2026-09-20" });

    const after = upcomingDues(store.getSnapshot().document, "2026-09-20").some((due) => due.ruleId === rule.id);
    expect([before, after]).toEqual([true, false]);
  });

  it("rechaza un monto que no es plata", () => {
    const { store, rule } = setup();

    expect(store.postRecurrence({ ruleId: rule.id, date: "2026-09-20", amountMinor: 0 })).toBe(false);
    expect(store.postRecurrence({ ruleId: rule.id, date: "2026-09-20", amountMinor: -500 })).toBe(false);
  });

  /* La pantalla decide si muestra el botón con `rule.categoryId && rule.paymentMethod`.
   * Si ese predicado y lo que el store rechaza se separan, el botón aparece y falla
   * —o se esconde donde habría funcionado—. Estas dos pruebas atan el par. */
  it("rechaza una regla sin categoría, que es cuando la pantalla esconde el botón", () => {
    const store = freshStore();
    const account = store.getSnapshot().document.accounts[0]!.id;
    expect(store.upsertRecurringRule({
      type: "expense", label: "Agua", amountMinor: 8_000, cadence: "monthly", dueDay: 20,
      paymentMethod: "debit", accountId: account
    })).toBe(true);
    const rule = store.getSnapshot().document.recurringRules[0]!;

    expect(Boolean(rule.categoryId && rule.paymentMethod)).toBe(false);
    expect(store.postRecurrence({ ruleId: rule.id, date: "2026-09-20" })).toBe(false);
    expect(store.getSnapshot().notice?.message).toMatch(/categoría o medio de pago/);
  });

  it("acepta la regla completa, que es cuando la pantalla sí muestra el botón", () => {
    const { store, rule } = setup();

    expect(Boolean(rule.categoryId && rule.paymentMethod)).toBe(true);
    expect(store.postRecurrence({ ruleId: rule.id, date: "2026-09-20" })).toBe(true);
  });
});

/* F5: la taxonomía personal después de que la casa se llevara lo suyo. Lo que
 * se prueba no son los nombres —esos cambian— sino las dos promesas que los
 * sostienen: que ningún grupo nace vacío, y que renombrar no toca el historial. */
describe("las categorías personales bajo el reparto nuevo", () => {
  it("ningún macrogrupo personal nace vacío ni colgante", () => {
    const doc = freshStore().getSnapshot().document;
    const declarados = new Set(doc.categoryGroups.map((group) => group.id));

    expect(doc.categories.filter((category) => category.groupId && !declarados.has(category.groupId))).toEqual([]);
    expect(doc.categoryGroups.filter((group) => !doc.categories.some((category) => category.groupId === group.id))).toEqual([]);
  });

  /* El id es la clave semántica: «Alimentación» pasó a «Comer fuera» y todo lo
     registrado antes sigue resolviendo a la misma categoría. Si esto se rompe,
     un rebrand reescribiría movimientos históricos. */
  it("renombrar una categoría no toca el movimiento que la usa", () => {
    const store = freshStore();
    const account = store.getSnapshot().document.accounts[0].id;
    expect(store.addMovement({ kind: "expense", amountMinor: 5_000, date: "2026-09-10", paymentMethod: "debit", accountId: account, categoryId: "food", behavior: "flexible" })).toBe(true);

    expect(store.upsertCategory({ id: "food", name: "Comer en la calle" })).toBe(true);
    const movement = store.getSnapshot().document.movements.find((m) => m.kind === "expense");

    expect(movement && "categoryId" in movement && movement.categoryId).toBe("food");
    expect(store.getSnapshot().document.categories.find((c) => c.id === "food")?.name).toBe("Comer en la calle");
  });

  /* «Para la casa» deja de ser un cajón suelto: lo que sale de tu bolsillo hacia
     la casa es una clase de gasto propia, y se crea con su grupo. */
  it("el primer gasto de la casa crea «Para la casa» dentro de su propio grupo", () => {
    const store = freshStore();
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Rocco", "personal");
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    store.createProfile("Casa", "shared", [mine, rocco]);
    const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    store.switchProfile(mine);
    const myAccount = store.getSnapshot().document.accounts[0].id;
    const casaCategory = store.householdCategories(casa).find((c) => c.name === "Mercado")!.id;

    expect(store.addHouseholdAdvance({
      sharedProfileId: casa, payerProfileId: mine, amountMinor: 24_500, date: "2026-09-10",
      sharedCategoryId: casaCategory, behavior: "flexible", instrument: { method: "debit", accountId: myAccount }
    })).toBe(true);

    const doc = store.getSnapshot().document;
    const categoria = doc.categories.find((c) => c.name === "Para la casa");
    expect(categoria?.groupId).toBeTruthy();
    expect(doc.categoryGroups.some((group) => group.id === categoria?.groupId)).toBe(true);
  });
});

/* El acuerdo pasó de ser un campo de `preferences` a una fila por persona,
 * porque `preferences` se fusiona como un objeto entero y dos personas tocando
 * el acuerdo a la vez —que es justo lo que hacen— perdían una edición en
 * silencio. La mudanza tiene un filo: en cuanto existe UNA fila, el resolutor
 * deja de mirar el campo viejo. Si al declarar el día de Rocco no se arrastra
 * lo que había, el acuerdo de Gonzalo desaparece sin que nadie lo borre. */
describe("mudar el acuerdo del hogar sin perder el de nadie", () => {
  const conAcuerdoViejo = () => {
    const store = freshStore();
    const doc = store.getSnapshot().document;
    store.replaceActive({ ...doc, householdAgreements: [], preferences: { ...doc.preferences,
      householdSplitRule: [
        { profileId: "rocco", capMinor: 50_000 },
        { profileId: "yo", contributionDay: 5 }
      ] } });
    return store;
  };

  it("declarar el de uno arrastra el del otro a la lista nueva", async () => {
    const { householdAgreementsOf } = await import("../../data/selectors");
    const store = conAcuerdoViejo();

    store.setHouseholdAgreement("rocco", { capMinor: 50_000, contributionDay: 30 });

    const acuerdos = householdAgreementsOf(store.getSnapshot().document);
    expect(acuerdos.find((a) => a.profileId === "rocco")).toMatchObject({ capMinor: 50_000, contributionDay: 30 });
    expect(acuerdos.find((a) => a.profileId === "yo")).toMatchObject({ contributionDay: 5 });
  });

  it("y vaciar el de alguien lo retira sin tocar el de los demás", async () => {
    const { householdAgreementsOf } = await import("../../data/selectors");
    const store = conAcuerdoViejo();
    store.setHouseholdAgreement("rocco", { capMinor: 50_000, contributionDay: 30 });

    store.setHouseholdAgreement("rocco", {});

    const acuerdos = householdAgreementsOf(store.getSnapshot().document);
    expect(acuerdos.some((a) => a.profileId === "rocco")).toBe(false);
    expect(acuerdos.find((a) => a.profileId === "yo")).toMatchObject({ contributionDay: 5 });
  });

  it("guarda el porcentaje de cada quien y lo usa al repartir", async () => {
    const { householdAgreementsOf, householdShares } = await import("../../data/selectors");
    const store = conAcuerdoViejo();

    store.setHouseholdAgreement("yo", { sharePercent: 60, contributionDay: 30 });

    const acuerdos = householdAgreementsOf(store.getSnapshot().document);
    expect(acuerdos.find((a) => a.profileId === "yo")).toMatchObject({ sharePercent: 60, contributionDay: 30 });
    const parts = householdShares(100_000, ["yo", "rocco"], acuerdos.map((a) => (a.profileId === "rocco" ? { ...a, capMinor: undefined } : a)));
    expect(parts.get("yo")).toBe(60_000);
    expect(parts.get("rocco")).toBe(40_000);
  });
});

/* De punta a punta por el escritor de verdad. La fusión por clave puede estar
 * perfecta y no servir de nada si `setPreference` no deja la marca: el
 * mecanismo entero vive o muere en esa línea, y sin esta prueba nada lo dice. */
describe("dos aparatos cambiando preferencias distintas", () => {
  it("las dos ediciones sobreviven a la fusión", async () => {
    const { mergeDocuments } = await import("../../sync/merge");
    const laptop = freshStore();
    const telefono = freshStore();
    /* Mismo perfil lógico en los dos: la fusión no cruza perfiles distintos.
       El id nace de `Date.now()` y `replaceActive` conserva el suyo, así que
       dos stores creados en milisegundos distintos tenían ids distintos y
       `mergeDocuments` devolvía el local sin fundir nada. El id se fija en
       los documentos que se funden, no en el store. */
    const mismoPerfil = laptop.getSnapshot().document.profileId;

    laptop.setPreference("startDayOfMonth", 26);
    telefono.setPreference("monthlyExpenseBudgetMinor", 900_000);

    /* Cada libro marca SÓLO el campo que escribió, con un número fijo. Con el
       reloj de verdad las dos escrituras pueden caer en el mismo milisegundo
       y la prueba fallaba una vez de cada tantas.
       Y OJO con el arreglo evidente, que fue mi primer intento y era peor:
       fijar las dos marcas AL MISMO número hace que `mergePreferences`
       desempate por serialización, y ahí `"null" >= "900000"` es cierto, así
       que el presupuesto del teléfono se PIERDE. El empate no es neutral. */
    const soloSuyo = (doc: ProfileDocument, campo: string): ProfileDocument => ({
      ...doc,
      profileId: mismoPerfil,
      preferences: { ...doc.preferences, fieldUpdatedAt: { [campo]: 2_000 } }
    });
    const merged = mergeDocuments(
      soloSuyo(laptop.getSnapshot().document, "startDayOfMonth"),
      soloSuyo(telefono.getSnapshot().document, "monthlyExpenseBudgetMinor")
    );

    expect(merged.preferences.startDayOfMonth).toBe(26);
    expect(merged.preferences.monthlyExpenseBudgetMinor).toBe(900_000);
  });

  it("y tocando la misma, gana la última que se escribió", async () => {
    const { mergeDocuments } = await import("../../sync/merge");
    const laptop = freshStore();
    const telefono = freshStore();

    /* Las dos marcas se FIJAN A MANO, las dos. Antes sólo se empujaba la
       del teléfono a partir de la de la laptop, y la prueba seguía
       dependiendo de en qué milisegundo cayera cada escritura: falló una vez
       en una corrida completa y no se reprodujo en siete más, que es la peor
       forma de fallo posible. Lo que la prueba quiere decir —«la última
       gana»— no necesita reloj: necesita dos números y saber cuál es mayor. */
    laptop.setPreference("startDayOfMonth", 26);
    telefono.setPreference("startDayOfMonth", 15);
    const deLaLaptop = laptop.getSnapshot().document;
    const antes: ProfileDocument = { ...deLaLaptop, preferences: {
      ...deLaLaptop.preferences,
      fieldUpdatedAt: { ...deLaLaptop.preferences.fieldUpdatedAt, startDayOfMonth: 1_000 }
    } };
    const suyo = telefono.getSnapshot().document;
    // El mismo perfil lógico: ver la prueba anterior.
    const despues: ProfileDocument = { ...suyo, profileId: deLaLaptop.profileId, preferences: {
      ...suyo.preferences,
      fieldUpdatedAt: { ...suyo.preferences.fieldUpdatedAt, startDayOfMonth: 2_000 }
    } };

    expect(mergeDocuments(antes, despues).preferences.startDayOfMonth).toBe(15);
    // Y al revés, para que la prueba diga «la última» y no «el teléfono».
    expect(mergeDocuments(despues, antes).preferences.startDayOfMonth).toBe(15);
  });
});

/* La foto de un espacio vive en el REGISTRO, que es local y no viaja: cada
 * aparato pone la suya. Y se valida el tamaño aquí y no en la pantalla,
 * porque el registro se reescribe en cada cambio de perfil y una foto sin
 * reducir lo llena y hace fallar escrituras que no tienen que ver con ella. */
describe("la foto de un espacio", () => {
  const png = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

  it("se guarda y se quita", () => {
    const s = freshStore();
    const yo = s.getSnapshot().registry.profiles[0];

    expect(s.setProfileAvatar(yo.id, png)).toBe(true);
    expect(s.getSnapshot().registry.profiles[0].avatar).toBe(png);

    expect(s.setProfileAvatar(yo.id, undefined)).toBe(true);
    expect(s.getSnapshot().registry.profiles[0].avatar).toBeUndefined();
  });

  it("rechaza lo que no es una imagen", () => {
    const s = freshStore();
    const yo = s.getSnapshot().registry.profiles[0];

    expect(s.setProfileAvatar(yo.id, "https://ejemplo.com/foto.jpg")).toBe(false);
    expect(s.getSnapshot().registry.profiles[0].avatar).toBeUndefined();
  });

  /* El límite no es decorativo: sin él, una foto del carrete entra entera en
     el registro y la siguiente escritura de CUALQUIER cosa falla por cuota. */
  it("rechaza una foto que no se redujo", () => {
    const s = freshStore();
    const yo = s.getSnapshot().registry.profiles[0];

    expect(s.setProfileAvatar(yo.id, `data:image/jpeg;base64,${"A".repeat(200_000)}`)).toBe(false);
    expect(s.getSnapshot().notice?.message).toMatch(/demasiado grande/i);
  });

  it("y no toca a los demás espacios", () => {
    const s = freshStore();
    const yo = s.getSnapshot().registry.profiles[0];
    const otro = s.createProfile("Rocco", "personal")!;

    s.setProfileAvatar(yo.id, png);

    expect(s.getSnapshot().registry.profiles.find((p) => p.id === otro.id)?.avatar).toBeUndefined();
  });
});

describe("adoptar lo que baja de la cuenta (ADR-0010)", () => {
  /* Un aparato estrenado arranca con SU perfil sembrado. Al entrar a la cuenta
     baja otro perfil, que es el bueno. Estas dos pruebas fijan lo que costó
     medir en el navegador: guardar el documento no basta, y un reparo de
     posición financiera no puede impedir la adopción. */

  /** El documento de la cuenta: uno real, con un gasto, bajo otro perfil. */
  const documentoDeLaCuenta = (): ProfileDocument => {
    const fuente = freshStore();
    expect(fuente.addMovement({
      kind: "expense", amountMinor: 3890, date: "2026-09-20", note: "Cena de prueba",
      categoryId: "food", behavior: "flexible", paymentMethod: "debit", accountId: "acc-bank"
    })).toBe(true);
    return { ...fuente.getSnapshot().document, profileId: "p-de-la-cuenta" };
  };

  it("abre el perfil que el registro remoto declara activo", () => {
    const store = freshStore();
    const registro = {
      ...store.getSnapshot().registry,
      activeProfileId: "p-de-la-cuenta",
      profiles: [{ ...store.getSnapshot().registry.profiles[0], id: "p-de-la-cuenta", name: "Gonzalo" }]
    };

    expect(store.adoptRemoteDocument("p-de-la-cuenta", documentoDeLaCuenta(), registro)).toBe(true);
    // Guardarlo no basta: la pantalla lee `snapshot.document`, y dejarlo en el
    // perfil sembrado enseña una app vacía con los datos de la cuenta detrás.
    expect(store.getSnapshot().document.profileId).toBe("p-de-la-cuenta");
    expect(store.getSnapshot().document.movements.map((m) => m.note)).toContain("Cena de prueba");
  });

  it("acepta un documento cuyas reservas superan el saldo", () => {
    // Reservar de más y después gastar es un estado normal de cualquier
    // persona, y la app lo deja escribir sin objetar. Si al volver de la cuenta
    // se rechazara, el sync se detendría con los datos aún en el aparato.
    const fuente = freshStore();
    fuente.addMovement({ kind: "income", amountMinor: 100_000, date: "2026-09-01", accountId: "acc-bank", sourceId: "src-salary" });
    fuente.upsertGoal({ name: "Viaje", currency: "PEN", funding: "earmark", backingAccountId: "acc-bank" });
    const meta = fuente.getSnapshot().document.savingsGoals[0];
    expect(fuente.allocateSavings(meta.id, 90_000, "2026-09-01")).toBe(true);
    /* Y ahora gasta. `allocateSavings` no deja reservar por encima del saldo,
       pero gastar lo ya reservado SÍ se permite —y así es como cualquiera
       llega a este estado—. */
    expect(fuente.addMovement({
      kind: "expense", amountMinor: 50_000, date: "2026-09-20", categoryId: "food",
      behavior: "flexible", paymentMethod: "debit", accountId: "acc-bank"
    })).toBe(true);
    const conReserva = fuente.getSnapshot().document;
    expect(goalReserved(conReserva, meta.id)).toBeGreaterThan(accountBalance(conReserva, "acc-bank"));

    const store = freshStore();
    const id = store.getSnapshot().document.profileId;
    expect(store.adoptRemoteDocument(id, { ...conReserva, profileId: id })).toBe(true);
    expect(store.getSnapshot().document.savingsAllocations).toHaveLength(1);
  });
});

/* Unas cuotas que YA venían con la tarjeta, declaradas como gasto de la casa.
 *
 * Es la puerta por la que entró el caso real: cuando Gonzalo empezó a
 * registrar, la lavadora ya estaba comprada y la declaró como cuotas de
 * apertura de su Mastercard, 3 × S/ 612.35 desde octubre. Una cuota de
 * apertura es deuda pura —sin categoría y sin vínculo con ningún libro— así
 * que no había forma de decir que era de la casa. */
describe("unas cuotas de apertura se declaran de la casa", () => {
  const setup = () => {
    const store = freshStore();
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Rocco", "personal");
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    store.createProfile("Casa", "shared", [mine, rocco]);
    const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    expect(store.switchProfile(mine)).toBe(true);
    expect(store.upsertCard({
      name: "Mastercard", currency: "PEN", creditLimitMinor: 1_100_00, closingDay: 4, dueDay: 1,
      openingDebtMinor: 183_705, openingAsOf: "2026-09-20",
      openingInstallments: [{ id: "oi-lav", label: "Lavadora", currency: "PEN", amountMinor: 61_235, count: 3, startMonth: "2026-10" }]
    })).toBe(true);
    const card = store.getSnapshot().document.creditCards.find((c) => c.name === "Mastercard")!.id;
    const casaCategory = (name: string) => store.householdCategories(casa).find((c) => c.name === name)!.id;
    return { store, mine, casa, card, casaCategory };
  };

  it("escribe el par de la casa por lo que FALTA, repartido en tantos ciclos como cuotas", () => {
    const { store, mine, casa, card, casaCategory } = setup();

    expect(store.declareOpeningInstallmentsForHousehold({
      cardId: card, planId: "oi-lav", sharedProfileId: casa, payerProfileId: mine,
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible"
    })).toBe(true);

    expect(store.switchProfile(casa)).toBe(true);
    const enLaCasa = store.getSnapshot().document.movements;
    const gasto = enLaCasa.find((m) => m.kind === "expense")!;
    const reintegro = enLaCasa.find((m) => m.kind === "transfer")!;
    expect(gasto.amountMinor).toBe(183_705);
    expect(gasto.kind === "expense" && gasto.householdSpread).toEqual({ count: 3, startCycle: "2026-10" });
    expect(reintegro.amountMinor).toBe(183_705);
    expect(reintegro.linkId).toBe(gasto.linkId);
  });

  it("NO toca el libro privado con un gasto nuevo: la deuda ya está en la tarjeta", () => {
    const { store, mine, casa, card, casaCategory } = setup();
    const antes = store.getSnapshot().document.movements.length;

    expect(store.declareOpeningInstallmentsForHousehold({
      cardId: card, planId: "oi-lav", sharedProfileId: casa, payerProfileId: mine,
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible"
    })).toBe(true);

    expect(store.getSnapshot().document.movements).toHaveLength(antes);
    const plan = store.getSnapshot().document.creditCards.find((c) => c.id === card)!.openingInstallments![0];
    expect(plan.forHousehold?.profileId).toBe(casa);
    expect(plan.forHousehold?.categoryLabel).toBe("Mercado");
  });

  /* Y el plan sobrevive a la creación de la tarjeta, que es donde se perdía:
     `upsertCard` enumera campo por campo y éste se había quedado fuera, así
     que una tarjeta creada con su plan nacía sin él. La rama de EDICIÓN hace
     `...card` y no tenía el fallo — por ahí pasó el libro real, y por eso
     nadie lo vio. */
  it("una tarjeta creada con su plan de cuotas lo conserva", () => {
    const store = freshStore();
    expect(store.upsertCard({
      name: "Visa", currency: "PEN", creditLimitMinor: 500_000, closingDay: 4, dueDay: 1,
      openingDebtMinor: 100_000, openingAsOf: "2026-09-20",
      openingInstallments: [{ id: "oi-x", label: "Lavadora", currency: "PEN", amountMinor: 61_235, count: 3, startMonth: "2026-10" }]
    })).toBe(true);
    const creada = store.getSnapshot().document.creditCards.find((c) => c.name === "Visa")!;
    expect(creada.openingInstallments).toEqual([
      { id: "oi-x", label: "Lavadora", currency: "PEN", amountMinor: 61_235, count: 3, startMonth: "2026-10" }
    ]);
  });

  it("puede repartirse a medias aunque el aporte sea otro (la cama)", () => {
    const { store, mine, casa, card, casaCategory } = setup();
    expect(store.declareOpeningInstallmentsForHousehold({
      cardId: card, planId: "oi-lav", sharedProfileId: casa, payerProfileId: mine,
      sharedCategoryId: casaCategory("Mercado"), behavior: "fixed", split: { mode: "even" }
    })).toBe(true);
    expect(store.switchProfile(casa)).toBe(true);
    const gasto = store.getSnapshot().document.movements.find((m) => m.kind === "expense")!;
    expect(gasto.kind === "expense" && gasto.split).toEqual({ mode: "even" });
    // Y el perfil personal lo lee con las mismas palabras: tu parte es la mitad.
    expect(store.switchProfile(mine)).toBe(true);
    const part = store.householdPartOf(casa, gasto.linkId!, 61_235);
    expect(part).toMatchObject({ mode: "own", percent: 50 });
    expect(part!.mineMinor + part!.backMinor).toBe(61_235);
    expect(Math.abs(part!.mineMinor - part!.backMinor)).toBeLessThanOrEqual(1);
  });

  it("se dan por pagadas desde un ciclo: la última cuota cae en el anterior", () => {
    const { store, mine, casa, card, casaCategory } = setup();
    store.declareOpeningInstallmentsForHousehold({ cardId: card, planId: "oi-lav", sharedProfileId: casa, payerProfileId: mine, sharedCategoryId: casaCategory("Mercado"), behavior: "fixed" });
    expect(store.switchProfile(casa)).toBe(true);
    const gasto = store.getSnapshot().document.movements.find((m) => m.kind === "expense")!;
    expect(store.finishHouseCuotas(gasto.id, "2026-12")).toBe(true);
    const after = store.getSnapshot().document.movements.find((m) => m.id === gasto.id)!;
    expect(after.kind === "expense" && after.householdSpread).toEqual({ count: 3, startCycle: "2026-09" });
    expect(after.amountMinor).toBe(gasto.amountMinor);
  });

  it("tu parte va en el depósito desde un ciclo; apagarlo después no reescribe los anteriores", () => {
    const { store, mine, casa, card, casaCategory } = setup();
    store.declareOpeningInstallmentsForHousehold({ cardId: card, planId: "oi-lav", sharedProfileId: casa, payerProfileId: mine, sharedCategoryId: casaCategory("Mercado"), behavior: "fixed", split: { mode: "even" } });
    expect(store.switchProfile(casa)).toBe(true);
    const id = store.getSnapshot().document.movements.find((m) => m.kind === "expense")!.id;
    const cambios = () => { const m = store.getSnapshot().document.movements.find((entry) => entry.id === id)!; return m.kind === "expense" ? m.quotaInDeposit : undefined; };
    expect(store.setQuotaInDeposit(id, "2027-01", true)).toBe(true);
    expect(cambios()).toEqual([{ from: "2027-01", on: true }]);
    store.setQuotaInDeposit(id, "2027-03", false);
    expect(cambios()).toEqual([{ from: "2027-01", on: true }, { from: "2027-03", on: false }]);
    store.setQuotaInDeposit(id, "2027-01", false);
    expect(cambios()).toEqual([]);
  });

  it("no se puede declarar dos veces", () => {
    const { store, mine, casa, card, casaCategory } = setup();
    const declarar = () => store.declareOpeningInstallmentsForHousehold({
      cardId: card, planId: "oi-lav", sharedProfileId: casa, payerProfileId: mine,
      sharedCategoryId: casaCategory("Mercado"), behavior: "flexible"
    });
    expect(declarar()).toBe(true);
    expect(declarar()).toBe(false);
    expect(store.getSnapshot().notice?.message).toMatch(/ya son un gasto de la casa/);
  });
});

describe("omitir una fecha de un gasto fijo", () => {
  const conRegla = () => {
    const store = freshStore();
    const doc = store.getSnapshot().document;
    const cuenta = doc.accounts.find((a) => a.deletedAt == null)!;
    const categoria = doc.categories.find((c) => c.deletedAt == null && !c.archived)!;
    store.upsertRecurringRule({ label: "Agua", type: "expense", amountMinor: 7000, cadence: "monthly", dueDay: 20, startDate: "2026-09-01", categoryId: categoria.id, paymentMethod: "debit", accountId: cuenta.id });
    const regla = store.getSnapshot().document.recurringRules.at(-1)!;
    return { store, regla };
  };

  it("la marca como confirmada sin escribir ningún gasto", () => {
    const { store, regla } = conRegla();
    const antes = store.getSnapshot().document.movements.length;
    expect(store.skipRecurrence({ ruleId: regla.id, date: "2026-09-20" })).toBe(true);
    const doc = store.getSnapshot().document;
    expect(doc.recurringRules.find((r) => r.id === regla.id)?.skippedDates).toEqual(["2026-09-20"]);
    expect(doc.movements).toHaveLength(antes);
  });

  it("no la omite dos veces", () => {
    const { store, regla } = conRegla();
    store.skipRecurrence({ ruleId: regla.id, date: "2026-09-20" });
    expect(store.skipRecurrence({ ruleId: regla.id, date: "2026-09-20" })).toBe(false);
  });

  it("editar la regla no borra lo omitido", () => {
    const { store, regla } = conRegla();
    store.skipRecurrence({ ruleId: regla.id, date: "2026-09-20" });
    store.upsertRecurringRule({ id: regla.id, label: "Agua potable", type: "expense" });
    expect(store.getSnapshot().document.recurringRules.find((r) => r.id === regla.id)?.skippedDates).toEqual(["2026-09-20"]);
  });
});

describe("etiquetas", () => {
  it("normaliza lo escrito y etiqueta varios en un solo acto", () => {
    const store = freshStore();
    const doc = store.getSnapshot().document;
    const category = doc.categories.find((c) => c.deletedAt == null && !c.archived)!.id;
    expect(store.addMovement({ kind: "expense", amountMinor: 1_000, date: "2026-09-10", paymentMethod: "debit", accountId: doc.accounts[0]!.id, categoryId: category, behavior: "flexible", tags: normalizeTags(" Viaje Cusco , #viaje cusco, boda ") })).toBe(true);
    const first = store.getSnapshot().document.movements[0]!;
    expect(first.tags).toEqual(["viaje cusco", "boda"]);
    expect(store.addMovement({ kind: "expense", amountMinor: 2_000, date: "2026-09-11", paymentMethod: "debit", accountId: doc.accounts[0]!.id, categoryId: category, behavior: "flexible" })).toBe(true);
    const second = store.getSnapshot().document.movements[0]!;
    expect(store.tagMovements([first.id, second.id], "#Boda")).toEqual({ changed: 1, skipped: 1 });
    expect(store.getSnapshot().document.movements.find((m) => m.id === second.id)?.tags).toEqual(["boda"]);
    expect(store.undo()).toBe(true);
    expect(store.getSnapshot().document.movements.find((m) => m.id === second.id)?.tags).toBeUndefined();
  });
});

/* La persona de otro aparato que ya se conocía por otra casa: entra también a
   ésta, y no se duplica. */
describe("la persona de otro aparato y su casa", () => {
  it("la que ya existía queda como integrante de la casa que se pide", () => {
    const store = freshStore();
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Casa", "shared", [mine]);
    store.createProfile("Playa", "shared", [mine]);
    const perfil = (name: string) => store.getSnapshot().registry.profiles.find((p) => p.name === name)!;
    const rocco = store.createRemotePerson("Rocco", perfil("Casa").id);
    expect(store.createRemotePerson("Rocco", perfil("Playa").id)).toBe(rocco);
    expect(perfil("Playa").linkedProfileIds).toContain(rocco);
    expect(perfil("Casa").linkedProfileIds).toContain(rocco);
    expect(store.getSnapshot().registry.profiles.filter((p) => p.name === "Rocco")).toHaveLength(1);
  });
});
