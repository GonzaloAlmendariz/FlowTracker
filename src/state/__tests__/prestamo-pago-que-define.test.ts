/* 2026-12-25 · El pago que definió un monto lo devuelve a por definir al borrarse.
 * Los montos son inventados. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { isEstimatedInstallment, loanBalance, loanInstallmentOn, loanOpenPayment, loanSchedule } from "../../data/selectors";
import { validateDocumentIntegrity } from "../../data/validate";
import { addDays, todayISO } from "../../data/dates";
import type { Loan } from "../../data/model";

const HOY = todayISO();
const DIA = addDays(HOY, 5);
const con = (over: Partial<Loan>) => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "bcp", name: "BCP", currency: "PEN", openingBalanceMinor: 80_000, openingAsOf: HOY });
  s.upsertLoan({ id: "p", name: "Préstamo de Rocco", currency: "PEN", openingBalanceMinor: 60_000, openingAsOf: HOY, ...over }, null);
  const doc = () => s.getSnapshot().document;
  const loan = () => doc().loans![0]!;
  const pagar = (amountMinor: number) => {
    const open = loanOpenPayment(doc(), loan())!;
    expect(s.payLoan({ kind: "transfer", amountMinor, date: HOY, from: { kind: "account", id: "bcp" }, to: { kind: "loan", id: "p" } }, { settles: { date: open.date, amountMinor: open.coveredMinor + amountMinor } })).toBe(true);
    return { id: doc().movements[0]!.id, date: open.date };
  };
  return { s, doc, loan, pagar };
};

describe("el pago que definió un monto", () => {
  it("con una persona: borrar, reponer y corregir", () => {
    const { s, doc, loan, pagar } = con({ lenderKind: "person", schedule: [{ date: DIA, open: true }, { date: addDays(HOY, 30), amountMinor: 7_000 }] });
    const dias = () => loanSchedule(doc(), loan()).map((due) => [due.open ?? false, due.amountMinor, due.pendingMinor]);
    const { id } = pagar(12_000);
    expect(dias()).toEqual([[false, 12_000, 0], [false, 7_000, 7_000]]);
    s.removeMovement(id);
    expect(loanBalance(doc(), "p")).toBe(60_000);
    expect(dias()).toEqual([[true, 0, 0], [false, 7_000, 7_000]]);
    s.restoreMovement(id);
    expect(dias()).toEqual([[false, 12_000, 0], [false, 7_000, 7_000]]);
    expect(s.editMovement(id, { kind: "transfer", amountMinor: 9_000, date: HOY, from: { kind: "account", id: "bcp" }, to: { kind: "loan", id: "p" } })).toBe(true);
    expect(dias()).toEqual([[false, 9_000, 0], [false, 7_000, 7_000]]);
    s.removeMovement(id);
    s.undo();
    expect(dias()).toEqual([[false, 9_000, 0], [false, 7_000, 7_000]]);
    expect(validateDocumentIntegrity(doc()).errors).toEqual([]);
  });
  it("con un banco: la cuota vuelve a ser la estimada", () => {
    const { s, doc, loan, pagar } = con({ installmentMinor: 10_000, dueDay: 15, variable: true });
    const { id, date } = pagar(11_000);
    expect([isEstimatedInstallment(loan(), date), loanInstallmentOn(loan(), date)]).toEqual([false, 11_000]);
    s.removeMovements([id]);
    expect([isEstimatedInstallment(loan(), date), loanInstallmentOn(loan(), date)]).toEqual([true, 10_000]);
    expect(loanOpenPayment(doc(), loan())).toEqual({ date, coveredMinor: 0 });
    // Pagar otra vez reemplaza lo que quedó del pago borrado.
    pagar(12_500);
    expect(loanInstallmentOn(loan(), date)).toBe(12_500);
    expect(loan().installmentsOn).toHaveLength(1);
  });
  it("tras ajustar el saldo, borrar un pago que el ajuste ya contaba no lo reabre", () => {
    const { s, doc, loan, pagar } = con({ installmentMinor: 10_000, dueDay: 15, variable: true });
    const { id, date } = pagar(11_000);
    const point = { id: "aj", date: HOY, at: Date.now() + 1_000, balanceMinor: 49_000 };
    s.upsertLoan({ id: "p", name: loan().name, currency: "PEN", checkpoints: [point] });
    expect(loan().checkpoints).toHaveLength(1);
    s.removeMovement(id);
    expect(isEstimatedInstallment(loan(), date)).toBe(false);
    expect(loanBalance(doc(), "p")).toBe(49_000);
  });
});
