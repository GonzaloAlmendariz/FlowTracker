import { describe, expect, it } from "vitest";
import { paydayOutlook } from "../outlook";
import { cycleDayDetail, personalCycleView } from "../personalCycle";
import type { ProfileDocument } from "../model";

/* Gonzalo, 2026-12-12: «no tengo forma aún de saber cuánto realmente me
   falta». Saldo 496.97; la casa le devuelve 227.83 (la mitad de la cama);
   Visa del 15 por 815.39 (con la cuota de la cama, 455.67); teléfono 40;
   sueldo el 25. Le faltan 130.59. */
const now = 1;
const doc = (forHousehold: boolean): ProfileDocument => ({
  profileId: "yo", loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], categoryGroups: [],
  incomeSources: [{ id: "s", name: "Sueldo", updatedAt: now }],
  categories: [{ id: "tel", name: "Teléfono", updatedAt: now }, { id: "com", name: "Comida", updatedAt: now }],
  accounts: [{ id: "bcp", name: "BCP", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 49697, openingAsOf: "2026-12-12", updatedAt: now }],
  creditCards: [{ id: "ibk", name: "Interbank Visa", currency: "PEN", creditLimitMinor: 600000, closingDay: 20, dueDay: 15, openingDebtMinor: 35972, openingAsOf: "2026-11-18", updatedAt: now,
    openingInstallments: [{ id: "cama", label: "Cama", currency: "PEN", amountMinor: 45567, count: 4, startMonth: "2026-11",
      ...(forHousehold ? { forHousehold: { profileId: "casa", categoryLabel: "Hogar", linkId: "l", declaredAt: now } } : {}) }] }],
  recurringRules: [
    { id: "sueldo", label: "Sueldo", type: "income", amountMinor: 310000, cadence: "monthly", dueDay: 25, sourceId: "s", accountId: "bcp", startDate: "2026-01-01", updatedAt: now },
    { id: "tel", label: "Teléfono", type: "expense", amountMinor: 4000, cadence: "monthly", dueDay: 20, categoryId: "tel", accountId: "bcp", paymentMethod: "debit", behavior: "fixed", startDate: "2026-12-01", updatedAt: now }
  ],
  movements: [{ kind: "expense", id: "alm", amountMinor: 1850, date: "2026-12-12", paymentMethod: "credit", cardId: "ibk", categoryId: "com", behavior: "flexible", note: "Almuerzo", createdAt: now, updatedAt: now }],
  preferences: { motion: true, compact: false, startDayOfMonth: 25, updatedAt: now },
  meta: { updatedAt: now, schemaVersion: 3 }
} as unknown as ProfileDocument);
const back = { id: "house-back:casa", date: "2026-12-12", kind: "income" as const, amountMinor: 22783, label: "La casa te devuelve Cama" };

describe("el recorrido de tu plata hasta el sueldo", () => {
  it("suma exactamente lo que falta: 496.97 + 227.83 − 815.39 − 40 = −130.59", () => {
    const view = personalCycleView(doc(true), paydayOutlook(doc(true), "2026-12-12", "PEN", [back]));
    expect(view.shortfallMinor).toBe(13059);
    const end = view.path.reduce((sum, row) => sum + row.sign * row.amountMinor, view.openingMinor);
    expect(end).toBe(-13059);
    expect(view.path.map((row) => [row.kind, row.sign * row.amountMinor])).toEqual([["back", 22783], ["card", -81539], ["fixed", -4000]]);
  });

  it("el pago de la Visa trae la cuota de la cama y dice si ya es de la casa", () => {
    const sin = personalCycleView(doc(false), paydayOutlook(doc(false), "2026-12-12", "PEN", []));
    expect(sin.shortfallMinor).toBe(35842);
    expect(sin.path.find((row) => row.kind === "card")?.parts).toEqual([{ cardId: "ibk", planId: "cama", label: "Cama", amountMinor: 45567, house: false }]);
    const con = personalCycleView(doc(true), paydayOutlook(doc(true), "2026-12-12", "PEN", [back]));
    expect(con.path.find((row) => row.kind === "card")?.parts?.[0].house).toBe(true);
  });

  it("un día tocado dice qué pasó, qué viene y con cuánto queda", () => {
    const d = doc(true);
    const view = personalCycleView(d, paydayOutlook(d, "2026-12-12", "PEN", [back]));
    const hoy = cycleDayDetail(d, view, "2026-12-12");
    expect(hoy.rows.map((row) => [row.label, row.sign, row.pending])).toEqual([["Almuerzo", 0, false], ["La casa te devuelve Cama", 1, true]]);
    expect(hoy.balanceMinor).toBe(49697 + 22783);
    const visa = cycleDayDetail(d, view, "2026-12-15");
    expect(visa.future).toBe(true);
    expect(visa.rows).toHaveLength(1);
    expect(visa.balanceMinor).toBe(49697 + 22783 - 81539);
    expect(cycleDayDetail(d, view, "2026-12-24").balanceMinor).toBe(-13059);
  });

  it("con el sueldo a mitad del ciclo, el día del sueldo ya lo cuenta", () => {
    const base = doc(true);
    const d = { ...base, preferences: { ...base.preferences, startDayOfMonth: 1 } } as ProfileDocument;
    const view = personalCycleView(d, paydayOutlook(d, "2026-12-12", "PEN", [back]));
    expect(view.range.endDate).toBe("2026-12-31");
    expect(cycleDayDetail(d, view, "2026-12-25").balanceMinor).toBe(-13059 + 310000);
  });

  it("lo que la casa te devolvió aparece en su día como plata que entra, y un reembolso también", () => {
    const d = doc(true);
    const con = { ...d, movements: [...d.movements,
      { kind: "transfer", id: "dev", amountMinor: 22783, date: "2026-12-12", note: "La casa te devuelve: Cama", from: { kind: "account", id: "comun", profileId: "casa" }, to: { kind: "account", id: "bcp" }, createdAt: now, updatedAt: now },
      { kind: "expense", id: "ref", amountMinor: 1000, date: "2026-12-12", paymentMethod: "debit", accountId: "bcp", categoryId: "com", behavior: "flexible", refundOf: "x", note: "Reembolso", createdAt: now, updatedAt: now }
    ] } as unknown as ProfileDocument;
    const view = personalCycleView(con, paydayOutlook(con, "2026-12-12", "PEN", []));
    const rows = cycleDayDetail(con, view, "2026-12-12").rows;
    expect(rows.find((row) => row.id === "dev")?.sign).toBe(1);
    expect(rows.find((row) => row.id === "ref")?.sign).toBe(1);
  });
});

describe("los atrasados del recorrido", () => {
  /* Un fijo sin pagar dos meses salía dos veces como «Atrasado · Diplomado»,
     igual las dos: entran hoy, pero cada uno dice cuándo vencía, en orden. */
  it("dicen cuándo vencían y van del más antiguo al más nuevo", () => {
    const base = doc(false);
    const conAtraso = { ...base, recurringRules: [...base.recurringRules,
      { id: "dip", label: "Diplomado", type: "expense", amountMinor: 42000, cadence: "monthly", dueDay: 5, categoryId: "tel", accountId: "bcp", paymentMethod: "debit", behavior: "fixed", startDate: "2026-11-01", updatedAt: now }] } as unknown as ProfileDocument;
    const view = personalCycleView(conAtraso, paydayOutlook(conAtraso, "2026-12-12", "PEN"));
    const dip = view.path.filter((row) => row.label === "Diplomado");
    expect(dip.map((row) => [row.date, row.overdue, row.dueOn])).toEqual([["2026-12-12", true, "2026-11-05"], ["2026-12-12", true, "2026-12-05"]]);
  });
});
