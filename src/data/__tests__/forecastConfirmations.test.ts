// La proyección sumaba el sueldo en su fecha aunque ya hubiera entrado, restaba el
// recibo ya pagado y olvidaba el alquiler atrasado. Medido con el libro de Gonzalo:
// S/ 2,900 cobrados el 28 con la regla del 30 cerraban en S/ 6,300 cuando lo real
// era S/ 3,400. Estas pruebas sujetan que lo confirmado no se cuenta dos veces y que
// lo atrasado no desaparece.
import { describe, expect, it } from "vitest";
import { confirmedRecurrenceDates, knownCashForecast, upcomingDues } from "../selectors";
import { account, emptyDoc, expense, income, ref, transfer } from "./helpers";
import type { Loan, RecurringRule } from "../model";

const rule = (over: Partial<RecurringRule> & Pick<RecurringRule, "id" | "label" | "type" | "amountMinor">): RecurringRule => ({
  cadence: "monthly",
  accountId: "acc",
  startDate: "2026-08-01",
  updatedAt: 0,
  ...over
});

const sueldo = rule({ id: "sueldo", label: "Sueldo", type: "income", amountMinor: 290_000, dueDay: 30, sourceId: "empresa" });
const luz = rule({ id: "luz", label: "Luz", type: "expense", amountMinor: 12_000, dueDay: 28, paymentMethod: "debit", categoryId: "servicios" });
const alquiler = rule({ id: "alquiler", label: "Alquiler", type: "expense", amountMinor: 100_000, dueDay: 20, paymentMethod: "debit", categoryId: "vivienda" });

describe("knownCashForecast · confirmaciones", () => {
  it("no vuelve a sumar el sueldo que llegó antes de su fecha", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 50_000)],
      recurringRules: [sueldo],
      movements: [income({ amountMinor: 290_000, accountId: "acc", sourceId: "empresa", date: "2026-09-28" })]
    });
    const forecast = knownCashForecast(doc, "2026-09-28", 30);
    expect(forecast.events.map((event) => event.date)).toEqual([]);
    expect(forecast.points.at(-1)?.balanceMinor).toBe(340_000);
  });

  it("un cobro atado a la regla confirma aunque el monto cambie", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 0)],
      recurringRules: [sueldo],
      movements: [{ ...income({ amountMinor: 298_000, accountId: "acc", sourceId: "otra", date: "2026-09-27" }), recurringRuleId: "sueldo" }]
    });
    expect(knownCashForecast(doc, "2026-09-27", 10).events).toHaveLength(0);
  });

  it("no vuelve a restar un gasto fijo que se pagó antes", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 500_000)],
      recurringRules: [{ ...luz, startDate: "2026-09-01" }],
      movements: [expense({ amountMinor: 12_000, accountId: "acc", categoryId: "servicios", recurringRuleId: "luz", date: "2026-09-24", paymentMethod: "debit" })]
    });
    expect(knownCashForecast(doc, "2026-09-24", 40).events.map((event) => event.dueOn ?? event.date)).toEqual(["2026-10-28"]);
  });

  it("el gasto atrasado sin registrar entra hoy, marcado como atrasado", () => {
    const doc = emptyDoc({ accounts: [account("acc", "PEN", 500_000)], recurringRules: [alquiler] });
    const forecast = knownCashForecast(doc, "2026-09-24", 30);
    expect(forecast.events.map((event) => [event.date, event.dueOn, event.overdue ?? false])).toEqual([
      ["2026-09-24", "2026-08-20", true],
      ["2026-09-24", "2026-09-20", true],
      ["2026-10-20", undefined, false]
    ]);
    // El saldo de hoy en la serie ya descuenta lo atrasado; el de apertura no.
    expect(forecast.openingBalanceMinor).toBe(500_000);
    expect(forecast.points[0]?.balanceMinor).toBe(300_000);
  });

  it("lo que vence hoy sin confirmar también cuenta", () => {
    const doc = emptyDoc({ accounts: [account("acc", "PEN", 500_000)], recurringRules: [rule({ ...alquiler, startDate: "2026-09-20" })] });
    const forecast = knownCashForecast(doc, "2026-09-20", 5);
    expect(forecast.events).toMatchObject([{ date: "2026-09-20", dueOn: "2026-09-20", overdue: false }]);
  });

  it("una fecha omitida no se proyecta", () => {
    const doc = emptyDoc({ accounts: [account("acc", "PEN", 500_000)], recurringRules: [{ ...alquiler, startDate: "2026-09-01", skippedDates: ["2026-09-20"] }] });
    expect(knownCashForecast(doc, "2026-09-24", 10).events).toHaveLength(0);
  });

  it("un ingreso con más de una semana de atraso ya no se promete", () => {
    const doc = emptyDoc({ accounts: [account("acc", "PEN", 0)], recurringRules: [rule({ ...sueldo, dueDay: 10, startDate: "2026-09-01" })] });
    expect(knownCashForecast(doc, "2026-09-14", 5).events).toMatchObject([{ label: "Sueldo", overdue: true }]);
    expect(knownCashForecast(doc, "2026-09-24", 5).events).toHaveLength(0);
  });

  it("la cuota de préstamo pagada antes de su fecha no se resta otra vez", () => {
    const loan: Loan = {
      id: "auto", name: "Auto", currency: "PEN", openingBalanceMinor: 1_000_000, openingAsOf: "2026-01-01",
      installmentMinor: 72_000, dueDay: 10, colorRole: "debt", iconKey: "other", updatedAt: 0
    };
    const paid = emptyDoc({
      accounts: [account("acc", "PEN", 500_000)],
      loans: [loan],
      movements: [transfer({ amountMinor: 72_000, date: "2026-10-02", from: ref("account", "acc"), to: ref("loan", "auto") })]
    });
    expect(knownCashForecast(paid, "2026-10-03", 20).events).toHaveLength(0);
    const unpaid = emptyDoc({ accounts: [account("acc", "PEN", 500_000)], loans: [loan] });
    expect(knownCashForecast(unpaid, "2026-10-03", 20).events).toMatchObject([{ date: "2026-10-10", amountMinor: 72_000 }]);
  });
});

describe("confirmedRecurrenceDates", () => {
  it("un mismo cobro confirma una sola fecha aunque las ventanas se toquen", () => {
    // Ciclo que empieza el 26: el 30 de agosto y el 30 de setiembre tienen ventanas
    // vecinas, y un único sueldo del 24 de setiembre no puede pagar los dos meses.
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 0)],
      preferences: { ...emptyDoc().preferences, startDayOfMonth: 26 },
      movements: [income({ amountMinor: 290_000, accountId: "acc", sourceId: "empresa", date: "2026-09-24" })]
    });
    const confirmed = confirmedRecurrenceDates(doc, { ...sueldo, startDate: "2026-08-01" }, ["2026-08-30", "2026-09-30"]);
    expect(confirmed.size).toBe(1);
  });
});

describe("upcomingDues · ingresos", () => {
  it("pregunta por el sueldo que no se ha anotado, y calla cuando llega", () => {
    const pending = emptyDoc({ accounts: [account("acc", "PEN", 0)], recurringRules: [{ ...sueldo, startDate: "2026-09-01" }] });
    expect(upcomingDues(pending, "2026-09-28", 7, 3, "income")).toMatchObject([{ ruleId: "sueldo", dueOn: "2026-09-30" }]);
    expect(upcomingDues(pending, "2026-09-28")).toHaveLength(0);
    const arrived = { ...pending, movements: [income({ amountMinor: 290_000, accountId: "acc", sourceId: "empresa", date: "2026-09-28" })] };
    expect(upcomingDues(arrived, "2026-09-28", 7, 3, "income")).toHaveLength(0);
  });
});
