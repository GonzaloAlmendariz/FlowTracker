// «Hasta tu próximo sueldo»: el caso de Gonzalo. Sueldo el 30, aporte a la casa el 30,
// una tarjeta que se paga el 1 y el alquiler el 20. La pregunta: ¿llego al sueldo, y
// cuánto del sueldo queda libre después de lo comprometido?
import { describe, expect, it } from "vitest";
import { habitualDailySpend, paydayOutlook, whatIfOutlook } from "../outlook";
import { account, card, emptyDoc, expense, income } from "./helpers";
import type { KnownCashEvent } from "../selectors";
import type { RecurringRule } from "../model";

const rule = (over: Partial<RecurringRule> & Pick<RecurringRule, "id" | "label" | "type" | "amountMinor">): RecurringRule => ({
  cadence: "monthly", accountId: "acc", startDate: "2026-09-01", updatedAt: 0, ...over
});
const sueldo = rule({ id: "sueldo", label: "Sueldo", type: "income", amountMinor: 290_000, dueDay: 30, sourceId: "empresa" });
const alquiler = rule({ id: "alquiler", label: "Alquiler", type: "expense", amountMinor: 100_000, dueDay: 20, paymentMethod: "debit", categoryId: "vivienda" });
const luz = rule({ id: "luz", label: "Luz", type: "expense", amountMinor: 12_000, dueDay: 28, paymentMethod: "debit", categoryId: "servicios" });
const abono = (date: string, amountMinor = 90_000): KnownCashEvent => ({ id: `house:${date}`, date, label: "Aporte a la casa", amountMinor, kind: "houseContribution" });

describe("paydayOutlook", () => {
  it("parte en dos tramos: hasta el sueldo, y el ciclo que abre el sueldo", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 245_000)],
      recurringRules: [sueldo, alquiler, luz],
      movements: [expense({ amountMinor: 100_000, accountId: "acc", categoryId: "vivienda", recurringRuleId: "alquiler", date: "2026-09-20" })]
    });
    const outlook = paydayOutlook(doc, "2026-09-24", "PEN", [abono("2026-09-30"), abono("2026-10-30")]);

    expect(outlook.salary).toMatchObject({ dueOn: "2026-09-30", overdue: false, amountMinor: 290_000 });
    // Antes del sueldo: el alquiler del 20 ya está registrado (y en el saldo), así que
    // sólo queda la luz del 28.
    expect(outlook.openingMinor).toBe(145_000);
    expect(outlook.beforePayday).toMatchObject({ startDate: "2026-09-24", endDate: "2026-09-29", days: 6, outflowMinor: 12_000, lowestMinor: 133_000, lowestDate: "2026-09-28", freeMinor: 133_000 });
    expect(outlook.beforePayday?.freePerDayMinor).toBe(Math.floor(133_000 / 6));
    // El ciclo del sueldo: del 30-set al 29-oct. Entra el sueldo; salen el abono del
    // 30-set, el alquiler del 20-oct y la luz del 28-oct. El abono del 30-oct es del
    // ciclo siguiente.
    expect(outlook.salaryCycle).toMatchObject({ startDate: "2026-09-30", endDate: "2026-10-29", incomeMinor: 290_000, outflowMinor: 90_000 + 100_000 + 12_000 });
    expect(outlook.salaryCycle?.freeMinor).toBe(290_000 - 202_000);
  });

  it("si el sueldo ya llegó antes, el próximo es el del mes que viene", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 50_000)],
      recurringRules: [sueldo],
      movements: [income({ amountMinor: 290_000, accountId: "acc", sourceId: "empresa", date: "2026-09-28" })]
    });
    const outlook = paydayOutlook(doc, "2026-09-28");
    expect(outlook.salary?.dueOn).toBe("2026-10-30");
    expect(outlook.beforePayday).toMatchObject({ startDate: "2026-09-28", endDate: "2026-10-29", freeMinor: 340_000 });
  });

  it("un sueldo atrasado sin anotar se espera hoy: no hay tramo previo", () => {
    const doc = emptyDoc({ accounts: [account("acc", "PEN", 10_000)], recurringRules: [sueldo] });
    const outlook = paydayOutlook(doc, "2026-10-02");
    expect(outlook.salary).toMatchObject({ dueOn: "2026-09-30", overdue: true });
    expect(outlook.beforePayday).toBeUndefined();
    expect(outlook.salaryCycle).toMatchObject({ startDate: "2026-10-02", endDate: "2026-10-29", incomeMinor: 290_000 });
  });

  it("dice cuánto falta cuando lo comprometido no alcanza antes del sueldo", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 30_000)],
      creditCards: [card("visa", { closingDay: 1, dueDay: 27, openingDebtMinor: 60_000, openingAsOf: "2026-08-01" })],
      recurringRules: [sueldo]
    });
    const outlook = paydayOutlook(doc, "2026-09-24", "PEN", [abono("2026-09-29", 20_000)]);
    expect(outlook.beforePayday).toMatchObject({ lowestMinor: -50_000, shortfallMinor: 50_000, freeMinor: 0 });
  });

  it("sin sueldo declarado, mira hasta el fin del ciclo", () => {
    const doc = emptyDoc({ accounts: [account("acc", "PEN", 100_000)], recurringRules: [luz] });
    const outlook = paydayOutlook(doc, "2026-09-24");
    expect(outlook.salary).toBeUndefined();
    expect(outlook.salaryCycle).toBeUndefined();
    expect(outlook.beforePayday).toMatchObject({ endDate: "2026-09-30", outflowMinor: 12_000, freeMinor: 88_000 });
  });
});

describe("habitualDailySpend", () => {
  it("promedia el día a día con débito, sin fijos, y calla con poca historia", () => {
    const moves = [
      expense({ amountMinor: 30_000, accountId: "acc", date: "2026-08-01" }),
      expense({ amountMinor: 60_000, accountId: "acc", date: "2026-08-20" }),
      expense({ amountMinor: 100_000, accountId: "acc", date: "2026-08-21", behavior: "fixed" }),
      expense({ amountMinor: 50_000, paymentMethod: "credit", cardId: "visa", date: "2026-08-22" })
    ];
    const doc = emptyDoc({ accounts: [account("acc", "PEN", 0)], creditCards: [card("visa")], movements: moves });
    expect(habitualDailySpend(doc, "2026-08-31", "PEN")).toEqual({ perDayMinor: 3_000, basisDays: 30 });
    expect(habitualDailySpend(doc, "2026-08-10", "PEN").perDayMinor).toBeNull();
  });
});

describe("whatIfOutlook", () => {
  const doc = emptyDoc({
    accounts: [account("acc", "PEN", 200_000)],
    creditCards: [card("visa", { closingDay: 4, dueDay: 15, creditLimitMinor: 1_000_000 })],
    recurringRules: [sueldo]
  });

  it("un débito de hoy baja lo que puedes gastar antes del sueldo", () => {
    const result = whatIfOutlook(doc, "2026-09-24", "PEN", [], { amountMinor: 50_000, date: "2026-09-24", source: "account:acc" })!;
    expect(result.outlook.beforePayday?.freeMinor).toBe(150_000);
    expect(result).toMatchObject({ withinMinor: 50_000, laterMinor: 0 });
  });

  it("un débito con fecha futura entra ese día", () => {
    const result = whatIfOutlook(doc, "2026-09-24", "PEN", [], { amountMinor: 50_000, date: "2026-10-10", source: "account:acc" })!;
    expect(result.outlook.beforePayday?.freeMinor).toBe(200_000);
    expect(result.outlook.salaryCycle?.outflowMinor).toBe(50_000);
  });

  it("con tarjeta en cuotas, la primera cae en su estado y el resto va «más adelante»", () => {
    // Compra el 24-set: corta el 4-oct y se paga el 15-oct, dentro del ciclo del
    // sueldo del 30-set. Seis cuotas de S/ 200: una dentro, cinco después.
    const result = whatIfOutlook(doc, "2026-09-24", "PEN", [], { amountMinor: 120_000, date: "2026-09-24", source: "card:visa", installments: 6 })!;
    expect(result.outlook.beforePayday?.freeMinor).toBe(200_000);
    expect(result.withinMinor).toBe(20_000);
    expect(result.laterMinor).toBe(100_000);
  });

  it("rechaza montos que no son plata", () => {
    expect(whatIfOutlook(doc, "2026-09-24", "PEN", [], { amountMinor: 0, date: "2026-09-24", source: "account:acc" })).toBeNull();
  });
});
