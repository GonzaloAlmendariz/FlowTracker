// Los fijos en los casos que descuadraban el Plan: dos del mismo monto, uno que
// termina, uno que cambia de monto, uno registrado antes de su fecha y uno que
// sale de otra moneda.
import { describe, expect, it } from "vitest";
import { confirmedRecurrenceDates, knownCashForecast, recurringMonthlySummary, ruleHasEnded, ruleNextStatus, upcomingDues } from "../selectors";
import { paydayOutlook } from "../outlook";
import { clearPlanAmounts, editRecurringRule } from "../../state/storeRules";
import { account, emptyDoc, expense, income } from "./helpers";
import type { Movement, RecurringRule } from "../model";

const rule = (id: string, over: Partial<RecurringRule> = {}): RecurringRule => ({
  id, label: id, type: "expense", amountMinor: 4_500, cadence: "monthly", dueDay: 5, startDate: "2026-10-01",
  categoryId: "suscripciones", paymentMethod: "debit", accountId: "a", updatedAt: 0, ...over
});
const doc = (recurringRules: RecurringRule[], movements: Movement[] = [], startDayOfMonth = 1) => emptyDoc({
  accounts: [account("a", "PEN", 500_000)], recurringRules, movements,
  preferences: { ...emptyDoc().preferences, startDayOfMonth }
});
const pago = (date: string, over: Parameters<typeof expense>[0] | object = {}) =>
  expense({ amountMinor: 4_500, date, accountId: "a", categoryId: "suscripciones", ...over });

describe("dos fijos iguales no se pagan con un solo cargo", () => {
  const netflix = rule("netflix", { startDate: "2026-12-01" });
  const spotify = rule("spotify", { startDate: "2026-12-01", dueDay: 20 });

  it("registrar uno desde la app deja el otro pendiente", () => {
    const d = doc([netflix, spotify], [pago("2026-12-05", { recurringRuleId: "netflix" })]);
    expect(upcomingDues(d, "2026-12-21").map((due) => [due.ruleId, due.dueOn])).toEqual([["spotify", "2026-12-20"]]);
  });

  it("anotado a mano, confirma el de fecha más cercana", () => {
    const d = doc([netflix, spotify], [pago("2026-12-19")]);
    expect(upcomingDues(d, "2026-12-21").map((due) => due.ruleId)).toEqual(["netflix"]);
  });

  it("con los dos cargos, los dos quedan pagados, aunque venzan el mismo día", () => {
    const d = doc([netflix, { ...spotify, dueDay: 5 }], [pago("2026-12-05"), pago("2026-12-06")]);
    expect(upcomingDues(d, "2026-12-21")).toEqual([]);
  });

  it("la proyección resta el que falta", () => {
    const d = doc([netflix, spotify], [pago("2026-12-05", { recurringRuleId: "netflix" })]);
    expect(knownCashForecast(d, "2026-12-21", 5).events.map((event) => event.label)).toEqual(["spotify"]);
  });

  it("un pago atado a un fijo ya retirado sí puede confirmar al que lo reemplazó", () => {
    const d = doc([{ ...netflix, deletedAt: 9 }, { ...spotify, dueDay: 5 }], [pago("2026-12-05", { recurringRuleId: "netflix" })]);
    expect(upcomingDues(d, "2026-12-21")).toEqual([]);
  });

  it("omitir uno no libera el cargo del otro", () => {
    const d = doc([{ ...netflix, skippedDates: ["2026-12-05"] }, spotify], [pago("2026-12-20")]);
    expect(confirmedRecurrenceDates(d, spotify, ["2026-12-20"]).size).toBe(1);
    expect(upcomingDues(d, "2026-12-21")).toEqual([]);
  });
});

describe("un fijo que termina", () => {
  const curso = rule("curso", { endDate: "2026-12-31", startDate: "2026-09-01" });

  it("deja de contar cuando ya no le queda fecha, aunque el fin sea después", () => {
    expect(ruleHasEnded(curso, "2026-12-04")).toBe(false);
    expect(ruleHasEnded(curso, "2026-12-05")).toBe(false);
    expect(ruleHasEnded(curso, "2026-12-21")).toBe(true);
  });

  it("no suma en «Gastos fijos al mes»", () => {
    const luz = rule("luz", { amountMinor: 10_000, dueDay: 28 });
    expect(recurringMonthlySummary(doc([curso, luz]), [curso, luz], "2026-12-21")).toMatchObject({ monthlyMinor: 10_000, totalRules: 1 });
  });

  it("sin día, cuenta hasta su fecha de fin", () => {
    const bolsa = rule("bolsa", { dueDay: undefined, endDate: "2026-12-31" });
    expect(ruleHasEnded(bolsa, "2026-12-31")).toBe(false);
    expect(ruleHasEnded(bolsa, "2027-01-01")).toBe(true);
  });

  it("uno que aún no empieza no está terminado", () => {
    expect(ruleHasEnded(rule("futuro", { startDate: "2027-02-01", endDate: "2027-04-30" }), "2026-12-21")).toBe(false);
  });
});

describe("la próxima fecha", () => {
  it("un fijo sin día no anuncia una fecha inventada", () => {
    expect(ruleNextStatus(doc([]), rule("bolsa", { dueDay: undefined, startDate: "2026-10-17" }), "2026-12-21")).toEqual({ estado: "pendiente" });
  });
  it("también el 29 de febrero", () => {
    expect(ruleNextStatus(doc([]), rule("x", { startDate: "2028-01-01", dueDay: 10 }), "2028-02-29").next).toBe("2028-03-10");
  });
});

describe("cambiar el monto no reabre lo pagado", () => {
  const alquiler = rule("alquiler", { amountMinor: 150_000, categoryId: "vivienda", startDate: "2026-11-01" });
  const pagos = [
    expense({ id: "nov", amountMinor: 150_000, date: "2026-11-05", accountId: "a", categoryId: "vivienda" }),
    expense({ id: "dic", amountMinor: 150_000, date: "2026-12-05", accountId: "a", categoryId: "vivienda" })
  ];

  it("los meses pagados a mano siguen pagados y quedan atados a su fijo", () => {
    const d = doc([alquiler], pagos);
    expect(upcomingDues(d, "2026-12-21")).toEqual([]);
    const editado = editRecurringRule(d, "alquiler", { amountMinor: 160_000 }, 5, "2026-12-21");
    expect(upcomingDues(editado, "2026-12-21")).toEqual([]);
    expect(editado.movements.map((m) => m.kind === "expense" && m.recurringRuleId)).toEqual(["alquiler", "alquiler"]);
    expect(knownCashForecast(editado, "2026-12-21", 20).events).toMatchObject([{ date: "2027-01-05", amountMinor: 160_000 }]);
  });

  it("cambiar sólo el nombre no toca los movimientos", () => {
    const d = doc([alquiler], pagos);
    expect(editRecurringRule(d, "alquiler", { label: "Depa" }, 5, "2026-12-21").movements).toBe(d.movements);
  });

  it("no ata lo que sólo coincide en monto y fecha", () => {
    const d = doc([alquiler], [expense({ amountMinor: 150_000, date: "2026-12-05", accountId: "a", categoryId: "viajes" })]);
    const [movimiento] = editRecurringRule(d, "alquiler", { amountMinor: 160_000 }, 5, "2026-12-21").movements;
    expect(movimiento.kind === "expense" && movimiento.recurringRuleId).toBeFalsy();
  });
});

describe("lo registrado antes de su fecha", () => {
  const alquiler = rule("alquiler", { amountMinor: 150_000, dueDay: 26, startDate: "2026-12-01" });

  it("sigue restando en la proyección hasta que llega el día", () => {
    const antes = knownCashForecast(doc([alquiler]), "2026-12-21", 10).points.at(-1)!.balanceMinor;
    const d = doc([alquiler], [expense({ amountMinor: 150_000, date: "2026-12-26", accountId: "a", recurringRuleId: "alquiler" })]);
    const forecast = knownCashForecast(d, "2026-12-21", 10);
    expect(forecast.points.at(-1)!.balanceMinor).toBe(antes);
    expect(forecast.events).toMatchObject([{ date: "2026-12-26", kind: "expense", amountMinor: 150_000 }]);
  });

  it("el sueldo anotado con su fecha tampoco se pierde", () => {
    const sueldo = rule("sueldo", { type: "income", amountMinor: 290_000, dueDay: 25, sourceId: "empresa", startDate: "2026-12-01" });
    const d = doc([sueldo], [income({ amountMinor: 290_000, date: "2026-12-25", accountId: "a", sourceId: "empresa" })]);
    expect(knownCashForecast(d, "2026-12-21", 10).points.at(-1)!.balanceMinor).toBe(790_000);
  });

  it("lo pagado con tarjeta no sale de la cuenta ese día", () => {
    const d = doc([], [expense({ amountMinor: 9_000, date: "2026-12-26", paymentMethod: "credit", cardId: "visa" })]);
    expect(knownCashForecast(d, "2026-12-21", 10).events).toEqual([]);
  });
});

describe("el sueldo que manda es el vigente", () => {
  const viejo = rule("viejo", { type: "income", amountMinor: 500_000, dueDay: 30, sourceId: "s1", startDate: "2026-01-01", endDate: "2026-09-30" });
  const nuevo = rule("nuevo", { type: "income", amountMinor: 290_000, dueDay: 28, sourceId: "s2", startDate: "2026-10-01" });

  it("un sueldo terminado y mayor no tapa al de ahora", () => {
    const d = doc([viejo, nuevo], ["10", "11"].map((mes) => income({ amountMinor: 290_000, date: `2026-${mes}-28`, accountId: "a", sourceId: "s2" })));
    expect(paydayOutlook(d, "2026-12-21").salary).toMatchObject({ ruleId: "nuevo", dueOn: "2026-12-28" });
  });

  it("un ingreso sin día no abre un ciclo de cero", () => {
    const outlook = paydayOutlook(doc([{ ...nuevo, dueDay: undefined }]), "2026-12-21");
    expect(outlook.salary).toBeUndefined();
    expect(outlook.beforePayday?.freeMinor).toBe(500_000);
  });

  it("el último sueldo de un contrato abre un ciclo de un mes, no de 75 días", () => {
    const d = doc([{ ...nuevo, startDate: "2026-12-01", endDate: "2026-12-31" }]);
    expect(paydayOutlook(d, "2026-12-21").salaryCycle).toMatchObject({ startDate: "2026-12-28", endDate: "2027-01-27" });
  });
});

describe("empezar de cero", () => {
  it("limpia los montos del reparto y deja los de la casa", () => {
    const base = emptyDoc({
      categoryGroups: [{ id: "g", name: "G", colorRole: "other", budgetMinor: 5, updatedAt: 0 }, { id: "pg-casa", name: "Casa", colorRole: "other", budgetMinor: 7, updatedAt: 0 }],
      categories: [{ id: "c", name: "C", groupId: "g", colorRole: "other", iconKey: "other", budgetMinor: 3, updatedAt: 0 }, { id: "h", name: "H", groupId: "pg-casa", colorRole: "other", iconKey: "other", budgetMinor: 4, updatedAt: 0 }]
    });
    const out = clearPlanAmounts(base, 9);
    expect(out.categoryGroups.map((group) => group.budgetMinor)).toEqual([undefined, 7]);
    expect(out.categories.map((category) => category.budgetMinor)).toEqual([undefined, 4]);
  });
});

describe("un pago por fecha basta para que ninguna quede atrasada", () => {
  it("la semanal no pierde su único pago frente a una mensual que podía tomar otro", () => {
    const mensual = rule("mensual", { startDate: "2026-12-01", dueDay: 10 });
    const semanal = rule("semanal", { cadence: "weekly", dueDay: undefined, startDate: "2026-12-10" });
    expect(upcomingDues(doc([mensual, semanal], [pago("2026-12-01"), pago("2026-12-10")]), "2026-12-11", 0).filter((due) => due.overdue)).toEqual([]);
  });
});

describe("un pago atado al fijo que llega tarde", () => {
  const alquiler = rule("alquiler", { startDate: "2026-10-05" });
  it("quince días después salda la fecha que venció, no la que viene", () => {
    const d = doc([alquiler], [pago("2026-10-05"), pago("2026-11-19", { recurringRuleId: "alquiler" })], 15);
    expect([...confirmedRecurrenceDates(d, alquiler, ["2026-10-05", "2026-11-05", "2026-12-05"])]).toEqual(["2026-10-05", "2026-11-05"]);
  });
  it("semanas después, con el del mes ya pagado, salda la más antigua que falta", () => {
    const d = doc([alquiler], [pago("2026-11-05", { recurringRuleId: "alquiler" }), pago("2026-11-12", { recurringRuleId: "alquiler" })]);
    expect(upcomingDues(d, "2026-11-20")).toEqual([]);
  });
  it("uno suelto, sin atar, no salda una fecha lejana", () => {
    const d = doc([alquiler], [pago("2026-11-05", { recurringRuleId: "alquiler" }), pago("2026-11-12")]);
    expect(upcomingDues(d, "2026-11-20").map((due) => due.dueOn)).toEqual(["2026-10-05"]);
  });
});
