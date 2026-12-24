/* Dos diferencias que la app se inventaba al cuadrar una deuda con el banco. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance, cardCheckpointViews, cardDebt, loanBalance, unrecordedGaps } from "../../data/selectors";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-10T17:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });
const libro = () => {
  const store = new FlowStore(new MemoryAdapter());
  const doc = () => store.getSnapshot().document;
  store.upsertAccount({ ...doc().accounts.find((a) => a.id === "acc-bank")!, openingAsOf: "2026-09-01", openingBalanceMinor: 500_000 });
  return { store, doc };
};
const pasaUnRato = () => vi.advanceTimersByTime(60_000);

describe("cuadrar una tarjeta después de devolver una compra en cuotas", () => {
  it("el interés que ya no se cobra no aparece como una diferencia sin registrar", () => {
    const { store, doc } = libro();
    store.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 900_000, closingDay: 5, dueDay: 20, openingDebtMinor: 0, openingAsOf: "2026-09-01" } as never);
    const cardId = doc().creditCards[0]!.id;
    expect(store.addMovement({ kind: "expense", amountMinor: 60_000, date: "2026-12-08", paymentMethod: "credit", cardId, cardCurrency: "PEN", categoryId: "food", behavior: "flexible", installments: { count: 6, startMonth: "2027-01", interestMinor: 3_000 } })).toBe(true);
    pasaUnRato();
    expect(store.refundCardPurchase(doc().movements[0]!.id, { amountMinor: 60_000, date: "2026-12-10" })).toBe(true);
    pasaUnRato();
    expect(cardDebt(doc(), cardId)).toBe(0);
    expect(store.retakeFrom({ cards: [{ id: cardId, debtMinorByCurrency: { PEN: 1_000 } }] })).toBe(true);
    expect(cardCheckpointViews(doc(), cardId)[0]).toMatchObject({ computedMinor: 0, gapMinor: 1_000 });
    expect(unrecordedGaps(doc()).map((gap) => gap.amountMinor)).toEqual([1_000]);
  });
});

describe("un pago de préstamo que el saldo del banco ya incluía", () => {
  it("tampoco descuenta otra vez los intereses que se pagaron con él", () => {
    const { store, doc } = libro();
    store.upsertLoan({ name: "Moto", currency: "PEN", openingBalanceMinor: 20_000, installmentMinor: 10_000, dueDay: 15, openingAsOf: "2026-11-20" });
    const loanId = doc().loans!.at(-1)!.id;
    store.retakeFrom({ accounts: [{ id: "acc-bank", balanceMinor: 400_000 }] });
    pasaUnRato();
    expect(store.payLoan({ kind: "transfer", amountMinor: 20_000, date: "2026-12-10", inBalance: true, from: { kind: "account", id: "acc-bank" }, to: { kind: "loan", id: loanId } }, { over: { amountMinor: 1_500, categoryId: "other" } })).toBe(true);
    expect(accountBalance(doc(), "acc-bank")).toBe(400_000);
    expect(loanBalance(doc(), loanId)).toBe(0);
    expect(doc().movements.filter((m) => m.kind === "expense").map((m) => m.amountMinor)).toEqual([1_500]);
  });
});

describe("anular un acuerdo cuando la tarjeta ya se ajustó", () => {
  it("pide quitar el ajuste: si no, la deuda desaparecía de los dos lados", () => {
    const { store, doc } = libro();
    store.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 900_000, closingDay: 5, dueDay: 20, openingDebtMinor: 80_000, openingAsOf: "2026-09-01" } as never);
    const cardId = doc().creditCards[0]!.id;
    expect(store.recordAgreement({ name: "Acuerdo", currency: "PEN", cardIds: [cardId], stage: { on: "2026-12-10", form: "cuotas", owedMinor: 80_000, dues: [{ date: "2027-01-10", amountMinor: 40_000 }, { date: "2027-02-10", amountMinor: 40_000 }] } })).toBe(true);
    const loanId = doc().loans!.at(-1)!.id;
    pasaUnRato();
    expect(store.retakeFrom({ cards: [{ id: cardId, debtMinorByCurrency: { PEN: 0 } }] })).toBe(true);
    expect(store.voidAgreement(loanId)).toBe(false);
    expect(store.removeCheckpoint(doc().creditCards.find((card) => card.id === cardId)!.checkpoints![0]!.id)).toBe(true);
    expect(store.voidAgreement(loanId)).toBe(true);
    expect(cardDebt(doc(), cardId)).toBe(80_000);
  });
});
