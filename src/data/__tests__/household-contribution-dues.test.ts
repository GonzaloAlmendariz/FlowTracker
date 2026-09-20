import { describe, expect, it } from "vitest";
import { householdContributionDues } from "../selectors";
import type { ProfileDocument } from "../model";

const now = 1;
const base = (movements: unknown[], day?: number): ProfileDocument => ({
  profileId: "casa", creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [],
  savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [], recurringRules: [],
  accounts: [{ id: "comun", name: "Común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-09-01", colorRole: "savings", iconKey: "bank", holderProfileIds: ["yo", "rocco"], updatedAt: now }],
  movements,
  preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now,
    householdSplitRule: [{ profileId: "rocco", capMinor: 50000, contributionDay: day }] },
  meta: { updatedAt: now, schemaVersion: 3 }
} as unknown as ProfileDocument);

const abono = (date: string, amountMinor = 50000) => ({
  kind: "transfer", id: `t-${date}`, amountMinor, date,
  from: { kind: "account", id: "rocco", profileId: "rocco" }, to: { kind: "account", id: "comun" },
  createdAt: now, updatedAt: now
});

const members = ["yo", "rocco"];

describe("los abonos que la casa espera", () => {
  it("sin día declarado no hay nada que esperar, y por tanto nada que reprochar", () => {
    expect(householdContributionDues(base([]), members, "2026-09-20")).toEqual([]);
  });

  it("dice que está pendiente antes de su día", () => {
    const dues = householdContributionDues(base([], 25), members, "2026-09-20");
    expect(dues).toHaveLength(1);
    expect(dues[0]).toMatchObject({ profileId: "rocco", day: 25, dueOn: "2026-09-25", state: "pendiente", arrivedMinor: 0 });
  });

  it("dice que llegó aunque venga partido en dos y un día antes", () => {
    const dues = householdContributionDues(base([abono("2026-09-24", 20000), abono("2026-09-25", 30000)], 25), members, "2026-09-25");
    expect(dues[0]).toMatchObject({ state: "llegó", arrivedMinor: 50000 });
  });

  /* Lo que de verdad justifica el día: poder decir que NO llegó. */
  it("pasada la gracia y sin nada que haya entrado, dice que no llegó", () => {
    const dues = householdContributionDues(base([], 10), members, "2026-09-13");
    expect(dues[0]).toMatchObject({ day: 10, dueOn: "2026-09-10", state: "no llegó" });
  });

  it("agotada la gracia mira al mes siguiente, no repite el de este mes para siempre", () => {
    const dues = householdContributionDues(base([abono("2026-09-10")], 10), members, "2026-09-30", 40);
    expect(dues[0].dueOn).toBe("2026-10-10");
  });

  /* Pasadas tres semanas la casa se calla: un «no llegó» de hace un mes o se
     arregló fuera de la app, o no se va a arreglar leyendo una alerta. */
  it("pasado el plazo largo deja de insistir con el del mes y mira al siguiente", () => {
    const dues = householdContributionDues(base([], 1), members, "2026-09-30", 40);
    expect(dues[0].dueOn).toBe("2026-10-01");
  });

  it("no inventa un vencimiento de alguien que ya no es de la casa", () => {
    expect(householdContributionDues(base([], 25), ["yo"], "2026-09-20")).toEqual([]);
  });

  it("sólo asoma dentro del horizonte que se le pide", () => {
    expect(householdContributionDues(base([], 28), members, "2026-09-01", 7)).toEqual([]);
  });
});
