// En qué va cada fijo, qué fechas anuncia el Plan y cómo se lee el avance de una
// meta. Las tres cosas se dicen en pantalla con palabras: un dato mal leído aquí
// es una frase falsa allá.
import { describe, expect, it } from "vitest";
import { financialMonthKeyOf } from "../dates";
import { cyclePlan } from "../groupPlan";
import { paydayOutlook } from "../outlook";
import { personalCycleView } from "../personalCycle";
import { plannedInRange } from "../plannedDates";
import { pendingFixedExpenses } from "../readings";
import { schedulePreview } from "../recurrenceSchedule";
import { goalFundingPace, goalProgress, ruleState, rulesByState, upcomingDues } from "../selectors";
import { recurringTargetFor } from "../subcategoria";
import { account, allocation, emptyDoc, expense, goal, income } from "./helpers";
import type { Loan, Movement, RecurringRule } from "../model";

const HOY = "2026-10-22";
const rule = (id: string, over: Partial<RecurringRule> = {}): RecurringRule => ({
  id, label: id, type: "expense", amountMinor: 150_000, cadence: "monthly", dueDay: 5, startDate: "2026-08-05",
  categoryId: "casa", paymentMethod: "debit", accountId: "a", updatedAt: 0, ...over
});
const sueldo = rule("Sueldo", { type: "income", amountMinor: 420_000, dueDay: 15, startDate: "2026-08-15", sourceId: "s", categoryId: undefined });
const doc = (recurringRules: RecurringRule[], movements: Movement[] = [], loans: Loan[] = []) => emptyDoc({
  accounts: [account("a", "PEN", 900_000)], recurringRules, movements, loans,
  categoryGroups: [{ id: "g", name: "Casa", colorRole: "other", budgetMinor: 160_000, updatedAt: 0 }],
  categories: [{ id: "casa", name: "Casa", groupId: "g", colorRole: "other", iconKey: "other", updatedAt: 0 }]
});
const pago = (ruleId: string, date: string) => expense({ amountMinor: 150_000, date, accountId: "a", categoryId: "casa", recurringRuleId: ruleId });
const alDia = ["2026-08-05", "2026-09-05", "2026-10-05"].map((date) => pago("Alquiler", date));

describe("en qué va un fijo", () => {
  it("pagado el de este ciclo, no anuncia como pendiente el del otro", () => {
    expect(ruleState(doc([rule("Alquiler")], alDia), rule("Alquiler"), HOY)).toEqual({ kind: "pagado", date: "2026-10-05", next: "2026-11-05" });
  });

  it("omitido se dice omitido, no pagado", () => {
    const luz = rule("Alquiler", { startDate: "2026-10-05", skippedDates: ["2026-10-05"] });
    expect(ruleState(doc([luz]), luz, HOY)).toMatchObject({ kind: "omitido", next: "2026-11-05" });
  });

  it("si éste no se pagó, manda lo atrasado", () => {
    expect(ruleState(doc([rule("Alquiler")], alDia.slice(0, 2)), rule("Alquiler"), HOY)).toEqual({ kind: "atrasado", date: "2026-10-05" });
  });

  it("uno nuevo que empieza el mes que viene está por vencer", () => {
    const nuevo = rule("Gimnasio", { startDate: "2026-11-05" });
    expect(ruleState(doc([nuevo]), nuevo, HOY)).toEqual({ kind: "pendiente", date: "2026-11-05" });
  });

  it("ordena por lo que pide algo: atrasado, por vencer, pagado, sin día, terminado", () => {
    const rules = [
      rule("Terminado", { startDate: "2025-01-05", endDate: "2025-06-05" }), rule("SinDia", { dueDay: undefined }), rule("Alquiler"),
      rule("Luz", { dueDay: 24, startDate: "2026-10-24" }), rule("Agua", { dueDay: 10, startDate: "2026-10-10", amountMinor: 7_000 })
    ];
    expect(rulesByState(doc(rules, alDia), rules, HOY).map(({ rule: { id }, state }) => [id, state.kind])).toEqual([
      ["Agua", "atrasado"], ["Luz", "pendiente"], ["Alquiler", "pagado"], ["SinDia", "sin-dia"], ["Terminado", "terminado"]
    ]);
  });
});

describe("el ciclo del 1 al 31 con el sueldo el 15", () => {
  it("el alquiler de noviembre no ocupa el monto de octubre, y su plata sigue separada", () => {
    const d = doc([sueldo, rule("Alquiler")], [...alDia, ...["2026-08-15", "2026-09-15", "2026-10-15"].map((date) => income({ amountMinor: 420_000, date, accountId: "a", sourceId: "s", recurringRuleId: "Sueldo" }))]);
    const view = personalCycleView(d, paydayOutlook(d, HOY));
    const plan = cyclePlan(d, "2026-10", view, "PEN", HOY);
    expect(plan).toMatchObject({ pendingFixedMinor: 0, laterFixedMinor: 150_000, availableMinor: view!.availableMinor });
    expect(plan.groups[0]).toMatchObject({ leftMinor: 10_000, pendingFixedLabels: [] });
    expect(plan.freeMinor).toBe(plan.availableMinor - 10_000);
  });
});

describe("las próximas fechas mientras se escribe un fijo", () => {
  it("mensual sin fin: las tres que vienen, sin cuenta de cuántas quedan", () => {
    expect(schedulePreview(rule("x"), HOY)).toEqual({ next: ["2026-11-05", "2026-12-05", "2027-01-05"] });
  });
  it("con fin, cuántas quedan contando desde hoy", () => {
    expect(schedulePreview(rule("x", { endDate: "2026-12-31" }), HOY)).toEqual({ next: ["2026-11-05", "2026-12-05"], left: 2 });
  });
  it("si el fin queda antes de la primera fecha, no hay ninguna", () => {
    expect(schedulePreview(rule("x", { startDate: "2026-11-10", endDate: "2026-11-20" }), HOY)).toEqual({ next: [], left: 0 });
  });
  it("sin día no inventa fechas; el 31 cae en el último día del mes", () => {
    expect(schedulePreview(rule("x", { dueDay: undefined }), HOY).next).toEqual([]);
    expect(schedulePreview(rule("x", { dueDay: 31 }), "2027-01-31").next).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
});

describe("lo que anuncia el calendario de Próximos", () => {
  const octubre = { startDate: "2026-10-01", endDate: "2026-10-31" };
  it("semanales, anuales, sueldo y cuotas de préstamos; nada terminado ni ya pagado", () => {
    const rules = [
      rule("Limpieza", { cadence: "weekly", dueDay: undefined, startDate: "2026-10-15", amountMinor: 6_000 }),
      rule("Seguro", { cadence: "yearly", dueDay: undefined, startDate: "2025-10-30", amountMinor: 85_000 }),
      rule("Curso", { dueDay: 10, startDate: "2026-06-10", endDate: "2026-09-10" }), rule("Alquiler"), { ...sueldo, dueDay: 31, startDate: "2026-10-31" }
    ];
    const loan = { id: "l", name: "Yape", currency: "PEN", openingBalanceMinor: 60_000, openingAsOf: "2026-09-01", installmentMinor: 20_000, dueDay: 28, colorRole: "debt", iconKey: "other", updatedAt: 0 } as Loan;
    expect(plannedInRange(doc(rules, alDia, [loan]), octubre, HOY).map((item) => [item.date.slice(8), item.label, item.kind])).toEqual([
      ["15", "Limpieza", "fijo"], ["22", "Limpieza", "fijo"], ["28", "Cuota Yape", "fijo"], ["29", "Limpieza", "fijo"], ["30", "Seguro", "fijo"], ["31", "Sueldo", "cobro"]
    ]);
  });
});

describe("un pago tarde salda una sola fecha", () => {
  /* Ciclo desde el 15: el alquiler del 5 de octubre se pagó el 19. */
  const tarde = expense({ amountMinor: 150_000, date: "2026-10-19", accountId: "a", categoryId: "alq", recurringRuleId: "Alquiler" });
  const base = doc([rule("Alquiler", { dueDay: 5, amountMinor: 150_000, startDate: "2026-10-05", categoryId: "alq" })], [tarde]);
  const libro = { ...base, preferences: { ...base.preferences, startDayOfMonth: 15 } };
  it("el del mes siguiente se sigue anunciando en el calendario y en lo que falta del ciclo", () => {
    expect(upcomingDues(libro, "2026-10-20", 30).map((due) => due.dueOn)).toEqual(["2026-11-05"]);
    expect(plannedInRange(libro, { startDate: "2026-10-15", endDate: "2026-11-14" }, "2026-10-20").map((item) => item.date)).toEqual(["2026-11-05"]);
    expect(pendingFixedExpenses(libro, financialMonthKeyOf("2026-10-20", 15)).map((due) => due.date)).toEqual(["2026-11-05"]);
  });
});

describe("el avance de una meta", () => {
  const meta = (apartado: number, date = "2026-10-02") => emptyDoc({
    accounts: [account("a", "PEN", 500_000)],
    savingsGoals: [goal("viaje", { targetAmountMinor: 100_000, targetDate: "2027-03-01", backingAccountId: "a" })],
    savingsAllocations: [{ ...allocation("viaje", apartado), accountId: "a", date }]
  });
  it("100 % es haber llegado, no estar cerca", () => {
    expect(goalProgress(meta(99_600), "viaje")!.percent).toBe(99);
    expect(goalProgress(meta(100_000), "viaje")!.percent).toBe(100);
  });
  it("una meta de este mes no reparte su primer aporte entre tres meses", () => {
    expect(goalFundingPace(meta(30_000), HOY)[0]!.recentAverageMinor).toBe(30_000);
    expect(goalFundingPace(meta(30_000, "2026-08-02"), HOY)[0]!.recentAverageMinor).toBe(10_000);
  });
});

describe("la categoría de un fijo nuevo", () => {
  const cat = (id: string, name: string) => ({ id, name, colorRole: "other" as const, iconKey: "other" as const, updatedAt: 0 });
  const libro = emptyDoc({
    accounts: [account("a")], categories: [cat("alq", "Alquiler"), cat("sus", "Suscripciones"), cat("luz", "Luz")],
    categoryRules: [{ id: "r", type: "expense", match: "spotify", categoryId: "sus", updatedAt: 0 }],
    movements: [expense({ amountMinor: 4_490, date: "2026-09-18", accountId: "a", categoryId: "sus", note: "Netflix" })]
  });
  it("sale del nombre: igual que la categoría, una regla suya o el último gasto que se llamó así", () => {
    expect(["alquiler", "Spotify familiar", "NETFLIX"].map((name) => recurringTargetFor(libro, name, "expense", "2026-12-22"))).toEqual(["alq", "sus", "sus"]);
  });
  it("si nada lo dice, queda por elegir en vez de tomar la primera", () => {
    expect(recurringTargetFor(libro, "Gimnasio", "expense", "2026-12-22")).toBe("");
    expect(recurringTargetFor(libro, "", "expense", "2026-12-22")).toBe("");
  });
});
