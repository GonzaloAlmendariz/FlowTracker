import { describe, expect, it } from "vitest";
import { buildMovementInput, cardOptions, displayTransactions, displayTrendWindow, mediumKeyLabel, mediumLabel } from "../display";
import type { Installments } from "../../data/model";
import { account, card, emptyDoc, expense, income } from "../../data/__tests__/helpers";
import { demoDocument } from "../../data/model";

describe("analysis trend windows", () => {
  const doc = emptyDoc({
    accounts: [account("a1")],
    movements: [
      income({ amountMinor: 485_000, date: "2026-02-01", accountId: "a1", sourceId: "salary" }),
      expense({ amountMinor: 90_000, date: "2026-07-02", accountId: "a1" }),
      expense({ amountMinor: 40_000, date: "2026-07-09", accountId: "a1", refundOf: "original" })
    ]
  });

  it("keeps every day in the selected month and nets refunds", () => {
    const window = displayTrendWindow(doc, "2026-07", "month", "2026-08-01");
    expect(window.points).toHaveLength(31);
    expect(window.points[1].expense).toBe(900);
    expect(window.points[8].expense).toBe(-400);
    expect(window.startDate).toBe("2026-07-01");
    expect(window.endDate).toBe("2026-07-31");
  });

  it("anchors a semester to the selected month and preserves empty months", () => {
    const window = displayTrendWindow(doc, "2026-07", "semester", "2026-08-01");
    expect(window.points).toHaveLength(6);
    expect(window.points.map((point) => point.income)).toEqual([4850, 0, 0, 0, 0, 0]);
    expect(window.points.map((point) => point.expense)).toEqual([0, 0, 0, 0, 0, 500]);
    expect(window.startDate).toBe("2026-02-01");
    expect(window.endDate).toBe("2026-07-31");
  });

  it("provides twelve calendar slots for the yearly horizon", () => {
    const window = displayTrendWindow(doc, "2026-07", "year", "2026-08-01");
    expect(window.points).toHaveLength(12);
    expect(window.points[0].month).toMatch(/ago\. 25/);
    expect(window.points.at(-1)?.month).toMatch(/jul\. 26/);
  });

  it("cuts an in-progress calendar month at today", () => {
    const window = displayTrendWindow(doc, "2026-07", "month", "2026-07-09");
    expect(window.points).toHaveLength(9);
    expect(window.points.at(-1)?.month).toBe("9");
    expect(window.endDate).toBe("2026-07-09");
  });

  it("uses the configured financial cycle and cuts it at today", () => {
    const custom = emptyDoc({
      preferences: { ...doc.preferences, startDayOfMonth: 25 },
      accounts: [account("a1")],
      movements: [
        income({ amountMinor: 100_000, date: "2026-06-25", accountId: "a1", sourceId: "salary" }),
        expense({ amountMinor: 20_000, date: "2026-07-19", accountId: "a1" }),
        expense({ amountMinor: 90_000, date: "2026-07-20", accountId: "a1" })
      ]
    });
    const window = displayTrendWindow(custom, "2026-07", "month", "2026-07-19");

    expect(window.startDate).toBe("2026-06-25");
    expect(window.endDate).toBe("2026-07-19");
    expect(window.points).toHaveLength(25);
    expect(window.points[0]).toMatchObject({ month: "25 jun.", income: 1_000 });
    expect(window.points.at(-1)).toMatchObject({ month: "19 jul.", expense: 200 });
    expect(window.points.reduce((sum, point) => sum + point.expense, 0)).toBe(200);
  });
});

describe("presentation labels", () => {
  it("never exposes internal payment-medium keys", () => {
    expect(mediumKeyLabel("cash")).toBe("Efectivo");
    expect(mediumLabel("cash")).toBe("Efectivo");
    expect(mediumKeyLabel("credit")).toBe("Crédito (tarjeta)");
    expect(mediumKeyLabel("debit")).toBe("Débito (cuenta)");
  });

  it("does not expose a contradictory debit medium on credit purchases", () => {
    const [transaction] = displayTransactions(emptyDoc({
      movements: [expense({ amountMinor: 10_000, paymentMethod: "credit", cardId: "card-1", paymentMedium: "debit-card" })]
    }));
    expect(transaction.paymentMethod).toBe("credit");
    expect(transaction.mediumLabel).toBeUndefined();
  });

  /* El punto 10 de Gonzalo: desde su libro personal, un gasto de la casa debe decir
   * de qué tipo fue. El dato viaja en `forHousehold.categoryLabel` para los DOS
   * medios, pero la fila sólo lo mostraba cuando la pierna era una transferencia
   * (débito). Con tarjeta la pierna es un gasto propio y la etiqueta se perdía,
   * dejando a la vista la categoría de respaldo «Para la casa». */
  it("lleva el tipo de gasto de la casa también cuando la pierna es un gasto con tarjeta", () => {
    const [transaction] = displayTransactions(emptyDoc({
      creditCards: [card("card-1")],
      categories: [{ id: "para-la-casa", name: "Para la casa", colorRole: "other", iconKey: "other", updatedAt: 1 }],
      movements: [expense({
        amountMinor: 8_800, paymentMethod: "credit", cardId: "card-1", categoryId: "para-la-casa",
        advanceFor: "casa", forHousehold: { profileId: "casa", categoryLabel: "Antonia" }
      })]
    }));
    expect(transaction.householdLabel).toBe("Antonia");
  });

  it("no inventa etiqueta de casa en un gasto que no es de la casa", () => {
    const [transaction] = displayTransactions(emptyDoc({
      movements: [expense({ amountMinor: 5_000, paymentMethod: "debit", accountId: "a1" })]
    }));
    expect(transaction.householdLabel).toBeUndefined();
  });

  it("keeps refunds positive in the display layer", () => {
    const [transaction] = displayTransactions(emptyDoc({
      movements: [expense({ amountMinor: 3_500, refundOf: "original" })]
    }));
    expect(transaction.amount).toBe(35);
    expect(transaction.refund).toBe(true);
    expect(transaction.refundOf).toBe("original");
  });

  it("preserves the movement currency instead of relabeling USD as PEN", () => {
    const [transaction] = displayTransactions(emptyDoc({
      accounts: [account("usd", "USD")],
      movements: [income({ amountMinor: 12_345, accountId: "usd", sourceId: "salary" })]
    }));
    expect(transaction).toMatchObject({ amount: 123.45, currency: "USD" });
  });

  it("offers one selectable expense lane per currency on a multi-currency card", () => {
    expect(cardOptions(emptyDoc({ creditCards: [card("multi", { currencies: ["PEN", "USD"] })] }))).toMatchObject([
      { id: "multi", currency: "PEN" }, { id: "multi", currency: "USD" }
    ]);
  });
});

describe("monthly cash journey", () => {
  it("anchors the demo salary at month start and reconciles the day-by-day ending balance", () => {
    const doc = demoDocument("profile-test", Date.UTC(2026, 6, 19), "2026-07-19");
    const salary = displayTransactions(doc).find((transaction) => transaction.incomeKind === "sueldo" && transaction.date.startsWith("2026-07"));
    const window = displayTrendWindow(doc, "2026-07", "month");
    const endingBalance = window.points.reduce((balance, point) => balance + point.income - point.expense, 0);

    expect(salary?.date).toBe("2026-07-01");
    expect(window.points[0].income).toBe(6_800);
    expect(window.points[1]).toMatchObject({ income: 900, expense: 284.6 });
    expect(endingBalance).toBe(5_348);
  });
});

describe("installments from the movement form", () => {
  const doc = emptyDoc({
    creditCards: [card("visa", { closingDay: 15, currency: "PEN" })],
    categories: []
  });
  const baseForm = {
    description: "Monitor",
    amount: "1350",
    type: "expense" as const,
    behavior: "flexible" as const,
    categoryId: "food",
    date: "2026-01-10",
    paymentMethod: "credit" as const,
    accountId: "",
    cardId: "visa",
    cardCurrency: "PEN",
    recurrence: "none" as const
  };

  it("records a plain credit purchase with no plan", () => {
    const input = buildMovementInput({ ...baseForm, installmentCount: 1 }, doc);
    expect("error" in input).toBe(false);
    expect((input as { installments?: unknown }).installments).toBeUndefined();
  });

  it("records CUOTAS SIN INTERESES when the interest field is left empty", () => {
    const input = buildMovementInput({ ...baseForm, installmentCount: 6, installmentInterest: "" }, doc);
    expect((input as { installments?: Installments }).installments).toEqual({
      count: 6,
      startMonth: "2026-01", // purchase on the 10th, statement closes on the 15th
      interestMinor: undefined
    });
  });

  it("records agreed interest when it is stated", () => {
    const input = buildMovementInput({ ...baseForm, installmentCount: 6, installmentInterest: "110" }, doc);
    expect((input as { installments?: Installments }).installments).toMatchObject({ count: 6, interestMinor: 11_000 });
  });

  it("starts the plan in the statement that first bills the purchase", () => {
    // Bought on the 20th, after the 15th close → the first quota bills in February.
    const input = buildMovementInput({ ...baseForm, date: "2026-01-20", installmentCount: 3 }, doc);
    expect((input as { installments?: Installments }).installments?.startMonth).toBe("2026-02");
  });

  it("rejects an unparseable interest instead of silently dropping it", () => {
    const input = buildMovementInput({ ...baseForm, installmentCount: 6, installmentInterest: "abc" }, doc);
    expect(input).toHaveProperty("error");
  });

  it("round-trips a plan back into the edit form", () => {
    const withPlan = emptyDoc({
      creditCards: [card("visa", { closingDay: 15 })],
      movements: [expense({ amountMinor: 135_000, date: "2026-01-10", paymentMethod: "credit", cardId: "visa", installments: { count: 6, startMonth: "2026-01" } })]
    });
    const [tx] = displayTransactions(withPlan);
    expect(tx?.installmentCount).toBe(6);
    expect(tx?.installmentInterestAmount).toBeUndefined(); // sin intereses stays empty in the form
  });
});

/* Medido el 2026-09-19: al abrir la edición de un gasto pagado en efectivo, el
 * diálogo mostraba «Cuenta sueldo» —la primera de la lista— y al guardar le
 * cambiaba la cuenta. Esta prueba separa dónde se pierde el dato: si pasa, el
 * gasto llega a la pantalla con su cuenta y el fallo es del diálogo. */
describe("un gasto de débito llega a la pantalla con su cuenta", () => {
  it("conserva accountId", () => {
    const [transaction] = displayTransactions(emptyDoc({
      accounts: [account("acc-bank"), account("acc-cash")],
      movements: [expense({ amountMinor: 8_500, paymentMethod: "debit", accountId: "acc-cash" })]
    }));
    expect(transaction.accountId).toBe("acc-cash");
  });
});
