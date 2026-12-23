import { describe, expect, it } from "vitest";
import { paydayOutlook } from "../outlook";
import { UPCOMING_DAYS, cycleDayDetail, personalCycleView } from "../personalCycle";
import { addDays } from "../dates";
import type { ProfileDocument } from "../model";

/* El 23, con el ciclo cerrando el 24, el gráfico no mostraba el aporte a la casa
   ni el pago de la tarjeta del mes que viene (Gonzalo, 2026-12-23). */
const TODAY = "2026-12-23";
const doc = (withSalary: boolean) => ({
  profileId: "yo", loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], categoryGroups: [],
  incomeSources: [{ id: "s", name: "Sueldo", updatedAt: 1 }], categories: [{ id: "c", name: "Comida", updatedAt: 1 }],
  accounts: [{ id: "a", name: "Cuenta uno", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 250000, openingAsOf: "2026-11-01", updatedAt: 1 }],
  creditCards: [{ id: "t", name: "Tarjeta uno", currency: "PEN", creditLimitMinor: 500000, closingDay: 21, dueDay: 15, openingDebtMinor: 0, openingAsOf: "2026-11-01", updatedAt: 1 }],
  recurringRules: withSalary ? [{ id: "sueldo", label: "Sueldo", type: "income", amountMinor: 300000, cadence: "monthly", dueDay: 25, sourceId: "s", accountId: "a", startDate: "2026-12-01", updatedAt: 1 }] : [],
  movements: [{ kind: "expense", id: "compra", amountMinor: 45000, date: "2026-12-10", paymentMethod: "credit", cardId: "t", categoryId: "c", behavior: "flexible", createdAt: 1, updatedAt: 1 }],
  preferences: { motion: true, compact: false, startDayOfMonth: 25, updatedAt: 1 }, meta: { updatedAt: 1, schemaVersion: 3 }
} as unknown as ProfileDocument);
const abono = { id: "house:casa:2026-12-30", date: "2026-12-30", kind: "houseContribution" as const, amountMinor: 120000, label: "Aporte a la casa" };

describe.each([["con sueldo", true], ["sin sueldo declarado", false]] as const)("los próximos días, %s", (_name, withSalary) => {
  const d = doc(withSalary);
  const view = personalCycleView(d, paydayOutlook(d, TODAY, "PEN", [abono]));
  const window = { ...view, ...view.upcoming };

  it("cruzan el cierre del ciclo y traen el abono y la tarjeta", () => {
    expect(view.range.endDate).toBe("2026-12-24");
    expect(view.upcoming.range.endDate).toBe(addDays(TODAY, UPCOMING_DAYS));
    const pending = view.upcoming.marks.filter((mark) => !mark.done).map((mark) => [mark.date, mark.kind, mark.amountMinor]);
    expect(pending).toEqual([...(withSalary ? [["2026-12-25", "income", 300000]] : []), ["2026-12-30", "house", 120000], ["2027-01-15", "card", 45000]]);
  });

  it("cada día por venir: víspera + filas = saldo estimado", () => {
    for (let date = addDays(TODAY, 1); date <= view.upcoming.range.endDate; date = addDays(date, 1)) {
      const day = cycleDayDetail(d, window, date);
      const sum = day.rows.reduce((total, row) => total + row.sign * row.amountMinor, 0);
      expect(cycleDayDetail(d, window, addDays(date, -1)).balanceMinor + sum, date).toBe(day.balanceMinor);
    }
  });

  it("los días de atrás llevan su saldo real", () => {
    expect(cycleDayDetail(d, window, view.upcoming.range.startDate).balanceMinor).toBe(250000);
  });
});
