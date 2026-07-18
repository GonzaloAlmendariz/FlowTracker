import { describe, expect, it } from "vitest";
import {
  accountBalance,
  balancesByCurrency,
  cardDebt,
  cardLedger,
  combinedTotal,
  netWorthByCurrency,
  overcommittedSavings,
  statementCloseOf,
  totals,
  utilization
} from "../selectors";
import { account, allocation, card, emptyDoc, expense, goal, income, ref, transfer } from "./helpers";

describe("unified ledger: no double-count of card spending", () => {
  const doc = emptyDoc({
    accounts: [account("a1")],
    creditCards: [card("c1", { creditLimitMinor: 500_000 })],
    movements: [
      // credit purchase in July (accrual now, cash later)
      expense({ amountMinor: 20_000, date: "2026-07-10", paymentMethod: "credit", cardId: "c1", categoryId: "food" }),
      // paying the card in August is a TRANSFER, not an expense
      transfer({ amountMinor: 20_000, date: "2026-08-05", from: ref("account", "a1"), to: ref("card", "c1") })
    ]
  });

  it("counts the purchase once as accrual in July, not as cash", () => {
    const t = totals(doc, "2026-07");
    expect(t.expenseAccrualMinor.PEN).toBe(20_000);
    expect(t.cashOutMinor.PEN ?? 0).toBe(0);
  });

  it("the August payment is cash-out, not a second expense", () => {
    const t = totals(doc, "2026-08");
    expect(t.expenseAccrualMinor.PEN ?? 0).toBe(0); // transfers never hit P&L
    expect(t.cashOutMinor.PEN).toBe(20_000);
  });

  it("debt rises with the purchase and falls with the payment", () => {
    expect(cardDebt(doc, "c1", "2026-07-31")).toBe(20_000);
    expect(cardDebt(doc, "c1", "2026-08-31")).toBe(0);
  });
});

describe("statement cycle", () => {
  it("a charge on/before the cut lands this statement", () => {
    expect(statementCloseOf("2026-07-10", 15)).toBe("2026-07-15");
  });
  it("a charge after the cut rolls to next month's statement", () => {
    expect(statementCloseOf("2026-07-20", 15)).toBe("2026-08-15");
  });
});

describe("advance lowers utilization immediately", () => {
  it("a pre-due payment cuts debt and utilization at once", () => {
    const doc = emptyDoc({
      accounts: [account("a1", "PEN", 100_000)],
      creditCards: [card("c1", { creditLimitMinor: 100_000 })],
      movements: [expense({ amountMinor: 50_000, date: "2026-07-10", paymentMethod: "credit", cardId: "c1" })]
    });
    expect(utilization(doc, "c1")).toBeCloseTo(0.5);
    const withAdvance = { ...doc, movements: [...doc.movements, transfer({ amountMinor: 30_000, date: "2026-07-12", from: ref("account", "a1"), to: ref("card", "c1") })] };
    expect(cardDebt(withAdvance, "c1")).toBe(20_000);
    expect(utilization(withAdvance, "c1")).toBeCloseTo(0.2);
  });
});

describe("transfers are invisible to P&L", () => {
  it("an account→account transfer changes no income/expense", () => {
    const doc = emptyDoc({
      accounts: [account("a1", "PEN", 100_000), account("a2")],
      movements: [transfer({ amountMinor: 10_000, date: "2026-07-03", from: ref("account", "a1"), to: ref("account", "a2") })]
    });
    const t = totals(doc, "2026-07");
    expect(t.incomeMinor.PEN ?? 0).toBe(0);
    expect(t.expenseAccrualMinor.PEN ?? 0).toBe(0);
    expect(accountBalance(doc, "a1")).toBe(90_000);
    expect(accountBalance(doc, "a2")).toBe(10_000);
  });
});

describe("accrual vs cash differ exactly by unpaid credit", () => {
  it("cash = debit only; accrual = debit + credit", () => {
    const doc = emptyDoc({
      accounts: [account("a1")],
      creditCards: [card("c1")],
      movements: [
        expense({ amountMinor: 5_000, date: "2026-07-04", paymentMethod: "debit", accountId: "a1" }),
        expense({ amountMinor: 8_000, date: "2026-07-06", paymentMethod: "credit", cardId: "c1" })
      ]
    });
    const t = totals(doc, "2026-07");
    expect(t.expenseAccrualMinor.PEN).toBe(13_000);
    expect(t.cashOutMinor.PEN).toBe(5_000);
    expect(t.expenseAccrualMinor.PEN - t.cashOutMinor.PEN).toBe(8_000);
  });
});

describe("refunds net, they are not income", () => {
  it("a refund expense reduces category spend and returns cash", () => {
    const doc = emptyDoc({
      accounts: [account("a1", "PEN", 100_000)],
      movements: [
        expense({ amountMinor: 9_000, date: "2026-07-02", paymentMethod: "debit", accountId: "a1", categoryId: "food" }),
        expense({ id: "ref1", amountMinor: 4_000, date: "2026-07-09", paymentMethod: "debit", accountId: "a1", categoryId: "food", refundOf: "orig" })
      ]
    });
    const t = totals(doc, "2026-07");
    expect(t.incomeMinor.PEN ?? 0).toBe(0); // never income
    expect(t.expenseAccrualMinor.PEN).toBe(5_000); // 9000 − 4000
    expect(accountBalance(doc, "a1")).toBe(100_000 - 9_000 + 4_000);
  });
});

describe("earmark integrity", () => {
  const base = emptyDoc({
    accounts: [account("a1", "PEN", 0)],
    savingsGoals: [goal("g1", { funding: "earmark", backingAccountId: "a1" })],
    movements: [income({ amountMinor: 100_000, date: "2026-07-01", accountId: "a1", sourceId: "s1" })]
  });

  it("a reservation within balance does not overcommit", () => {
    const doc = { ...base, savingsAllocations: [allocation("g1", 60_000)] };
    expect(overcommittedSavings(doc)).toHaveLength(0);
  });

  it("a reservation exceeding real balance is flagged", () => {
    const doc = { ...base, savingsAllocations: [allocation("g1", 60_000), allocation("g1", 50_000)] };
    const flags = overcommittedSavings(doc);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ accountId: "a1", earmarkedMinor: 110_000, realBalanceMinor: 100_000 });
  });
});

describe("per-currency: never sum PEN and USD", () => {
  const doc = emptyDoc({
    accounts: [account("pen", "PEN", 100_000), account("usd", "USD", 50_000)]
  });

  it("balances stay separated by currency", () => {
    const b = balancesByCurrency(doc);
    expect(b.PEN).toBe(100_000);
    expect(b.USD).toBe(50_000);
  });

  it("no combined total without a manual rate", () => {
    expect(combinedTotal(balancesByCurrency(doc), doc.preferences)).toBeNull();
  });

  it("combined total only with an explicit manual rate, flagged estimated", () => {
    const prefs = { ...doc.preferences, manualFxRate: { base: "PEN", rates: { USD: 3.7 }, asOf: "2026-07-01" } };
    const combined = combinedTotal(balancesByCurrency(doc), prefs);
    expect(combined).toEqual({ minor: 100_000 + Math.round(50_000 * 3.7), base: "PEN", estimated: true });
  });
});

describe("card ledger connects Gastos (charges) + Cuentas (payments)", () => {
  const doc = emptyDoc({
    accounts: [account("a1", "PEN", 100_000)],
    creditCards: [card("c1", { closingDay: 15 })],
    movements: [
      expense({ amountMinor: 20_000, date: "2026-07-10", paymentMethod: "credit", cardId: "c1", categoryId: "food" }),
      expense({ amountMinor: 30_000, date: "2026-07-20", paymentMethod: "credit", cardId: "c1", categoryId: "leisure" }),
      transfer({ amountMinor: 15_000, date: "2026-07-25", from: ref("account", "a1"), to: ref("card", "c1") })
    ]
  });
  const ledger = cardLedger(doc, "c1", "2026-07-31");

  it("lists the card's charges and payments", () => {
    expect(ledger.filter((e) => e.type === "charge")).toHaveLength(2);
    expect(ledger.filter((e) => e.type === "payment")).toHaveLength(1);
  });

  it("tags a charge after the cut to the next statement", () => {
    expect(ledger.find((e) => e.date === "2026-07-10")?.statement).toBe("current");
    expect(ledger.find((e) => e.date === "2026-07-20")?.statement).toBe("next");
  });
});

describe("net worth (no double count of backed savings)", () => {
  it("accounts + backed held − debt, per currency", () => {
    const doc = emptyDoc({
      accounts: [account("a1", "PEN", 0)],
      creditCards: [card("c1", { openingDebtMinor: 30_000 })],
      savingsGoals: [goal("g1", { funding: "backed", backingAccountId: "a1" })],
      movements: [
        income({ amountMinor: 100_000, date: "2026-07-01", accountId: "a1", sourceId: "s1" }),
        transfer({ amountMinor: 20_000, date: "2026-07-02", from: ref("account", "a1"), to: ref("savings", "g1"), goalId: "g1" })
      ]
    });
    // account = 100000 − 20000 = 80000; backed held = 20000; debt = 30000 → 70000
    expect(accountBalance(doc, "a1")).toBe(80_000);
    expect(netWorthByCurrency(doc).PEN).toBe(70_000);
  });
});
