import { describe, expect, it } from "vitest";
import { HOUSE_GROUP_ID, UNGROUPED_ID, assignedTotal, groupAmount, groupPlan } from "../groupPlan";
import type { ProfileDocument } from "../model";

/* El plan por GRUPO (maqueta v2, 2026-09-26): el grupo manda; sin monto
   propio vale la suma de sus categorías; Casa no entra al reparto y lo
   huérfano cae en «Sin grupo». */
const now = 1;
const doc = (): ProfileDocument => ({
  profileId: "yo", loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], creditCards: [],
  incomeSources: [], householdPlan: [], householdAgreements: [], recurringRules: [],
  categoryGroups: [
    { id: "g-fun", name: "Disfrutar", budgetMinor: 96000, sortOrder: 2, updatedAt: now },
    { id: "g-me", name: "Personal", sortOrder: 1, updatedAt: now },
    { id: HOUSE_GROUP_ID, name: "Casa", sortOrder: 0, updatedAt: now }
  ],
  categories: [
    { id: "delivery", name: "Delivery", groupId: "g-fun", budgetMinor: 20000, updatedAt: now },
    { id: "salidas", name: "Salidas", groupId: "g-fun", updatedAt: now },
    { id: "salud", name: "Salud", groupId: "g-me", budgetMinor: 30000, updatedAt: now },
    { id: "ropa", name: "Ropa", groupId: "g-me", budgetMinor: 15000, updatedAt: now },
    { id: "casa", name: "Para la casa", groupId: HOUSE_GROUP_ID, updatedAt: now },
    { id: "suelta", name: "Suelta", updatedAt: now }
  ],
  accounts: [{ id: "a", name: "Sueldo", kind: "bank", currency: "PEN", openingBalanceMinor: 500000, openingAsOf: "2026-08-01", updatedAt: now }],
  movements: [
    { kind: "expense", id: "e1", amountMinor: 4000, date: "2026-09-27", paymentMethod: "debit", accountId: "a", categoryId: "delivery", behavior: "flexible", createdAt: now, updatedAt: now },
    { kind: "expense", id: "e2", amountMinor: 6000, date: "2026-09-28", paymentMethod: "debit", accountId: "a", categoryId: "salidas", behavior: "flexible", createdAt: now, updatedAt: now },
    { kind: "expense", id: "e3", amountMinor: 9000, date: "2026-09-10", paymentMethod: "debit", accountId: "a", categoryId: "salidas", behavior: "flexible", createdAt: now, updatedAt: now },
    { kind: "expense", id: "e4", amountMinor: 50000, date: "2026-09-28", paymentMethod: "debit", accountId: "a", categoryId: "casa", behavior: "flexible", createdAt: now, updatedAt: now }
  ],
  preferences: { motion: true, compact: false, startDayOfMonth: 25, updatedAt: now },
  meta: { updatedAt: now, schemaVersion: 3 }
} as unknown as ProfileDocument);

describe("el plan por grupo", () => {
  const groups = groupPlan(doc(), "2026-10", "PEN", "2026-09-29");
  const byId = new Map(groups.map((group) => [group.id, group]));

  it("deja fuera a Casa y junta lo huérfano en «Sin grupo», al final", () => {
    expect(groups.map((group) => group.id)).toEqual(["g-me", "g-fun", UNGROUPED_ID]);
  });

  it("el grupo con monto propio manda sobre lo que reparten sus categorías", () => {
    const fun = byId.get("g-fun")!;
    expect(fun.amountMinor).toBe(96000);
    expect(fun.categoriesAssignedMinor).toBe(20000);
    expect(groupAmount(fun)).toBe(96000);
  });

  it("sin monto propio, el grupo vale la suma de sus categorías", () => {
    expect(groupAmount(byId.get("g-me")!)).toBe(45000);
    expect(assignedTotal(groups)).toBe(96000 + 45000);
  });

  it("lo gastado es del ciclo en curso, y el ciclo pasado se lee aparte", () => {
    const fun = byId.get("g-fun")!;
    expect(fun.spentMinor).toBe(10000);
    expect(fun.previousMinor).toBe(9000);
  });

  it("una subcategoría archivada cuenta por lo que ya gastó, sin su monto", () => {
    const book = doc();
    book.categoryGroups = book.categoryGroups.map((group) => (group.id === "g-fun" ? { ...group, budgetMinor: undefined } : group));
    const antes = groupPlan(book, "2026-10", "PEN", "2026-09-29").find((group) => group.id === "g-fun")!;
    book.categories = book.categories.map((category) => (category.id === "delivery" ? { ...category, archived: true } : category));
    const fun = groupPlan(book, "2026-10", "PEN", "2026-09-29").find((group) => group.id === "g-fun")!;
    expect(antes.spentMinor).toBe(10000);
    expect(fun.spentMinor).toBe(10000);
    expect(groupAmount(fun)).toBe(0);
    // Sin gasto en el ciclo ni en el anterior, ya no aparece.
    expect(groupPlan(book, "2027-03", "PEN", "2027-02-28").find((group) => group.id === "g-fun")!.categories.map((category) => category.id)).toEqual(["salidas"]);
  });
});
