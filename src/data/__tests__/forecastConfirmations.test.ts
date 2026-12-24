// La proyección sumaba el sueldo en su fecha aunque ya hubiera entrado, restaba el
// recibo ya pagado y olvidaba el alquiler atrasado. Medido con el libro de Gonzalo:
// S/ 2,900 cobrados el 28 con la regla del 30 cerraban en S/ 6,300 cuando lo real
// era S/ 3,400. Estas pruebas sujetan que lo confirmado no se cuenta dos veces y que
// lo atrasado no desaparece.
import { describe, expect, it } from "vitest";
import { confirmedRecurrenceDates, knownCashForecast, upcomingDues } from "../selectors";
import { account, card, emptyDoc, expense, income, ref, transfer } from "./helpers";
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
      movements: [income({ amountMinor: 298_000, accountId: "acc", sourceId: "otra", date: "2026-09-27", recurringRuleId: "sueldo" })]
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

  it("un ingreso atrasado se espera hasta su siguiente fecha, salvo que el saldo de la cuenta ya sea posterior", () => {
    const doc = emptyDoc({ accounts: [account("acc", "PEN", 0)], recurringRules: [rule({ ...sueldo, dueDay: 10, startDate: "2026-09-01" })] });
    expect(knownCashForecast(doc, "2026-09-14", 5).events).toMatchObject([{ label: "Sueldo", overdue: true }]);
    expect(knownCashForecast(doc, "2026-10-09", 0).events).toMatchObject([{ dueOn: "2026-09-10" }]);
    // Con la fecha siguiente ya se espera ese otro, no los dos.
    expect(knownCashForecast(doc, "2026-10-20", 0).events).toMatchObject([{ dueOn: "2026-10-10" }]);
    const alDia = { ...doc, accounts: [{ ...account("acc", "PEN", 0), checkpoints: [{ id: "cp", date: "2026-09-20", at: 1, balanceMinor: 400_000 }] }] };
    expect(knownCashForecast(alDia, "2026-09-24", 5).events).toHaveLength(0);
  });

  it("la cuota de préstamo pagada antes de su fecha no se resta otra vez", () => {
    const loan: Loan = {
      id: "auto", name: "Auto", currency: "PEN", openingBalanceMinor: 1_000_000, openingAsOf: "2026-09-15",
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

describe("knownCashForecast · tarjetas con horizonte largo", () => {
  it("cuando corte y pago están cerca, el próximo pago es el del estado abierto", () => {
    // Cierra el 25 y se paga el 5: el 24 de setiembre, el pago del 5 de octubre
    // cobra lo que cierra mañana. Antes salía en cero.
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 500_000)],
      creditCards: [card("visa", { closingDay: 25, dueDay: 5 })],
      movements: [expense({ amountMinor: 20_000, date: "2026-09-10", paymentMethod: "credit", cardId: "visa" })]
    });
    expect(knownCashForecast(doc, "2026-09-24", 20).events).toMatchObject([
      { date: "2026-10-05", amountMinor: 20_000, kind: "cardDue", label: "Pago visa (consumos hasta hoy)" }
    ]);
  });

  it("ve el estado cerrado y el abierto cuando los dos pagos caen en la ventana", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 500_000)],
      creditCards: [card("visa", { closingDay: 21, dueDay: 15 })],
      movements: [
        expense({ amountMinor: 30_000, date: "2026-09-10", paymentMethod: "credit", cardId: "visa" }),
        expense({ amountMinor: 8_000, date: "2026-09-23", paymentMethod: "credit", cardId: "visa" })
      ]
    });
    expect(knownCashForecast(doc, "2026-09-24", 60).events.map((event) => [event.date, event.amountMinor])).toEqual([
      ["2026-10-15", 30_000],
      ["2026-11-15", 8_000]
    ]);
  });

  it("proyecta una cuota de préstamo por mes dentro del horizonte", () => {
    const loan: Loan = {
      id: "auto", name: "Auto", currency: "PEN", openingBalanceMinor: 100_000, openingAsOf: "2026-01-01",
      installmentMinor: 72_000, dueDay: 10, colorRole: "debt", iconKey: "other", updatedAt: 0
    };
    const doc = emptyDoc({ accounts: [account("acc", "PEN", 500_000)], loans: [loan] });
    // Quedan S/ 1,000: una cuota entera y el saldo que falta, no dos cuotas enteras.
    expect(knownCashForecast(doc, "2026-01-02", 45).events.map((event) => [event.date, event.amountMinor])).toEqual([
      ["2026-01-10", 72_000],
      ["2026-02-10", 28_000]
    ]);
  });
});
