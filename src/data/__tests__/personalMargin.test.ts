// What is actually left of the month, from your own book. The gap this closes, in the
// product owner's words: the app showed him 1.231 when his real room was «como 400»,
// because the contribution to the house and the washing-machine quota both leave and
// neither of them is consumption.
import { describe, expect, it } from "vitest";
import { personalMargin } from "../selectors";
import { account, card, emptyDoc, income, ref, transfer } from "./helpers";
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
