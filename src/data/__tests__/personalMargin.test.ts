// What is actually left of the month, from your own book. The gap this closes, in the
// product owner's words: the app showed him 1.231 when his real room was «como 400»,
// because the contribution to the house and the washing-machine quota both leave and
// neither of them is consumption.
import { describe, expect, it } from "vitest";
import { byCategory, cardDebt, personalMargin, totals } from "../selectors";
import { account, card, emptyDoc, expense, income, ref, transfer } from "./helpers";
import type { Movement } from "../model";

const sol = (n: number) => Math.round(n * 100);
const CASA = "p-casa";
const toHouse = (amountMinor: number, date: string) =>
  ({ ...transfer({ amountMinor, date, from: ref("account", "bank"), to: ref("account", "comun") }),
     to: { kind: "account", id: "comun", profileId: CASA } } as Movement);
const fromHouse = (amountMinor: number, date: string) =>
  ({ ...transfer({ amountMinor, date, from: ref("account", "comun"), to: ref("account", "bank") }),
     from: { kind: "account", id: CASA, profileId: CASA } } as Movement);

const base = (movements: Movement[]) => emptyDoc({
  accounts: [account("bank", "PEN", 0)],
  creditCards: [card("visa", { openingDebtMinor: sol(2340), openingAsOf: "2026-09-01" })],
  movements
});

describe("personal margin", () => {
  it("shows the room he actually has, not the one the salary suggests", () => {
    const doc = base([
      income({ amountMinor: sol(3100), date: "2026-09-05", accountId: "bank", sourceId: "src-salary" }),
      toHouse(sol(1869), "2026-09-30"),
      transfer({ amountMinor: sol(780), date: "2026-09-05", from: ref("account", "bank"), to: ref("card", "visa") })
    ]);

    expect(personalMargin(doc, "2026-09")).toMatchObject({
      incomeMinor: sol(3100),
      toHouseholdMinor: sol(1869),
      otherCashOutMinor: sol(780),
      marginMinor: sol(451)
    });
  });

  it("does not count money moved between two of your own accounts", () => {
    const doc = emptyDoc({
      accounts: [account("bank", "PEN", 0), account("ahorro", "PEN", 0)],
      movements: [
        income({ amountMinor: sol(3100), date: "2026-09-05", accountId: "bank", sourceId: "src-salary" }),
        transfer({ amountMinor: sol(500), date: "2026-09-06", from: ref("account", "bank"), to: ref("account", "ahorro") })
      ]
    });

    expect(personalMargin(doc, "2026-09")).toMatchObject({ toHouseholdMinor: 0, marginMinor: sol(3100) });
  });

  it("nets a refund from the house, so settling does not read as giving twice", () => {
    const doc = base([
      income({ amountMinor: sol(3100), date: "2026-09-05", accountId: "bank", sourceId: "src-salary" }),
      toHouse(sol(1869), "2026-09-30"),
      fromHouse(sol(500), "2026-09-30")
    ]);

    const margin = personalMargin(doc, "2026-09");
    expect(margin.toHouseholdMinor).toBe(sol(1369));
    // 3100 out 1869, back 500 → 1731 left in the account, and that is the margin.
    expect(margin.marginMinor).toBe(sol(1731));
  });
});

// A house expense you advanced with YOUR card is your outflow but not your consumption.
// It has to stay out of "what did I spend on" while staying fully present in "what do I
// owe": the debt is real, the spending is the house's.
describe("an advance is your debt, not your spending", () => {
  const advance = { ...expense({ id: "adv", amountMinor: sol(300), date: "2026-09-10", paymentMethod: "credit", cardId: "visa", categoryId: "food" }), advanceFor: CASA } as Movement;
  const own = expense({ id: "mio", amountMinor: sol(120), date: "2026-09-11", paymentMethod: "credit", cardId: "visa", categoryId: "food" });

  it("keeps it out of the month's spending, and keeps your own in", () => {
    const doc = base([advance, own]);

    expect(totals(doc, "2026-09").expenseAccrualMinor.PEN).toBe(sol(120));
  });

  it("keeps it out of what you spent on each category", () => {
    const doc = base([advance, own]);

    expect(byCategory(doc, "2026-09").find((slice) => slice.categoryId === "food")?.amountMinor).toBe(sol(120));
  });

  it("still counts it as debt on your card, because it is", () => {
    const doc = base([advance, own]);

    expect(cardDebt(doc, "visa")).toBe(sol(2340) + sol(300) + sol(120));
  });
});
