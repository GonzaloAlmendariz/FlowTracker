// Loans (ADR-0008): amortizing, non-card debt. The balance is derived — opening
// anchor + accrued interest − recorded payments — and it must reach net worth.
import { describe, expect, it } from "vitest";
import { loanBalance, loanBalancesByCurrency, loanReading, netWorthByCurrency, knownCashForecast, nextLoanDueDate } from "../selectors";
import { account, emptyDoc, ref, transfer } from "./helpers";
import type { Loan } from "../model";

const loan = (over: Partial<Loan> = {}): Loan => ({
  id: over.id ?? "loan-auto",
  name: over.name ?? "Préstamo vehicular",
  currency: over.currency ?? "PEN",
  openingBalanceMinor: over.openingBalanceMinor ?? 1_800_000,
  openingAsOf: over.openingAsOf ?? "2026-01-01",
  annualRatePercent: over.annualRatePercent,
  installmentMinor: over.installmentMinor ?? 72_000,
  dueDay: over.dueDay ?? 10,
  termMonths: over.termMonths,
  colorRole: "debt",
  iconKey: "other",
  updatedAt: 0,
  deletedAt: over.deletedAt
});

const docWith = (l: Loan, ...movements: ReturnType<typeof transfer>[]) =>
  emptyDoc({ accounts: [account("acc", "PEN", 1_000_000)], loans: [l], movements });

describe("loanBalance", () => {
  it("is the opening anchor when nothing has been paid and no rate applies", () => {
    expect(loanBalance(docWith(loan()), "loan-auto", "2026-06-01")).toBe(1_800_000);
  });

  it("subtracts recorded payments", () => {
    const doc = docWith(
      loan(),
      transfer({ amountMinor: 72_000, date: "2026-02-10", from: ref("account", "acc"), to: ref("loan", "loan-auto") }),
      transfer({ amountMinor: 72_000, date: "2026-03-10", from: ref("account", "acc"), to: ref("loan", "loan-auto") })
    );
    expect(loanBalance(doc, "loan-auto", "2026-04-01")).toBe(1_800_000 - 144_000);
  });

  it("accrues interest on the balance when a TEA is stated", () => {
    // Interest makes the balance fall by LESS than the payments, which is the point.
    const withRate = docWith(
      loan({ annualRatePercent: 14.5 }),
      transfer({ amountMinor: 72_000, date: "2026-02-10", from: ref("account", "acc"), to: ref("loan", "loan-auto") })
    );
    const noRate = docWith(
      loan(),
      transfer({ amountMinor: 72_000, date: "2026-02-10", from: ref("account", "acc"), to: ref("loan", "loan-auto") })
    );
    expect(loanBalance(withRate, "loan-auto", "2026-03-01")).toBeGreaterThan(loanBalance(noRate, "loan-auto", "2026-03-01"));
  });

  it("grows the debt when payments stop and interest keeps running", () => {
    const doc = docWith(loan({ annualRatePercent: 14.5 }));
    const early = loanBalance(doc, "loan-auto", "2026-03-01");
    const later = loanBalance(doc, "loan-auto", "2027-03-01");
    expect(later).toBeGreaterThan(early);
  });

  it("never goes negative once overpaid", () => {
    const doc = docWith(
      loan({ openingBalanceMinor: 100_000 }),
      transfer({ amountMinor: 150_000, date: "2026-02-10", from: ref("account", "acc"), to: ref("loan", "loan-auto") })
    );
    expect(loanBalance(doc, "loan-auto", "2026-03-01")).toBe(0);
  });

  it("reads zero before the loan existed", () => {
    expect(loanBalance(docWith(loan()), "loan-auto", "2025-12-01")).toBe(0);
  });
});

describe("net worth", () => {
  it("subtracts loan debt — the correction that motivated ADR-0008", () => {
    const doc = docWith(loan({ openingBalanceMinor: 500_000 }));
    // 10_000.00 in the account minus 5_000.00 still owed.
    expect(netWorthByCurrency(doc, "2026-06-01").PEN).toBe(1_000_000 - 500_000);
  });

  it("ignores a tombstoned loan", () => {
    const doc = docWith(loan({ deletedAt: 1 }));
    expect(netWorthByCurrency(doc, "2026-06-01").PEN).toBe(1_000_000);
  });

  it("keeps loan currencies apart", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 1_000_000)],
      loans: [loan({ id: "usd-loan", currency: "USD", openingBalanceMinor: 200_000 })]
    });
    expect(loanBalancesByCurrency(doc, "2026-06-01")).toEqual({ USD: 200_000 });
    expect(netWorthByCurrency(doc, "2026-06-01")).toMatchObject({ PEN: 1_000_000, USD: -200_000 });
  });
});

describe("loanReading", () => {
  it("counts the months left at the agreed installment", () => {
    const reading = loanReading(docWith(loan({ openingBalanceMinor: 720_000, installmentMinor: 72_000 })), "loan-auto", "2026-01-01");
    expect(reading?.monthsRemaining).toBe(10);
    expect(reading?.progress).toBe(0);
  });

  it("reports no amortization when the installment cannot beat the interest", () => {
    const reading = loanReading(docWith(loan({ openingBalanceMinor: 1_800_000, installmentMinor: 1_000, annualRatePercent: 14.5 })), "loan-auto", "2026-01-01");
    expect(reading?.monthsRemaining).toBeNull();
  });

  it("tracks progress and drops the due date once settled", () => {
    const doc = docWith(
      loan({ openingBalanceMinor: 100_000 }),
      transfer({ amountMinor: 100_000, date: "2026-02-10", from: ref("account", "acc"), to: ref("loan", "loan-auto") })
    );
    const reading = loanReading(doc, "loan-auto", "2026-03-01");
    expect(reading).toMatchObject({ balanceMinor: 0, progress: 1, monthsRemaining: 0 });
    expect(reading?.nextDueDate).toBeUndefined();
  });

  it("rolls the due date to next month once this month's day has passed", () => {
    expect(nextLoanDueDate(docWith(loan({ dueDay: 10 })), "loan-auto", "2026-07-15")).toBe("2026-08-10");
    expect(nextLoanDueDate(docWith(loan({ dueDay: 10 })), "loan-auto", "2026-07-05")).toBe("2026-07-10");
  });
});

describe("cash forecast", () => {
  it("includes the next loan installment", () => {
    const doc = docWith(loan({ dueDay: 10, installmentMinor: 72_000, openingAsOf: "2026-06-15" }));
    const forecast = knownCashForecast(doc, "2026-07-01", 30);
    expect(forecast.events).toEqual([
      expect.objectContaining({ date: "2026-07-10", label: "Cuota Préstamo vehicular", kind: "expense", amountMinor: 72_000 })
    ]);
  });

  it("never forecasts more than what is still owed", () => {
    const doc = docWith(loan({ openingBalanceMinor: 30_000, installmentMinor: 72_000, dueDay: 10, openingAsOf: "2026-06-15" }));
    expect(knownCashForecast(doc, "2026-07-01", 30).events[0]?.amountMinor).toBe(30_000);
  });

  it("drops a settled loan from the forecast", () => {
    const doc = docWith(
      loan({ openingBalanceMinor: 72_000, installmentMinor: 72_000, dueDay: 10 }),
      transfer({ amountMinor: 72_000, date: "2026-02-10", from: ref("account", "acc"), to: ref("loan", "loan-auto") })
    );
    expect(knownCashForecast(doc, "2026-07-01", 30).events).toEqual([]);
  });
});
