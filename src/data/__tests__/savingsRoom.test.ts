import { describe, expect, it } from "vitest";
import { savingsRoom } from "../savingsRoom";
import type { PaydayOutlook } from "../outlook";
import type { ProfileDocument } from "../model";

const outlook = (over: Partial<PaydayOutlook> = {}): PaydayOutlook => ({
  currency: "PEN",
  today: "2026-12-12",
  openingMinor: 0,
  salary: { ruleId: "s", label: "Sueldo", amountMinor: 600_000, dueOn: "2026-12-28", overdue: false },
  salaryCycle: { startDate: "2026-12-28", endDate: "2027-01-27", days: 31, events: [], incomeMinor: 600_000, outflowMinor: 350_000, lowestMinor: 0, lowestDate: "2026-12-28", freeMinor: 250_000, freePerDayMinor: 8_064, shortfallMinor: 0 },
  points: [],
  habitualPerDayMinor: 5_000,
  habitualBasisDays: 60,
  ...over
} as PaydayOutlook);

const doc = (goals: object[] = []) => ({ savingsGoals: goals, savingsAllocations: [], accounts: [], movements: [], preferences: { startDayOfMonth: 1 } } as unknown as ProfileDocument);

describe("¿cuánto puedo ahorrar? (Gonzalo, 2026-12-12)", () => {
  it("resta el gasto habitual del ciclo a lo libre después de lo que tiene fecha", () => {
    const room = savingsRoom(doc(), outlook())!;
    expect(room.habitualCycleMinor).toBe(155_000);
    expect(room.roomMinor).toBe(95_000);
    expect(room.roomShare).toBeCloseTo(95_000 / 600_000, 6);
  });

  it("nunca dice que puedes ahorrar en negativo", () => {
    expect(savingsRoom(doc(), outlook({ habitualPerDayMinor: 20_000 }))!.roomMinor).toBe(0);
  });

  it("sin sueldo declarado no inventa nada", () => {
    expect(savingsRoom(doc(), outlook({ salary: undefined }))).toBeNull();
  });

  it("dice en cuántos meses llega cada meta y cuánto pide si tiene fecha", () => {
    const goal = { id: "g1", name: "Viaje", currency: "PEN", targetAmountMinor: 300_000, targetMode: "fixed", funding: "earmark", targetDate: "2027-06-15", colorRole: "leisure", iconKey: "goal", updatedAt: 1 };
    const [plan] = savingsRoom(doc([goal]), outlook())!.goals;
    expect(plan.monthsAtRoom).toBe(4);
    expect(plan.requiredMonthlyMinor).toBe(50_000);
  });
});
