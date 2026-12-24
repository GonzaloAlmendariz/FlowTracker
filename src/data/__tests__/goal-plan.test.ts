import { describe, expect, it } from "vitest";
import { goalFundingPace, goalUsedOn } from "../selectors";
import { savingsRoom } from "../savingsRoom";
import type { PaydayOutlook } from "../outlook";
import { goalAccountSplits, goalEntries, goalPlan, monthlyPaymentsNow } from "../goalPlan";
import type { ProfileDocument } from "../model";
import { emptyDoc } from "./helpers";

/* El aporte de un ciclo, la fecha estimada y el reparto de la cuenta: las tres
 * cifras de Plan › Ahorro. */
const HOY = "2026-12-22";
const libro = (aportes: [string, number][], extra: Partial<ProfileDocument["savingsGoals"][number]> = {}): ProfileDocument => {
  const doc = emptyDoc();
  doc.preferences = { ...doc.preferences, startDayOfMonth: 1 };
  doc.accounts = [{ id: "banco", name: "Ahorros", kind: "bank", currency: "PEN", openingBalanceMinor: 340_000, openingAsOf: "2026-01-01", colorRole: "savings", iconKey: "bank", updatedAt: 1 }];
  doc.savingsGoals = [{ id: "viaje", name: "Viaje", currency: "PEN", targetAmountMinor: 120_000, targetMode: "fixed", targetDate: "2027-06-15", funding: "earmark", backingAccountId: "banco", colorRole: "leisure", iconKey: "goal", updatedAt: 1, ...extra }];
  doc.savingsAllocations = aportes.map(([date, amountMinor], index) => ({ id: `a${index}`, goalId: "viaje", accountId: "banco", amountMinor, date, updatedAt: 1 }));
  return doc;
};

describe("el aporte de este ciclo", () => {
  it("reparte lo pendiente entre los meses hasta la fecha", () => {
    expect(goalPlan(libro([]), "viaje", HOY)).toMatchObject({ dueMinor: 20_000, pendingMinor: 20_000, estimatedMonth: null });
  });
  it("no baja al aportar: con el aporte completo, no hay nada pendiente", () => {
    expect(goalPlan(libro([["2026-12-05", 5_000]]), "viaje", HOY)).toMatchObject({ dueMinor: 20_000, pendingMinor: 15_000 });
    expect(goalPlan(libro([["2026-12-05", 20_000]]), "viaje", HOY)).toMatchObject({ dueMinor: 20_000, pendingMinor: 0 });
  });
  it("sacar lo aportado lo vuelve a dejar pendiente", () => {
    expect(goalPlan(libro([["2026-12-05", 20_000], ["2026-12-10", -20_000]]), "viaje", HOY)).toMatchObject({ dueMinor: 20_000, pendingMinor: 20_000 });
  });
  it("no cambia al pasar de mes a mitad de un ciclo", () => {
    const doc = libro([["2026-12-26", 24_000]]);
    doc.preferences = { ...doc.preferences, startDayOfMonth: 25 };
    for (const dia of ["2026-12-26", "2027-01-01", "2027-01-24"]) expect(goalPlan(doc, "viaje", dia)).toMatchObject({ dueMinor: 24_000, pendingMinor: 0 });
  });
  it("es el mismo en las tres tarjetas, también a mitad de un ciclo", () => {
    const doc = libro([]);
    doc.preferences = { ...doc.preferences, startDayOfMonth: 25 };
    const outlook = { currency: "PEN", today: "2026-12-28", salary: { amountMinor: 600_000 }, salaryCycle: { days: 31, freeMinor: 250_000 }, habitualPerDayMinor: null } as unknown as PaydayOutlook;
    // Del ciclo de enero al de junio hay cinco, aunque en el calendario todavía sea diciembre.
    expect(goalPlan(doc, "viaje", outlook.today)!.dueMinor).toBe(24_000);
    expect(savingsRoom(doc, outlook)!.goals[0]!.requiredMonthlyMinor).toBe(24_000);
    expect(goalFundingPace(doc, outlook.today)[0]!.requiredMonthlyMinor).toBe(24_000);
  });
  it("con la fecha vencida, la capacidad de ahorro no pide un aporte", () => {
    const outlook = { currency: "PEN", today: HOY, salary: { amountMinor: 600_000 }, salaryCycle: { days: 31, freeMinor: 250_000 }, habitualPerDayMinor: null } as unknown as PaydayOutlook;
    expect(savingsRoom(libro([], { targetDate: "2026-11-15" }), outlook)!.goals[0]!.requiredMonthlyMinor).toBeUndefined();
  });
  it("sin fecha, vencido o completo desde antes, no toca ninguno", () => {
    expect(goalPlan(libro([], { targetDate: undefined }), "viaje", HOY)!.dueMinor).toBeNull();
    expect(goalPlan(libro([], { targetDate: "2026-11-15" }), "viaje", HOY)!.dueMinor).toBeNull();
    expect(goalPlan(libro([["2026-10-05", 120_000]]), "viaje", HOY)!.dueMinor).toBeNull();
  });
});

describe("la fecha estimada", () => {
  it("sale del aporte promedio, tenga o no fecha objetivo", () => {
    // S/ 200 al ciclo y S/ 600 pendientes: tres meses.
    const aportes: [string, number][] = [["2026-10-05", 20_000], ["2026-11-05", 20_000], ["2026-12-05", 20_000]];
    expect(goalPlan(libro(aportes), "viaje", HOY)!.estimatedMonth).toBe("2027-03");
    expect(goalPlan(libro(aportes, { targetDate: undefined }), "viaje", HOY)!.estimatedMonth).toBe("2027-03");
  });
});

describe("la fecha estimada, día por día", () => {
  it("no salta al abrir un ciclo ni al aportar lo de siempre", () => {
    const aportes: [string, number][] = [["2026-10-20", 16_000], ["2026-11-20", 16_000], ["2026-12-20", 16_000]];
    const antes = goalPlan(libro(aportes), "viaje", "2026-12-31")!.estimatedMonth;
    expect(antes).toBe("2027-05");
    for (const dia of ["2027-01-01", "2027-01-19"]) expect(goalPlan(libro(aportes), "viaje", dia)!.estimatedMonth).toBe(antes);
    expect(goalPlan(libro([...aportes, ["2027-01-20", 16_000]]), "viaje", "2027-01-20")!.estimatedMonth).toBe(antes);
  });
  it("en el primer ciclo vale lo aportado en él", () => {
    expect(goalPlan(libro([["2026-12-05", 30_000]]), "viaje", HOY)).toMatchObject({ averageMinor: 30_000, estimatedMonth: "2027-03" });
  });
});

describe("un ahorro usado", () => {
  it("lo está con la marca y el saldo en cero, y deja de estarlo con saldo", () => {
    const doc = libro([["2026-12-05", 120_000], ["2026-12-20", -120_000]], { usedAt: "2026-12-20", usedMinor: 120_000 });
    expect(goalUsedOn(doc, doc.savingsGoals[0])).toBe("2026-12-20");
    const sinRetiro = libro([["2026-12-05", 120_000]], { usedAt: "2026-12-20" });
    expect(goalUsedOn(sinRetiro, sinRetiro.savingsGoals[0])).toBeUndefined();
  });
});

it("los pagos de un mes suman gasto, casa y las cuotas del ciclo que viene", () => {
  const doc = libro([]);
  doc.loans = [{ id: "auto", name: "Auto", currency: "PEN", openingBalanceMinor: 960_000, openingAsOf: "2026-11-01", installmentMinor: 48_000, dueDay: 10, updatedAt: 1 } as unknown as ProfileDocument["loans"][number]];
  expect(monthlyPaymentsNow(doc, 180_000, "PEN", HOY)).toEqual({ personalMinor: 0, houseMinor: 180_000, loanMinor: 48_000 });
});

describe("a qué está destinada una cuenta", () => {
  it("lo apartado y lo demás suman el saldo", () => {
    const [split] = goalAccountSplits(libro([["2026-12-05", 40_000]]), HOY);
    expect(split).toMatchObject({ balanceMinor: 340_000, freeMinor: 300_000, parts: [{ goalId: "viaje", amountMinor: 40_000 }] });
  });
  it("una cuenta sin nada apartado no sale", () => expect(goalAccountSplits(libro([]), HOY)).toEqual([]));
});

it("el historial va del más nuevo al más viejo, con los retiros en negativo", () => {
  expect(goalEntries(libro([["2026-10-05", 20_000], ["2026-12-05", -5_000]]), "viaje").map((row) => [row.date, row.amountMinor])).toEqual([["2026-12-05", -5_000], ["2026-10-05", 20_000]]);
});
