import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { validateDocumentIntegrity, type MovementInput } from "../../data/validate";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-24T15:00:00Z")); });
afterEach(() => vi.useRealTimers());

const preparado = () => {
  const s = new FlowStore(new MemoryAdapter());
  for (const id of ["a", "b"]) s.upsertAccount({ id, name: `Cuenta ${id}`, currency: "PEN", openingBalanceMinor: id === "a" ? 100_000 : 0, openingAsOf: "2026-12-01" });
  for (const id of ["cine", "libros"]) s.upsertCategory({ id, name: `${id} de prueba` });
  return { s, doc: () => s.getSnapshot().document, mov: (id: string) => s.getSnapshot().document.movements.find((m) => m.id === id)! };
};
const gasto = (over: Partial<Extract<MovementInput, { kind: "expense" }>>): MovementInput =>
  ({ kind: "expense", amountMinor: 5_000, date: "2026-12-10", paymentMethod: "debit", accountId: "b", categoryId: "cine", behavior: "flexible", ...over });

describe("el historial de algo ya retirado se puede corregir", () => {
  it("una compra y un pago de una tarjeta retirada", () => {
    const { s, mov } = preparado();
    s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", closingDay: 15, dueDay: 3, openingAsOf: "2026-12-01" });
    s.addMovement(gasto({ paymentMethod: "credit", accountId: undefined, cardId: "visa" }), { id: "compra" });
    const pago: MovementInput = { kind: "transfer", amountMinor: 5_000, date: "2026-12-11", from: { kind: "account", id: "a" }, to: { kind: "card", id: "visa" } };
    s.addMovement(pago, { id: "pago" });
    expect(s.removeCard("visa")).toBe(true);
    expect(s.recategorizeMovement("compra", "libros")).toBe(true);
    expect(s.recategorizeMovements(["compra"], "cine")).toEqual({ changed: 1, skipped: 0 });
    expect(s.editMovement("pago", { ...pago, note: "Pago de diciembre" })).toBe(true);
    expect([mov("compra"), mov("pago")]).toMatchObject([{ categoryId: "cine", cardId: "visa" }, { note: "Pago de diciembre" }]);
    // Lo nuevo sigue sin poder entrar a la tarjeta retirada.
    expect(s.addMovement(gasto({ paymentMethod: "credit", accountId: undefined, cardId: "visa" }))).toBeFalsy();
  });

  it("gastos de una cuenta archivada: con devolución, de a varios y al fusionarlos", () => {
    const { s, doc, mov } = preparado();
    s.addMovement(gasto({}), { id: "compra" });
    s.addMovement(gasto({ refundOf: "compra" } as never), { id: "devolucion" });
    s.addMovement(gasto({ amountMinor: 1_000 }), { id: "uno" });
    s.addMovement(gasto({ amountMinor: 2_000 }), { id: "dos" });
    s.addMovement({ kind: "transfer", amountMinor: 3_000, date: "2026-12-12", from: { kind: "account", id: "a" }, to: { kind: "account", id: "b" } });
    expect(s.removeAccount("b")).toBe(true);
    expect(s.recategorizeMovement("compra", "libros")).toBe(true);
    expect(mov("devolucion")).toMatchObject({ categoryId: "libros" });
    expect(s.recategorizeMovements(["uno", "dos"], "libros")).toEqual({ changed: 2, skipped: 0 });
    expect(s.mergeMovements(["uno", "dos"])?.merged).toBe(2);
    expect(validateDocumentIntegrity(doc()).errors).toEqual([]);
  });
});

/* Pasar a dólares un préstamo con pagos en soles leía S/ 100 pagados como
   US$ 100, y el libro dejaba de poder restaurarse y sincronizarse. */
it("un préstamo con pagos no cambia de moneda, y sin ellos sí", () => {
  const { s, doc } = preparado();
  s.upsertLoan({ id: "auto", name: "Auto", currency: "PEN", openingBalanceMinor: 120_000, installmentMinor: 10_000, dueDay: 5, openingAsOf: "2026-12-01" });
  expect(s.upsertLoan({ id: "auto", name: "Auto", currency: "USD" }, null)).toBe(true);
  expect(s.upsertLoan({ id: "auto", name: "Auto", currency: "PEN" }, null)).toBe(true);
  expect(s.payLoan({ kind: "transfer", amountMinor: 10_000, date: "2026-12-05", from: { kind: "account", id: "a" }, to: { kind: "loan", id: "auto" } })).toBe(true);
  expect(s.upsertLoan({ id: "auto", name: "Auto", currency: "USD" }, null)).toBe(false);
  expect(s.upsertLoan({ id: "auto", name: "Camioneta", currency: "PEN" }, null)).toBe(true);
  expect(validateDocumentIntegrity(doc()).errors).toEqual([]);
});
