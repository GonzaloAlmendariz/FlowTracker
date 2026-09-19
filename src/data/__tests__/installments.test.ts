// Installment purchases: the credit line is consumed on day one, but the statement
// bills one quota per month. These tests pin that distinction — it is the difference
// between "deuda total" and "pago de este mes", and the basis of Crédito › Compromisos.
import { describe, expect, it } from "vitest";
import { splitMinor } from "../money";
import {
  cardCharges,
  cardDebt,
  currentStatementBalance,
  futureInstallmentBalance,
  installmentOutlook,
  nextStatementAccruing
} from "../selectors";
import { validateMovement } from "../validate";
import { account, card, emptyDoc, expense, ref, transfer } from "./helpers";

describe("splitMinor", () => {
  it("splits into equal shares that sum back exactly", () => {
    expect(splitMinor(60_000, 6)).toEqual([10_000, 10_000, 10_000, 10_000, 10_000, 10_000]);
  });

  it("lets the final share absorb the remainder", () => {
    const shares = splitMinor(146_000, 6);
    expect(shares).toHaveLength(6);
    expect(shares.slice(0, 5)).toEqual([24_333, 24_333, 24_333, 24_333, 24_333]);
    expect(shares.at(-1)).toBe(24_335);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(146_000);
  });

  it.each([[1], [2], [3], [7], [12], [24], [36]])("never loses a céntimo across %i quotas", (parts) => {
    for (const total of [1, 99, 100_001, 135_000, 999_999]) {
      expect(splitMinor(total, parts).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });

  it("rejects a non-positive or fractional part count", () => {
    expect(splitMinor(1000, 0)).toEqual([]);
    expect(splitMinor(1000, 2.5)).toEqual([]);
  });
});

// S/1350 in 6 quotas with S/110 of agreed interest, purchased 10 Jan, first quota
// billing in February. Statement closes on the 15th.
const installmentDoc = () =>
  emptyDoc({
    creditCards: [card("visa", { closingDay: 15, dueDay: 5, creditLimitMinor: 1_000_000 })],
    movements: [
      expense({
        id: "mov-laptop",
        amountMinor: 135_000,
        date: "2026-01-10",
        paymentMethod: "credit",
        cardId: "visa",
        note: "Monitor",
        installments: { count: 6, startMonth: "2026-02", interestMinor: 11_000 }
      })
    ]
  });

const TODAY = "2026-04-20"; // three quotas billed (Feb, Mar, Apr); next close is 15 May

describe("installment billing", () => {
  it("bills one quota per statement, not the whole purchase", () => {
    const doc = installmentDoc();
    // Before the fix this returned the full 135_000 — the amount the bank never charges at once.
    expect(currentStatementBalance(doc, "visa", TODAY)).toBe(24_333 * 3);
  });

  it("counts the agreed interest as debt from day one", () => {
    const doc = installmentDoc();
    expect(cardDebt(doc, "visa")).toBe(146_000);
  });

  it("consumes the whole credit line on the purchase date", () => {
    const doc = installmentDoc();
    // The line is reserved in full even though only three quotas have been billed.
    expect(cardDebt(doc, "visa", "2026-01-31")).toBe(146_000);
  });

  it("splits the debt into this month, next statement and future quotas", () => {
    const doc = installmentDoc();
    expect(currentStatementBalance(doc, "visa", TODAY)).toBe(72_999);
    expect(nextStatementAccruing(doc, "visa", TODAY)).toBe(24_333);
    expect(futureInstallmentBalance(doc, "visa", TODAY)).toBe(48_668);
  });

  /* Crédito enseña DOS cifras de cuotas pendientes en dos pestañas, y son
   * distintas a propósito: «Cuotas futuras» (Resumen) corta en el próximo CIERRE
   * y «Ya comprometido» (Compromisos) corta HOY, así que incluye la cuota que cae
   * en el próximo estado. Hasta el 2026-09-19 las dos se describían igual —«aún
   * sin facturar»—, lo que hacía la más grande literalmente falsa. Esta prueba
   * fija la relación entre ambas para que la diferencia siga siendo explicable. */
  it("lo comprometido incluye exactamente una cuota más que las cuotas futuras", () => {
    const doc = installmentDoc();
    const committed = installmentOutlook(doc, TODAY.slice(0, 7), 12, TODAY).committedMinorByCurrency.PEN ?? 0;
    const future = futureInstallmentBalance(doc, "visa", TODAY);
    const nextQuota = nextStatementAccruing(doc, "visa", TODAY);

    expect(committed).toBe(future + nextQuota);
  });

  it("reconciles: debt = this month + next statement + future quotas", () => {
    const doc = installmentDoc();
    for (const today of ["2026-01-20", "2026-02-20", "2026-04-20", "2026-06-01", "2026-08-01"]) {
      const debt = cardDebt(doc, "visa");
      const parts =
        currentStatementBalance(doc, "visa", today) +
        nextStatementAccruing(doc, "visa", today) +
        futureInstallmentBalance(doc, "visa", today);
      expect(parts).toBe(debt);
    }
  });

  it("leaves a plain purchase billing in a single statement", () => {
    const doc = emptyDoc({
      creditCards: [card("visa", { closingDay: 15 })],
      movements: [expense({ amountMinor: 20_000, date: "2026-04-02", paymentMethod: "credit", cardId: "visa" })]
    });
    expect(currentStatementBalance(doc, "visa", TODAY)).toBe(20_000);
    expect(futureInstallmentBalance(doc, "visa", TODAY)).toBe(0);
    expect(nextStatementAccruing(doc, "visa", TODAY)).toBe(0);
  });

  it("nets a payment against the closed statement without touching future quotas", () => {
    const doc = installmentDoc();
    doc.movements.push(
      transfer({ amountMinor: 50_000, date: "2026-04-05", from: ref("account", "acc"), to: ref("card", "visa") })
    );
    expect(currentStatementBalance(doc, "visa", TODAY)).toBe(72_999 - 50_000);
    expect(futureInstallmentBalance(doc, "visa", TODAY)).toBe(48_668);
    expect(cardDebt(doc, "visa")).toBe(96_000);
  });

  it("emits one billable line per quota, in billing order", () => {
    const charges = cardCharges(installmentDoc(), "visa");
    expect(charges).toHaveLength(6);
    expect(charges.map((c) => c.billedOn)).toEqual([
      "2026-02-15",
      "2026-03-15",
      "2026-04-15",
      "2026-05-15",
      "2026-06-15",
      "2026-07-15"
    ]);
    expect(charges[0]?.installment).toEqual({ index: 1, count: 6 });
  });
});

describe("installmentOutlook", () => {
  it("reports what is still committed and when it lands", () => {
    const outlook = installmentOutlook(installmentDoc(), "2026-04", 12, TODAY);
    expect(outlook.committedMinorByCurrency).toEqual({ PEN: 73_001 });
    expect(outlook.byMonth).toEqual([
      { month: "2026-05", currency: "PEN", amountMinor: 24_333, planCount: 1 },
      { month: "2026-06", currency: "PEN", amountMinor: 24_333, planCount: 1 },
      { month: "2026-07", currency: "PEN", amountMinor: 24_335, planCount: 1 }
    ]);
  });

  it("tracks progress through a plan", () => {
    const [plan] = installmentOutlook(installmentDoc(), "2026-04", 12, TODAY).plans;
    expect(plan).toMatchObject({
      label: "Monitor",
      cardName: "visa",
      count: 6,
      paidCount: 3,
      perInstallmentMinor: 24_333,
      financedMinor: 146_000,
      interestMinor: 11_000,
      remainingMinor: 73_001,
      nextDueMonth: "2026-05"
    });
  });

  it("counts every pending quota even beyond the chart horizon", () => {
    const doc = emptyDoc({
      creditCards: [card("visa", { closingDay: 15 })],
      movements: [
        expense({
          amountMinor: 240_000,
          date: "2026-01-10",
          paymentMethod: "credit",
          cardId: "visa",
          installments: { count: 24, startMonth: "2026-02" }
        })
      ]
    });
    const outlook = installmentOutlook(doc, "2026-04", 6, TODAY);
    // The chart window is Apr–Sep, but April's quota billed on the 15th, so only the
    // five still-pending months are plotted.
    expect(outlook.byMonth.map((m) => m.month)).toEqual(["2026-05", "2026-06", "2026-07", "2026-08", "2026-09"]);
    expect(outlook.committedMinorByCurrency.PEN).toBe(210_000); // 21 pending quotas of 10_000
    expect(outlook.plans[0]?.paidCount).toBe(3);
  });

  it("keeps currencies apart", () => {
    const doc = emptyDoc({
      creditCards: [card("visa", { closingDay: 15, currencies: ["PEN", "USD"] })],
      movements: [
        expense({ amountMinor: 60_000, date: "2026-01-10", paymentMethod: "credit", cardId: "visa", installments: { count: 6, startMonth: "2026-02" } }),
        expense({ amountMinor: 12_000, date: "2026-01-10", paymentMethod: "credit", cardId: "visa", cardCurrency: "USD", installments: { count: 6, startMonth: "2026-02" } })
      ]
    });
    const outlook = installmentOutlook(doc, "2026-04", 12, TODAY);
    expect(outlook.committedMinorByCurrency).toEqual({ PEN: 30_000, USD: 6_000 });
  });

  it("ignores a card with no installment plans", () => {
    const doc = emptyDoc({
      creditCards: [card("visa")],
      movements: [expense({ amountMinor: 5_000, date: "2026-04-02", paymentMethod: "credit", cardId: "visa" })]
    });
    expect(installmentOutlook(doc, "2026-04", 12, TODAY)).toMatchObject({ plans: [], byMonth: [], committedMinorByCurrency: {} });
  });
});

describe("cuotas sin intereses", () => {
  // The common promo here: N quotas that add up EXACTLY to the purchase price.
  const freeDoc = () =>
    emptyDoc({
      creditCards: [card("visa", { closingDay: 15, creditLimitMinor: 1_000_000 })],
      movements: [
        expense({
          id: "mov-tv",
          amountMinor: 120_000,
          date: "2026-01-10",
          paymentMethod: "credit",
          cardId: "visa",
          note: "Televisor",
          installments: { count: 12, startMonth: "2026-02" }
        })
      ]
    });

  it("charges no more than the purchase price", () => {
    expect(cardDebt(freeDoc(), "visa")).toBe(120_000);
  });

  it("splits the price evenly with nothing added", () => {
    const charges = cardCharges(freeDoc(), "visa");
    expect(charges).toHaveLength(12);
    expect(charges.every((charge) => charge.amountMinor === 10_000)).toBe(true);
    expect(charges.reduce((sum, charge) => sum + charge.amountMinor, 0)).toBe(120_000);
  });

  it("reports zero pending interest", () => {
    const outlook = installmentOutlook(freeDoc(), "2026-04", 12, TODAY);
    expect(outlook.interestMinorByCurrency).toEqual({ PEN: 0 });
    expect(outlook.plans[0]).toMatchObject({ interestMinor: 0, count: 12, paidCount: 3 });
  });

  it("still reconciles the three parts of the debt", () => {
    const doc = freeDoc();
    const parts =
      currentStatementBalance(doc, "visa", TODAY) +
      nextStatementAccruing(doc, "visa", TODAY) +
      futureInstallmentBalance(doc, "visa", TODAY);
    expect(parts).toBe(cardDebt(doc, "visa"));
  });

  it("keeps an interest-free plan out of the revolving balance all the same", () => {
    // The quotas are not revolving credit even though they cost nothing extra.
    const doc = freeDoc();
    expect(futureInstallmentBalance(doc, "visa", TODAY)).toBe(80_000); // 8 quotas after the next close
  });
});

describe("installments belong to credit only", () => {
  const doc = () =>
    emptyDoc({
      accounts: [account("acc-bank")],
      creditCards: [card("visa", { closingDay: 15 })],
      categories: [{ id: "food", name: "Alimentación", colorRole: "food", iconKey: "food", updatedAt: 0 }]
    });

  it("rejects a debit expense paid in quotas", () => {
    // Debit money leaves the account once — there is no statement to split it across.
    const res = validateMovement(
      { kind: "expense", amountMinor: 120_000, date: "2026-01-10", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", installments: { count: 12, startMonth: "2026-02" } },
      doc()
    );
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.errors[0]).toBe("Solo un gasto con tarjeta de crédito puede pagarse en cuotas.");
  });

  it("accepts the same plan on a credit card", () => {
    const res = validateMovement(
      { kind: "expense", amountMinor: 120_000, date: "2026-01-10", paymentMethod: "credit", cardId: "visa", categoryId: "food", behavior: "flexible", installments: { count: 12, startMonth: "2026-02" } },
      doc()
    );
    expect(res.ok).toBe(true);
  });

  it("rejects negative agreed interest", () => {
    const res = validateMovement(
      { kind: "expense", amountMinor: 120_000, date: "2026-01-10", paymentMethod: "credit", cardId: "visa", categoryId: "food", behavior: "flexible", installments: { count: 6, startMonth: "2026-02", interestMinor: -100 } },
      doc()
    );
    expect(res.ok).toBe(false);
  });
});
