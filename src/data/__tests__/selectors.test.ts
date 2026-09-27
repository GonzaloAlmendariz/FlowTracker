import { describe, expect, it } from "vitest";
import {
  accountBalance,
  availableCredit,
  availableReal,
  balancesByCurrency,
  budgetPulse,
  budgetPulseByGroup,
  cardDebt,
  cardDebtByCurrency,
  cardDebtInLineCurrency,
  cardLedger,
  combinedTotal,
  currentStatementBalance,
  dueDateForClose,
  lastStatementClose,
  installmentOutlook,
  nextStatementAccruing,
  futureInstallmentBalance,
  netWorthByCurrency,
  overcommittedSavings,
  monthComparison,
  spendingPace,
  statementCloseOf,
  totals,
  utilization
} from "../selectors";
import { T0, account, allocation, card, emptyDoc, expense, goal, income, ref, transfer } from "./helpers";
import type { Movement } from "../model";

describe("unified ledger: no double-count of card spending", () => {
  const doc = emptyDoc({
    accounts: [account("a1")],
    creditCards: [card("c1", { creditLimitMinor: 500_000 })],
    movements: [
      // credit purchase in July (accrual now, cash later)
      expense({ amountMinor: 20_000, date: "2026-07-10", paymentMethod: "credit", cardId: "c1", categoryId: "food" }),
      // paying the card in August is a TRANSFER, not an expense
      transfer({ amountMinor: 20_000, date: "2026-08-05", from: ref("account", "a1"), to: ref("card", "c1") })
    ]
  });

  it("counts the purchase once as accrual in July, not as cash", () => {
    const t = totals(doc, "2026-07");
    expect(t.expenseAccrualMinor.PEN).toBe(20_000);
    expect(t.cashOutMinor.PEN ?? 0).toBe(0);
  });

  it("the August payment is cash-out, not a second expense", () => {
    const t = totals(doc, "2026-08");
    expect(t.expenseAccrualMinor.PEN ?? 0).toBe(0); // transfers never hit P&L
    expect(t.cashOutMinor.PEN).toBe(20_000);
  });

  it("debt rises with the purchase and falls with the payment", () => {
    expect(cardDebt(doc, "c1", "2026-07-31")).toBe(20_000);
    expect(cardDebt(doc, "c1", "2026-08-31")).toBe(0);
  });
});

describe("statement cycle", () => {
  it("a charge on/before the cut lands this statement", () => {
    expect(statementCloseOf("2026-07-10", 15)).toBe("2026-07-15");
  });
  it("a charge after the cut rolls to next month's statement", () => {
    expect(statementCloseOf("2026-07-20", 15)).toBe("2026-08-15");
  });
});

describe("advance lowers utilization immediately", () => {
  it("a pre-due payment cuts debt and utilization at once", () => {
    const doc = emptyDoc({
      accounts: [account("a1", "PEN", 100_000)],
      creditCards: [card("c1", { creditLimitMinor: 100_000 })],
      movements: [expense({ amountMinor: 50_000, date: "2026-07-10", paymentMethod: "credit", cardId: "c1" })]
    });
    expect(utilization(doc, "c1")).toBeCloseTo(0.5);
    const withAdvance = { ...doc, movements: [...doc.movements, transfer({ amountMinor: 30_000, date: "2026-07-12", from: ref("account", "a1"), to: ref("card", "c1") })] };
    expect(cardDebt(withAdvance, "c1")).toBe(20_000);
    expect(utilization(withAdvance, "c1")).toBeCloseTo(0.2);
  });
});

describe("transfers are invisible to P&L", () => {
  it("an account→account transfer changes no income/expense", () => {
    const doc = emptyDoc({
      accounts: [account("a1", "PEN", 100_000), account("a2")],
      movements: [transfer({ amountMinor: 10_000, date: "2026-07-03", from: ref("account", "a1"), to: ref("account", "a2") })]
    });
    const t = totals(doc, "2026-07");
    expect(t.incomeMinor.PEN ?? 0).toBe(0);
    expect(t.expenseAccrualMinor.PEN ?? 0).toBe(0);
    expect(accountBalance(doc, "a1")).toBe(90_000);
    expect(accountBalance(doc, "a2")).toBe(10_000);
  });
});

describe("accrual vs cash differ exactly by unpaid credit", () => {
  it("cash = debit only; accrual = debit + credit", () => {
    const doc = emptyDoc({
      accounts: [account("a1")],
      creditCards: [card("c1")],
      movements: [
        expense({ amountMinor: 5_000, date: "2026-07-04", paymentMethod: "debit", accountId: "a1" }),
        expense({ amountMinor: 8_000, date: "2026-07-06", paymentMethod: "credit", cardId: "c1" })
      ]
    });
    const t = totals(doc, "2026-07");
    expect(t.expenseAccrualMinor.PEN).toBe(13_000);
    expect(t.cashOutMinor.PEN).toBe(5_000);
    expect(t.expenseAccrualMinor.PEN - t.cashOutMinor.PEN).toBe(8_000);
  });
});

describe("refunds net, they are not income", () => {
  it("a refund expense reduces category spend and returns cash", () => {
    const doc = emptyDoc({
      accounts: [account("a1", "PEN", 100_000)],
      movements: [
        expense({ amountMinor: 9_000, date: "2026-07-02", paymentMethod: "debit", accountId: "a1", categoryId: "food" }),
        expense({ id: "ref1", amountMinor: 4_000, date: "2026-07-09", paymentMethod: "debit", accountId: "a1", categoryId: "food", refundOf: "orig" })
      ]
    });
    const t = totals(doc, "2026-07");
    expect(t.incomeMinor.PEN ?? 0).toBe(0); // never income
    expect(t.expenseAccrualMinor.PEN).toBe(5_000); // 9000 − 4000
    expect(accountBalance(doc, "a1")).toBe(100_000 - 9_000 + 4_000);
  });
});

describe("earmark integrity", () => {
  const base = emptyDoc({
    accounts: [account("a1", "PEN", 0)],
    savingsGoals: [goal("g1", { funding: "earmark", backingAccountId: "a1" })],
    movements: [income({ amountMinor: 100_000, date: "2026-07-01", accountId: "a1", sourceId: "s1" })]
  });

  it("a reservation within balance does not overcommit", () => {
    const doc = { ...base, savingsAllocations: [allocation("g1", 60_000)] };
    expect(overcommittedSavings(doc)).toHaveLength(0);
  });

  it("a reservation exceeding real balance is flagged", () => {
    const doc = { ...base, savingsAllocations: [allocation("g1", 60_000), allocation("g1", 50_000)] };
    const flags = overcommittedSavings(doc);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ accountId: "a1", earmarkedMinor: 110_000, realBalanceMinor: 100_000 });
  });

  it("does not flag a negative account when it has no earmarked money", () => {
    const doc = emptyDoc({ accounts: [account("a1", "PEN", -10_000)] });
    expect(overcommittedSavings(doc)).toEqual([]);
  });
});

describe("per-currency: never sum PEN and USD", () => {
  const doc = emptyDoc({
    accounts: [account("pen", "PEN", 100_000), account("usd", "USD", 50_000)]
  });

  it("balances stay separated by currency", () => {
    const b = balancesByCurrency(doc);
    expect(b.PEN).toBe(100_000);
    expect(b.USD).toBe(50_000);
  });

  it("no combined total without a manual rate", () => {
    expect(combinedTotal(balancesByCurrency(doc), doc.preferences)).toBeNull();
  });

  it("combined total only with an explicit manual rate, flagged estimated", () => {
    const prefs = { ...doc.preferences, manualFxRate: { base: "PEN", rates: { USD: 3.7 }, asOf: "2026-07-01" } };
    const combined = combinedTotal(balancesByCurrency(doc), prefs);
    expect(combined).toEqual({ minor: 100_000 + Math.round(50_000 * 3.7), base: "PEN", estimated: true });
  });
});

describe("budget hierarchy uses the same split-aware, single-currency truth", () => {
  it("distributes splits and excludes USD from PEN budgets", () => {
    const doc = emptyDoc({
      accounts: [account("pen", "PEN"), account("usd", "USD")],
      categories: [
        { id: "food", name: "Comida", groupId: "essential", colorRole: "food", iconKey: "food", budgetMinor: 10_000, updatedAt: 1 },
        { id: "services", name: "Servicios", groupId: "essential", colorRole: "services", iconKey: "services", budgetMinor: 10_000, updatedAt: 1 }
      ],
      categoryGroups: [{ id: "essential", name: "Esenciales", colorRole: "housing", budgetMinor: 20_000, updatedAt: 1 }],
      movements: [
        expense({ id: "split", amountMinor: 10_000, accountId: "pen", categoryId: "food", splits: [{ categoryId: "food", amountMinor: 6_000 }, { categoryId: "services", amountMinor: 4_000 }] }),
        expense({ id: "usd", amountMinor: 9_000, accountId: "usd", categoryId: "food" })
      ]
    });
    expect(budgetPulse(doc, "2026-07").map((line) => [line.id, line.usedMinor])).toEqual([["food", 6_000], ["services", 4_000]]);
    expect(budgetPulseByGroup(doc, "2026-07")[0].usedMinor).toBe(10_000);
  });
});

describe("card ledger connects Gastos (charges) + Cuentas (payments)", () => {
  const doc = emptyDoc({
    accounts: [account("a1", "PEN", 100_000)],
    creditCards: [card("c1", { closingDay: 15 })],
    movements: [
      expense({ amountMinor: 20_000, date: "2026-07-10", paymentMethod: "credit", cardId: "c1", categoryId: "food" }),
      expense({ amountMinor: 30_000, date: "2026-07-20", paymentMethod: "credit", cardId: "c1", categoryId: "leisure" }),
      transfer({ amountMinor: 15_000, date: "2026-07-25", from: ref("account", "a1"), to: ref("card", "c1") })
    ]
  });
  const ledger = cardLedger(doc, "c1", "2026-07-31");

  it("lists the card's charges and payments", () => {
    expect(ledger.filter((e) => e.type === "charge")).toHaveLength(2);
    expect(ledger.filter((e) => e.type === "payment")).toHaveLength(1);
  });

  it("tags a charge after the cut to the next statement", () => {
    expect(ledger.find((e) => e.date === "2026-07-10")?.statement).toBe("current");
    expect(ledger.find((e) => e.date === "2026-07-20")?.statement).toBe("next");
  });
});

describe("multi-currency card lanes", () => {
  const doc = emptyDoc({
    accounts: [account("pen", "PEN", 100_000), account("usd", "USD", 100_000)],
    creditCards: [card("multi", {
      currencies: ["PEN", "USD"],
      creditLineCurrency: "USD",
      creditLimitMinor: 55_000,
      openingDebtMinorByCurrency: { PEN: 0, USD: 0 }
    })],
    preferences: { motion: true, compact: false, startDayOfMonth: 1, manualFxRate: { base: "PEN", rates: { USD: 3.75 }, asOf: "2026-07-19" }, updatedAt: 1_700_000_000_000 },
    movements: [
      expense({ id: "charge-pen", amountMinor: 80_000, paymentMethod: "credit", cardId: "multi", cardCurrency: "PEN" }),
      expense({ id: "charge-usd", amountMinor: 30_000, paymentMethod: "credit", cardId: "multi", cardCurrency: "USD" }),
      transfer({ id: "payment-pen", amountMinor: 20_000, from: ref("account", "pen"), to: { kind: "card", id: "multi", currency: "PEN" } }),
      transfer({ id: "payment-usd", amountMinor: 10_000, from: ref("account", "usd"), to: { kind: "card", id: "multi", currency: "USD" } })
    ]
  });

  it("keeps PEN and USD debt independent on one physical card", () => {
    expect(cardDebtByCurrency(doc, "multi")).toEqual({ PEN: 60_000, USD: 20_000 });
    expect(cardDebt(doc, "multi", undefined, "PEN")).toBe(60_000);
    expect(cardDebt(doc, "multi", undefined, "USD")).toBe(20_000);
  });

  it("uses one USD line shared by both debt lanes", () => {
    expect(cardDebtInLineCurrency(doc, "multi")).toBe(36_000);
    expect(availableCredit(doc, "multi")).toBe(19_000);
    expect(utilization(doc, "multi")).toBeCloseTo(36_000 / 55_000);
  });

  it("does not invent shared availability when the required FX rate is missing", () => {
    const withoutFx = { ...doc, preferences: { ...doc.preferences, manualFxRate: undefined } };
    expect(cardDebtInLineCurrency(withoutFx, "multi")).toBeNull();
    expect(availableCredit(withoutFx, "multi")).toBeNull();
    expect(utilization(withoutFx, "multi")).toBeNull();
  });

  it("treats an opening balance in each lane as payable in the current statement", () => {
    const withOpeningDebt = { ...doc, creditCards: [card("multi", { currencies: ["PEN", "USD"], openingDebtMinorByCurrency: { PEN: 12_000, USD: 7_000 } })], movements: [] };
    expect(cardDebtByCurrency(withOpeningDebt, "multi")).toEqual({ PEN: 12_000, USD: 7_000 });
    expect(currentStatementBalance(withOpeningDebt, "multi", "2026-07-31", "PEN")).toBe(12_000);
    expect(currentStatementBalance(withOpeningDebt, "multi", "2026-07-31", "USD")).toBe(7_000);
  });

  it("keeps each ledger entry labeled with its real currency", () => {
    expect(cardLedger(doc, "multi").map((entry) => [entry.id, entry.currency])).toEqual(expect.arrayContaining([
      ["charge-pen", "PEN"], ["charge-usd", "USD"], ["payment-pen", "PEN"], ["payment-usd", "USD"]
    ]));
  });

  it("keeps accrual and cash-out totals separated by currency", () => {
    const month = totals(doc, "2026-07");
    expect(month.expenseAccrualMinor).toMatchObject({ PEN: 80_000, USD: 30_000 });
    expect(month.cashOutMinor).toMatchObject({ PEN: 20_000, USD: 10_000 });
  });
});

describe("net worth (no double count of backed savings)", () => {
  it("accounts + backed held − debt, per currency", () => {
    const doc = emptyDoc({
      accounts: [account("a1", "PEN", 0)],
      creditCards: [card("c1", { openingDebtMinor: 30_000 })],
      savingsGoals: [goal("g1", { funding: "backed", backingAccountId: "a1" })],
      movements: [
        income({ amountMinor: 100_000, date: "2026-07-01", accountId: "a1", sourceId: "s1" }),
        transfer({ amountMinor: 20_000, date: "2026-07-02", from: ref("account", "a1"), to: ref("savings", "g1"), goalId: "g1" })
      ]
    });
    // account = 100000 − 20000 = 80000; backed held = 20000; debt = 30000 → 70000
    expect(accountBalance(doc, "a1")).toBe(80_000);
    expect(netWorthByCurrency(doc).PEN).toBe(70_000);
  });

  it("does not include future backed contributions in a past net-worth cut", () => {
    const doc = emptyDoc({
      accounts: [account("a1", "PEN", 100_000)],
      savingsGoals: [goal("g1", { funding: "backed", backingAccountId: "a1" })],
      movements: [transfer({ amountMinor: 20_000, date: "2026-07-02", from: ref("account", "a1"), to: ref("savings", "g1"), goalId: "g1" })]
    });
    expect(netWorthByCurrency(doc, "2026-06-30").PEN).toBe(100_000);
    expect(netWorthByCurrency(doc, "2026-07-31").PEN).toBe(100_000);
  });
});

describe("available real", () => {
  it("keeps legally restricted liquidity out of spendable money", () => {
    const cts = { ...account("cts", "PEN", 100_000), liquidity: "cts" as const };
    const detracciones = { ...account("det", "PEN", 80_000), liquidity: "detracciones" as const };
    const doc = emptyDoc({ accounts: [cts, detracciones] });
    expect(availableReal(doc, "cts", "2026-07-10")).toBe(0);
    expect(availableReal(doc, "det", "2026-07-10")).toBe(0);
  });
});

// What Análisis says when a household has barely any history. A newly created house is
// ALWAYS in this state, so it is the first thing its members see.
describe("comparisons with barely any history", () => {
  const spent = (monthKey: string, amountMinor: number, day = "05") =>
    expense({ amountMinor, date: `${monthKey}-${day}`, accountId: "a1" });
  const withMonths = (...movements: Movement[]) =>
    emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)], movements });

  it("refuses to compare the first month against itself", () => {
    const doc = withMonths(spent("2026-07", 100_000));

    const pace = spendingPace(doc, "2026-07", "PEN", "2026-07-10");

    // With one month of data the average IS that month, so the projection beats it
    // simply because the month has not finished. That produced "167% over the house's
    // pace" on a week-old ledger: not a missing number, a confident wrong one.
    expect(pace.comparable).toBe(false);
    expect(pace.baselineMonths).toBe(0);
  });

  it("compares once there is an earlier month to compare against", () => {
    const doc = withMonths(spent("2026-06", 100_000), spent("2026-07", 50_000));

    const pace = spendingPace(doc, "2026-07", "PEN", "2026-07-10");

    expect(pace.comparable).toBe(true);
    expect(pace.baselineMonths).toBe(1);
  });

  it("does not count the current month as its own baseline", () => {
    const doc = withMonths(spent("2026-07", 100_000), spent("2026-07", 40_000, "20"));

    expect(spendingPace(doc, "2026-07", "PEN", "2026-07-25").baselineMonths).toBe(0);
  });

  it("stays incomparable when there is no spending at all", () => {
    const doc = withMonths();

    expect(spendingPace(doc, "2026-07", "PEN", "2026-07-10").comparable).toBe(false);
  });

  it("stays incomparable when the earlier month had movements but no spending", () => {
    // History exists, so `baselineMonths` is 1 — and the baseline is still zero, which
    // makes the percentage 0% and reads as "well under your usual pace". The two guards
    // catch different situations and only one of them fires here.
    const doc = withMonths(
      income({ amountMinor: 300_000, date: "2026-06-05", accountId: "a1", sourceId: "s1" }),
      spent("2026-07", 100_000)
    );

    const pace = spendingPace(doc, "2026-07", "PEN", "2026-07-10");

    expect(pace.baselineMonths).toBe(1);
    // D13: el promedio es de meses CERRADOS con gasto. Junio no gastó nada y
    // julio es el mes que corre, así que no hay referencia — antes el propio
    // julio, partido entre dos meses, hacía de «promedio» (50 000).
    expect(pace.averageMinor).toBe(0);
    expect(pace.comparable).toBe(false);
  });

  it("stays incomparable when the baseline currency has no spending", () => {
    const doc = withMonths(
      income({ amountMinor: 300_000, date: "2026-06-05", accountId: "a1", sourceId: "s1" }),
      spent("2026-07", 100_000)
    );

    // Asked about a currency nothing was ever spent in: the average is zero and a
    // percentage against zero means nothing.
    const pace = spendingPace(doc, "2026-07", "USD", "2026-07-10");

    expect(pace.baselineMonths).toBe(1);
    expect(pace.averageMinor).toBe(0);
    expect(pace.comparable).toBe(false);
  });

  it("tells 'no previous month' apart from 'spent nothing last month'", () => {
    const first = withMonths(spent("2026-07", 100_000));
    const afterAQuietMonth = withMonths(spent("2026-05", 80_000), spent("2026-07", 100_000));

    // Both report S/ 0 last month. Only one of them is a fact about their spending.
    expect(monthComparison(first, "2026-07").lastMonthMinor).toBe(0);
    expect(monthComparison(first, "2026-07").hasPreviousMonth).toBe(false);
    expect(monthComparison(afterAQuietMonth, "2026-07").lastMonthMinor).toBe(0);
    expect(monthComparison(afterAQuietMonth, "2026-07").hasPreviousMonth).toBe(true);
  });

  it("does not treat a LATER month as history", () => {
    const doc = withMonths(spent("2026-07", 100_000), spent("2026-08", 60_000));

    expect(monthComparison(doc, "2026-07").hasPreviousMonth).toBe(false);
    expect(monthComparison(doc, "2026-08").hasPreviousMonth).toBe(true);
  });
});

describe("la deuda de apertura se factura en su cierre, no por ser pasada", () => {
  /* El caso de la Visa Oro de Gonzalo, 2026-09-20: cierra el 4, paga el 1.
     Anota su deuda hoy, y esa deuda la cobra el estado de cuenta que cierra
     el 4 de octubre —vence el 1 de noviembre—, no el que ya cerró el 4 de
     setiembre y él ya pagó. La app lo ponía todo en «pago de este mes». */
  const oro = (over = {}) => emptyDoc({
    creditCards: [card("oro", {
      currency: "PEN", closingDay: 4, dueDay: 1,
      openingDebtMinor: 27_374, openingAsOf: "2026-09-20", ...over
    })]
  });

  it("una deuda anotada después del cierre vence en el estado siguiente", () => {
    const doc = oro();
    expect(currentStatementBalance(doc, "oro", "2026-09-20")).toBe(0);
    expect(nextStatementAccruing(doc, "oro", "2026-09-20")).toBe(27_374);
    expect(cardDebt(doc, "oro")).toBe(27_374);
  });

  it("una deuda anotada antes del cierre sí es de este mes", () => {
    // Si la anota el 2, el cierre del 4 ya la cobró: ésa sí vence ahora.
    const doc = oro({ openingAsOf: "2026-09-02" });
    expect(currentStatementBalance(doc, "oro", "2026-09-20")).toBe(27_374);
    expect(nextStatementAccruing(doc, "oro", "2026-09-20")).toBe(0);
  });

  it("las tres partes siguen sumando la deuda, en los dos casos", () => {
    for (const asOf of ["2026-09-02", "2026-09-20"]) {
      const doc = oro({ openingAsOf: asOf });
      const total = currentStatementBalance(doc, "oro", "2026-09-20")
        + nextStatementAccruing(doc, "oro", "2026-09-20")
        + futureInstallmentBalance(doc, "oro", "2026-09-20");
      expect(total).toBe(cardDebt(doc, "oro"));
    }
  });
});

describe("una compra en cuotas ya en curso, sobre la deuda de la tarjeta", () => {
  /* Gonzalo, 2026-09-20: «gasté en una lavadora en tres cuotas sin intereses
     y recién el 1 de noviembre voy a pagar la primera cuota». Hoy eso NO se
     puede declarar desde el formulario de la tarjeta, pero sí se registra
     como un gasto a crédito con su plan, y la aritmética sale correcta. Esta
     prueba fija esa forma, que es la que se le recomienda. */
  const conLavadora = emptyDoc({
    creditCards: [card("oro", { currency: "PEN", closingDay: 4, dueDay: 1, openingDebtMinor: 0, openingAsOf: "2026-09-01" })],
    categories: [{ id: "casa", name: "Casa", colorRole: "housing", iconKey: "housing", updatedAt: T0 }],
    movements: [expense({
      id: "lavadora", amountMinor: 90_000, date: "2026-09-18", categoryId: "casa",
      paymentMethod: "credit", cardId: "oro",
      // El plan arranca en el estado que CIERRA en octubre, que es el que se
      // paga el 1 de noviembre.
      installments: { count: 3, startMonth: "2026-10" }
    })]
  });

  it("no cae nada en el pago de este mes", () => {
    expect(currentStatementBalance(conLavadora, "oro", "2026-09-20")).toBe(0);
  });

  it("la primera cuota vence el 1 de noviembre y las otras dos quedan por facturar", () => {
    expect(nextStatementAccruing(conLavadora, "oro", "2026-09-20")).toBe(30_000);
    expect(futureInstallmentBalance(conLavadora, "oro", "2026-09-20")).toBe(60_000);
    expect(cardDebt(conLavadora, "oro")).toBe(90_000);
  });
});

describe("cuotas que ya venían con la tarjeta", () => {
  /* Gonzalo, 2026-09-20, con su Mastercard Platinum (cierra 4, paga 1):
     «esa deuda en realidad gran parte es de una compra en tres cuotas de una
     lavadora a 3×759.67, por lo que al pedir esa deuda sin decirme el tipo de
     la misma asumió que debo todo eso y debo pagarlo el 1 de noviembre,
     cuando en realidad no es así». */
  const platinum = emptyDoc({
    creditCards: [card("platinum", {
      currency: "PEN", closingDay: 4, dueDay: 1,
      openingDebtMinor: 13_079, openingAsOf: "2026-09-20",
      openingInstallments: [{
        id: "lavadora", label: "Lavadora", currency: "PEN",
        amountMinor: 75_967, count: 3,
        // La primera se paga el 1 de noviembre: la cobra el cierre de octubre.
        startMonth: "2026-10"
      }]
    })]
  });
  const hoy = "2026-09-20";

  it("la deuda total sigue siendo la que el banco dice", () => {
    // 130.79 sueltos + 3 × 759.67 = 2 409.80, que es lo que él tenía cargado.
    expect(cardDebt(platinum, "platinum")).toBe(240_980);
  });

  it("sólo UNA cuota vence el 1 de noviembre, no las tres", () => {
    expect(currentStatementBalance(platinum, "platinum", hoy)).toBe(0);
    // El estado que cierra el 4 de octubre: la parte suelta más una cuota.
    expect(nextStatementAccruing(platinum, "platinum", hoy)).toBe(13_079 + 75_967);
    // Y las otras dos quedan por facturar.
    expect(futureInstallmentBalance(platinum, "platinum", hoy)).toBe(2 * 75_967);
  });

  it("las tres partes siguen sumando la deuda exacta", () => {
    const total = currentStatementBalance(platinum, "platinum", hoy)
      + nextStatementAccruing(platinum, "platinum", hoy)
      + futureInstallmentBalance(platinum, "platinum", hoy);
    expect(total).toBe(cardDebt(platinum, "platinum"));
  });

  it("un plan en otra moneda no se mezcla con el de soles", () => {
    const dos = emptyDoc({
      creditCards: [card("platinum", {
        currency: "PEN", currencies: ["PEN", "USD"], closingDay: 4, dueDay: 1,
        openingDebtMinor: 0, openingAsOf: "2026-09-20",
        openingInstallments: [
          { id: "a", label: "Lavadora", currency: "PEN", amountMinor: 75_967, count: 3, startMonth: "2026-10" },
          { id: "b", label: "Vuelo", currency: "USD", amountMinor: 10_000, count: 2, startMonth: "2026-10" }
        ]
      })]
    });
    expect(cardDebt(dos, "platinum", undefined, "PEN")).toBe(3 * 75_967);
    expect(cardDebt(dos, "platinum", undefined, "USD")).toBe(2 * 10_000);
  });
});

describe("una cuota declarada al abrir la tarjeta también es un compromiso", () => {
  /* Gonzalo: declaró su lavadora y Compromisos seguía diciendo «sin cuotas
     pendientes» con 0 compras en cuotas. El resumen de la tarjeta sí la veía;
     esta pantalla exigía un movimiento y descartaba los planes de apertura. */
  const doc = emptyDoc({
    creditCards: [card("plat", {
      currency: "PEN", closingDay: 4, dueDay: 1, openingDebtMinor: 13_079, openingAsOf: "2026-09-20",
      openingInstallments: [{ id: "lav", label: "Lavadora", currency: "PEN", amountMinor: 75_967, count: 3, startMonth: "2026-10" }]
    })]
  });

  it("aparece como plan, con sus cuotas pendientes", () => {
    const outlook = installmentOutlook(doc, "2026-09", 12, "2026-09-20");
    expect(outlook.plans).toHaveLength(1);
    const plan = outlook.plans[0];
    expect(plan.label).toBe("Lavadora");
    expect(plan.count).toBe(3);
    expect(plan.paidCount).toBe(0);
    expect(plan.perInstallmentMinor).toBe(75_967);
    expect(plan.remainingMinor).toBe(3 * 75_967);
    expect(plan.nextDueMonth).toBe("2026-10");
  });

  it("y suma al total comprometido, mes a mes", () => {
    const outlook = installmentOutlook(doc, "2026-09", 12, "2026-09-20");
    expect(outlook.committedMinorByCurrency.PEN).toBe(3 * 75_967);
    // Una cuota por estado de cuenta: octubre, noviembre y diciembre.
    expect(outlook.byMonth.filter((m) => m.amountMinor > 0).map((m) => m.month)).toEqual(["2026-10", "2026-11", "2026-12"]);
  });
});

describe("una deuda que se paga dentro de dos meses no es «pago del próximo»", () => {
  /* Su Visa Clásica: cierra 21, paga 15. Dos deudas iguales con dos días de
     diferencia se pagan con un MES de diferencia, y las dos caían en la
     misma casilla porque «pago del próximo» era un residuo. */
  const clasica = (asOf: string) => emptyDoc({
    creditCards: [card("clasica", { currency: "PEN", closingDay: 21, dueDay: 15, openingDebtMinor: 4413, openingAsOf: asOf })]
  });
  const hoy = "2026-09-20";

  it("la que cobra el cierre de mañana sí es del próximo pago", () => {
    const d = clasica("2026-09-20");
    expect(nextStatementAccruing(d, "clasica", hoy)).toBe(4413);
    expect(futureInstallmentBalance(d, "clasica", hoy)).toBe(0);
  });

  it("la que cobra el cierre del mes siguiente queda más adelante", () => {
    const d = clasica("2026-09-22");
    expect(nextStatementAccruing(d, "clasica", hoy)).toBe(0);
    expect(futureInstallmentBalance(d, "clasica", hoy)).toBe(4413);
  });

  it("y la deuda total no se mueve en ninguno de los dos casos", () => {
    for (const asOf of ["2026-09-20", "2026-09-22"]) {
      const d = clasica(asOf);
      expect(currentStatementBalance(d, "clasica", hoy)
        + nextStatementAccruing(d, "clasica", hoy)
        + futureInstallmentBalance(d, "clasica", hoy)).toBe(cardDebt(d, "clasica"));
    }
  });
});

describe("cada casilla de la tarjeta dice cuándo se paga", () => {
  it("el cierre de HOY ya cuenta: la fecha de pago nunca queda en el pasado", () => {
    // Visa Clásica: cierra 21, paga 15. Un 21 de setiembre, lo facturado hoy
    // se paga el 15 de OCTUBRE, no el 15 de setiembre, que ya pasó.
    expect(dueDateForClose(lastStatementClose("2026-09-21", 21), 15)).toBe("2026-10-15");
    // Y con el cierre aún por venir, manda el cierre anterior de verdad.
    expect(dueDateForClose(lastStatementClose("2026-09-21", 4), 1)).toBe("2026-10-01");
  });

  it("el pago del próximo cae un ciclo después que el de este mes", () => {
    const anterior = dueDateForClose(lastStatementClose("2026-09-21", 4), 1);
    const proximo = dueDateForClose(statementCloseOf("2026-09-21", 4), 1);
    expect([anterior, proximo]).toEqual(["2026-10-01", "2026-11-01"]);
  });
});
