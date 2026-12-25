// Accounting invariants over GENERATED scenarios. Instead of asserting one number in
// one hand-built case, these build hundreds of random-but-deterministic documents and
// assert the identities that must hold for ANY of them. A break here is a real
// modelling error, not a formatting slip.
import { describe, expect, it } from "vitest";
import {
  accountBalance,
  balancesByCurrency,
  byCategory,
  cardDebt,
  cardDebtBreakdown,
  cardHistory,
  cardPaymentsAhead,
  currentStatementBalance,
  debtsAside,
  futureInstallmentBalance,
  goalReserved,
  householdFunding,
  installmentOutlook,
  knownCashForecast,
  liquidBalancesByCurrency,
  loanBalance,
  monthlyCardFlow,
  netWorthByCurrency,
  netWorthCompositionTrend,
  nextStatementAccruing,
  totals,
  availableReal
} from "../selectors";
import { SCHEMA_VERSION, type Loan, type Movement, type ProfileDocument } from "../model";
import { account, emptyDoc, T0 } from "./helpers";
import { juntaBalance, juntaDates, juntaReading, juntaTotals } from "../juntas";
import { paydayOutlook } from "../outlook";
import { personalCycleView } from "../personalCycle";
import { debtCalendar } from "../../state/debtCalendar";
import { categoryReading, debtReading } from "../readings";
import { startedOver } from "../../state/startOver";
import { retakeRows } from "../../state/retakeView";
import { depositsAsIncome } from "../houseSpending";
import { depositAfterExpense, houseFund, nextDeposits } from "../houseCycle";

// ---- deterministic scenario generator ------------------------------------------

// Reproducible PRNG (mulberry32): same seed → same scenario, so a failure is debuggable.
const rng = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const CURRENCIES = ["PEN", "USD"] as const;

interface Scenario {
  doc: ProfileDocument;
  today: string;
}

function buildScenario(seed: number): Scenario {
  const rand = rng(seed);
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)]!;
  const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
  const day = (n: number) => `2026-${String(Math.floor(n / 28) + 1).padStart(2, "0")}-${String((n % 28) + 1).padStart(2, "0")}`;

  const accounts = Array.from({ length: int(1, 3) }, (_, i) => ({
    id: `acc${i}`,
    name: `acc${i}`,
    kind: "bank" as const,
    liquidity: pick(["sueldo", "cts", "ahorro", "efectivo"] as const),
    currency: pick(CURRENCIES),
    openingBalanceMinor: int(0, 500_000),
    openingAsOf: "2026-01-01",
    colorRole: "other" as const,
    iconKey: "bank" as const,
    updatedAt: T0
  }));

  const creditCards = Array.from({ length: int(0, 2) }, (_, i) => ({
    id: `card${i}`,
    name: `card${i}`,
    currency: pick(CURRENCIES),
    creditLimitMinor: int(100_000, 2_000_000),
    closingDay: int(1, 28),
    dueDay: int(1, 28),
    openingDebtMinor: int(0, 200_000),
    openingAsOf: "2026-01-01",
    colorRole: "debt" as const,
    iconKey: "card" as const,
    updatedAt: T0
  }));

  const loans: Loan[] = Array.from({ length: int(0, 2) }, (_, i) => ({
    id: `loan${i}`,
    name: `loan${i}`,
    currency: pick(CURRENCIES),
    openingBalanceMinor: int(0, 3_000_000),
    openingAsOf: "2026-01-01",
    annualRatePercent: rand() < 0.5 ? undefined : int(5, 90),
    installmentMinor: int(10_000, 100_000),
    dueDay: int(1, 28),
    colorRole: "debt",
    iconKey: "other",
    updatedAt: T0
  }));

  const savingsGoals = Array.from({ length: int(0, 2) }, (_, i) => ({
    id: `goal${i}`,
    name: `goal${i}`,
    currency: pick(CURRENCIES),
    targetAmountMinor: 1_000_000,
    targetMode: "fixed" as const,
    funding: pick(["earmark", "backed"] as const),
    backingAccountId: accounts[0]!.id,
    colorRole: "savings" as const,
    iconKey: "goal" as const,
    updatedAt: T0
  }));

  const categories = [
    { id: "food", name: "food", colorRole: "food" as const, iconKey: "food" as const, updatedAt: T0 },
    { id: "rent", name: "rent", colorRole: "housing" as const, iconKey: "housing" as const, updatedAt: T0 }
  ];

  const movements: Movement[] = [];
  const count = int(0, 25);
  for (let i = 0; i < count; i++) {
    const date = day(int(0, 200));
    const roll = rand();
    if (roll < 0.3) {
      movements.push({
        kind: "income", id: `m${i}`, amountMinor: int(1_000, 400_000), date,
        accountId: pick(accounts).id, sourceId: "src", createdAt: T0, updatedAt: T0
      });
    } else if (roll < 0.6) {
      movements.push({
        kind: "expense", id: `m${i}`, amountMinor: int(1_000, 150_000), date,
        paymentMethod: "debit", accountId: pick(accounts).id,
        categoryId: pick(categories).id, behavior: pick(["fixed", "flexible"] as const),
        createdAt: T0, updatedAt: T0
      });
    } else if (roll < 0.8 && creditCards.length) {
      const card = pick(creditCards);
      const inCuotas = rand() < 0.4;
      movements.push({
        kind: "expense", id: `m${i}`, amountMinor: int(1_000, 150_000), date,
        paymentMethod: "credit", cardId: card.id, cardCurrency: card.currency,
        categoryId: pick(categories).id, behavior: pick(["fixed", "flexible"] as const),
        installments: inCuotas ? { count: int(2, 12), startMonth: date.slice(0, 7), interestMinor: rand() < 0.5 ? int(0, 20_000) : undefined } : undefined,
        createdAt: T0, updatedAt: T0
      });
    } else {
      // transfer: account → account / card / savings / loan, same currency only
      const from = pick(accounts);
      const targets: { kind: "account" | "card" | "savings" | "loan"; id: string }[] = [
        ...accounts.filter((a) => a.id !== from.id && a.currency === from.currency).map((a) => ({ kind: "account" as const, id: a.id })),
        ...creditCards.filter((c) => c.currency === from.currency).map((c) => ({ kind: "card" as const, id: c.id })),
        ...savingsGoals.filter((g) => g.currency === from.currency && g.funding === "backed").map((g) => ({ kind: "savings" as const, id: g.id })),
        ...loans.filter((l) => l.currency === from.currency).map((l) => ({ kind: "loan" as const, id: l.id }))
      ];
      if (!targets.length) continue;
      movements.push({
        kind: "transfer", id: `m${i}`, amountMinor: int(1_000, 120_000), date,
        from: { kind: "account", id: from.id }, to: pick(targets),
        createdAt: T0, updatedAt: T0
      });
    }
  }

  return {
    doc: {
      profileId: "p",
      movements,
      accounts,
      creditCards,
      loans,
      paymentInstruments: [],
      savingsGoals,
      savingsAllocations: [],
      incomeSources: [{ id: "src", name: "src", updatedAt: T0 }],
      categories,
      categoryGroups: [],
      recurringRules: [],
  householdPlan: [], householdAgreements: [], categoryRules: [], assets: [], movementComments: [], refundNotices: [], juntas: [],
      preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: T0 },
      meta: { updatedAt: T0, schemaVersion: SCHEMA_VERSION }
    },
    today: "2026-07-15"
  };
}

const SCENARIOS = Array.from({ length: 200 }, (_, i) => buildScenario(i + 1));

// ---- invariants -----------------------------------------------------------------

describe("accounting invariants over 200 generated scenarios", () => {
  it("I1 · an account balance equals its own ledger arithmetic", () => {
    for (const { doc } of SCENARIOS) {
      for (const account of doc.accounts) {
        let expected = account.openingBalanceMinor;
        for (const m of doc.movements) {
          if (m.kind === "income" && m.accountId === account.id) expected += m.amountMinor;
          else if (m.kind === "expense" && m.paymentMethod === "debit" && m.accountId === account.id) expected -= m.amountMinor;
          else if (m.kind === "transfer") {
            if (m.from.kind === "account" && m.from.id === account.id) expected -= m.amountMinor;
            if (m.to.kind === "account" && m.to.id === account.id) expected += m.amountToMinor ?? m.amountMinor;
          }
        }
        expect(accountBalance(doc, account.id)).toBe(expected);
      }
    }
  });

  it("I2 · a transfer between accounts neither creates nor destroys money", () => {
    for (const { doc } of SCENARIOS) {
      const before = balancesByCurrency(doc);
      const [from, to] = doc.accounts.filter((a) => a.currency === doc.accounts[0]?.currency);
      if (!from || !to || from.id === to.id) continue;
      const moved: Movement = {
        kind: "transfer", id: "probe", amountMinor: 12_345, date: "2026-06-01",
        from: { kind: "account", id: from.id }, to: { kind: "account", id: to.id },
        createdAt: T0, updatedAt: T0
      };
      const after = balancesByCurrency({ ...doc, movements: [...doc.movements, moved] });
      expect(after[from.currency]).toBe(before[from.currency]);
    }
  });

  it("I3 · card debt splits exactly into this month + next statement + future quotas", () => {
    for (const { doc, today } of SCENARIOS) {
      for (const card of doc.creditCards) {
        const debt = cardDebt(doc, card.id, undefined, card.currency);
        const parts =
          currentStatementBalance(doc, card.id, today, card.currency) +
          nextStatementAccruing(doc, card.id, today, card.currency) +
          futureInstallmentBalance(doc, card.id, today, card.currency);
        // Overpaying leaves a NEGATIVE debt — a credit in your favour. You then owe
        // nothing, so all three parts are zero and the identity does not apply.
        if (debt < 0) expect(parts).toBe(0);
        else expect(parts).toBe(debt);
      }
    }
  });

  it("I3b · «de qué estado es»: cada parte cuadra con sus líneas y con la banda", () => {
    for (const { doc, today } of SCENARIOS) {
      for (const card of doc.creditCards) {
        const breakdown = cardDebtBreakdown(doc, card.id, today, card.currency)!;
        const part = (key: string) => breakdown.parts.find((p) => p.key === key)?.amountMinor ?? 0;
        expect(part("current")).toBe(currentStatementBalance(doc, card.id, today, card.currency));
        expect(part("next")).toBe(nextStatementAccruing(doc, card.id, today, card.currency));
        expect(part("later")).toBe(futureInstallmentBalance(doc, card.id, today, card.currency));
        for (const p of breakdown.parts) expect(p.lines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(p.amountMinor);
        if (breakdown.totalMinor >= 0) expect(breakdown.parts.reduce((sum, p) => sum + p.amountMinor, 0)).toBe(breakdown.totalMinor);
      }
    }
  });

  it("I3c · el historial del estado de cuenta, más la deuda de apertura, es la deuda", () => {
    for (const { doc } of SCENARIOS) {
      for (const card of doc.creditCards) {
        const opening = cardDebt(doc, card.id, card.openingAsOf, card.currency)
          - cardHistory(doc, card.id).filter((e) => e.date <= card.openingAsOf && e.currency === card.currency)
            .reduce((sum, e) => sum + (e.type === "purchase" ? e.amountMinor : -e.amountMinor), 0);
        const moved = cardHistory(doc, card.id).filter((e) => e.currency === card.currency)
          .reduce((sum, e) => sum + (e.type === "purchase" ? e.amountMinor : -e.amountMinor), 0);
        expect(opening + moved).toBe(cardDebt(doc, card.id, undefined, card.currency));
      }
    }
  });

  it("I4 · net worth equals holdings minus every debt, per currency", () => {
    for (const { doc } of SCENARIOS) {
      const expected: Record<string, number> = {};
      const add = (currency: string, minor: number) => { expected[currency] = (expected[currency] ?? 0) + minor; };
      for (const account of doc.accounts) add(account.currency, accountBalance(doc, account.id));
      for (const goal of doc.savingsGoals) if (goal.funding === "backed") add(goal.currency, goalReserved(doc, goal.id));
      for (const card of doc.creditCards) add(card.currency, -cardDebt(doc, card.id, undefined, card.currency));
      for (const loan of doc.loans) add(loan.currency, -loanBalance(doc, loan.id));
      expect(netWorthByCurrency(doc)).toEqual(expected);
    }
  });

  it("I5 · paying a card reduces its debt by exactly the payment", () => {
    for (const { doc } of SCENARIOS) {
      for (const card of doc.creditCards) {
        const before = cardDebt(doc, card.id, undefined, card.currency);
        const account = doc.accounts.find((a) => a.currency === card.currency);
        if (!account) continue;
        const payment: Movement = {
          kind: "transfer", id: "pay-probe", amountMinor: 5_000, date: "2026-06-15",
          from: { kind: "account", id: account.id }, to: { kind: "card", id: card.id, currency: card.currency },
          createdAt: T0, updatedAt: T0
        };
        const after = cardDebt({ ...doc, movements: [...doc.movements, payment] }, card.id, undefined, card.currency);
        expect(after).toBe(before - 5_000);
      }
    }
  });

  it("I6 · category breakdown sums to the month's accrual expense", () => {
    for (const { doc } of SCENARIOS) {
      for (const monthKey of ["2026-03", "2026-05", "2026-07"]) {
        const perCategory = byCategory(doc, monthKey)
          .filter((slice) => slice.currency === "PEN")
          .reduce((sum, slice) => sum + slice.amountMinor, 0);
        expect(perCategory).toBe(totals(doc, monthKey).expenseAccrualMinor.PEN ?? 0);
      }
    }
  });

  /* Inicio lee el gasto por categoría con `categoryReading`: su suma TIENE que
     ser el gasto del ciclo, o la lista y el total de la misma pantalla dirían
     dos cosas. Y la deuda en tres partes de `debtReading` tiene que ser la de
     cada tarjeta, igual que I3. */
  it("I14 · the category reading sums to the month's accrual expense and income", () => {
    for (const { doc, today } of SCENARIOS) {
      for (const monthKey of ["2026-03", "2026-05", "2026-07"]) {
        const month = totals(doc, monthKey);
        expect(categoryReading(doc, monthKey, "expense", "PEN", today).totalMinor).toBe(month.expenseAccrualMinor.PEN ?? 0);
        expect(categoryReading(doc, monthKey, "income", "PEN", today).totalMinor).toBe(month.incomeMinor.PEN ?? 0);
      }
    }
  });

  it("I15 · the debt reading's card part equals the sum of every card's debt", () => {
    for (const { doc, today } of SCENARIOS) {
      // Como I3: la deuda entera del libro, y una tarjeta pagada de más no debe
      // nada —su saldo a favor no descuenta la deuda de las otras—.
      const expected = doc.creditCards.reduce((sum, card) => sum + Math.max(0, cardDebt(doc, card.id, undefined, "PEN")), 0);
      const pen = debtReading(doc, today).byCurrency.find((d) => d.currency === "PEN");
      expect(pen?.cardsMinor ?? 0).toBe(expected);
      if (pen) expect(pen.thisMonthMinor + pen.nextMonthMinor + pen.laterMinor).toBe(pen.cardsMinor);
    }
  });

  it("I7 · available-real never exceeds the account balance", () => {
    for (const { doc, today } of SCENARIOS) {
      for (const account of doc.accounts) {
        // An overdrawn account has NOTHING available — not a negative amount.
        // Al mismo día (D6): «Disponible» es a `today`, así que se compara con el saldo a `today`.
        expect(availableReal(doc, account.id, today)).toBeLessThanOrEqual(Math.max(0, accountBalance(doc, account.id, today)));
      }
    }
  });

  it("I8 · liquid balances are exactly the spendable subset of all balances", () => {
    // Stated as an identity, not an inequality: an overdrawn CTS account makes the
    // liquid total legitimately exceed the grand total, so "liquid <= total" is false.
    for (const { doc } of SCENARIOS) {
      const liquid = liquidBalancesByCurrency(doc);
      const expected: Record<string, number> = {};
      for (const account of doc.accounts) {
        if (account.liquidity === "cts" || account.liquidity === "detracciones") continue;
        expected[account.currency] = (expected[account.currency] ?? 0) + accountBalance(doc, account.id);
      }
      for (const [currency, minor] of Object.entries(liquid)) expect(minor).toBe(expected[currency] ?? 0);
    }
  });

  it("I9 · the forecast's closing balance equals opening plus its own events", () => {
    for (const { doc, today } of SCENARIOS) {
      const forecast = knownCashForecast(doc, today, 30, "PEN");
      const net = forecast.events.reduce(
        (sum, event) => sum + (event.kind === "income" ? event.amountMinor : -event.amountMinor),
        0
      );
      expect(forecast.points.at(-1)?.balanceMinor).toBe(forecast.openingBalanceMinor + net);
    }
  });

  it("I11 · the net-worth SERIES agrees with the net-worth KPI for the current month", () => {
    // These are two different code paths onto the same concept. When they disagree the
    // app contradicts itself on screen, which is exactly what happened with loans.
    for (const { doc, today } of SCENARIOS) {
      const series = netWorthCompositionTrend(doc, today.slice(0, 7), 3, "PEN", today);
      const current = series.at(-1);
      expect(current?.netWorthMinor).toBe(netWorthByCurrency(doc, today).PEN ?? 0);
    }
  });

  it("I12 · every debt the balance sheet knows appears in the series' debt figure", () => {
    for (const { doc, today } of SCENARIOS) {
      const expected =
        doc.creditCards.filter((card) => card.deletedAt == null).reduce((sum, card) => sum + cardDebt(doc, card.id, today, "PEN"), 0) +
        doc.loans.filter((loan) => loan.deletedAt == null && loan.currency === "PEN").reduce((sum, loan) => sum + loanBalance(doc, loan.id, today), 0);
      expect(netWorthCompositionTrend(doc, today.slice(0, 7), 3, "PEN", today).at(-1)?.debtMinor).toBe(expected);
    }
  });

  it("I13 · the debt series agrees with the balance sheet's debt for the current month", () => {
    // Third path onto "how much do I owe". Cards-only here is what made Análisis
    // disagree with Cuentas; this keeps all three readings tied together.
    for (const { doc, today } of SCENARIOS) {
      const flow = monthlyCardFlow(doc, today.slice(0, 7), 2, "PEN", today).at(-1);
      const series = netWorthCompositionTrend(doc, today.slice(0, 7), 2, "PEN", today).at(-1);
      expect(flow?.totalDebtMinor).toBe(series?.debtMinor);
      expect(flow?.totalDebtMinor).toBe((flow?.debtMinor ?? 0) + (flow?.loanDebtMinor ?? 0));
    }
  });

  it("I10 · every cash movement out of an account is counted as cash out", () => {
    for (const { doc } of SCENARIOS) {
      for (const monthKey of ["2026-03", "2026-05", "2026-07"]) {
        const expected: Record<string, number> = {};
        for (const m of doc.movements) {
          if (m.date.slice(0, 7) !== monthKey) continue;
          if (m.kind === "expense" && m.paymentMethod === "debit") {
            const account = doc.accounts.find((a) => a.id === m.accountId);
            if (account) expected[account.currency] = (expected[account.currency] ?? 0) + m.amountMinor;
          } else if (m.kind === "transfer" && m.from.kind === "account" && m.to.kind !== "account") {
            // Paying a card, funding a goal, or paying a LOAN: all of it leaves your cash.
            const account = doc.accounts.find((a) => a.id === m.from.id);
            if (account) expected[account.currency] = (expected[account.currency] ?? 0) + m.amountMinor;
          }
        }
        const actual = totals(doc, monthKey).cashOutMinor;
        for (const [currency, minor] of Object.entries(expected)) {
          expect(actual[currency] ?? 0).toBe(minor);
        }
      }
    }
  });

  it("I16 · leer los aportes a la casa como ingreso suma lo depositado y no mueve ningún saldo", () => {
    for (const { doc } of SCENARIOS) {
      const cuenta = doc.accounts[0]!;
      const deposito = { id: "dep", kind: "transfer", amountMinor: 73_000, date: "2026-05-10", from: { kind: "account", id: "x", profileId: "otro" }, to: { kind: "account", id: cuenta.id }, createdAt: T0, updatedAt: T0 } as Movement;
      const casa = { ...doc, movements: [...doc.movements, deposito] };
      const leido = depositsAsIncome(casa);
      const ingreso = (book: ProfileDocument) => totals(book, "2026-05").incomeMinor[cuenta.currency] ?? 0;
      expect(ingreso(leido) - ingreso(casa)).toBe(73_000);
      for (const account of doc.accounts) expect(accountBalance(leido, account.id)).toBe(accountBalance(casa, account.id));
    }
  });

  it("I17 · el calendario de pagos de las tarjetas nunca suma más que su deuda", () => {
    for (const { doc, today } of SCENARIOS) {
      for (const currency of CURRENCIES) {
        const cards = doc.creditCards.filter((c) => c.currency === currency);
        const debt = cards.reduce((sum, c) => sum + Math.max(0, cardDebt(doc, c.id, undefined, currency)), 0);
        const { months } = debtCalendar({ doc: { ...doc, loans: [] }, currency }, today, 60);
        for (const m of months) expect(m.totalMinor).toBeGreaterThanOrEqual(0);
        expect(months.reduce((sum, m) => sum + m.totalMinor, 0)).toBe(debt);
      }
    }
  });

  it("I18 · lo facturado sin pagar de las cuotas cabe en lo que la tarjeta pide", () => {
    for (const { doc, today } of SCENARIOS) {
      for (const card of doc.creditCards) {
        const billed = installmentOutlook(doc, "2026-07", 12, today).plans.filter((p) => p.cardId === card.id && p.currency === card.currency).reduce((sum, p) => sum + p.billedMinor, 0);
        expect(billed).toBeGreaterThanOrEqual(0);
        expect(billed).toBeLessThanOrEqual(currentStatementBalance(doc, card.id, today, card.currency));
      }
    }
  });

  it("I19 · un pago del préstamo baja su saldo en el pago, menos el interés de esos días", () => {
    for (const { doc } of SCENARIOS) {
      for (const loan of doc.loans) {
        const date = "2026-07-15";
        const before = loanBalance(doc, loan.id, date);
        const account = doc.accounts.find((a) => a.currency === loan.currency);
        if (before < 1_000 || !account) continue;
        const paid = { ...doc, movements: [...doc.movements, { id: "pago", kind: "transfer", amountMinor: 1_000, date, from: { kind: "account", id: account.id }, to: { kind: "loan", id: loan.id }, createdAt: T0, updatedAt: T0 } as Movement] };
        expect(before - loanBalance(paid, loan.id, date)).toBe(1_000);
      }
    }
  });

  it("I20 · un gasto de la casa pagado con lo propio baja el depósito en ese monto y nunca pasa de cero", () => {
    let seed = 17;
    const al = (max: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % max; };
    for (let i = 0; i < 200; i += 1) {
      const dia = 10 + al(15);
      const casa = {
        ...SCENARIOS[0]!.doc, creditCards: [], loans: [], recurringRules: [], movements: [],
        accounts: [{ id: "comun", name: "Común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: al(90_000), openingAsOf: "2026-01-01", colorRole: "savings", iconKey: "bank", holderProfileIds: ["a", "b"], updatedAt: T0 }],
        householdPlan: [{ id: "p", cycle: "2026-05", label: "Mercado", plannedMinor: 50_000 + al(300_000), included: true, updatedAt: T0 }],
        householdAgreements: ["a", "b"].map((id) => ({ id: `ac-${id}`, profileId: id, contributionDay: dia, updatedAt: T0 })),
        preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: T0 }
      } as unknown as ProfileDocument;
      const [antes, otro] = nextDeposits(casa, ["a", "b"], "2026-05-05").map((entry) => entry.amountMinor);
      const amountMinor = 1 + al(250_000);
      const cambio = depositAfterExpense(casa, "a", ["a", "b"], { amountMinor, date: "2026-05-05" }, "2026-05-05")!;
      expect(cambio.beforeMinor).toBe(antes);
      expect(cambio.afterMinor).toBe(Math.max(0, antes! - amountMinor));
      expect(houseFund(casa, ["a", "b"], "2026-05-05")).toBeLessThanOrEqual(accountBalance(casa, "comun") + antes! + otro!);
    }
  });

  it("I21 · anotar hoy, con su fecha, el pago de una tarjeta que viene no cambia lo previsto", () => {
    const today = "2026-07-10";
    let probados = 0;
    for (const { doc } of SCENARIOS) {
      for (const card of doc.creditCards.filter((candidate) => candidate.deletedAt == null)) {
        const account = doc.accounts.find((a) => a.deletedAt == null && a.currency === card.currency && a.liquidity !== "cts" && a.liquidity !== "detracciones");
        const due = cardPaymentsAhead(doc, card, today, card.currency).find((payment) => payment.date > today);
        if (!account || !due) continue;
        const conPago = { ...doc, movements: [...doc.movements, { id: "pago", kind: "transfer", amountMinor: due.amountMinor, date: due.date, from: { kind: "account", id: account.id }, to: { kind: "card", id: card.id, currency: card.currency }, createdAt: T0, updatedAt: T0 } as Movement] };
        expect(knownCashForecast(conPago, today, 60, card.currency).points.at(-1)).toEqual(knownCashForecast(doc, today, 60, card.currency).points.at(-1));
        probados += 1;
      }
    }
    expect(probados).toBeGreaterThan(0);
  });

  it("I22 · empezar de nuevo borra los movimientos y no cambia ninguna deuda", () => {
    for (const [seed, { doc, today }] of SCENARIOS.entries()) {
      let n = 0;
      const nuevo = startedOver(doc, today, T0 + 10 ** 12, (prefix) => `${prefix}-${n += 1}`);
      const leer = (libro: ProfileDocument) => {
        const { cards, loans } = retakeRows(libro, null, today);
        return [...cards.map((row) => [row.key, row.appMinor, row.statementMinor, row.lateMinor]), ...loans.map((row) => [row.key, row.appMinor, row.lateMinor])];
      };
      expect(nuevo.movements.every((movement) => movement.deletedAt != null), `seed ${seed}`).toBe(true);
      expect(leer(nuevo), `seed ${seed}`).toEqual(leer({ ...doc, movements: doc.movements.filter((movement) => movement.date <= today) }));
    }
  });

  it("I23 · poner la deuda vencida en negociación sube lo previsto justo en ese monto y no cambia la deuda", () => {
    let probados = 0;
    for (const { doc: book, today } of SCENARIOS) {
      // Un pago anotado para después sí sale de la cuenta: lo prueba `deuda-en-negociacion`.
      const doc = { ...book, movements: book.movements.filter((movement) => movement.date <= today) };
      const aparte = { ...doc, creditCards: doc.creditCards.map((card) => ({ ...card, negotiatingSince: today })) };
      const debts = debtsAside(aparte, today);
      probados += debts.length;
      expect(netWorthByCurrency(aparte, today)).toEqual(netWorthByCurrency(doc, today));
      for (const currency of CURRENCIES) {
        const sum = debts.filter((debt) => debt.currency === currency).reduce((total, debt) => total + debt.amountMinor, 0);
        const [before, after] = [doc, aparte].map((one) => knownCashForecast(one, today, 60, currency).points);
        after!.forEach((point, index) => expect(point.balanceMinor - before![index]!.balanceMinor).toBe(sum));
      }
    }
    expect(probados).toBeGreaterThan(0);
  });
});

describe("juntas", () => {
  it("pagar una cuota y recibir el pozo no cambian el patrimonio, y al final el saldo es cero", () => {
    for (let seed = 0; seed < 200; seed++) {
      const rand = rng(seed + 9_000);
      const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
      const quotaMinor = int(1, 90_000);
      const dates = juntaDates([int(1, 15), int(16, 31)], "2026-01-01", `2026-0${int(2, 6)}-28`);
      const turnOn = rand() < 0.8 ? dates[int(0, dates.length - 1)] : undefined;
      const junta = { id: "j", name: "j", currency: "PEN", quotaMinor, dates, turnOn, openingAsOf: "2026-01-01", colorRole: "savings" as const, iconKey: "goal" as const, updatedAt: T0 };
      const deducts = dates.filter((date) => date === turnOn || rand() < 0.2);
      const paid = dates.filter((date) => !deducts.includes(date));
      const move = (id: string, over: object) => ({ kind: "transfer" as const, id, createdAt: T0, updatedAt: T0, ...over }) as Movement;
      const doc: ProfileDocument = {
        ...emptyDoc({ accounts: [account("a", "PEN", 500_000)], juntas: [junta] }),
        movements: [
          ...paid.map((date, i) => move(`c${i}`, { amountMinor: quotaMinor, date, juntaDue: date, from: { kind: "account", id: "a" }, to: { kind: "junta", id: "j" } })),
          ...(paid.length ? [move("pozo", { amountMinor: quotaMinor * paid.length, date: turnOn ?? dates.at(-1)!, juntaDeducts: deducts.map((date) => ({ date, amountMinor: quotaMinor })), from: { kind: "junta", id: "j" }, to: { kind: "account", id: "a" } })] : [])
        ]
      };
      for (const asOf of dates) {
        expect(netWorthByCurrency(doc, asOf).PEN, `seed ${seed}`).toBe(500_000);
        const { favorMinor, owedMinor } = juntaTotals(doc, "PEN", asOf);
        expect(favorMinor - owedMinor).toBe(juntaBalance(doc, "j", asOf));
        expect(debtReading(doc, asOf).byCurrency[0]?.juntasMinor ?? 0).toBe(owedMinor);
        const reading = juntaReading(doc, "j", asOf)!;
        /* Lo aportado más lo que falta recibir y lo que falta pagar siempre cierra. */
        const pending = reading.cuotas.reduce((sum, cuota) => sum + cuota.pendingMinor, 0);
        expect(reading.balanceMinor).toBe(reading.potLeftMinor - pending);
      }
      expect(juntaBalance(doc, "j", "2026-12-31"), `seed ${seed}`).toBe(0);
    }
  });

  it("I24 · quien se une a la casa después no cambia lo que hay que juntar, sólo quién lo pone", () => {
    let seed = 29;
    const al = (max: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % max; };
    for (let i = 0; i < 200; i += 1) {
      const movements = Array.from({ length: 8 }, (_, k) => ({
        id: `g${k}`, kind: "expense", amountMinor: 1 + al(60_000), date: `2026-05-${String(1 + al(28)).padStart(2, "0")}`, categoryId: `c${al(3)}`, behavior: "flexible", paymentMethod: "debit", accountId: "comun", createdAt: k, updatedAt: k,
        ...(k === 0 ? { householdSpread: { count: 3, startCycle: "2026-04" } } : {})
      }));
      const casa = (joinedOn?: string) => ({
        ...SCENARIOS[0]!.doc, creditCards: [], loans: [], movements,
        recurringRules: i % 4 === 0 ? [] : [0, 1].map((k) => ({ id: `r${k}`, label: `Partida ${k}`, type: "expense", amountMinor: 1_000 * (1 + k) + 70_000, cadence: "monthly", startDate: "2026-01-01", behavior: "flexible", categoryId: `c${k}`, updatedAt: T0, ...(k ? { dueDay: 12 } : {}) })),
        accounts: [{ id: "comun", name: "Común", kind: "bank", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-01-01", colorRole: "savings", iconKey: "bank", holderProfileIds: ["a", "b"], updatedAt: T0 }],
        householdAgreements: ["a", "b"].map((id) => ({ id: `ac-${id}`, profileId: id, ...(id === "b" ? { joinedOn } : { sharePercent: 60 }), updatedAt: T0 })),
        preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: T0 }
      }) as unknown as ProfileDocument;
      const siempre = householdFunding(casa(), "2026-05", ["a", "b"]);
      const despues = householdFunding(casa(`2026-05-${String(1 + al(28)).padStart(2, "0")}`), "2026-05", ["a", "b"]);
      expect(despues.targetMinor).toBe(siempre.targetMinor);
      expect(despues.members[0]!.dueMinor + despues.members[1]!.dueMinor).toBe(siempre.targetMinor);
      expect(despues.members[1]!.dueMinor).toBeGreaterThanOrEqual(0);
      expect(despues.members[1]!.dueMinor).toBeLessThanOrEqual(siempre.members[1]!.dueMinor + 1);
    }
  });
});

describe("lo disponible y lo que falta", () => {
  it("I24 · son la misma cuenta: nunca hay los dos, y un ingreso por confirmar no paga nada en ninguno", () => {
    let probados = 0;
    for (const { doc, today } of SCENARIOS) {
      const sueldo = { id: "i24", label: "Sueldo", type: "income" as const, amountMinor: 250_000, cadence: "monthly" as const, dueDay: Number(today.slice(8)), startDate: today, sourceId: doc.incomeSources[0]?.id, accountId: doc.accounts.find((one) => one.currency === "PEN")?.id, updatedAt: T0 };
      const con = (amountMinor: number) => { const book = { ...doc, recurringRules: [...doc.recurringRules.filter((rule) => rule.type !== "income"), { ...sueldo, amountMinor }] }; return personalCycleView(book, paydayOutlook(book, today, "PEN")); };
      const view = con(250_000);
      expect(Math.min(view.availableMinor, view.shortfallMinor)).toBe(0);
      if (!view.salaryToConfirm) continue;
      probados += 1;
      const falta = Math.max(0, view.salaryToConfirm.dueNowMinor - view.openingMinor);
      expect(view.shortfallMinor).toBeGreaterThanOrEqual(falta);
      // Un sueldo enorme sin registrar no borra lo que falta hoy.
      expect(con(900_000_000).shortfallMinor).toBe(falta);
    }
    expect(probados).toBeGreaterThan(0);
  });
});
