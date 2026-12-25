import { describe, expect, it } from "vitest";
import { demoDocument } from "../../data/model";
import { accountBalance } from "../../data/selectors";
import { T0, account, emptyDoc, expense, income } from "../../data/__tests__/helpers";
import { accountActivityViews, accountLiquidityViews, accountViews, cardViews, commitmentsView, creditCostViews, goalCurrencySummaries, goalViews, netWorthView, payoffDurationLabel } from "../views";

describe("carousel color metadata", () => {
  it("exposes the persisted semantic color for cards and accounts", () => {
    const doc = demoDocument("profile-test", Date.UTC(2026, 6, 19), "2026-07-19");

    expect(accountViews(doc).find((account) => account.id === "acc-bank")?.colorRole).toBe("income");
    expect(cardViews(doc).find((card) => card.id === "card-amex")?.colorRole).toBe("leisure");
  });
});

describe("shared credit line views", () => {
  it("keeps debt labels per currency while presenting one contractual line", () => {
    const doc = demoDocument("profile-test", Date.UTC(2026, 6, 19), "2026-07-19");
    const source = doc.creditCards.find((card) => card.id === "card-visa")!;
    source.currencies = ["PEN", "USD"];
    source.creditLineCurrency = "USD";
    source.creditLimitMinor = 55_000;
    source.openingDebtMinorByCurrency = { PEN: source.openingDebtMinor, USD: 0 };

    const card = cardViews(doc, "2026-07-19").find((item) => item.id === source.id)!;
    expect(card.currencyLanes.map((lane) => lane.currency)).toEqual(["PEN", "USD"]);
    expect(card.lineCurrency).toBe("USD");
    expect(card.limitLabel).toBe("USD 550.00");
    expect(card.availableLabel).toMatch(/^USD /);
  });
});

describe("account liquidity views", () => {
  it("keeps currencies separate and reconciles available plus committed to balance", () => {
    const liquidity = accountLiquidityViews(demoDocument("profile-test", Date.UTC(2026, 6, 19), "2026-07-19"), "2026-07-19");

    expect(liquidity.map((item) => item.currency)).toEqual(["PEN", "USD"]);
    expect(liquidity.map((item) => item.accounts)).toEqual([4, 1]);
    expect(liquidity.find((item) => item.currency === "PEN")).toMatchObject({
      balanceMinor: 2_426_490,
      availableMinor: 2_126_490,
      committedMinor: 300_000,
      availablePercent: 88
    });
    expect(liquidity.find((item) => item.currency === "USD")).toMatchObject({
      balanceMinor: 118_000,
      availableMinor: 118_000,
      committedMinor: 0,
      availablePercent: 100
    });
    expect(liquidity.every((item) => item.availableMinor + item.committedMinor === item.balanceMinor)).toBe(true);
  });
});

describe("account activity views", () => {
  it("keeps a transfer as one movement with its outgoing and incoming account legs", () => {
    const activity = accountActivityViews(demoDocument("profile-test", Date.UTC(2026, 6, 19), "2026-07-19"));
    const transfer = activity.find((item) => item.id === "mov-wallet-topup");

    expect(activity.filter((item) => item.id === "mov-wallet-topup")).toHaveLength(1);
    expect(transfer).toMatchObject({
      kind: "transfer",
      detail: "Cuenta sueldo → Saldo digital",
      accountIds: ["acc-bank", "acc-wallet"],
      legs: [
        { accountId: "acc-bank", direction: "out", amountMinor: 15_000, currency: "PEN" },
        { accountId: "acc-wallet", direction: "in", amountMinor: 15_000, currency: "PEN" }
      ]
    });
  });

  it("includes account-funded income and expenses but excludes card-funded expenses", () => {
    const activity = accountActivityViews(demoDocument("profile-test", Date.UTC(2026, 6, 19), "2026-07-19"));

    expect(activity.some((item) => item.id === "mov-salary-current" && item.legs[0]?.direction === "in")).toBe(true);
    expect(activity.some((item) => item.kind === "expense" && item.legs[0]?.direction === "out")).toBe(true);
    expect(activity.some((item) => item.id === "mov-groceries-card")).toBe(false);
  });

  it("un reembolso entra a la cuenta: suma, como en su saldo", () => {
    const gasto = expense({ id: "gasto", accountId: "acc", amountMinor: 20_000 });
    const antes = emptyDoc({ accounts: [account("acc")], movements: [gasto] });
    const doc = { ...antes, movements: [gasto, expense({ id: "reembolso", accountId: "acc", amountMinor: 9_600, refundOf: "gasto" })] };

    const activity = accountActivityViews(doc);
    expect(activity.find((item) => item.id === "reembolso")).toMatchObject({ refund: true, legs: [{ accountId: "acc", direction: "in", amountMinor: 9_600 }] });
    expect(activity.find((item) => item.id === "gasto")).toMatchObject({ refund: false, legs: [{ direction: "out" }] });
    expect(accountBalance(doc, "acc") - accountBalance(antes, "acc")).toBe(9_600);
  });
});

describe("goal currency summaries", () => {
  it("keeps PEN and USD goals in separate monetary lanes", () => {
    const doc = demoDocument("profile-test", Date.UTC(2026, 6, 19), "2026-07-19");
    doc.accounts.push({ id: "acc-goal-usd", name: "Ahorro USD", kind: "bank", currency: "USD", openingBalanceMinor: 20_000, openingAsOf: "2026-07-01", colorRole: "savings", iconKey: "bank", updatedAt: Date.UTC(2026, 6, 19) });
    doc.savingsGoals.push({ id: "goal-usd", name: "Meta USD", currency: "USD", targetAmountMinor: 10_000, targetMode: "fixed", targetDate: "2026-09-19", funding: "earmark", backingAccountId: "acc-goal-usd", colorRole: "savings", iconKey: "goal", updatedAt: Date.UTC(2026, 6, 19) });
    doc.savingsAllocations.push({ id: "alloc-usd", goalId: "goal-usd", amountMinor: 5_000, date: "2026-07-19", updatedAt: Date.UTC(2026, 6, 19) });

    const summaries = goalCurrencySummaries(goalViews(doc, "2026-07-19"));
    expect(summaries.map((summary) => summary.currency)).toEqual(["PEN", "USD"]);
    expect(summaries.find((summary) => summary.currency === "USD")).toMatchObject({
      goals: 1,
      reservedMinor: 5_000,
      targetMinor: 10_000,
      monthlyGoals: 1,
      monthlyNeededMinor: 2_500,
      percent: 50
    });
  });
});

describe("credit cost views", () => {
  const docWithRate = (annualRatePercent?: number, minimumPaymentPercent?: number) => {
    const doc = demoDocument("profile-test", Date.UTC(2026, 6, 19), "2026-07-19");
    const visa = doc.creditCards.find((card) => card.id === "card-visa")!;
    visa.annualRatePercent = annualRatePercent;
    visa.minimumPaymentPercent = minimumPaymentPercent;
    return doc;
  };

  it("stops at the balance when no rate is on file", () => {
    const view = creditCostViews(docWithRate(), "2026-07-19").find((cost) => cost.cardId === "card-visa");
    expect(view?.rateStated).toBe(false);
    expect(view?.rateLabel).toBeUndefined();
    expect(view?.revolvingMinor).toBeGreaterThan(0);
  });

  it("states the annual and derived monthly rate together", () => {
    const view = creditCostViews(docWithRate(89.9, 8), "2026-07-19").find((cost) => cost.cardId === "card-visa");
    expect(view?.rateStated).toBe(true);
    expect(view?.rateLabel).toBe("89.9% anual (TEA), 5.49% mensual");
  });

  it("pluralises the payoff horizon in Spanish", () => {
    // 1 month, <12 months, exact years, and years + months all read naturally.
    for (const [months, expected] of [[1, "1 mes"], [7, "7 meses"], [24, "2 años"], [13, "1 año y 1 mes"], [272, "22 años y 8 meses"]] as const) {
      expect(payoffDurationLabel(months)).toBe(expected);
    }
  });

  it("reports a minimum that never clears the balance", () => {
    const view = creditCostViews(docWithRate(89.9, 3), "2026-07-19").find((cost) => cost.cardId === "card-visa");
    expect(view?.amortizes).toBe(false);
    expect(view?.payoffLabel).toBe("No se amortiza");
    expect(view?.payoffInterestLabel).toBeUndefined();
  });
});

describe("el saldo de hoy es lo que hay hoy", () => {
  /* 2026-09-20: un sueldo de S/ 2,900 estaba fechado el 25 y la app
     ya lo sumaba al saldo de hoy. Decía S/ 3,015.20 líquidos cuando tenía
     S/ 115.20. Un movimiento con fecha adelante todavía no ocurrió; lo que
     va a entrar lo proyecta la recurrente, que para eso existe. */
  const doc = emptyDoc({
    accounts: [account("acc-bank", "PEN", 11_520)],
    incomeSources: [{ id: "src-salary", name: "Sueldo", updatedAt: T0 }],
    movements: [income({ id: "mov-futuro", amountMinor: 290_000, date: "2026-09-25", accountId: "acc-bank", sourceId: "src-salary" })]
  });

  it("no cuenta un ingreso fechado adelante", () => {
    expect(accountViews(doc, "2026-09-20").find((a) => a.id === "acc-bank")?.balanceMinor).toBe(11_520);
  });

  it("y lo cuenta el día que llega", () => {
    expect(accountViews(doc, "2026-09-25").find((a) => a.id === "acc-bank")?.balanceMinor).toBe(301_520);
  });

  it("el patrimonio se lee con la misma fecha", () => {
    expect(netWorthView(doc, "2026-09-20")[0]?.minor).toBe(11_520);
    expect(netWorthView(doc, "2026-09-25")[0]?.minor).toBe(301_520);
  });
});

describe("cuotas de una compra", () => {
  it("una sola cuota se dice en singular", () => {
    const doc = demoDocument("profile-test", Date.UTC(2026, 6, 19), "2026-07-19");
    const card = doc.creditCards.find((item) => item.id === "card-visa")!;
    const plan = { amountMinor: 5_000, currency: "PEN", startMonth: "2026-08" };
    card.openingInstallments = [{ ...plan, id: "p1", label: "Última cuota", count: 1 }, { ...plan, id: "p3", label: "Tres", count: 3 }];

    const labels = new Map(commitmentsView(doc, 12, "2026-07-19").plans.map((entry) => [entry.label, entry.progressLabel]));
    expect(labels.get("Última cuota")).toBe("0 de 1 cuota pagada");
    expect(labels.get("Tres")).toBe("0 de 3 cuotas pagadas");
  });
});
