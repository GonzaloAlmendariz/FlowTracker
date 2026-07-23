import { describe, expect, it } from "vitest";
import { cardOptions, displayTransactions, displayTrendWindow, mediumKeyLabel, mediumLabel } from "../display";
import { account, card, emptyDoc, expense, income } from "../../data/__tests__/helpers";
import { demoDocument } from "../../data/model";

describe("analysis trend windows", () => {
  const doc = emptyDoc({
    accounts: [account("a1")],
    movements: [
      income({ amountMinor: 485_000, date: "2026-02-01", accountId: "a1", sourceId: "salary" }),
      expense({ amountMinor: 90_000, date: "2026-07-02", accountId: "a1" }),
      expense({ amountMinor: 40_000, date: "2026-07-09", accountId: "a1", refundOf: "original" })
    ]
  });

  it("keeps every day in the selected month and nets refunds", () => {
    const window = displayTrendWindow(doc, "2026-07", "month", "2026-08-01");
    expect(window.points).toHaveLength(31);
    expect(window.points[1].expense).toBe(900);
    expect(window.points[8].expense).toBe(-400);
    expect(window.startDate).toBe("2026-07-01");
    expect(window.endDate).toBe("2026-07-31");
  });

  it("anchors a semester to the selected month and preserves empty months", () => {
    const window = displayTrendWindow(doc, "2026-07", "semester", "2026-08-01");
    expect(window.points).toHaveLength(6);
    expect(window.points.map((point) => point.income)).toEqual([4850, 0, 0, 0, 0, 0]);
    expect(window.points.map((point) => point.expense)).toEqual([0, 0, 0, 0, 0, 500]);
    expect(window.startDate).toBe("2026-02-01");
    expect(window.endDate).toBe("2026-07-31");
  });

  it("provides twelve calendar slots for the yearly horizon", () => {
    const window = displayTrendWindow(doc, "2026-07", "year", "2026-08-01");
    expect(window.points).toHaveLength(12);
    expect(window.points[0].month).toMatch(/ago 25/);
    expect(window.points.at(-1)?.month).toMatch(/jul 26/);
  });

  it("cuts an in-progress calendar month at today", () => {
    const window = displayTrendWindow(doc, "2026-07", "month", "2026-07-09");
    expect(window.points).toHaveLength(9);
    expect(window.points.at(-1)?.month).toBe("9");
    expect(window.endDate).toBe("2026-07-09");
  });

  it("uses the configured financial cycle and cuts it at today", () => {
    const custom = emptyDoc({
      preferences: { ...doc.preferences, startDayOfMonth: 25 },
      accounts: [account("a1")],
      movements: [
        income({ amountMinor: 100_000, date: "2026-06-25", accountId: "a1", sourceId: "salary" }),
        expense({ amountMinor: 20_000, date: "2026-07-19", accountId: "a1" }),
        expense({ amountMinor: 90_000, date: "2026-07-20", accountId: "a1" })
      ]
    });
    const window = displayTrendWindow(custom, "2026-07", "month", "2026-07-19");

    expect(window.startDate).toBe("2026-06-25");
    expect(window.endDate).toBe("2026-07-19");
    expect(window.points).toHaveLength(25);
    expect(window.points[0]).toMatchObject({ month: "25 jun", income: 1_000 });
    expect(window.points.at(-1)).toMatchObject({ month: "19 jul", expense: 200 });
    expect(window.points.reduce((sum, point) => sum + point.expense, 0)).toBe(200);
  });
});

describe("presentation labels", () => {
  it("never exposes internal payment-medium keys", () => {
    expect(mediumKeyLabel("cash")).toBe("Efectivo");
    expect(mediumLabel("cash")).toBe("Efectivo");
    expect(mediumKeyLabel("credit")).toBe("Crédito (tarjeta)");
    expect(mediumKeyLabel("debit")).toBe("Débito (cuenta)");
  });

  it("does not expose a contradictory debit medium on credit purchases", () => {
    const [transaction] = displayTransactions(emptyDoc({
      movements: [expense({ amountMinor: 10_000, paymentMethod: "credit", cardId: "card-1", paymentMedium: "debit-card" })]
    }));
    expect(transaction.paymentMethod).toBe("credit");
    expect(transaction.mediumLabel).toBeUndefined();
  });

  it("keeps refunds positive in the display layer", () => {
    const [transaction] = displayTransactions(emptyDoc({
      movements: [expense({ amountMinor: 3_500, refundOf: "original" })]
    }));
    expect(transaction.amount).toBe(35);
    expect(transaction.refund).toBe(true);
    expect(transaction.refundOf).toBe("original");
  });

  it("preserves the movement currency instead of relabeling USD as PEN", () => {
    const [transaction] = displayTransactions(emptyDoc({
      accounts: [account("usd", "USD")],
      movements: [income({ amountMinor: 12_345, accountId: "usd", sourceId: "salary" })]
    }));
    expect(transaction).toMatchObject({ amount: 123.45, currency: "USD" });
  });

  it("offers one selectable expense lane per currency on a multi-currency card", () => {
    expect(cardOptions(emptyDoc({ creditCards: [card("multi", { currencies: ["PEN", "USD"] })] }))).toMatchObject([
      { id: "multi", currency: "PEN" }, { id: "multi", currency: "USD" }
    ]);
  });
});

describe("monthly cash journey", () => {
  it("anchors the demo salary at month start and reconciles the day-by-day ending balance", () => {
    const doc = demoDocument("profile-test", Date.UTC(2026, 6, 19), "2026-07-19");
    const salary = displayTransactions(doc).find((transaction) => transaction.incomeKind === "sueldo" && transaction.date.startsWith("2026-07"));
    const window = displayTrendWindow(doc, "2026-07", "month");
    const endingBalance = window.points.reduce((balance, point) => balance + point.income - point.expense, 0);

    expect(salary?.date).toBe("2026-07-01");
    expect(window.points[0].income).toBe(6_800);
    expect(window.points[1]).toMatchObject({ income: 900, expense: 284.6 });
    expect(endingBalance).toBe(5_348);
  });
});
