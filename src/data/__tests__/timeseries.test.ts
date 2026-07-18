import { describe, expect, it } from "vitest";
import { cardDebtTrend, expensesByHour, monthComparison, netWorthTrend, spendingPace } from "../selectors";
import { account, card, emptyDoc, expense, income } from "./helpers";

describe("time-series & pace selectors", () => {
  const doc = emptyDoc({
    accounts: [account("a1", "PEN", 0)],
    creditCards: [card("c1")],
    movements: [
      income({ amountMinor: 100_000, date: "2026-06-01", accountId: "a1", sourceId: "s1" }),
      expense({ amountMinor: 20_000, date: "2026-07-05", paymentMethod: "debit", accountId: "a1", time: "13:30" }),
      expense({ amountMinor: 30_000, date: "2026-07-06", paymentMethod: "credit", cardId: "c1", time: "20:15" })
    ]
  });

  it("netWorthTrend returns one point per month, ending at the current month", () => {
    const tr = netWorthTrend(doc, 6, "PEN", "2026-07-18");
    expect(tr).toHaveLength(6);
    expect(tr[tr.length - 1].month).toBe("2026-07");
  });

  it("expensesByHour buckets accrual spend (debit + credit) by hour of day", () => {
    const buckets = expensesByHour(doc, "2026-07");
    expect(buckets).toHaveLength(24);
    expect(buckets[13]).toBe(20_000);
    expect(buckets[20]).toBe(30_000);
    expect(buckets[9]).toBe(0);
  });

  it("spendingPace projects linearly to month close", () => {
    const pace = spendingPace(doc, "2026-07", "PEN", "2026-07-10");
    expect(pace.spentMinor).toBe(50_000); // 20k debit + 30k credit (accrual)
    expect(pace.daysElapsed).toBe(10);
    expect(pace.daysInMonth).toBe(31);
    expect(pace.projectedMinor).toBe(155_000); // 50000 / 10 * 31
  });

  it("monthComparison compares this month vs last vs average", () => {
    const cmp = monthComparison(doc, "2026-07", "PEN");
    expect(cmp.thisMonthMinor).toBe(50_000);
    expect(cmp.lastMonthMinor).toBe(0);
  });

  it("cardDebtTrend ends at the current debt", () => {
    const tr = cardDebtTrend(doc, "c1", 6, "2026-07-18");
    expect(tr[tr.length - 1].minor).toBe(30_000);
  });
});
