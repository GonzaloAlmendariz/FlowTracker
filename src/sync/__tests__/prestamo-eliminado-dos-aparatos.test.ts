/* Un aparato elimina un préstamo sin pagos y el otro le registra uno sin señal.
 * Sin el préstamo, el pago dejaba la cuenta con menos dinero y sin explicación. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance, loanBalance, netWorthByCurrency } from "../../data/selectors";
import { validateDocumentIntegrity } from "../../data/validate";
import { contenidoCompartido } from "../merge";

const HOY = "2027-03-10";
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(`${HOY}T10:00:00-05:00`)); });
afterEach(() => { vi.useRealTimers(); });

const avanzar = () => vi.setSystemTime(Date.now() + 60_000);
const dosAparatos = (recibido: boolean) => {
  const a = new FlowStore(new MemoryAdapter());
  const doc = (s: FlowStore) => s.getSnapshot().document;
  a.upsertAccount({ id: "bcp", name: "BCP", currency: "PEN", openingBalanceMinor: 200_000, openingAsOf: "2027-01-01" });
  avanzar();
  expect(a.upsertLoan({ name: "Banco Norte", currency: "PEN", openingBalanceMinor: 600_000, installmentMinor: 50_000, dueDay: 20, openingAsOf: HOY }, recibido ? { accountId: "bcp", amountMinor: 600_000 } : undefined)).toBe(true);
  const id = doc(a).loans!.find((loan) => loan.deletedAt == null)!.id;
  avanzar();
  const b = new FlowStore(new MemoryAdapter());
  expect(b.restoreActive({ ...doc(a), profileId: doc(b).profileId })).toBe(true);
  const juntar = () => {
    for (let i = 0; i < 2; i += 1) for (const [de, al] of [[a, b], [b, a]] as const) { avanzar(); expect(al.mergeRemote({ ...doc(de), profileId: doc(al).profileId })).toBe(true); }
    expect(contenidoCompartido(doc(a))).toBe(contenidoCompartido({ ...doc(b), profileId: doc(a).profileId }));
  };
  juntar();
  const elimina = (s: FlowStore) => { avanzar(); expect(s.deleteLoan(id)).toBe(true); };
  const paga = (s: FlowStore, amountMinor = 50_000) => { avanzar(); expect(s.payLoan({ kind: "transfer", amountMinor, date: HOY, from: { kind: "account", id: "bcp" }, to: { kind: "loan", id } })).toBe(true); };
  const prestamo = (s: FlowStore) => doc(s).loans!.find((loan) => loan.id === id)!;
  return { a, b, id, doc, juntar, elimina, paga, prestamo };
};

it.each([[true, "elimina antes"], [true, "paga antes"], [false, "elimina antes"], [false, "paga antes"]])("con dinero recibido %s, %s: el préstamo vuelve con su pago", (recibido, orden) => {
  const { a, b, id, doc, juntar, elimina, paga, prestamo } = dosAparatos(recibido);
  if (orden === "elimina antes") { elimina(a); paga(b); } else { paga(b); elimina(a); }
  juntar();
  for (const s of [a, b]) {
    expect(prestamo(s).deletedAt).toBeUndefined();
    expect(loanBalance(doc(s), id)).toBe(550_000);
    expect(accountBalance(doc(s), "bcp", HOY)).toBe(200_000 + (recibido ? 600_000 : 0) - 50_000);
    expect(netWorthByCurrency(doc(s)).PEN).toBe(200_000 - (recibido ? 0 : 600_000));
    expect(validateDocumentIntegrity(doc(s)).errors).toEqual([]);
  }
});

it("sin pago en el otro aparato, sigue eliminado; «Deshacer» lo repone en los dos", () => {
  const { a, b, juntar, elimina, prestamo } = dosAparatos(true);
  elimina(a); juntar();
  expect(prestamo(b).deletedAt).toBeDefined();
  expect(a.undo()).toBe(true); juntar();
  for (const s of [a, b]) { expect(prestamo(s).deletedAt).toBeUndefined(); expect(prestamo(s).deletedUnpaid).toBeUndefined(); }
});

it("un préstamo pagado y retirado no vuelve", () => {
  const { a, b, id, juntar, elimina, paga, prestamo } = dosAparatos(true);
  elimina(a); expect(a.undo()).toBe(true); juntar();
  paga(b, 600_000); juntar(); avanzar();
  expect(a.removeLoan(id)).toBe(true); juntar();
  for (const s of [a, b]) expect(prestamo(s).deletedAt).toBeDefined();
});
