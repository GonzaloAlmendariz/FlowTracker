/* Un pago de tarjeta o de préstamo puede dejar algo más que el pago: sus intereses,
 * como gasto, y la cuota que bajó. Al eliminarlo, los dos se van con él (T-122). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance, cardDebt, loanBalance, netWorthByCurrency } from "../../data/selectors";
import { displayTransactions } from "../display";
import { FlowStore } from "../store";

const en = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00-05:00`));
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const abrir = () => {
  en("2027-01-10");
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "bcp", name: "BCP", currency: "PEN", openingBalanceMinor: 500_000, openingAsOf: "2027-01-01" });
  s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", creditLimitMinor: 800_000, closingDay: 20, dueDay: 5, openingDebtMinor: 60_000, openingAsOf: "2027-01-01" });
  s.upsertLoan({ id: "p", name: "Banco", currency: "PEN", openingBalanceMinor: 120_000, openingAsOf: "2027-01-01", installmentMinor: 20_000, dueDay: 10 });
  const doc = () => s.getSnapshot().document;
  const vivos = () => doc().movements.filter((m) => m.deletedAt == null);
  const pago = () => vivos().find((m) => m.kind === "transfer")!.id;
  const cuota = () => doc().loans!.find((loan) => loan.id === "p")!;
  const cifras = () => ({ bcp: accountBalance(doc(), "bcp"), visa: cardDebt(doc(), "visa"), banco: loanBalance(doc(), "p"), patrimonio: netWorthByCurrency(doc()).PEN, cuota: cuota().installmentMinor, antes: cuota().pastInstallments, gastos: vivos().filter((m) => m.kind === "expense").length });
  const cat = doc().categories[0]!.id;
  const de = (kind: "card" | "loan", id: string, amountMinor: number, date = "2027-01-10") => ({ kind: "transfer" as const, amountMinor, date, from: { kind: "account" as const, id: "bcp" }, to: { kind, id, ...(kind === "card" ? { currency: "PEN" } : {}) } });
  return { s, doc, vivos, pago, cuota, cifras, cat, de };
};

describe("eliminar un pago con lo que se registró con él", () => {
  it("los intereses de la tarjeta se van con el pago y vuelven al deshacer", () => {
    const { s, doc, pago, cifras, cat, de } = abrir();
    const antes = cifras();
    expect(s.payCard(de("card", "visa", 80_000), { amountMinor: 20_000, categoryId: cat })).toBe(true);
    const pagado = cifras();
    expect(displayTransactions(doc(), { transfers: true }).find((tx) => tx.id === pago())?.withCharge).toBe(true);
    const id = pago();
    expect(s.removeMovement(id)).toBe(true);
    expect(cifras()).toEqual(antes);
    expect(s.undo()).toBe(true);
    expect(cifras()).toEqual(pagado);
    s.removeMovement(id);
    expect(s.restoreMovement(id)).toBe(true);
    expect(cifras()).toEqual(pagado);
  });

  it("los del préstamo, también al eliminar varios a la vez", () => {
    const { s, pago, cifras, cat, de } = abrir();
    const antes = cifras();
    expect(s.payLoan(de("loan", "p", 20_000), { over: { amountMinor: 1_000, categoryId: cat } })).toBe(true);
    expect(s.removeMovements([pago()])).toEqual({ changed: 1, skipped: 0 });
    expect(cifras()).toEqual(antes);
  });

  it("al eliminar varios, un pago que se omite conserva sus intereses", () => {
    const { s, doc, vivos, pago, cifras, cat, de } = abrir();
    expect(s.payCard(de("card", "visa", 80_000), { amountMinor: 20_000, categoryId: cat })).toBe(true);
    const interes = vivos().find((m) => m.kind === "expense")!.id;
    expect(s.registerRefund(interes, { amountMinor: 5_000, date: "2027-01-10" })).toBe(true);
    const antes = cifras();
    expect(s.addMovement({ kind: "expense", amountMinor: 1_000, date: "2027-01-10", paymentMethod: "debit", accountId: "bcp", categoryId: cat, behavior: "flexible" })).toBe(true);
    const suelto = doc().movements[0]!.id;
    expect(s.removeMovements([pago(), suelto])).toEqual({ changed: 1, skipped: 1 });
    expect(vivos().some((m) => m.id === interes)).toBe(true);
    expect(cifras()).toEqual(antes);
  });

  it("eliminar solo los intereses conserva el pago", () => {
    const { s, vivos, cat, de } = abrir();
    s.payLoan(de("loan", "p", 20_000), { over: { amountMinor: 1_000, categoryId: cat } });
    expect(s.removeMovement(vivos().find((m) => m.kind === "expense")!.id)).toBe(true);
    expect(vivos().map((m) => m.kind)).toEqual(["transfer"]);
  });

  it("la cuota que bajó el pago vuelve a la de antes, y reponerlo la baja otra vez", () => {
    const { s, pago, cifras, de } = abrir();
    const antes = cifras();
    expect(s.payLoan(de("loan", "p", 60_000), { installmentMinor: 12_000 })).toBe(true);
    const pagado = cifras();
    expect(pagado.cuota).toBe(12_000);
    const id = pago();
    s.removeMovement(id);
    expect(cifras()).toEqual(antes);
    s.restoreMovement(id);
    expect(cifras()).toEqual(pagado);
  });

  it("una cuota corregida a mano después del pago no se toca", () => {
    const { s, pago, cuota, de } = abrir();
    s.payLoan(de("loan", "p", 60_000), { installmentMinor: 12_000 });
    s.upsertLoan({ ...cuota(), installmentMinor: 13_000 });
    s.removeMovement(pago());
    expect(cuota().installmentMinor).toBe(13_000);
  });
});
