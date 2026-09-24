// Qué se avisa y cuándo: la víspera del pago de tarjeta y del abono a la casa, el
// día de un gasto fijo (y al día siguiente si sigue sin registrar), el día del
// sueldo, y hoy mismo si lo comprometido no alcanza antes del sueldo.
import { describe, expect, it } from "vitest";
import { buildReminders } from "../reminders";
import { account, card, emptyDoc, expense } from "../../data/__tests__/helpers";
import type { RecurringRule } from "../../data/model";
import type { KnownCashEvent } from "../../data/selectors";

const rule = (over: Partial<RecurringRule> & Pick<RecurringRule, "id" | "label" | "type" | "amountMinor">): RecurringRule => ({
  cadence: "monthly", accountId: "acc", startDate: "2026-09-01", updatedAt: 0, ...over
});

describe("buildReminders", () => {
  const doc = emptyDoc({
    accounts: [account("acc", "PEN", 500_000)],
    creditCards: [card("visa", { closingDay: 4, dueDay: 1 })],
    recurringRules: [
      rule({ id: "sueldo", label: "Sueldo", type: "income", amountMinor: 290_000, dueDay: 30, sourceId: "empresa" }),
      rule({ id: "luz", label: "Luz", type: "expense", amountMinor: 12_000, dueDay: 28, paymentMethod: "debit", categoryId: "servicios" })
    ],
    movements: [expense({ amountMinor: 62_000, date: "2026-09-02", paymentMethod: "credit", cardId: "visa" })]
  });
  const abono: KnownCashEvent = { id: "house:yo:2026-09-30", date: "2026-09-30", label: "Abono a La casa", amountMinor: 90_000, kind: "houseContribution" };
  const reminders = buildReminders(doc, "2026-09-24", "PEN", [abono]);
  const byId = (prefix: string) => reminders.find((reminder) => reminder.id.startsWith(prefix));

  it("avisa la víspera del pago de tarjeta y del abono", () => {
    expect(byId("card:visa")).toMatchObject({ date: "2026-09-30", title: "Pago visa: vence mañana" });
    expect(byId("house:yo")).toMatchObject({ date: "2026-09-29", title: "Abono a La casa: mañana" });
  });

  it("avisa el gasto fijo el día que vence y pregunta por el sueldo el día que llega", () => {
    expect(byId("due:luz")).toMatchObject({ date: "2026-09-28", title: "Luz: vence hoy" });
    expect(byId("income:sueldo")).toMatchObject({ date: "2026-09-30", title: "¿Llegó Sueldo?" });
  });

  it("un gasto fijo atrasado se avisa hoy", () => {
    const late = buildReminders(doc, "2026-09-29");
    expect(late.find((reminder) => reminder.id === "due:luz:2026-09-28")).toMatchObject({ date: "2026-09-29", title: "Luz: sin registrar" });
  });

  it("avisa hoy si lo comprometido no alcanza antes del sueldo", () => {
    const tight = { ...doc, accounts: [account("acc", "PEN", 5_000)] };
    expect(buildReminders(tight, "2026-09-24").find((reminder) => reminder.id.startsWith("shortfall:"))).toMatchObject({ date: "2026-09-24" });
  });

  it("los ids son estables entre cálculos: lo ya avisado no se repite", () => {
    expect(buildReminders(doc, "2026-09-24", "PEN", [abono]).map((reminder) => reminder.id)).toEqual(reminders.map((reminder) => reminder.id));
  });
});
