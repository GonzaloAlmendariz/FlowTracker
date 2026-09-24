import { describe, expect, it } from "vitest";
import { MemoryAdapter } from "../repository";
import { materializeDueRecurringExpenses, recurringOccurrenceDates } from "../recurrence";
import { accountBalance, availableReal, knownCashForecast } from "../selectors";
import { FlowStore } from "../../state/store";

describe("recurring expense schedule", () => {
  it("keeps the original monthly anchor after a short month", () => {
    expect(recurringOccurrenceDates({ cadence: "monthly", startDate: "2026-01-31" }, "2026-04-30"))
      .toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });

  it("supports weekly and yearly cadences", () => {
    expect(recurringOccurrenceDates({ cadence: "weekly", startDate: "2026-07-01" }, "2026-07-22"))
      .toEqual(["2026-07-01", "2026-07-08", "2026-07-15", "2026-07-22"]);
    expect(recurringOccurrenceDates({ cadence: "yearly", startDate: "2024-02-29" }, "2027-03-01"))
      .toEqual(["2024-02-29", "2025-02-28", "2026-02-28", "2027-02-28"]);
  });

  it("uses the configured monthly due day without posting before the rule starts", () => {
    expect(recurringOccurrenceDates({ cadence: "monthly", startDate: "2026-07-20", dueDay: 5 }, "2026-10-31"))
      .toEqual(["2026-08-05", "2026-09-05", "2026-10-05"]);
  });
});

describe("recurring expense compatibility engine", () => {
  it("does not publish recurrence through ordinary movement creation", () => {
    const store = new FlowStore(new MemoryAdapter());
    expect(store.addMovement({
      kind: "expense",
      amountMinor: 99_00,
      date: "2026-05-31",
      note: "Internet hogar",
      paymentMethod: "debit",
      accountId: "acc-bank",
      paymentMedium: "transfer",
      categoryId: "food",
      behavior: "fixed"
    })).toBe(true);

    const document = store.getSnapshot().document;
    expect(document.recurringRules).toHaveLength(0);
    expect(document.movements[0]).toMatchObject({ date: "2026-05-31" });
    expect("recurringRuleId" in document.movements[0]).toBe(false);
  });

  it("keeps pure materialization deterministic for historical compatibility", () => {
    const store = new FlowStore(new MemoryAdapter());
    store.upsertRecurringRule({
      label: "Internet hogar",
      type: "expense",
      amountMinor: 99_00,
      cadence: "monthly",
      dueDay: 31,
      paymentMethod: "debit",
      accountId: "acc-bank",
      categoryId: "food",
      behavior: "fixed",
      autoPost: true,
      startDate: "2026-05-31"
    });

    const first = materializeDueRecurringExpenses(store.getSnapshot().document, "2026-07-31", 100);
    expect(first.created).toBe(3);
    expect(first.document.movements.map((movement) => movement.date).sort()).toEqual(["2026-05-31", "2026-06-30", "2026-07-31"]);

    const juneId = first.document.movements.find((movement) => movement.date === "2026-06-30")!.id;
    const withSkippedJune = {
      ...first.document,
      movements: first.document.movements.map((movement) => movement.id === juneId ? { ...movement, deletedAt: 101, updatedAt: 101 } : movement)
    };
    const second = materializeDueRecurringExpenses(withSkippedJune, "2026-08-31", 200);
    expect(second.created).toBe(1);
    expect(second.document.movements.filter((movement) => movement.date === "2026-06-30")).toHaveLength(1);
    expect(second.document.movements.filter((movement) => movement.date === "2026-08-31")).toHaveLength(1);

    expect(materializeDueRecurringExpenses(second.document, "2026-08-31", 300).created).toBe(0);
  });

  it("keeps recurrence utilities isolated from the published available balance", () => {
    const store = new FlowStore(new MemoryAdapter());
    store.upsertRecurringRule({
      label: "Servicio semanal",
      type: "expense",
      amountMinor: 10_00,
      cadence: "weekly",
      paymentMethod: "debit",
      accountId: "acc-bank",
      categoryId: "food",
      behavior: "fixed",
      startDate: "2026-07-01"
    });
    const document = store.getSnapshot().document;

    // The 1 July date passed with nothing recorded: it is still owed, so it enters
    // today (flagged overdue) instead of vanishing from the projection.
    expect(knownCashForecast(document, "2026-07-05", 10).events.map((item) => [item.date, item.overdue ?? false]))
      .toEqual([["2026-07-05", true], ["2026-07-08", false], ["2026-07-15", false]]);
    expect(availableReal(document, "acc-bank", "2026-07-05"))
      .toBe(accountBalance(document, "acc-bank"));
  });
});
