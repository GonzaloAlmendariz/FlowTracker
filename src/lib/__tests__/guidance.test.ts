import { describe, expect, it } from "vitest";
import { ADVICE_BLACKLIST, GUIDANCE_DISCLAIMER, guidance } from "../guidance";
import { account, card, emptyDoc, expense, income } from "../../data/__tests__/helpers";

describe("guidance layer (factual, not advice)", () => {
  const doc = emptyDoc({
    accounts: [account("a1", "PEN", 200_000)],
    creditCards: [card("c1")],
    movements: [
      income({ amountMinor: 300_000, date: "2026-07-01", accountId: "a1", sourceId: "s1" }),
      expense({ amountMinor: 50_000, date: "2026-07-05", paymentMethod: "debit", accountId: "a1", behavior: "fixed" }),
      expense({ amountMinor: 30_000, date: "2026-07-08", paymentMethod: "credit", cardId: "c1" })
    ]
  });
  const items = guidance(doc, "2026-07");

  it("emits KPI items, each with a value, factual detail and derivation", () => {
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.value).toBeTruthy();
      expect(item.detail).toBeTruthy();
      expect(item.formula).toBeTruthy();
    }
  });

  it("never uses advisory or investment language (blacklist)", () => {
    const blob = [GUIDANCE_DISCLAIMER, ...items.flatMap((i) => [i.label, i.value, i.detail, i.formula])].join(" ").toLowerCase();
    for (const word of ADVICE_BLACKLIST) expect(blob).not.toContain(word);
  });

  it("surfaces the accrual-vs-cash gap from the unpaid credit purchase", () => {
    expect(items.find((i) => i.id === "accrual-gap")).toBeTruthy();
  });

  it("carries a persistent disclaimer that names it as non-licensed guidance", () => {
    expect(GUIDANCE_DISCLAIMER.toLowerCase()).toContain("no es asesoría");
  });
});

describe("a figure states a fact, and an absent fact reads as a dash", () => {
  it("states net worth as a figure when the balance sheet holds something", () => {
    const withHoldings = guidance(emptyDoc({ accounts: [account("a1", "PEN", 200_000)] }), "2026-07");
    expect(withHoldings.find((item) => item.id === "net-worth")?.value).toContain("2,000");
  });

  it('reads "—" for net worth when there is no account, card or loan to stand on', () => {
    const bare = guidance(emptyDoc({}), "2026-07");
    expect(bare.find((item) => item.id === "net-worth")?.value).toBe("—");
  });

  it("still counts a profile that only holds debt as having a balance sheet", () => {
    const onlyCard = guidance(emptyDoc({ creditCards: [card("c1")] }), "2026-07");
    expect(onlyCard.find((item) => item.id === "net-worth")?.value).not.toBe("—");
  });
});
