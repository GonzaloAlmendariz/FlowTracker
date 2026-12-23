import { describe, expect, it } from "vitest";
import { householdContributionCashEvents, knownCashForecast } from "../selectors";
import type { ProfileDocument } from "../model";

/* Gonzalo, 2026-09-25: «No está proyectando el abono de la casa, que es el 30
   en mi caso». El acuerdo vive en el libro compartido; la proyección de su caja
   sólo leía el personal. */

const now = 1;
const casa = (movements: unknown[], myDay?: number): ProfileDocument => ({
  profileId: "casa", creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [],
  savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [], recurringRules: [],
  accounts: [{ id: "comun", name: "Común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-09-01", colorRole: "savings", iconKey: "bank", holderProfileIds: ["yo", "rocco"], updatedAt: now }],
  movements,
  preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now,
    householdSplitRule: [{ profileId: "rocco", capMinor: 50000, contributionDay: 10 }, { profileId: "yo", contributionDay: myDay }] },
  meta: { updatedAt: now, schemaVersion: 3 }
} as unknown as ProfileDocument);

// Lo que la casa gastó en el ciclo: sin plan, el reparto sale de lo que costó.
const gastoCasa = { kind: "expense", id: "g-1", amountMinor: 100000, date: "2026-09-05", accountId: "comun", paymentMethod: "debit", categoryId: "x", behavior: "fixed", createdAt: now, updatedAt: now };
const abono = (profileId: string, date: string, amountMinor: number) => ({
  kind: "transfer", id: `t-${profileId}-${date}`, amountMinor, date,
  from: { kind: "account", id: profileId, profileId }, to: { kind: "account", id: "comun" },
  createdAt: now, updatedAt: now
});
const members = ["yo", "rocco"];

describe("el abono acordado a la casa en la proyección de tu caja", () => {
  it("aparece el día acordado, por lo que te falta poner en ese ciclo", () => {
    const events = householdContributionCashEvents(casa([gastoCasa], 30), "yo", members, "2026-09-24", 30, "PEN", "la casa");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ date: "2026-09-30", kind: "houseContribution", label: "Aporte a la casa" });
    expect(events[0].amountMinor).toBeGreaterThan(0);
  });

  it("si ya abonaste tu parte del ciclo, no vuelve a restarla", () => {
    const antes = householdContributionCashEvents(casa([gastoCasa], 30), "yo", members, "2026-09-24")[0];
    const events = householdContributionCashEvents(casa([gastoCasa, abono("yo", "2026-09-20", antes.amountMinor)], 30), "yo", members, "2026-09-24");
    expect(events).toEqual([]);
  });

  it("sin día declarado no hay fecha que proyectar", () => {
    expect(householdContributionCashEvents(casa([gastoCasa]), "yo", members, "2026-09-24")).toEqual([]);
  });

  it("quien no es de la casa no tiene abono que proyectar", () => {
    expect(householdContributionCashEvents(casa([gastoCasa], 30), "yo", ["rocco"], "2026-09-24")).toEqual([]);
  });

  it("baja el saldo proyectado exactamente en lo que abonas", () => {
    const personal = casa([], undefined);
    const sin = knownCashForecast(personal, "2026-09-24", 30, "PEN");
    const events = householdContributionCashEvents(casa([gastoCasa], 30), "yo", members, "2026-09-24");
    const con = knownCashForecast(personal, "2026-09-24", 30, "PEN", events);
    expect(con.events.some((event) => event.kind === "houseContribution")).toBe(true);
    expect(sin.points.at(-1)!.balanceMinor - con.points.at(-1)!.balanceMinor).toBe(events[0].amountMinor);
  });
});
