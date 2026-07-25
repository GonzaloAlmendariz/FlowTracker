// Payment instruments: HOW money moves, configured by the user — never a hardcoded
// catalogue. A wallet like Yape is operated by a bank but is not a bank, and it is not
// an account either; what makes it useful is the declared relation to the account it
// draws from.
import { describe, expect, it } from "vitest";
import { activeCurrencies, instrumentAccount, instrumentOf, spendingByMedium } from "../selectors";
import { backfillDocument } from "../migrate";
import { seedPaymentInstruments, type PaymentInstrument } from "../model";
import { account, emptyDoc, expense } from "./helpers";

const instrument = (over: Partial<PaymentInstrument> & { id: string; name: string }): PaymentInstrument => ({
  kind: over.kind ?? "wallet",
  accountId: over.accountId,
  issuerName: over.issuerName,
  legacyMedium: over.legacyMedium,
  colorRole: "other",
  iconKey: "wallet",
  updatedAt: 0,
  ...over
});

describe("instrument resolution", () => {
  it("resolves a movement's instrument by id", () => {
    const doc = emptyDoc({
      accounts: [account("acc")],
      paymentInstruments: [instrument({ id: "inst-yape", name: "Yape", accountId: "acc" })],
      movements: [expense({ id: "m1", amountMinor: 1_800, date: "2026-07-01", accountId: "acc", instrumentId: "inst-yape" })]
    });
    expect(instrumentOf(doc, doc.movements[0]!)?.name).toBe("Yape");
  });

  it("falls back to the legacy medium key for older movements", () => {
    // A movement saved before instruments existed still resolves — no data rewrite.
    const doc = emptyDoc({
      accounts: [account("acc")],
      paymentInstruments: [instrument({ id: "inst-yape", name: "Yape", legacyMedium: "yape" })],
      movements: [expense({ id: "m1", amountMinor: 1_800, date: "2026-07-01", accountId: "acc", paymentMedium: "yape" })]
    });
    expect(instrumentOf(doc, doc.movements[0]!)?.id).toBe("inst-yape");
  });

  it("returns nothing when no instrument matches", () => {
    const doc = emptyDoc({
      accounts: [account("acc")],
      movements: [expense({ id: "m1", amountMinor: 1_800, date: "2026-07-01", accountId: "acc" })]
    });
    expect(instrumentOf(doc, doc.movements[0]!)).toBeUndefined();
  });

  it("never resolves an instrument for a transfer", () => {
    const doc = emptyDoc({ accounts: [account("acc")] });
    expect(instrumentOf(doc, { kind: "transfer", id: "t", amountMinor: 100, date: "2026-07-01", from: { kind: "account", id: "acc" }, to: { kind: "card", id: "c" }, createdAt: 0, updatedAt: 0 })).toBeUndefined();
  });
});

describe("the instrument → account relation", () => {
  it("links a wallet to the account that funds it", () => {
    // "Yape sale de mi cuenta BCP" is a FACT the user declares, not an assumption.
    const doc = emptyDoc({
      accounts: [account("acc-bcp")],
      paymentInstruments: [instrument({ id: "inst-yape", name: "Yape", accountId: "acc-bcp", issuerName: "BCP" })]
    });
    expect(instrumentAccount(doc, "inst-yape")?.id).toBe("acc-bcp");
  });

  it("lets two instruments point at different banks without any hardcoding", () => {
    const doc = emptyDoc({
      accounts: [account("acc-bcp"), account("acc-interbank")],
      paymentInstruments: [
        instrument({ id: "inst-yape", name: "Yape", accountId: "acc-bcp", issuerName: "BCP" }),
        instrument({ id: "inst-plin", name: "Plin", kind: "transfer", accountId: "acc-interbank", issuerName: "Interbank" })
      ]
    });
    expect(instrumentAccount(doc, "inst-yape")?.id).toBe("acc-bcp");
    expect(instrumentAccount(doc, "inst-plin")?.id).toBe("acc-interbank");
  });

  it("accepts an instrument with no account yet", () => {
    const doc = emptyDoc({ paymentInstruments: [instrument({ id: "inst-llave", name: "Llave" })] });
    expect(instrumentAccount(doc, "inst-llave")).toBeUndefined();
  });

  it("supports an instrument the app never shipped", () => {
    // The whole point: a user can add "Llave" without a code change.
    const doc = emptyDoc({
      accounts: [account("acc-bcp")],
      paymentInstruments: [instrument({ id: "inst-llave", name: "Llave", accountId: "acc-bcp", issuerName: "BCP" })],
      movements: [expense({ id: "m1", amountMinor: 5_000, date: "2026-07-01", accountId: "acc-bcp", instrumentId: "inst-llave" })]
    });
    expect(instrumentOf(doc, doc.movements[0]!)?.name).toBe("Llave");
    expect(spendingByMedium(doc, "2026-07")).toEqual([{ key: "inst-llave", label: "Llave", amountMinor: 5_000 }]);
  });
});

describe("spending by instrument", () => {
  const doc = () => emptyDoc({
    accounts: [account("acc")],
    creditCards: [{ id: "visa", name: "Visa", currency: "PEN", creditLimitMinor: 1_000_000, closingDay: 15, dueDay: 5, openingDebtMinor: 0, openingAsOf: "2026-01-01", colorRole: "debt", iconKey: "card", updatedAt: 0 }],
    paymentInstruments: [
      instrument({ id: "inst-yape", name: "Yape", accountId: "acc" }),
      instrument({ id: "inst-plin", name: "Plin", kind: "transfer", accountId: "acc" })
    ],
    movements: [
      expense({ amountMinor: 3_000, date: "2026-07-02", accountId: "acc", instrumentId: "inst-yape" }),
      expense({ amountMinor: 2_000, date: "2026-07-03", accountId: "acc", instrumentId: "inst-yape" }),
      expense({ amountMinor: 4_000, date: "2026-07-04", accountId: "acc", instrumentId: "inst-plin" }),
      expense({ amountMinor: 9_000, date: "2026-07-05", paymentMethod: "credit", cardId: "visa" })
    ]
  });

  it("groups by the configured instrument and keeps credit as its own bucket", () => {
    // The card IS the instrument for a credit purchase; folding it into the wallet
    // you tapped would tell the same story twice.
    expect(spendingByMedium(doc(), "2026-07")).toEqual([
      { key: "credit", label: undefined, amountMinor: 9_000 },
      { key: "inst-yape", label: "Yape", amountMinor: 5_000 },
      { key: "inst-plin", label: "Plin", amountMinor: 4_000 }
    ]);
  });

  it("sums to the month's debit + credit spend", () => {
    const total = spendingByMedium(doc(), "2026-07").reduce((sum, entry) => sum + entry.amountMinor, 0);
    expect(total).toBe(3_000 + 2_000 + 4_000 + 9_000);
  });
});

describe("backfill for documents saved before instruments existed", () => {
  it("adds the seed instruments without touching anything else", () => {
    const legacy = { ...emptyDoc({ accounts: [account("acc")] }), paymentInstruments: [] };
    const filled = backfillDocument(legacy, 123);
    expect(filled.paymentInstruments).toHaveLength(seedPaymentInstruments(123).length);
    expect(filled.accounts).toBe(legacy.accounts);
  });

  it("leaves a document that already has instruments alone", () => {
    const doc = emptyDoc({ paymentInstruments: [instrument({ id: "inst-mine", name: "Mío" })] });
    expect(backfillDocument(doc, 123)).toBe(doc);
  });

  it("makes legacy movements resolve after the backfill", () => {
    const legacy = {
      ...emptyDoc({
        accounts: [account("acc")],
        movements: [expense({ id: "m1", amountMinor: 1_800, date: "2026-07-01", accountId: "acc", paymentMedium: "plin" })]
      }),
      paymentInstruments: []
    };
    const filled = backfillDocument(legacy, 123);
    expect(instrumentOf(filled, filled.movements[0]!)?.name).toBe("Plin");
  });
});

describe("activeCurrencies", () => {
  it("collects every currency the profile holds or owes in", () => {
    const doc = emptyDoc({
      accounts: [account("pen", "PEN"), account("usd", "USD")],
      creditCards: [{ id: "visa", name: "Visa", currency: "PEN", currencies: ["PEN", "EUR"], creditLimitMinor: 0, closingDay: 15, dueDay: 5, openingDebtMinor: 0, openingAsOf: "2026-01-01", colorRole: "debt", iconKey: "card", updatedAt: 0 }]
    });
    expect(activeCurrencies(doc)).toEqual(["EUR", "PEN", "USD"]);
  });

  it("includes a loan's currency even with no account in it", () => {
    const doc = emptyDoc({
      accounts: [account("pen", "PEN")],
      loans: [{ id: "l", name: "l", currency: "USD", openingBalanceMinor: 100, openingAsOf: "2026-01-01", installmentMinor: 10, dueDay: 1, colorRole: "debt", iconKey: "other", updatedAt: 0 }]
    });
    expect(activeCurrencies(doc)).toEqual(["PEN", "USD"]);
  });

  it("ignores archived and tombstoned holders", () => {
    const doc = emptyDoc({
      accounts: [account("pen", "PEN"), { ...account("old", "EUR"), deletedAt: 1 }]
    });
    expect(activeCurrencies(doc)).toEqual(["PEN"]);
  });
});
