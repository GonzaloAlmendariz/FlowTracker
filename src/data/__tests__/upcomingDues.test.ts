// What the house has coming up, and what already passed with nothing recorded against
// it. Built on `RecurringRule`, the expectation layer, which posts nothing on its own —
// so nothing here invents a calendar or a movement.
import { describe, expect, it } from "vitest";
import { upcomingHouseholdDues } from "../selectors";
import { account, emptyDoc, expense } from "./helpers";
import type { Movement, RecurringRule } from "../model";

const sol = (n: number) => Math.round(n * 100);
const rule = (label: string, dueDay: number, amount: number): RecurringRule => ({
  id: `r-${label}`, label, type: "expense", amountMinor: sol(amount), cadence: "monthly",
  dueDay, startDate: "2026-01-01", categoryId: "housing", updatedAt: 0
});
// Their real dates: Alquiler 4, Agua 20, Internet 20.
const doc = (movements: Movement[] = []) => emptyDoc({
  accounts: [account("a1", "PEN", sol(5000))],
  recurringRules: [rule("Alquiler", 4, 1550), rule("Agua", 20, 70), rule("Internet", 20, 89)],
  movements
});

describe("upcoming household dues", () => {
  it("puts what already passed first, then what is about to fall due", () => {
    const dues = upcomingHouseholdDues(doc(), "2026-09-17", 7);

    expect(dues.map((due) => [due.label, due.overdue])).toEqual([
      ["Alquiler", true], ["Agua", false], ["Internet", false]
    ]);
    expect(dues[1]).toMatchObject({ dueOn: "2026-09-20", amountMinor: sol(70), daysAway: 3 });
  });

  it("keeps quiet about a date that is still beyond the window", () => {
    // On the 10th, water and internet are ten days out: too far to be an alert yet.
    expect(upcomingHouseholdDues(doc(), "2026-09-10", 3).map((due) => due.label)).toEqual(["Alquiler"]);
  });

  it("never nags twice for the same rule: one entry each, the current cycle only", () => {
    const dues = upcomingHouseholdDues(doc(), "2026-09-25", 7);

    // Rent was three weeks ago: past the overdue window, so it stops being mentioned.
    expect(dues.map((due) => due.label)).toEqual(["Agua", "Internet"]);
    expect(new Set(dues.map((due) => due.ruleId)).size).toBe(2);
  });

  it("goes quiet once the payment is there, even a day early", () => {
    const paid = doc([expense({ amountMinor: sol(70), date: "2026-09-19", accountId: "a1" })]);

    expect(upcomingHouseholdDues(paid, "2026-09-17", 7).map((due) => due.label)).toEqual(["Alquiler", "Internet"]);
  });

  it("does not take one payment as proof of another of a different amount", () => {
    const paid = doc([expense({ amountMinor: sol(999), date: "2026-09-19", accountId: "a1" })]);

    expect(upcomingHouseholdDues(paid, "2026-09-17", 7).map((due) => due.label)).toEqual(["Alquiler", "Agua", "Internet"]);
  });

  it("stops mentioning a rule that already ended", () => {
    const ended = emptyDoc({
      accounts: [account("a1", "PEN", 0)],
      recurringRules: [{ ...rule("Internet viejo", 20, 89), endDate: "2026-06-30" }]
    });

    expect(upcomingHouseholdDues(ended, "2026-09-17", 7)).toEqual([]);
  });
});
