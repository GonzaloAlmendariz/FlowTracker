import { describe, expect, it } from "vitest";
import { householdAsSpending } from "../houseSpending";
import { accountBalance, cardDebt, netWorthByCurrency, totals } from "../selectors";
import type { ProfileDocument } from "../model";

/* El caso real (2026-09-25): el gas con Plin desde la cuenta Scotiabank, la
   comida con la Visa, y después el abono. Antes, «Ingresos frente a gastos»
   contaba sólo la comida. */
const now = 1;
const doc = (): ProfileDocument => ({
  profileId: "yo", loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [], categoryGroups: [],
  recurringRules: [], householdPlan: [], householdAgreements: [],
  categories: [{ id: "food", name: "Comida", updatedAt: now }],
  accounts: [{ id: "scotia", name: "Cuenta sueldo", kind: "bank", currency: "PEN", openingBalanceMinor: 300000, openingAsOf: "2026-09-01", updatedAt: now }],
  creditCards: [{ id: "visa", name: "Visa", currency: "PEN", currencies: ["PEN"], creditLimitMinor: 400000, closingDay: 21, dueDay: 15, openingDebtMinor: 0, openingAsOf: "2026-09-01", updatedAt: now }],
  movements: [
    { kind: "transfer", id: "gas", amountMinor: 6000, date: "2026-09-25", from: { kind: "account", id: "scotia" }, to: { kind: "account", id: "caja", profileId: "casa" }, forHousehold: { profileId: "casa", categoryLabel: "Servicios" }, createdAt: now, updatedAt: now },
    { kind: "expense", id: "comida", amountMinor: 8159, date: "2026-09-25", paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", categoryId: "para-la-casa", behavior: "flexible", advanceFor: "casa", createdAt: now, updatedAt: now },
    { kind: "transfer", id: "abono", amountMinor: 142841, date: "2026-09-30", from: { kind: "account", id: "scotia" }, to: { kind: "account", id: "comun", profileId: "casa" }, createdAt: now, updatedAt: now },
    { kind: "transfer", id: "devuelto", amountMinor: 5000, date: "2026-10-02", from: { kind: "account", id: "comun", profileId: "casa" }, to: { kind: "account", id: "scotia" }, createdAt: now, updatedAt: now },
    { kind: "expense", id: "cafe", amountMinor: 1000, date: "2026-09-26", paymentMethod: "debit", accountId: "scotia", categoryId: "food", behavior: "flexible", createdAt: now, updatedAt: now }
  ],
  preferences: { motion: true, compact: false, startDayOfMonth: 25, updatedAt: now },
  meta: { updatedAt: now, schemaVersion: 3 }
} as unknown as ProfileDocument);

describe("lo que pusiste para la casa se lee como gasto tuyo", () => {
  it("el gas con Plin, la comida con tarjeta y el abono cuentan igual; lo devuelto resta", () => {
    const antes = totals(doc(), "2026-10").expenseAccrualMinor.PEN ?? 0;
    const despues = totals(householdAsSpending(doc()), "2026-10").expenseAccrualMinor.PEN ?? 0;
    expect(antes).toBe(1000); // sólo el café: la comida con tarjeta y el gas quedaban fuera
    expect(despues).toBe(1000 + 6000 + 8159 + 142841 - 5000);
  });

  it("los saldos, la deuda y el patrimonio no cambian: sólo cambia cómo se lee", () => {
    const d = doc();
    const t = householdAsSpending(d);
    expect(accountBalance(t, "scotia", "2026-10-10")).toBe(accountBalance(d, "scotia", "2026-10-10"));
    expect(cardDebt(t, "visa", "2026-10-10")).toBe(cardDebt(d, "visa", "2026-10-10"));
    expect(netWorthByCurrency(t, "2026-10-10")).toEqual(netWorthByCurrency(d, "2026-10-10"));
  });

  it("no toca el documento original y se calcula una vez por versión", () => {
    const d = doc();
    const t = householdAsSpending(d);
    expect(d.movements.find((m) => m.id === "gas")?.kind).toBe("transfer");
    expect(householdAsSpending(d)).toBe(t);
    expect(t.categories.some((c) => c.id === "para-la-casa")).toBe(true);
  });
});
