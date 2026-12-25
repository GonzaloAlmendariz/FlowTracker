// Qué se avisa y cuándo: la víspera del pago de tarjeta y del aporte a la casa, el
// día de un gasto fijo (y al día siguiente si sigue sin registrar), el día del
// sueldo, y hoy mismo si lo comprometido no alcanza antes del sueldo.
import { describe, expect, it } from "vitest";
import { agendaDeAvisos, buildReminders } from "../reminders";
import { account, card, emptyDoc, expense } from "../../data/__tests__/helpers";
import type { RecurringRule } from "../../data/model";
import { upcomingDues, type KnownCashEvent } from "../../data/selectors";
import { reminderItems, reminderMessage } from "../dueReminder";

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
  // Anticipación de «1 día antes» para lo fijo y el abono.
  const reminders = buildReminders(doc, "2026-09-24", "PEN", [abono], 1);
  const byId = (prefix: string) => reminders.find((reminder) => reminder.id.startsWith(prefix));

  it("avisa la víspera del pago de tarjeta y del abono", () => {
    expect(byId("card:visa")).toMatchObject({ date: "2026-09-30", title: "Pago visa: vence mañana" });
    expect(byId("house:yo")).toMatchObject({ date: "2026-09-29", title: "Abono a La casa: mañana" });
  });

  it("avisa el gasto fijo con la anticipación elegida y pregunta por el sueldo el día que llega", () => {
    expect(byId("due:luz")).toMatchObject({ date: "2026-09-27", title: "Luz: vence el 28 set." });
    expect(byId("income:sueldo")).toMatchObject({ date: "2026-09-30", title: "Sueldo: ingreso por confirmar" });
  });

  it("al servidor van sólo los pagos, con nombre y fechas y sin montos", () => {
    const agenda = agendaDeAvisos(doc, "2026-09-24", [{ ...abono, label: "Aporte a La casa (estimado)" }], 1);
    expect(agenda.find((aviso) => aviso.id.startsWith("due:luz"))).toEqual({ id: "due:luz:2026-09-28", date: "2026-09-27", label: "Luz", dueOn: "2026-09-28" });
    expect(agenda.find((aviso) => aviso.id.startsWith("house:"))).toMatchObject({ label: "Aporte a La casa", dueOn: "2026-09-30" });
    expect(agenda.some((aviso) => /income|shortfall|limite/.test(aviso.id))).toBe(false);
    for (const aviso of agenda) expect(Object.keys(aviso).sort()).toEqual(["date", "dueOn", "id", "label"]);
    expect(agendaDeAvisos(doc, "2026-09-24", [abono], -1)).toEqual([]);
  });

  it("un gasto fijo atrasado se avisa hoy", () => {
    const late = buildReminders(doc, "2026-09-29", "PEN", [], 1);
    expect(late.find((reminder) => reminder.id === "due:luz:2026-09-28")).toMatchObject({ date: "2026-09-29", title: "Luz: sin registrar" });
  });

  it("avisa hoy si lo comprometido no alcanza antes del sueldo", () => {
    const tight = { ...doc, accounts: [account("acc", "PEN", 5_000)] };
    expect(buildReminders(tight, "2026-09-24").find((reminder) => reminder.id.startsWith("shortfall:"))).toMatchObject({ date: "2026-09-24" });
  });

  it("los ids son estables entre cálculos: lo ya avisado no se repite", () => {
    expect(buildReminders(doc, "2026-09-24", "PEN", [abono], 1).map((reminder) => reminder.id)).toEqual(reminders.map((reminder) => reminder.id));
  });

  it("«No avisar» apaga lo fijo y el abono, pero no la tarjeta ni el sueldo", () => {
    const off = buildReminders(doc, "2026-09-24", "PEN", [abono], -1);
    expect(off.some((reminder) => reminder.id.startsWith("due:") || reminder.id.startsWith("house:"))).toBe(false);
    expect(off.some((reminder) => reminder.id.startsWith("card:"))).toBe(true);
    expect(off.some((reminder) => reminder.id.startsWith("income:"))).toBe(true);
  });

  it("un gasto fijo en dólares se avisa en dólares, también al abrir la app", () => {
    const usd = { ...doc, recurringRules: [rule({ id: "musica", label: "Música", type: "expense", amountMinor: 1_099, dueDay: 26, paymentMethod: "credit", cardId: "visa", cardCurrency: "USD", accountId: undefined, categoryId: "servicios" })] };
    expect(buildReminders(usd, "2026-09-24", "PEN", [], 1).find((reminder) => reminder.id.startsWith("due:musica"))!.body).toMatch(/^USD.10\.99\./);
    const items = reminderItems(upcomingDues(usd, "2026-09-25", 3), [], "2026-09-25", 3);
    expect(reminderMessage(items, "2026-09-25", (minor) => `S/ ${minor / 100}`, (iso) => iso)).toBe("Mañana vence Música: USD\u00a010.99.");
  });
});
