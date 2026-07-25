// "Me lo deben": an expense you fronted for someone else. The money already left the
// account, so it is spend today; what is pending is only what nobody paid back.
import { describe, expect, it } from "vitest";
import { pendingReceivablesByCurrency, receivables } from "../selectors";
import { account, emptyDoc, expense } from "./helpers";

const doc = (...movements: ReturnType<typeof expense>[]) =>
  emptyDoc({ accounts: [account("acc", "PEN", 100_000), account("usd", "USD", 0)], movements });

describe("receivables", () => {
  it("lists an unpaid reimbursable expense in full", () => {
    const items = receivables(doc(expense({ id: "taxi", amountMinor: 3_250, date: "2026-07-15", accountId: "acc", note: "Taxi", reimbursable: true })));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ label: "Taxi", amountMinor: 3_250, repaidMinor: 0, pendingMinor: 3_250 });
  });

  it("nets a partial repayment", () => {
    const items = receivables(doc(
      expense({ id: "cena", amountMinor: 20_000, date: "2026-07-10", accountId: "acc", reimbursable: true }),
      expense({ id: "abono", amountMinor: 8_000, date: "2026-07-12", accountId: "acc", refundOf: "cena" })
    ));
    expect(items[0]).toMatchObject({ repaidMinor: 8_000, pendingMinor: 12_000 });
  });

  it("drops to zero pending once fully repaid", () => {
    const items = receivables(doc(
      expense({ id: "cena", amountMinor: 20_000, date: "2026-07-10", accountId: "acc", reimbursable: true }),
      expense({ id: "abono", amountMinor: 20_000, date: "2026-07-12", accountId: "acc", refundOf: "cena" })
    ));
    expect(items[0]?.pendingMinor).toBe(0);
    expect(pendingReceivablesByCurrency(doc(
      expense({ id: "cena", amountMinor: 20_000, date: "2026-07-10", accountId: "acc", reimbursable: true }),
      expense({ id: "abono", amountMinor: 20_000, date: "2026-07-12", accountId: "acc", refundOf: "cena" })
    ))).toEqual({});
  });

  it("ignores expenses not marked reimbursable", () => {
    expect(receivables(doc(expense({ amountMinor: 5_000, date: "2026-07-01", accountId: "acc" })))).toEqual([]);
  });

  it("never reports negative pending when the repayment exceeds the expense", () => {
    const items = receivables(doc(
      expense({ id: "cena", amountMinor: 10_000, date: "2026-07-10", accountId: "acc", reimbursable: true }),
      expense({ id: "abono", amountMinor: 15_000, date: "2026-07-12", accountId: "acc", refundOf: "cena" })
    ));
    expect(items[0]?.pendingMinor).toBe(0);
  });

  it("keeps currencies apart", () => {
    const totals = pendingReceivablesByCurrency(doc(
      expense({ amountMinor: 3_000, date: "2026-07-10", accountId: "acc", reimbursable: true }),
      expense({ amountMinor: 1_200, date: "2026-07-10", accountId: "usd", reimbursable: true })
    ));
    expect(totals).toEqual({ PEN: 3_000, USD: 1_200 });
  });

  it("excludes a tombstoned receivable", () => {
    expect(receivables(doc(expense({ amountMinor: 3_000, date: "2026-07-10", accountId: "acc", reimbursable: true, deletedAt: 1 })))).toEqual([]);
  });
});
