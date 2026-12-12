/* «Pagar tarjeta» proponía la primera cuenta del libro; Gonzalo paga todas
 * sus tarjetas desde la cuenta donde le llega el sueldo (2026-10-03). La
 * propuesta lee lo que ya hizo: el último pago a esa tarjeta, o la cuenta del
 * ingreso fijo. No supone nada que el libro no diga. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../repository";
import { lastAccountActivity, suggestedPaymentAccount } from "../selectors";

const libro = () => {
  const store = new FlowStore(new MemoryAdapter());
  expect(store.upsertAccount({ name: "Cuenta soles", currency: "PEN" })).toBe(true);
  expect(store.upsertAccount({ name: "Cuenta sueldo", currency: "PEN" })).toBe(true);
  expect(store.upsertCard({ name: "Visa Oro", currency: "PEN", creditLimitMinor: 55_000, closingDay: 4, dueDay: 1 })).toBe(true);
  const doc = () => store.getSnapshot().document;
  const id = (name: string) => doc().accounts.find((a) => a.name === name)!.id;
  return { store, doc, card: doc().creditCards[0]!.id, soles: id("Cuenta soles"), sueldo: id("Cuenta sueldo") };
};

describe("la cuenta que propone «Pagar tarjeta»", () => {
  it("sin pagos ni ingreso fijo no propone nada", () => {
    const { doc, card } = libro();
    expect(suggestedPaymentAccount(doc(), card, "PEN")).toBeUndefined();
  });

  it("sin pagos, propone la cuenta donde llega el ingreso fijo", () => {
    const { store, doc, card, sueldo } = libro();
    expect(store.upsertRecurringRule({ label: "Sueldo", type: "income", amountMinor: 310_000, cadence: "monthly", dueDay: 25, accountId: sueldo, sourceId: doc().incomeSources[0]!.id, startDate: "2026-09-25" } as never)).toBe(true);
    expect(suggestedPaymentAccount(doc(), card, "PEN")).toBe(sueldo);
  });

  it("con pagos, propone la cuenta del último, y no la de otra moneda", () => {
    const { store, doc, card, soles, sueldo } = libro();
    const source = doc().incomeSources[0]!.id;
    for (const account of [soles, sueldo]) expect(store.addMovement({ kind: "income", amountMinor: 100_000, date: "2026-09-25", accountId: account, sourceId: source })).toBe(true);
    const category = doc().categories.find((c) => c.deletedAt == null)!.id;
    expect(store.addMovement({ kind: "expense", amountMinor: 5_000, date: "2026-09-20", paymentMethod: "credit", cardId: card, categoryId: category, behavior: "flexible" })).toBe(true);
    expect(store.addMovement({ kind: "transfer", amountMinor: 1_000, date: "2026-09-26", from: { kind: "account", id: sueldo }, to: { kind: "card", id: card } })).toBe(true);
    expect(store.addMovement({ kind: "transfer", amountMinor: 1_000, date: "2026-09-28", from: { kind: "account", id: soles }, to: { kind: "card", id: card } })).toBe(true);
    expect(suggestedPaymentAccount(doc(), card, "PEN")).toBe(soles);
    expect(suggestedPaymentAccount(doc(), card, "USD")).toBeUndefined();
  });
});

// Estudio, 2026-10-03: Efectivo con S/ 500 desde el 10 set., sin que nada dijera desde cuándo.
describe("el último movimiento de una cuenta", () => {
  it("es su saldo inicial si nunca se movió, y el último movimiento que la toca si sí", () => {
    const { store, doc, card, soles, sueldo } = libro();
    expect(lastAccountActivity(doc(), soles)).toBe(doc().accounts.find((a) => a.id === soles)!.openingAsOf);
    const source = doc().incomeSources[0]!.id;
    const category = doc().categories.find((c) => c.deletedAt == null)!.id;
    expect(store.addMovement({ kind: "income", amountMinor: 100_000, date: "2026-09-25", accountId: soles, sourceId: source })).toBe(true);
    expect(store.addMovement({ kind: "expense", amountMinor: 5_000, date: "2026-09-30", paymentMethod: "credit", cardId: card, categoryId: category, behavior: "flexible" })).toBe(true);
    expect(store.addMovement({ kind: "transfer", amountMinor: 1_000, date: "2026-09-28", from: { kind: "account", id: soles }, to: { kind: "account", id: sueldo } })).toBe(true);
    // El consumo con tarjeta no toca la cuenta; la transferencia del 28 sí.
    expect(lastAccountActivity(doc(), soles)).toBe("2026-09-28");
    expect(lastAccountActivity(doc(), sueldo)).toBe("2026-09-28");
  });
});
