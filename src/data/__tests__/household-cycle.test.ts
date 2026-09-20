import { describe, expect, it } from "vitest";
import { householdContributionDues } from "../selectors";
import { financialMonthKeyOf, financialMonthRange } from "../dates";
import type { ProfileDocument } from "../model";

const now = 1;

/** La casa de Gonzalo: su ciclo de pagos empieza el 26, no el 1. */
const casa = (movements: unknown[], startDay: number, day?: number): ProfileDocument => ({
  profileId: "casa", creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [],
  savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [], recurringRules: [],
  accounts: [{ id: "comun", name: "Común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-01-01", colorRole: "savings", iconKey: "bank", holderProfileIds: ["yo", "rocco"], updatedAt: now }],
  movements,
  preferences: { motion: true, compact: false, startDayOfMonth: startDay, updatedAt: now,
    householdSplitRule: [{ profileId: "rocco", capMinor: 50000, contributionDay: day }] },
  meta: { updatedAt: now, schemaVersion: 3 }
} as unknown as ProfileDocument);

const abono = (date: string, amountMinor = 50000) => ({
  kind: "transfer", id: `t-${date}`, amountMinor, date,
  from: { kind: "account", id: "rocco", profileId: "rocco" }, to: { kind: "account", id: "comun" },
  createdAt: now, updatedAt: now
});

const members = ["yo", "rocco"];

describe("el ciclo de la casa no es el mes del calendario", () => {
  /* El ciclo que empieza el 26 se etiqueta por el mes en que TERMINA: «2026-10»
   * es 26-set a 25-oct. Todo lo demás de esta prueba depende de entenderlo. */
  it("un ciclo que empieza el 26 se nombra por el mes en que cierra", () => {
    expect(financialMonthRange("2026-10", 26)).toEqual({ monthKey: "2026-10", startDate: "2026-09-26", endDate: "2026-10-25" });
    expect(financialMonthKeyOf("2026-09-30", 26)).toBe("2026-10");
  });

  /* EL DEFECTO. Rocco abona el 30. Con el ciclo empezando el 26, ese abono cae
   * en el ciclo «2026-10». Buscarlo con la clave «2026-09» —el mes calendario
   * de la fecha de vencimiento— lo busca en una ventana que cerró el día 25, así
   * que nunca aparece y la casa dice «no llegó» para siempre. */
  it("encuentra el abono del 30 aunque el ciclo empiece el 26", () => {
    const dues = householdContributionDues(casa([abono("2026-09-30")], 26, 30), members, "2026-09-30");
    expect(dues).toHaveLength(1);
    expect(dues[0]).toMatchObject({ dueOn: "2026-09-30", state: "llegó", arrivedMinor: 50000 });
  });

  it("y sigue diciendo que no llegó cuando de verdad no llegó", () => {
    const dues = householdContributionDues(casa([], 26, 30), members, "2026-10-03");
    expect(dues[0]).toMatchObject({ dueOn: "2026-09-30", state: "no llegó", arrivedMinor: 0 });
  });

  /* Un abono del día 3 pertenece al ciclo que abrió el 26 del mes anterior. */
  it("un abono de principios de mes cae en el ciclo que ya estaba abierto", () => {
    const dues = householdContributionDues(casa([abono("2026-10-03")], 26, 3), members, "2026-10-03");
    expect(dues[0]).toMatchObject({ dueOn: "2026-10-03", state: "llegó", arrivedMinor: 50000 });
  });

  it("con el ciclo empezando el 1 nada de esto cambia", () => {
    const dues = householdContributionDues(casa([abono("2026-09-30")], 1, 30), members, "2026-09-30");
    expect(dues[0]).toMatchObject({ dueOn: "2026-09-30", state: "llegó", arrivedMinor: 50000 });
  });
});
