import { describe, expect, it } from "vitest";
import { paydayOutlook } from "../outlook";
import { personalCycleView } from "../personalCycle";
import type { ProfileDocument } from "../model";

/* Inicio personal (2026-09-26): lo disponible hasta el sueldo, a dónde va lo que
   hay hoy, y los atajos de «Simular un gasto» sacados de sus propios gastos. */
const now = 1;
const doc = (): ProfileDocument => ({
  profileId: "yo", loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], categoryGroups: [], creditCards: [],
  incomeSources: [{ id: "src", name: "Sueldo", updatedAt: now }],
  categories: [{ id: "food", name: "Comer", updatedAt: now }],
  householdPlan: [], householdAgreements: [],
  accounts: [{ id: "a", name: "Sueldo", kind: "bank", currency: "PEN", openingBalanceMinor: 400000, openingAsOf: "2026-09-01", updatedAt: now }],
  recurringRules: [{ id: "r-sueldo", label: "Sueldo", type: "income", amountMinor: 290000, cadence: "monthly", dueDay: 25, sourceId: "src", accountId: "a", startDate: "2026-09-25", updatedAt: now }],
  movements: [
    { kind: "income", id: "s", amountMinor: 290000, date: "2026-09-25", accountId: "a", sourceId: "src", recurringRuleId: "r-sueldo", createdAt: now, updatedAt: now },
    ...["2026-09-20", "2026-09-22", "2026-09-24"].map((date, i) => ({ kind: "expense", id: `t${i}`, amountMinor: 1000 + i * 100, date, paymentMethod: "debit", accountId: "a", categoryId: "food", behavior: "flexible", note: "Taxi", createdAt: now, updatedAt: now })),
    { kind: "expense", id: "m", amountMinor: 4110, date: "2026-09-24", paymentMethod: "debit", accountId: "a", categoryId: "food", behavior: "flexible", note: "Makis", createdAt: now, updatedAt: now }
  ],
  preferences: { motion: true, compact: false, startDayOfMonth: 25, updatedAt: now },
  meta: { updatedAt: now, schemaVersion: 3 }
} as unknown as ProfileDocument);

describe("el ciclo personal en Inicio", () => {
  it("lo disponible es lo que queda tras la casa, y el reparto cuadra con lo que hay", () => {
    const d = doc();
    const house = [{ id: "house", date: "2026-09-30", label: "Aporte a la casa", amountMinor: 136841, kind: "houseContribution" as const }];
    const view = personalCycleView(d, paydayOutlook(d, "2026-09-26", "PEN", house));
    const opening = view.openingMinor;
    expect(view.availableMinor).toBe(opening - 136841);
    expect(view.slices.reduce((sum, slice) => sum + slice.amountMinor, 0)).toBe(opening);
    expect(view.untilDate).toBe("2026-10-24");
    // La línea trae el sueldo ya cobrado y el abono por venir.
    expect(view.marks.map((mark) => [mark.date, mark.kind, mark.done])).toEqual([["2026-09-25", "income", true], ["2026-09-30", "house", false]]);
  });

  // Estudio, 2026-10-03: las clases de inglés no aparecían en la línea del ciclo.
  it("la línea marca también el ingreso variable que ya llegó, y no el que no", () => {
    const d = doc();
    d.incomeSources.push({ id: "free", name: "Freelance", updatedAt: now });
    d.movements.push({ kind: "income", id: "duo", amountMinor: 64000, date: "2026-09-25", accountId: "a", sourceId: "free", note: "Ingles Duo x8", createdAt: now, updatedAt: now } as never);
    d.movements.push({ kind: "income", id: "luego", amountMinor: 12000, date: "2026-10-02", accountId: "a", sourceId: "free", createdAt: now, updatedAt: now } as never);
    const view = personalCycleView(d, paydayOutlook(d, "2026-09-26", "PEN", []));
    const ingresos = view.marks.filter((mark) => mark.kind === "income").map((mark) => [mark.label, mark.done]);
    expect(ingresos).toContainEqual(["Ingles Duo x8", true]);
    // El del 2 oct. todavía no llegó el 26 set.: no se dibuja.
    expect(ingresos.some(([label]) => label === "Freelance")).toBe(false);
  });

  it("los atajos son sus gastos más frecuentes, con su monto habitual", () => {
    const d = doc();
    const view = personalCycleView(d, paydayOutlook(d, "2026-09-26", "PEN", []));
    expect(view.frequent[0]).toEqual({ label: "Taxi", amountMinor: 1100, count: 3 });
    expect(view.frequent[1]).toMatchObject({ label: "Makis", count: 1 });
  });

  // El saldo de una categoría es del ciclo: con el sueldo a mitad de ciclo, «Por día» lo repartía hasta el sueldo.
  it("los días que quedan son los del ciclo y no los que faltan para el sueldo", () => {
    const d = doc();
    d.preferences.startDayOfMonth = 1;
    const view = personalCycleView(d, paydayOutlook(d, "2026-10-20", "PEN", []));
    expect(view.untilDate).toBe("2026-10-24");
    expect(view.daysLeft).toBe(12);
    expect(personalCycleView(d, paydayOutlook(d, "2026-10-31", "PEN", [])).daysLeft).toBe(1);
  });
});
