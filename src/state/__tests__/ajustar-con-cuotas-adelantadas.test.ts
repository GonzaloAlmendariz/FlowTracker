/* Ajustar la deuda de una tarjeta no trae de vuelta las cuotas que un pago ya
 * había quitado. Volvían todas y, como no cabían en la deuda declarada, el
 * próximo pago salía en cero. */
import { describe, expect, it } from "vitest";
import { addMonths } from "../../data/dates";
import type { ProfileDocument } from "../../data/model";
import { cardDebt, currentStatementBalance, installmentOutlook, nextStatementAccruing } from "../../data/selectors";
import { account, card, emptyDoc, expense } from "../../data/__tests__/helpers";
import { retakenDocument } from "../retake";

const HOY = "2027-01-10";
/** S/ 1,000.00 en diez cuotas desde diciembre y un pago el 5 de enero. */
const libro = (pagoMinor: number, sueltoMinor = 0): ProfileDocument => emptyDoc({
  accounts: [account("banco", "PEN", 1_000_000)],
  creditCards: [card("visa", { closingDay: 20, dueDay: 5, openingAsOf: "2026-10-01" })],
  movements: [
    expense({ id: "compra", amountMinor: 100_000, date: "2026-12-10", paymentMethod: "credit", cardId: "visa", accountId: undefined, installments: { count: 10, startMonth: "2026-12" } }),
    ...(sueltoMinor ? [expense({ id: "suelto", amountMinor: sueltoMinor, date: "2027-01-02", paymentMethod: "credit", cardId: "visa", accountId: undefined })] : []),
    { kind: "transfer", id: "pago", amountMinor: pagoMinor, date: "2027-01-05", from: { kind: "account", id: "banco" }, to: { kind: "card", id: "visa" }, createdAt: 5, updatedAt: 5 }
  ]
});
const ajustado = (doc: ProfileDocument, deudaMinor: number, fecha = HOY): ProfileDocument => {
  let n = 0;
  return retakenDocument(doc, { cards: [{ id: "visa", debtMinorByCurrency: { PEN: deudaMinor }, statementMinorByCurrency: { PEN: currentStatementBalance(doc, "visa", fecha, "PEN") } }] }, fecha, Date.parse(`${fecha}T12:00:00Z`), (prefix) => `${prefix}-${fecha}-${n += 1}`);
};
const calendario = (doc: ProfileDocument) => Array.from({ length: 10 }, (_, mes) => nextStatementAccruing(doc, "visa", addMonths(HOY, mes), "PEN"));

describe("ajustar la deuda de una tarjeta con cuotas adelantadas", () => {
  it.each([[30_000, 0], [30_000, 5_000], [50_000, 0], [50_000, 5_000], [90_000, 0]])("con un pago de %i y %i sin cuotas, la misma deuda deja los mismos pagos", (pago, suelto) => {
    const antes = libro(pago, suelto);
    const despues = ajustado(antes, cardDebt(antes, "visa"));
    expect(cardDebt(despues, "visa")).toBe(cardDebt(antes, "visa"));
    expect(calendario(despues)).toEqual(calendario(antes));
    // Y otra vez, sobre el ajuste anterior.
    expect(calendario(ajustado(despues, cardDebt(antes, "visa"), "2027-01-11"))).toEqual(calendario(antes));
    const cuotas = (doc: ProfileDocument) => installmentOutlook(doc, "2027-01", 12, HOY).plans[0]!;
    expect(cuotas(despues).prepaidCount).toBe(cuotas(antes).prepaidCount);
    expect(cuotas(despues).remainingMinor).toBe(cuotas(antes).remainingMinor);
  });

  it("un adelanto que no se registró sale de las últimas cuotas y la próxima sigue por pagar", () => {
    const doc = ajustado(libro(10_000), 40_000);
    expect(cardDebt(doc, "visa")).toBe(40_000);
    expect(calendario(doc)).toEqual([10_000, 10_000, 10_000, 10_000, 0, 0, 0, 0, 0, 0]);
  });
});

/* Con menos de dos cuotas por facturar, el exceso queda a favor en vez de quitar
 * cuotas. Pero si el pago cancela la tarjeta, no queda ninguna por pagar. */
describe("pagar toda la deuda de una tarjeta", () => {
  const pagarTodo = (doc: ProfileDocument): ProfileDocument => ({
    ...doc, movements: [...doc.movements, { kind: "transfer", id: "todo", amountMinor: cardDebt(doc, "visa"), date: HOY, from: { kind: "account", id: "banco" }, to: { kind: "card", id: "visa" }, createdAt: Date.parse(`${HOY}T18:00:00Z`), updatedAt: 1 }]
  });
  const pendientes = (doc: ProfileDocument) => installmentOutlook(doc, "2027-01", 12, HOY).plans.reduce((sum, plan) => sum + plan.remainingMinor + plan.billedMinor, 0);

  it("con dos cuotas por facturar no deja ninguna pendiente", () => {
    const doc = pagarTodo(libro(80_000));
    expect(cardDebt(doc, "visa")).toBe(0);
    expect(pendientes(libro(80_000))).toBe(20_000);
    expect(pendientes(doc)).toBe(0);
  });

  it("tampoco la del estado abierto cuando la deuda se había ajustado", () => {
    const antes = ajustado(libro(80_000), 20_000);
    expect(pendientes(antes)).toBe(20_000);
    expect(pendientes(pagarTodo(antes))).toBe(0);
  });
});
