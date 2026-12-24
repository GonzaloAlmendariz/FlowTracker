// Reembolso desde «Añadir movimiento» (Gonzalo, 2026-12-24): cualquier gasto propio,
// a una cuenta o a la tarjeta con que se pagó, sin contar como ingreso.
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance, cardDebt, receivables, refundables, totals } from "../../data/selectors";
import { displayTransactions } from "../display";
import { movementMatcher } from "../movementSearch";

const taxi = { kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "transport", behavior: "flexible", amountMinor: 1_700, note: "Taxi" } as const;
const conGasto = (gasto: Record<string, unknown> = {}) => {
  const s = new FlowStore(new MemoryAdapter());
  expect(s.addMovement({ ...taxi, ...gasto } as Parameters<FlowStore["addMovement"]>[0])).toBe(true);
  return { s, id: s.getSnapshot().document.movements[0].id };
};
const doc = (s: FlowStore) => s.getSnapshot().document;

describe("registerRefund", () => {
  it("baja el gasto y sube la cuenta, sin sumar a los ingresos", () => {
    const { s, id } = conGasto();
    const antes = { saldo: accountBalance(doc(s), "acc-bank"), mes: totals(doc(s), "2026-07") };
    expect(s.registerRefund(id, { accountId: "acc-bank", amountMinor: 850, date: "2026-07-03", time: "10:30" })).toBe(true);
    const mes = totals(doc(s), "2026-07");
    expect(accountBalance(doc(s), "acc-bank")).toBe(antes.saldo + 850);
    expect(mes.incomeMinor).toEqual(antes.mes.incomeMinor);
    expect(mes.expenseAccrualMinor.PEN).toBe(antes.mes.expenseAccrualMinor.PEN! - 850);
    expect(doc(s).movements[0]).toMatchObject({ refundOf: id, categoryId: "transport", note: "Devolución de Taxi", time: "10:30" });
  });

  it("salda lo que otra persona debía", () => {
    const { s, id } = conGasto({ reimbursable: true, owedBy: "Rocco", owedMinor: 850 });
    expect(refundables(doc(s), "2026-07-05")[0]).toMatchObject({ movementId: id, leftMinor: 1_700, pendingMinor: 850, owedBy: "Rocco" });
    expect(s.registerRefund(id, { accountId: "acc-bank", amountMinor: 850, date: "2026-07-05", refundBy: "Rocco" })).toBe(true);
    expect(displayTransactions(doc(s))[0]).toMatchObject({ refund: true, refundBy: "Rocco", refundOfLabel: "Taxi" });
    expect(receivables(doc(s)).find((item) => item.movementId === id)?.pendingMinor).toBe(0);
    expect(doc(s).movements[0].note).toBe("Devolución de Rocco");
  });

  it("una compra con tarjeta se reembolsa a la tarjeta o a una cuenta", () => {
    const s = new FlowStore(new MemoryAdapter());
    s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", creditLimitMinor: 900_000, closingDay: 10, dueDay: 5, openingAsOf: "2025-01-01" });
    const card = doc(s).creditCards[0];
    expect(s.addMovement({ ...taxi, paymentMethod: "credit", accountId: undefined, cardId: card.id, cardCurrency: "PEN" } as Parameters<FlowStore["addMovement"]>[0])).toBe(true);
    const id = doc(s).movements[0].id;
    const deuda = cardDebt(doc(s), card.id, undefined, "PEN"), saldo = accountBalance(doc(s), "acc-bank");
    expect(s.registerRefund(id, { amountMinor: 700, date: "2026-07-04" })).toBe(true);
    expect(cardDebt(doc(s), card.id, undefined, "PEN")).toBe(deuda - 700);
    expect(s.registerRefund(id, { accountId: "acc-bank", amountMinor: 1_000, date: "2026-07-04" })).toBe(true);
    expect(cardDebt(doc(s), card.id, undefined, "PEN")).toBe(deuda - 700);
    expect(accountBalance(doc(s), "acc-bank")).toBe(saldo + 1_000);
  });

  it("rechaza más de lo que costó, una fecha anterior y un gasto a débito sin cuenta", () => {
    const { s, id } = conGasto();
    const n = doc(s).movements.length;
    expect(s.registerRefund(id, { accountId: "acc-bank", amountMinor: 1_701, date: "2026-07-04" })).toBe(false);
    expect(s.registerRefund(id, { accountId: "acc-bank", amountMinor: 100, date: "2026-07-02" })).toBe(false);
    expect(s.registerRefund(id, { amountMinor: 100, date: "2026-07-04" })).toBe(false);
    expect(doc(s).movements).toHaveLength(n);
  });

  it("un gasto reembolsado entero ya no se ofrece, y Deshacer lo devuelve", () => {
    const { s, id } = conGasto();
    const ofrecido = () => refundables(doc(s), "2026-07-05").some((item) => item.movementId === id);
    expect(ofrecido()).toBe(true);
    s.registerRefund(id, { accountId: "acc-bank", amountMinor: 1_700, date: "2026-07-04" });
    expect(ofrecido()).toBe(false);
    expect(refundables(doc(s), "2026-07-05").some((item) => item.movementId === doc(s).movements[0].id)).toBe(false);
    s.undo();
    expect(ofrecido()).toBe(true);
  });

  it("las filas dicen de qué gasto es y cuánto se devolvió", () => {
    const { s, id } = conGasto({ reimbursable: true, owedBy: "Rocco" });
    s.registerRefund(id, { accountId: "acc-bank", amountMinor: 850, date: "2026-07-04" });
    const filas = displayTransactions(doc(s));
    const reembolso = filas.find((tx) => tx.refundOf === id)!;
    expect(reembolso).toMatchObject({ refund: true, refundOfLabel: "Taxi" });
    expect(filas.find((tx) => tx.id === id)).toMatchObject({ refundedMinor: 850 });
    expect(movementMatcher("reembolso taxi", [])(reembolso)).toBe(true);
  });
});
