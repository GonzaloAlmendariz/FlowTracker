// Cost of carrying a card. Every reading is arithmetic on the user's OWN contractual
// figures; nothing is assumed when a rate is missing.
import { describe, expect, it } from "vitest";
import { creditCostReading, monthlyRateFromAnnual, simulatePayoff } from "../selectors";
import { card, emptyDoc, expense } from "./helpers";

describe("monthlyRateFromAnnual", () => {
  it("compounds the TEA instead of dividing it by twelve", () => {
    // 89.9% TEA → ~5.49% monthly, NOT 7.49% (89.9/12).
    expect(monthlyRateFromAnnual(89.9) * 100).toBeCloseTo(5.4898, 3);
  });

  it("round-trips: twelve monthly periods reproduce the annual rate", () => {
    for (const tea of [12, 45, 89.9, 120]) {
      expect(((1 + monthlyRateFromAnnual(tea)) ** 12 - 1) * 100).toBeCloseTo(tea, 6);
    }
  });

  it("is zero for a zero rate", () => {
    expect(monthlyRateFromAnnual(0)).toBe(0);
  });
});

describe("simulatePayoff", () => {
  it("clears a balance when the minimum outruns the interest", () => {
    const payoff = simulatePayoff(100_000, monthlyRateFromAnnual(89.9), 10);
    expect(payoff.amortizes).toBe(true);
    expect(payoff.months).toBeGreaterThan(1);
    expect(payoff.totalInterestMinor).toBeGreaterThan(0);
    // Everything owed eventually gets paid: principal + the interest accrued along the way.
    expect(payoff.totalPaidMinor).toBe(100_000 + payoff.totalInterestMinor);
  });

  it("reports no amortization when the minimum never covers the interest", () => {
    // 5.46% monthly interest against a 3% minimum: the balance grows every month.
    const payoff = simulatePayoff(100_000, monthlyRateFromAnnual(89.9), 3);
    expect(payoff.amortizes).toBe(false);
  });

  it("costs more and takes longer at a higher rate", () => {
    const cheap = simulatePayoff(100_000, monthlyRateFromAnnual(20), 10);
    const dear = simulatePayoff(100_000, monthlyRateFromAnnual(90), 10);
    expect(dear.months).toBeGreaterThan(cheap.months);
    expect(dear.totalInterestMinor).toBeGreaterThan(cheap.totalInterestMinor);
  });

  it("settles immediately at a zero rate with a full payment", () => {
    expect(simulatePayoff(100_000, 0, 100)).toMatchObject({ months: 1, totalInterestMinor: 0, totalPaidMinor: 100_000 });
  });

  it("treats an already-clear balance as nothing to pay", () => {
    expect(simulatePayoff(0, monthlyRateFromAnnual(89.9), 5)).toMatchObject({ months: 0, amortizes: true });
  });
});

describe("creditCostReading", () => {
  const docWith = (over: Parameters<typeof card>[1] = {}) =>
    emptyDoc({
      creditCards: [card("visa", { closingDay: 15, openingDebtMinor: 100_000, ...over })],
      movements: []
    });

  it("degrades to the balance alone when no rate is stated", () => {
    const reading = creditCostReading(docWith(), "visa", "PEN", "2026-04-20");
    expect(reading).toMatchObject({ revolvingMinor: 100_000 });
    expect(reading?.annualRatePercent).toBeUndefined();
    expect(reading?.monthlyInterestMinor).toBeUndefined();
    expect(reading?.payoff).toBeUndefined();
  });

  it("prices one month of carrying the balance", () => {
    const reading = creditCostReading(docWith({ annualRatePercent: 89.9 }), "visa", "PEN", "2026-04-20");
    expect(reading?.monthlyInterestMinor).toBe(Math.round(100_000 * monthlyRateFromAnnual(89.9)));
    // Sin un porcentaje declarado, la ruta usa la fórmula de la SBS (dic. 2026).
    expect(reading?.minimumSource).toBe("estimado");
    expect(reading?.payoff?.amortizes).toBe(true);
  });

  it("adds the payoff horizon once a minimum is stated", () => {
    const reading = creditCostReading(
      docWith({ annualRatePercent: 89.9, minimumPaymentPercent: 10 }),
      "visa",
      "PEN",
      "2026-04-20"
    );
    expect(reading?.payoff?.amortizes).toBe(true);
    expect(reading?.minimumPaymentMinor).toBe(10_000);
  });

  it("excludes agreed installments from the revolving balance", () => {
    // Those quotas carry their own pactado interest; charging revolving interest on
    // them again would double-count the cost.
    const doc = emptyDoc({
      creditCards: [card("visa", { closingDay: 15, annualRatePercent: 89.9 })],
      movements: [
        expense({
          amountMinor: 135_000,
          date: "2026-01-10",
          paymentMethod: "credit",
          cardId: "visa",
          installments: { count: 6, startMonth: "2026-02", interestMinor: 11_000 }
        })
      ]
    });
    const reading = creditCostReading(doc, "visa", "PEN", "2026-04-20");
    // Debt is 146_000; 48_668 of it bills after the next close, so it is not revolving.
    expect(reading?.revolvingMinor).toBe(146_000 - 48_668);
  });

  it("returns null for an unknown card", () => {
    expect(creditCostReading(emptyDoc(), "nope")).toBeNull();
  });
});

import { paymentCost } from "../selectors";
describe("paymentCost (fase 6)", () => {
  it("pagar todo el estado no deja intereses", () => {
    expect(paymentCost(100000, 100000, 80)).toEqual({ unpaidMinor: 0, interestMinor: 0 });
    expect(paymentCost(100000, 150000, 80)).toEqual({ unpaidMinor: 0, interestMinor: 0 });
  });
  it("lo que queda del estado genera la tasa mensual de la TEA", () => {
    const { unpaidMinor, interestMinor } = paymentCost(100000, 10000, 80);
    expect(unpaidMinor).toBe(90000);
    // TEA 80 % → TEM ≈ 5.02 %
    expect(interestMinor).toBe(Math.round(90000 * ((1.8 ** (1 / 12)) - 1)));
  });
  it("sin TEA no inventa un costo", () => {
    expect(paymentCost(100000, 0)).toEqual({ unpaidMinor: 100000 });
  });
});
