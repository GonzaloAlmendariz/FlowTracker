// The forecast used to see only card statements — it was blind to salary and rent,
// the two things that move a month most. These tests pin that it now sees declared
// recurring rules, and that it still refuses to double-count.
import { describe, expect, it } from "vitest";
import { knownCashForecast } from "../selectors";
import { account, card, emptyDoc } from "./helpers";
import type { RecurringRule } from "../model";

const rule = (over: Partial<RecurringRule> & { label: string; type: RecurringRule["type"]; amountMinor: number }): RecurringRule => ({
  id: over.id ?? `rule-${over.label}`,
  label: over.label,
  type: over.type,
  amountMinor: over.amountMinor,
  cadence: over.cadence ?? "monthly",
  dueDay: over.dueDay,
  categoryId: over.categoryId,
  sourceId: over.sourceId,
  paymentMethod: over.paymentMethod,
  accountId: over.accountId,
  cardId: over.cardId,
  // Rules start with the forecast: a rule declared months back with nothing recorded
  // has overdue dates, and those now count (see the "confirmations" block).
  startDate: over.startDate ?? "2026-07-01",
  endDate: over.endDate,
  updatedAt: 0,
  deletedAt: over.deletedAt
});

const FROM = "2026-07-01";

describe("knownCashForecast with recurrences", () => {
  it("sees an income rule the ledger has not recorded yet", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 100_000)],
      recurringRules: [rule({ label: "Sueldo", type: "income", amountMinor: 450_000, dueDay: 15, accountId: "acc" })]
    });
    const forecast = knownCashForecast(doc, FROM, 30);
    expect(forecast.events).toHaveLength(1);
    expect(forecast.events[0]).toMatchObject({ date: "2026-07-15", label: "Sueldo", kind: "income" });
    // Opening 1000 + 4500 salary.
    expect(forecast.points.at(-1)?.balanceMinor).toBe(550_000);
  });

  it("subtracts a dated expense rule", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 500_000)],
      recurringRules: [rule({ label: "Alquiler", type: "expense", amountMinor: 180_000, dueDay: 5, paymentMethod: "debit", accountId: "acc" })]
    });
    const forecast = knownCashForecast(doc, FROM, 30);
    expect(forecast.points.at(-1)?.balanceMinor).toBe(320_000);
  });

  it("does NOT double-count an expense rule charged to a card", () => {
    // Its money leaves through the card statement, which is already an event.
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 500_000)],
      creditCards: [card("visa", { closingDay: 15, dueDay: 5 })],
      recurringRules: [rule({ label: "Streaming", type: "expense", amountMinor: 4_000, dueDay: 20, paymentMethod: "credit", cardId: "visa" })]
    });
    const forecast = knownCashForecast(doc, FROM, 30);
    expect(forecast.events.filter((event) => event.label === "Streaming")).toHaveLength(0);
  });

  it("repeats a weekly rule across the horizon", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 100_000)],
      recurringRules: [rule({ label: "Mercado", type: "expense", amountMinor: 12_000, cadence: "weekly", startDate: "2026-07-02", paymentMethod: "debit", accountId: "acc" })]
    });
    const forecast = knownCashForecast(doc, FROM, 30);
    expect(forecast.events.map((event) => event.date)).toEqual(["2026-07-02", "2026-07-09", "2026-07-16", "2026-07-23", "2026-07-30"]);
  });

  it("ignores a rule that has already ended", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 100_000)],
      recurringRules: [rule({ label: "Gimnasio", type: "expense", amountMinor: 15_000, dueDay: 10, startDate: "2026-01-01", endDate: "2026-04-20", paymentMethod: "debit", accountId: "acc" })]
    });
    expect(knownCashForecast(doc, FROM, 30).events).toHaveLength(0);
  });

  it("ignores a rule with no account: there is no cash line to project", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 100_000)],
      recurringRules: [rule({ label: "Sin cuenta", type: "expense", amountMinor: 5_000, dueDay: 10, paymentMethod: "debit" })]
    });
    expect(knownCashForecast(doc, FROM, 30).events).toHaveLength(0);
  });

  it("keeps a rule out of a currency that is not its account's", () => {
    const doc = emptyDoc({
      accounts: [account("pen", "PEN", 100_000), account("usd", "USD", 50_000)],
      recurringRules: [rule({ label: "Alquiler", type: "expense", amountMinor: 180_000, dueDay: 5, paymentMethod: "debit", accountId: "pen" })]
    });
    expect(knownCashForecast(doc, FROM, 30, "USD").events).toHaveLength(0);
    expect(knownCashForecast(doc, FROM, 30, "PEN").events).toHaveLength(1);
  });

  it("ignores a tombstoned rule", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 100_000)],
      recurringRules: [rule({ label: "Viejo", type: "income", amountMinor: 90_000, dueDay: 12, accountId: "acc", deletedAt: 1 })]
    });
    expect(knownCashForecast(doc, FROM, 30).events).toHaveLength(0);
  });

  it("keeps card dues and rules together, in date order", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 500_000)],
      /* Apertura del 1 jun.: la cobra el estado del 15 jun. y se paga el 5 jul.
         Con la del 1 ene. que tenía antes, impaga hasta julio, era una deuda
         vencida desde el 5 feb. —el hueco 3 que la proyección por fin dice—
         y no el «se paga el 5 jul.» que este orden de eventos quiere medir. */
      creditCards: [card("visa", { closingDay: 15, dueDay: 5, openingDebtMinor: 60_000, openingAsOf: "2026-06-01" })],
      recurringRules: [rule({ label: "Sueldo", type: "income", amountMinor: 450_000, dueDay: 15, accountId: "acc" })]
    });
    const forecast = knownCashForecast(doc, FROM, 30);
    expect(forecast.events.map((event) => [event.date, event.kind])).toEqual([
      ["2026-07-05", "cardDue"],
      ["2026-07-15", "income"]
    ]);
  });
});
