import type { ProfileDocument } from "../model";
import { describe, expect, it } from "vitest";
import { cashTrajectory, cardDebtTrend, categoryConcentration, expenseCoverageTrend, expensesByHour, goalFundingPace, incomeSourceConcentration, incomeTimingProfile, knownCashForecast, monthComparison, monthlyCardFlow, monthlyCashLowPoints, monthlyCommitmentBurden, monthlyExpenseActivity, monthlyExpenseStructure, monthlyGoalFunding, monthlyIncomeFixedVariable, repeatedExpenses, weeklyCategorySpend, monthlyIncomeStructure, monthlyMarginTrend, monthlySpendingDeviation, netWorthCompositionTrend, netWorthTrend, spendingDayConcentration, spendingPace, spendingPressureMatrix, totals, weeklyCashFlowProfile } from "../selectors";
import { financialMonthKeyOf, financialMonthRange } from "../dates";
import { account, allocation, card, emptyDoc, expense, goal, income, ref, registrado, transfer } from "./helpers";

describe("time-series & pace selectors", () => {
  const doc = emptyDoc({
    accounts: [account("a1", "PEN", 0)],
    creditCards: [card("c1")],
    movements: [
      income({ amountMinor: 100_000, date: "2026-06-01", accountId: "a1", sourceId: "s1" }),
      expense({ amountMinor: 20_000, date: "2026-07-05", paymentMethod: "debit", accountId: "a1", time: "13:30" }),
      expense({ amountMinor: 30_000, date: "2026-07-06", paymentMethod: "credit", cardId: "c1", time: "20:15" })
    ]
  });

  it("netWorthTrend returns one point per month, ending at the current month", () => {
    const tr = netWorthTrend(doc, 6, "PEN", "2026-07-18");
    expect(tr).toHaveLength(6);
    expect(tr[tr.length - 1].month).toBe("2026-07");
  });

  it("reconciles holdings, card debt, and net worth without double-counting backed savings", () => {
    const compositionDoc = emptyDoc({
      accounts: [account("cash", "PEN", 500_000)],
      creditCards: [card("card", { openingDebtMinor: 50_000 })],
      savingsGoals: [goal("trip", { funding: "backed", backingAccountId: "cash" })],
      movements: [
        transfer({ amountMinor: 100_000, date: "2026-07-05", from: ref("account", "cash"), to: ref("savings", "trip") })
      ]
    });

    expect(netWorthCompositionTrend(compositionDoc, "2026-07", 1, "PEN", "2026-07-19")[0]).toEqual({
      month: "2026-07",
      holdingsMinor: 500_000,
      debtMinor: 50_000,
      netWorthMinor: 450_000,
      // El mes tiene instrumentos desde antes: sigue observado y sus cifras no cambian.
      observed: true
    });
  });

  it("does not backfill opening card debt into months before the card existed", () => {
    const laterCard = card("later-card", { openingDebtMinor: 50_000, openingAsOf: "2026-07-10" });
    const composition = netWorthCompositionTrend(emptyDoc({ creditCards: [laterCard] }), "2026-07", 2, "PEN", "2026-07-19");

    expect(composition[0]).toMatchObject({ month: "2026-06", debtMinor: 0, netWorthMinor: 0 });
    expect(composition[1]).toMatchObject({ month: "2026-07", debtMinor: 50_000, netWorthMinor: -50_000 });
  });

  it("measures current coverage against completed recent months and spendable accounts only", () => {
    const coverageDoc = emptyDoc({
      accounts: [
        account("cash", "PEN", 90_000),
        { ...account("cts", "PEN", 500_000), liquidity: "cts" }
      ],
      movements: [
        ...registrado("cash", "2026-04", "2026-05", "2026-06"),
        expense({ amountMinor: 10_000, date: "2026-04-05", accountId: "cash" }),
        expense({ amountMinor: 20_000, date: "2026-05-05", accountId: "cash" }),
        expense({ amountMinor: 30_000, date: "2026-06-05", accountId: "cash" })
      ]
    });

    expect(expenseCoverageTrend(coverageDoc, "2026-07", 1, "PEN", "2026-07-19")[0]).toMatchObject({
      month: "2026-07",
      liquidMinor: 30_000,
      averageExpenseMinor: 20_000,
      coverageMonths: 1.5,
      baselineMonths: 3
    });
  });

  it("projects known cash events — dated rules and card dues — and excludes future credit purchases", () => {
    const forecastDoc = emptyDoc({
      accounts: [account("cash", "PEN", 500_000)],
      /* Apertura del 1 jul.: la cobra el cierre del 15 jul. y se paga el 25.
         Con la del 1 ene. por defecto, impaga desde enero, es deuda vencida
         (hueco 3, 2026-10-03), no el pago del 25 que esto mide. */
      creditCards: [card("card", { openingDebtMinor: 50_000, dueDay: 25, openingAsOf: "2026-07-01" })],
      recurringRules: [
        { id: "salary", label: "Sueldo", type: "income", amountMinor: 100_000, cadence: "monthly", dueDay: 28, accountId: "cash", sourceId: "salary", startDate: "2026-07-19", updatedAt: 1 },
        { id: "rent", label: "Alquiler", type: "expense", amountMinor: 30_000, cadence: "monthly", dueDay: 22, paymentMethod: "debit", accountId: "cash", categoryId: "housing", behavior: "fixed", startDate: "2026-07-19", updatedAt: 1 },
        { id: "streaming", label: "Streaming", type: "expense", amountMinor: 10_000, cadence: "monthly", dueDay: 23, paymentMethod: "credit", cardId: "card", categoryId: "leisure", behavior: "fixed", startDate: "2026-07-19", updatedAt: 1 }
      ]
    });

    const forecast = knownCashForecast(forecastDoc, "2026-07-19", 12);
    // Rent and salary are declared and dated, so they belong. "Streaming" is charged to
    // the card: its cash leaves through the statement above, and counting it here too
    // would spend the same sol twice.
    expect(forecast.events.map((event) => [event.date, event.label, event.kind, event.amountMinor])).toEqual([
      ["2026-07-22", "Alquiler", "expense", 30_000],
      ["2026-07-25", "Pago card", "cardDue", 50_000],
      ["2026-07-28", "Sueldo", "income", 100_000]
    ]);
    expect(forecast.points.find((point) => point.date === "2026-07-22")?.balanceMinor).toBe(470_000);
    expect(forecast.points.find((point) => point.date === "2026-07-25")?.balanceMinor).toBe(420_000);
    expect(forecast.points.at(-1)?.balanceMinor).toBe(520_000);
  });

  it("expensesByHour buckets accrual spend (debit + credit) by hour of day", () => {
    const buckets = expensesByHour(doc, "2026-07");
    expect(buckets).toHaveLength(24);
    expect(buckets[13]).toBe(20_000);
    expect(buckets[20]).toBe(30_000);
    expect(buckets[9]).toBe(0);
  });

  it("expensesByHour does not mix currencies", () => {
    const multiCurrency = emptyDoc({
      accounts: [account("pen", "PEN", 0), account("usd", "USD", 0)],
      movements: [
        expense({ id: "pen-expense", amountMinor: 20_000, date: "2026-07-05", paymentMethod: "debit", accountId: "pen", time: "13:30" }),
        expense({ id: "usd-expense", amountMinor: 30_000, date: "2026-07-05", paymentMethod: "debit", accountId: "usd", time: "13:45" })
      ]
    });
    expect(expensesByHour(multiCurrency, "2026-07", "PEN")[13]).toBe(20_000);
    expect(expensesByHour(multiCurrency, "2026-07", "USD")[13]).toBe(30_000);
  });

  it("spendingPace projects linearly to month close", () => {
    const pace = spendingPace(doc, "2026-07", "PEN", "2026-07-10");
    expect(pace.spentMinor).toBe(50_000); // 20k debit + 30k credit (accrual)
    expect(pace.daysElapsed).toBe(10);
    expect(pace.daysInMonth).toBe(31);
    expect(pace.projectedMinor).toBe(155_000); // 50000 / 10 * 31
  });

  it("tracks liquid balance beside cumulative accrual expense without confusing card timing", () => {
    const restricted = { ...account("cts", "PEN", 90_000), liquidity: "cts" as const };
    const trajectoryDoc = emptyDoc({
      accounts: [account("cash", "PEN", 500_000), restricted],
      creditCards: [card("card")],
      movements: [
        income({ amountMinor: 100_000, date: "2026-07-01", accountId: "cash", sourceId: "salary" }),
        expense({ amountMinor: 20_000, date: "2026-07-02", paymentMethod: "debit", accountId: "cash" }),
        expense({ amountMinor: 30_000, date: "2026-07-03", paymentMethod: "credit", cardId: "card" }),
        transfer({ amountMinor: 25_000, date: "2026-07-04", from: ref("account", "cash"), to: ref("card", "card") })
      ]
    });

    const trajectory = cashTrajectory(trajectoryDoc, "2026-07", "PEN", "2026-07-04");

    expect(trajectory.openingBalanceMinor).toBe(500_000);
    expect(trajectory.points.map((point) => ({
      date: point.date,
      balance: point.liquidBalanceMinor,
      spent: point.cumulativeExpenseMinor,
      cashChange: point.dailyCashChangeMinor
    }))).toEqual([
      { date: "2026-07-01", balance: 600_000, spent: 0, cashChange: 100_000 },
      { date: "2026-07-02", balance: 580_000, spent: 20_000, cashChange: -20_000 },
      { date: "2026-07-03", balance: 580_000, spent: 50_000, cashChange: 0 },
      { date: "2026-07-04", balance: 555_000, spent: 50_000, cashChange: -25_000 }
    ]);
  });

  it("does not backfill an account opening balance into days before the account existed", () => {
    const laterAccount = { ...account("later", "PEN", 120_000), openingAsOf: "2026-07-03" };
    const trajectory = cashTrajectory(emptyDoc({ accounts: [laterAccount] }), "2026-07", "PEN", "2026-07-04");

    expect(trajectory.openingBalanceMinor).toBe(0);
    expect(trajectory.points.map((point) => point.liquidBalanceMinor)).toEqual([0, 0, 120_000, 120_000]);
  });

  it("spendingPace uses elapsed days in a custom financial month", () => {
    const custom = emptyDoc({
      ...doc,
      preferences: { ...doc.preferences, startDayOfMonth: 25 }
    });
    const pace = spendingPace(custom, "2026-07", "PEN", "2026-07-10");

    expect(pace.daysElapsed).toBe(16); // 25 jun through 10 jul
    expect(pace.daysInMonth).toBe(30); // 25 jun through 24 jul
  });

  it("monthComparison compares this month vs last vs average", () => {
    const cmp = monthComparison(doc, "2026-07", "PEN");
    expect(cmp.thisMonthMinor).toBe(50_000);
    expect(cmp.lastMonthMinor).toBe(0);
  });

  it("keeps six anchored months when comparing fixed and flexible structure", () => {
    const structure = monthlyExpenseStructure(doc, "2026-07", 6);

    expect(structure.map((point) => point.month)).toEqual([
      "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07"
    ]);
    expect(structure.at(-1)).toMatchObject({ fixedMinor: 0, flexibleMinor: 50_000, totalMinor: 50_000 });
  });

  it("separates only explicitly marked extraordinary income", () => {
    const incomeDoc = emptyDoc({
      accounts: [account("cash", "PEN", 0)],
      movements: [
        income({ id: "salary", amountMinor: 100_000, date: "2026-06-01", accountId: "cash", sourceId: "salary" }),
        { ...income({ id: "bonus", amountMinor: 30_000, date: "2026-06-15", accountId: "cash", sourceId: "bonus" }), extraordinary: true },
        income({ id: "freelance", amountMinor: 20_000, date: "2026-06-20", accountId: "cash", sourceId: "freelance" })
      ]
    });

    expect(monthlyIncomeStructure(incomeDoc, "2026-06", 1)[0]).toEqual({
      month: "2026-06",
      habitualMinor: 120_000,
      extraordinaryMinor: 30_000,
      totalMinor: 150_000
    });
  });

  it("compares spending only across completed months with recorded expenses", () => {
    const deviationDoc = emptyDoc({
      accounts: [account("cash", "PEN", 500_000)],
      movements: [
        ...registrado("cash", "2026-04", "2026-06"),
        expense({ amountMinor: 10_000, date: "2026-04-05", accountId: "cash" }),
        expense({ amountMinor: 30_000, date: "2026-06-05", accountId: "cash" }),
        expense({ amountMinor: 99_000, date: "2026-07-05", accountId: "cash" })
      ]
    });

    expect(monthlySpendingDeviation(deviationDoc, "2026-07", 4, "PEN", "2026-07-19")).toEqual([
      { month: "2026-04", expenseMinor: 10_000, averageMinor: 20_000, deviationMinor: -10_000 },
      { month: "2026-05", expenseMinor: null, averageMinor: 20_000, deviationMinor: null },
      { month: "2026-06", expenseMinor: 30_000, averageMinor: 20_000, deviationMinor: 10_000 },
      { month: "2026-07", expenseMinor: null, averageMinor: 20_000, deviationMinor: null }
    ]);
  });

  it("ranks category concentration, nets refunds, and groups the long tail", () => {
    const concentrationDoc = emptyDoc({
      accounts: [account("cash", "PEN", 500_000)],
      movements: [
        expense({ id: "housing", categoryId: "housing", amountMinor: 50_000, date: "2026-06-01", accountId: "cash" }),
        expense({ id: "food", categoryId: "food", amountMinor: 30_000, date: "2026-06-02", accountId: "cash" }),
        expense({ id: "food-refund", categoryId: "food", amountMinor: 5_000, date: "2026-06-03", accountId: "cash", refundOf: "food" }),
        expense({ id: "transport", categoryId: "transport", amountMinor: 15_000, date: "2026-06-04", accountId: "cash" })
      ]
    });

    const concentration = categoryConcentration(concentrationDoc, "2026-06", 1, "PEN", 2);
    expect(concentration.map((row) => [row.categoryId, row.amountMinor])).toEqual([["housing", 50_000], ["__other__", 40_000]]);
    expect(concentration[0].sharePercent).toBeCloseTo(55.56, 1);
    expect(concentration.at(-1)?.cumulativePercent).toBe(100);
  });

  it("shows fixed-income burden only for completed months with income", () => {
    const burdenDoc = emptyDoc({
      accounts: [account("cash", "PEN", 500_000)],
      movements: [
        ...registrado("cash", "2026-05", "2026-06"),
        income({ amountMinor: 100_000, date: "2026-05-01", accountId: "cash", sourceId: "salary" }),
        expense({ amountMinor: 25_000, date: "2026-05-02", accountId: "cash", behavior: "fixed" }),
        expense({ amountMinor: 10_000, date: "2026-06-02", accountId: "cash", behavior: "fixed" }),
        income({ amountMinor: 200_000, date: "2026-07-01", accountId: "cash", sourceId: "salary" })
      ]
    });

    expect(monthlyCommitmentBurden(burdenDoc, "2026-07", 3, "PEN", "2026-07-19")).toEqual([
      { month: "2026-05", fixedMinor: 25_000, incomeMinor: 100_000, burdenPercent: 25 },
      { month: "2026-06", fixedMinor: 10_000, incomeMinor: 0, burdenPercent: null },
      { month: "2026-07", fixedMinor: null, incomeMinor: null, burdenPercent: null }
    ]);
  });

  it("reports completed monthly margin without calling it savings", () => {
    const marginDoc = emptyDoc({ accounts: [account("cash", "PEN", 0)], movements: [
        ...registrado("cash", "2026-05"),
      income({ amountMinor: 100_000, date: "2026-05-01", accountId: "cash", sourceId: "salary" }),
      expense({ amountMinor: 35_000, date: "2026-05-02", accountId: "cash" }),
      income({ amountMinor: 80_000, date: "2026-07-01", accountId: "cash", sourceId: "salary" })
    ] });
    expect(monthlyMarginTrend(marginDoc, "2026-07", 3, "PEN", "2026-07-19")).toEqual([
      { month: "2026-05", incomeMinor: 100_000, expenseMinor: 35_000, marginMinor: 65_000, marginPercent: 65 },
      { month: "2026-06", incomeMinor: null, expenseMinor: null, marginMinor: null, marginPercent: null },
      { month: "2026-07", incomeMinor: null, expenseMinor: null, marginMinor: null, marginPercent: null }
    ]);
  });

  it("ranks recorded income sources without assigning stability labels", () => {
    const sourceDoc = emptyDoc({ accounts: [account("cash", "PEN", 0)], movements: [
      income({ amountMinor: 70_000, date: "2026-06-01", accountId: "cash", sourceId: "salary" }),
      income({ amountMinor: 20_000, date: "2026-06-02", accountId: "cash", sourceId: "rent" }),
      income({ amountMinor: 10_000, date: "2026-06-03", accountId: "cash", sourceId: "bonus" })
    ] });
    const rows = incomeSourceConcentration(sourceDoc, "2026-06", 1, "PEN", 2);
    expect(rows.map((row) => [row.sourceId, row.amountMinor, row.cumulativePercent])).toEqual([
      ["salary", 70_000, 70], ["__other__", 30_000, 100]
    ]);
  });

  it("profiles income timing by day of a custom financial cycle", () => {
    const timingDoc = emptyDoc({
      preferences: { motion: true, compact: false, startDayOfMonth: 25, updatedAt: 1 },
      accounts: [account("cash", "PEN", 0)],
      movements: [
        ...registrado("cash", "2026-05", "2026-06"),
        income({ amountMinor: 75_000, date: "2026-05-25", accountId: "cash", sourceId: "salary" }),
        income({ amountMinor: 25_000, date: "2026-06-03", accountId: "cash", sourceId: "rent" })
      ]
    });
    const timing = incomeTimingProfile(timingDoc, "2026-06", 1, "PEN", "2026-07-19");
    expect(timing[0]).toEqual({ cycleDay: 1, incomeMinor: 75_000, cumulativePercent: 75 });
    expect(timing[9]).toEqual({ cycleDay: 10, incomeMinor: 25_000, cumulativePercent: 100 });
    expect(timing.at(-1)?.cumulativePercent).toBe(100);
  });

  it("maps spending pressure to cycle week and actual weekday", () => {
    const pressureDoc = emptyDoc({
      preferences: { motion: true, compact: false, startDayOfMonth: 25, updatedAt: 1 },
      accounts: [account("cash", "PEN", 0)],
      movements: [
        ...registrado("cash", "2026-05", "2026-06"),
        expense({ id: "monday", amountMinor: 20_000, date: "2026-05-25", accountId: "cash" }),
        expense({ id: "next-week", amountMinor: 30_000, date: "2026-06-01", accountId: "cash" })
      ]
    });
    const matrix = spendingPressureMatrix(pressureDoc, "2026-06", 1, "PEN", "2026-07-19");
    expect(matrix).toHaveLength(35);
    expect(matrix.find((cell) => cell.weekIndex === 0 && cell.weekdayIndex === 0)).toMatchObject({ amountMinor: 20_000, movementCount: 1, observedMonths: 1 });
    expect(matrix.find((cell) => cell.weekIndex === 1 && cell.weekdayIndex === 0)).toMatchObject({ amountMinor: 30_000, movementCount: 1 });
  });

  it("averages weekly cash flow across completed observed cycles", () => {
    const weeklyDoc = emptyDoc({ accounts: [account("cash", "PEN", 0)], movements: [
        ...registrado("cash", "2026-05", "2026-06"),
      income({ amountMinor: 100_000, date: "2026-05-01", accountId: "cash", sourceId: "salary" }),
      expense({ amountMinor: 20_000, date: "2026-05-02", accountId: "cash" }),
      income({ amountMinor: 80_000, date: "2026-06-01", accountId: "cash", sourceId: "salary" }),
      expense({ amountMinor: 40_000, date: "2026-06-09", accountId: "cash" })
    ] });
    const weeks = weeklyCashFlowProfile(weeklyDoc, "2026-06", 2, "PEN", "2026-07-19");
    expect(weeks[0]).toEqual({ weekIndex: 0, averageIncomeMinor: 90_000, averageExpenseMinor: 10_000, averageMarginMinor: 80_000, observedMonths: 2 });
    expect(weeks[1]).toEqual({ weekIndex: 1, averageIncomeMinor: 0, averageExpenseMinor: 20_000, averageMarginMinor: -20_000, observedMonths: 2 });
  });

  it("ranks high-spend dates, nets refunds, and groups remaining days", () => {
    const dayDoc = emptyDoc({ accounts: [account("cash", "PEN", 0)], movements: [
      expense({ id: "a", amountMinor: 50_000, date: "2026-06-01", accountId: "cash" }),
      expense({ id: "a-refund", amountMinor: 5_000, date: "2026-06-01", accountId: "cash", refundOf: "a" }),
      expense({ id: "b", amountMinor: 30_000, date: "2026-06-02", accountId: "cash" }),
      expense({ id: "c", amountMinor: 25_000, date: "2026-06-03", accountId: "cash" })
    ] });
    const days = spendingDayConcentration(dayDoc, "2026-06", 1, "PEN", 2, "2026-07-19");
    expect(days.map((row) => [row.date, row.amountMinor])).toEqual([["2026-06-01", 45_000], ["__other__", 55_000]]);
    expect(days.at(-1)?.cumulativePercent).toBe(100);
  });

  it("keeps card charges, payments, and resulting debt distinct by month", () => {
    const creditDoc = emptyDoc({
      accounts: [account("cash", "PEN", 500_000)],
      creditCards: [card("visa", { openingDebtMinor: 50_000 })],
      movements: [
        expense({ amountMinor: 20_000, date: "2026-05-10", paymentMethod: "credit", cardId: "visa" }),
        transfer({ amountMinor: 10_000, date: "2026-06-03", from: ref("account", "cash"), to: ref("card", "visa") }),
        expense({ amountMinor: 30_000, date: "2026-07-04", paymentMethod: "credit", cardId: "visa" })
      ]
    });

    expect(monthlyCardFlow(creditDoc, "2026-07", 3, "PEN", "2026-07-19")).toEqual([
      { month: "2026-05", chargesMinor: 20_000, paymentsMinor: 0, debtMinor: 70_000, loanDebtMinor: 0, juntaDebtMinor: 0, totalDebtMinor: 70_000 },
      { month: "2026-06", chargesMinor: 0, paymentsMinor: 10_000, debtMinor: 60_000, loanDebtMinor: 0, juntaDebtMinor: 0, totalDebtMinor: 60_000 },
      { month: "2026-07", chargesMinor: 30_000, paymentsMinor: 0, debtMinor: 90_000, loanDebtMinor: 0, juntaDebtMinor: 0, totalDebtMinor: 90_000 }
    ]);
  });

  it("shows goal contributions, releases, and reserves without calling margin savings", () => {
    const savingsDoc = emptyDoc({
      accounts: [account("cash", "PEN", 500_000)],
      savingsGoals: [goal("earmark"), goal("backed", { funding: "backed", backingAccountId: "cash" })],
      savingsAllocations: [allocation("earmark", 30_000, "2026-05-02"), allocation("earmark", -5_000, "2026-06-02")],
      movements: [
        transfer({ amountMinor: 20_000, date: "2026-05-03", from: ref("account", "cash"), to: ref("savings", "backed") }),
        transfer({ amountMinor: 10_000, date: "2026-07-03", from: ref("savings", "backed"), to: ref("account", "cash") })
      ]
    });

    expect(monthlyGoalFunding(savingsDoc, "2026-07", 3, "PEN", "2026-07-19")).toEqual([
      { month: "2026-05", contributedMinor: 50_000, releasedMinor: 0, reservedMinor: 50_000 },
      { month: "2026-06", contributedMinor: 0, releasedMinor: 5_000, reservedMinor: 45_000 },
      { month: "2026-07", contributedMinor: 0, releasedMinor: 10_000, reservedMinor: 35_000 }
    ]);
  });

  it("compares the recorded three-month funding pace with date arithmetic", () => {
    const paceDoc = emptyDoc({
      savingsGoals: [goal("trip", { targetDate: "2026-10-01" })],
      savingsAllocations: [
        allocation("trip", 10_000, "2026-05-02"),
        allocation("trip", 20_000, "2026-06-02"),
        allocation("trip", 30_000, "2026-07-02")
      ]
    });

    expect(goalFundingPace(paceDoc, "2026-07-19", "PEN", 3)[0]).toEqual({
      goalId: "trip",
      recentAverageMinor: 20_000,
      requiredMonthlyMinor: 13_333,
      reservedMinor: 60_000,
      targetMinor: 100_000,
      remainingMinor: 40_000,
      targetDate: "2026-10-01",
      overdue: false,
      sampleMonths: 3
    });
  });

  it("finds intramonth cash lows and drawdown that a closing balance can hide", () => {
    const lowPointDoc = emptyDoc({
      accounts: [account("cash", "PEN", 100_000)],
      movements: [
        income({ amountMinor: 50_000, date: "2026-05-03", accountId: "cash", sourceId: "salary" }),
        expense({ amountMinor: 80_000, date: "2026-05-10", accountId: "cash" })
      ]
    });

    expect(monthlyCashLowPoints(lowPointDoc, "2026-05", 1, "PEN", "2026-07-19")[0]).toEqual({
      month: "2026-05",
      openingMinor: 100_000,
      minimumMinor: 70_000,
      maximumMinor: 150_000,
      closingMinor: 70_000,
      maxDrawdownMinor: 80_000,
      negativeDays: 0,
      daysBelowOpening: 22,
      minimumDate: "2026-05-10",
      // El mes tiene cuenta viva desde antes: sigue observado y sus cifras no cambian.
      observed: true
    });
  });

  /* Un mes anterior a la primera noticia del libro no es un mes sin compras.
     Con seis meses sembrados del libro de prueba de la demo, Análisis › Compras
     dibujaba cinco meses de «0 compras · S/ 0.00» de cuando la app no
     existía para él. Y la distinción tiene dos lados: un hueco POSTERIOR a
     la primera noticia sí es un cero cierto y se dibuja. */
  it("un mes anterior al libro no se cuenta como un mes sin compras", () => {
    const doc = emptyDoc({
      accounts: [{ ...account("cash", "PEN", 500_000), openingAsOf: "2026-05-01" }],
      movements: [expense({ id: "p1", amountMinor: 10_000, date: "2026-05-02", accountId: "cash" })]
    });
    const puntos = monthlyExpenseActivity(doc, "2026-07", 4, "PEN", "2026-07-19");
    expect(puntos.map((punto) => [punto.month, punto.observed])).toEqual([
      ["2026-04", false],
      ["2026-05", true],
      ["2026-06", true],
      ["2026-07", true]
    ]);
    // El hueco de junio es un cero cierto, no una ausencia.
    expect(puntos[2].purchaseCount).toBe(0);
  });

  it("el primer gasto abre el libro aunque la cuenta se haya anclado después", () => {
    const doc = emptyDoc({
      accounts: [{ ...account("cash", "PEN", 0), openingAsOf: "2026-07-01" }],
      movements: [expense({ id: "p1", amountMinor: 10_000, date: "2026-05-02", accountId: "cash" })]
    });
    expect(monthlyExpenseActivity(doc, "2026-07", 4, "PEN", "2026-07-19").map((punto) => punto.observed))
      .toEqual([false, true, true, true]);
  });

  it("separates purchase frequency, ticket size, and refunds by month", () => {
    const activityDoc = emptyDoc({
      accounts: [account("cash", "PEN", 500_000)],
      movements: [
        expense({ id: "p1", amountMinor: 10_000, date: "2026-05-02", accountId: "cash" }),
        expense({ id: "p2", amountMinor: 20_000, date: "2026-05-02", accountId: "cash" }),
        expense({ id: "p3", amountMinor: 30_000, date: "2026-05-10", accountId: "cash" }),
        expense({ id: "p4", amountMinor: 40_000, date: "2026-05-20", accountId: "cash" }),
        expense({ id: "refund", amountMinor: 5_000, date: "2026-05-21", accountId: "cash", refundOf: "p4" }),
        expense({ id: "future", amountMinor: 99_000, date: "2026-07-25", accountId: "cash" })
      ]
    });

    expect(monthlyExpenseActivity(activityDoc, "2026-07", 3, "PEN", "2026-07-19")).toEqual([
      {
        month: "2026-05",
        observed: true,
        purchaseCount: 4,
        activeDays: 3,
        grossPurchaseMinor: 100_000,
        refundMinor: 5_000,
        netExpenseMinor: 95_000,
        averagePurchaseMinor: 25_000,
        medianPurchaseMinor: 25_000,
        percentile90Minor: 40_000,
        largestPurchaseMinor: 40_000
      },
      { month: "2026-06", observed: true, purchaseCount: 0, activeDays: 0, grossPurchaseMinor: 0, refundMinor: 0, netExpenseMinor: 0, averagePurchaseMinor: 0, medianPurchaseMinor: 0, percentile90Minor: 0, largestPurchaseMinor: 0 },
      { month: "2026-07", observed: true, purchaseCount: 0, activeDays: 0, grossPurchaseMinor: 0, refundMinor: 0, netExpenseMinor: 0, averagePurchaseMinor: 0, medianPurchaseMinor: 0, percentile90Minor: 0, largestPurchaseMinor: 0 }
    ]);
  });

  it("assigns movements to non-overlapping financial months", () => {
    const custom = emptyDoc({
      preferences: { ...doc.preferences, startDayOfMonth: 25 },
      accounts: [account("a1", "PEN", 0)],
      movements: [
        expense({ amountMinor: 10_000, date: "2026-06-24", accountId: "a1" }),
        expense({ amountMinor: 20_000, date: "2026-06-25", accountId: "a1" }),
        expense({ amountMinor: 30_000, date: "2026-07-24", accountId: "a1" }),
        expense({ amountMinor: 40_000, date: "2026-07-25", accountId: "a1" })
      ]
    });

    expect(totals(custom, "2026-07").expenseAccrualMinor.PEN).toBe(50_000);
    expect(totals(custom, "2026-08").expenseAccrualMinor.PEN).toBe(40_000);
  });

  it("clamps day 31 to short months without overlapping the next cycle", () => {
    expect(financialMonthRange("2026-03", 31)).toMatchObject({ startDate: "2026-02-28", endDate: "2026-03-30" });
    expect(financialMonthRange("2026-04", 31)).toMatchObject({ startDate: "2026-03-31", endDate: "2026-04-29" });
    expect(financialMonthKeyOf("2026-02-28", 31)).toBe("2026-03");
  });

  it("las tendencias cierran por CICLO, no por mes calendario", () => {
    /* Con el ciclo del 25 al 24, un ingreso del 26 de agosto es del ciclo de
       setiembre: el cierre del ciclo de agosto (24-ago) no lo ve. */
    const cycled = emptyDoc({
      preferences: { startDayOfMonth: 25 } as never,
      accounts: [account("a1", "PEN", 0)],
      movements: [income({ amountMinor: 50_000, date: "2026-08-26", accountId: "a1", sourceId: "s1" })]
    });
    const tr = netWorthTrend(cycled, 3, "PEN", "2026-09-22");
    expect(tr.map((p) => p.month)).toEqual(["2026-07", "2026-08", "2026-09"]);
    expect(tr[1].minor).toBe(0);
    expect(tr[2].minor).toBe(50_000);
  });

  it("cardDebtTrend ends at the current debt", () => {
    const tr = cardDebtTrend(doc, "c1", 6, "2026-07-18");
    expect(tr[tr.length - 1].minor).toBe(30_000);
  });
});

// Estudio, 2026-10-03: fijo es lo que llegó confirmando un ingreso fijo; lo demás, variable, por fuente.
describe("ingresos fijos y variables", () => {
  it("separa el sueldo confirmado de las clases y la venta, y desglosa lo variable", () => {
    const now = 1;
    const doc = {
      profileId: "yo", loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], categoryGroups: [], creditCards: [], categories: [], recurringRules: [],
      incomeSources: [{ id: "sal", name: "Sueldo", updatedAt: now }, { id: "free", name: "Freelance", updatedAt: now }, { id: "venta", name: "Venta", updatedAt: now }],
      accounts: [{ id: "a", name: "A", kind: "bank", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-06-01", updatedAt: now }],
      movements: [
        { kind: "income", id: "s", amountMinor: 310205, date: "2026-06-25", accountId: "a", sourceId: "sal", recurringRuleId: "r", createdAt: now, updatedAt: now },
        { kind: "income", id: "f1", amountMinor: 64000, date: "2026-06-26", accountId: "a", sourceId: "free", createdAt: now, updatedAt: now },
        { kind: "income", id: "f2", amountMinor: 42000, date: "2026-06-27", accountId: "a", sourceId: "free", createdAt: now, updatedAt: now },
        { kind: "income", id: "v", amountMinor: 55000, date: "2026-06-25", accountId: "a", sourceId: "venta", createdAt: now, updatedAt: now }
      ],
      preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now },
      meta: { updatedAt: now, schemaVersion: 3 }
    } as unknown as ProfileDocument;
    expect(monthlyIncomeFixedVariable(doc, "2026-06", 1)[0]).toEqual({
      month: "2026-06", fixedMinor: 310205, variableMinor: 161000,
      variableBySource: [{ sourceId: "free", amountMinor: 106000 }, { sourceId: "venta", amountMinor: 55000 }]
    });
  });
});

// Estudio, 2026-10-03: 9 taxis y los pasajes de S/ 1, juntos por nombre y por semana.
describe("lo chico y repetido", () => {
  const now = 1;
  const ex = (id: string, date: string, amountMinor: number, note: string, categoryId: string, extra = {}) =>
    ({ kind: "expense", id, amountMinor, date, note, paymentMethod: "debit", accountId: "a", categoryId, behavior: "flexible", createdAt: now, updatedAt: now, ...extra });
  const doc = {
    profileId: "yo", loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], creditCards: [], recurringRules: [], incomeSources: [],
    categoryGroups: [{ id: "mov", name: "Moverme", updatedAt: now }],
    categories: [{ id: "taxi", name: "Taxi", groupId: "mov", updatedAt: now }, { id: "tp", name: "Transporte público", groupId: "mov", updatedAt: now }, { id: "food", name: "Comer", updatedAt: now }],
    accounts: [{ id: "a", name: "A", kind: "bank", currency: "PEN", openingBalanceMinor: 100000, openingAsOf: "2026-09-01", updatedAt: now }],
    movements: [
      ex("t1", "2026-09-28", 1000, "Taxi", "taxi"), ex("t2", "2026-09-29", 940, "taxi", "taxi"), ex("t3", "2026-10-02", 1800, "Taxi", "taxi"),
      ex("p1", "2026-10-01", 100, "Pasaje chamba", "tp"), ex("p2", "2026-10-01", 100, "Pasaje chamba", "tp"),
      ex("f", "2026-09-30", 4110, "Makis", "food"),
      ex("fijo", "2026-09-30", 4000, "Taxi", "taxi", { behavior: "fixed" }),
      ex("viejo", "2026-09-20", 500, "Taxi", "taxi")
    ],
    preferences: { motion: true, compact: false, startDayOfMonth: 25, updatedAt: now },
    meta: { updatedAt: now, schemaVersion: 3 }
  } as unknown as ProfileDocument;

  it("junta por nombre sin importar mayúsculas, deja fuera lo fijo y lo de fuera del rango", () => {
    const repeated = repeatedExpenses(doc, "2026-09-25", "2026-10-03", "PEN");
    expect(repeated[0]).toEqual({ label: "Taxi", count: 3, totalMinor: 3740, medianMinor: 1000, categoryId: "taxi" });
    expect(repeated[1]).toMatchObject({ label: "Pasaje chamba", count: 2, totalMinor: 200 });
    expect(repeated.find((r) => r.label === "Makis")?.count).toBe(1);
  });

  it("cuenta por semana del ciclo, desde su inicio", () => {
    const weeks = weeklyCategorySpend(doc, { startDate: "2026-09-25", endDate: "2026-10-24" }, ["taxi", "tp"], "PEN");
    expect(weeks.map((w) => [w.startDate, w.endDate])).toEqual([["2026-09-25", "2026-10-01"], ["2026-10-02", "2026-10-08"], ["2026-10-09", "2026-10-15"], ["2026-10-16", "2026-10-24"]]);
    // Semana 1: dos taxis variables y uno fijo; dos pasajes.
    expect(weeks[0]!.byCategory.taxi).toEqual({ count: 3, totalMinor: 5940 });
    expect(weeks[0]!.byCategory.tp).toEqual({ count: 2, totalMinor: 200 });
    expect(weeks[1]!.byCategory.taxi).toEqual({ count: 1, totalMinor: 1800 });
  });
});
