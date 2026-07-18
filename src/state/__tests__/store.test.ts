import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";

// A fresh store boots on a seeded document (accounts: acc-bank; categories: food;
// income sources: src-salary), so tests can reference those ids directly.
const freshStore = () => new FlowStore(new MemoryAdapter());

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
    expect(s.getSnapshot().document.movements).toHaveLength(0);
  });
});

describe("store integrity guards", () => {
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
});
