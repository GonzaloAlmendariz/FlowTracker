// Restating the whole document in one currency. This is what lets Análisis answer
// "¿cuánto gasté en total?" for someone who earns in soles but spends some in
// dollars — without teaching 26 selectors about exchange rates.
import { describe, expect, it } from "vitest";
import { balancesByCurrency, cardDebt, convertDocumentTo, netWorthByCurrency, totals } from "../selectors";
import { account, card, emptyDoc, expense, income, ref, transfer } from "./helpers";
import type { Preferences } from "../model";

const prefs = (rate?: number): Preferences => ({
  motion: true,
  compact: false,
  startDayOfMonth: 1,
  manualFxRate: rate == null ? undefined : { base: "PEN", rates: { USD: rate }, asOf: "2026-07-01" },
  updatedAt: 0
});

const mixed = (rate?: number) =>
  emptyDoc({
    preferences: prefs(rate),
    accounts: [account("pen", "PEN", 100_000), account("usd", "USD", 20_000)],
    movements: [
      income({ amountMinor: 50_000, date: "2026-07-01", accountId: "pen", sourceId: "s" }),
      expense({ amountMinor: 10_000, date: "2026-07-02", accountId: "usd" })
    ]
  });

describe("convertDocumentTo", () => {
  it("restates holdings at the declared rate", () => {
    const converted = convertDocumentTo(mixed(3.7), "PEN")!;
    expect(converted.accounts.map((a) => [a.currency, a.openingBalanceMinor])).toEqual([
      ["PEN", 100_000],
      ["PEN", 74_000] // USD 200.00 × 3.7
    ]);
  });

  it("restates movements in the target currency", () => {
    const converted = convertDocumentTo(mixed(3.7), "PEN")!;
    // The USD 100.00 expense becomes S/370.00.
    expect(converted.movements.find((m) => m.kind === "expense")?.amountMinor).toBe(37_000);
  });

  it("makes a mixed profile readable as one number", () => {
    const converted = convertDocumentTo(mixed(3.7), "PEN")!;
    const t = totals(converted, "2026-07");
    expect(t.incomeMinor).toEqual({ PEN: 50_000 });
    expect(t.expenseAccrualMinor).toEqual({ PEN: 37_000 });
    expect(Object.keys(balancesByCurrency(converted))).toEqual(["PEN"]);
  });

  it("agrees with converting the net worth total afterwards", () => {
    // Same answer whichever way round you do it — modulo the rounding of each line.
    const doc = mixed(3.7);
    const direct = (netWorthByCurrency(doc).PEN ?? 0) + Math.round((netWorthByCurrency(doc).USD ?? 0) * 3.7);
    expect(netWorthByCurrency(convertDocumentTo(doc, "PEN")!).PEN).toBe(direct);
  });

  it("refuses to convert without a declared rate", () => {
    expect(convertDocumentTo(mixed(undefined), "PEN")).toBeNull();
  });

  it("refuses when a currency has no rate — never half-converts", () => {
    const doc = emptyDoc({
      preferences: prefs(3.7),
      accounts: [account("pen", "PEN", 100_000), account("eur", "EUR", 10_000)]
    });
    expect(convertDocumentTo(doc, "PEN")).toBeNull();
  });

  it("conserves a transfer: converting does not create or destroy money", () => {
    const doc = emptyDoc({
      preferences: prefs(3.7),
      accounts: [account("a", "PEN", 500_000), account("b", "PEN", 0)],
      movements: [transfer({ amountMinor: 120_000, date: "2026-07-03", from: ref("account", "a"), to: ref("account", "b") })]
    });
    const converted = convertDocumentTo(doc, "PEN")!;
    expect(balancesByCurrency(converted).PEN).toBe(balancesByCurrency(doc).PEN);
  });

  it("converts card debt along with its payments", () => {
    const doc = emptyDoc({
      preferences: prefs(3.7),
      accounts: [account("usd", "USD", 100_000)],
      creditCards: [card("amex", { currency: "USD", openingDebtMinor: 50_000 })],
      movements: [
        expense({ amountMinor: 20_000, date: "2026-07-02", paymentMethod: "credit", cardId: "amex" }),
        transfer({ amountMinor: 10_000, date: "2026-07-05", from: ref("account", "usd"), to: ref("card", "amex") })
      ]
    });
    const converted = convertDocumentTo(doc, "PEN")!;
    // (500 + 200 − 100) USD × 3.7 = S/2,220.00
    expect(cardDebt(converted, "amex")).toBe(222_000);
    expect(cardDebt(doc, "amex", undefined, "USD") * 3.7).toBe(222_000);
  });

  it("leaves a single-currency document untouched", () => {
    const doc = emptyDoc({ preferences: prefs(3.7), accounts: [account("pen", "PEN", 100_000)] });
    expect(convertDocumentTo(doc, "PEN")).toBe(doc);
  });
});
