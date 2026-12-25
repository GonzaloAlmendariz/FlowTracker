/* Un préstamo registrado por error no tenía salida: retirarlo pide saldo cero y
 * para llegar a cero había que inventar pagos. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance, debtsAside, netWorthByCurrency } from "../../data/selectors";
import { debtReading } from "../../data/readings";
import { validateDocumentIntegrity } from "../../data/validate";
import { todayISO } from "../../data/dates";

const HOY = todayISO();
const conPrestamo = (recibido = true) => {
  const store = new FlowStore(new MemoryAdapter());
  const doc = () => store.getSnapshot().document;
  const cuenta = doc().accounts.find((a) => a.deletedAt == null)!.id;
  const antes = { cuenta: accountBalance(doc(), cuenta), patrimonio: netWorthByCurrency(doc()) };
  expect(store.upsertLoan({ name: "Banco Norte", currency: "PEN", openingBalanceMinor: 600_000, installmentMinor: 50_000, dueDay: 10, openingAsOf: HOY }, recibido ? { accountId: cuenta, amountMinor: 600_000 } : undefined)).toBe(true);
  const id = doc().loans!.find((loan) => loan.deletedAt == null)!.id;
  return { store, doc, cuenta, antes, id };
};

describe("eliminar un préstamo sin pagos", () => {
  it("se lleva el dinero que se anotó como recibido, y «Deshacer» repone los dos", () => {
    const { store, doc, cuenta, antes, id } = conPrestamo();
    expect(accountBalance(doc(), cuenta)).toBe(antes.cuenta + 600_000);
    expect(store.deleteLoan(id)).toBe(true);
    expect(accountBalance(doc(), cuenta)).toBe(antes.cuenta);
    expect(netWorthByCurrency(doc())).toEqual(antes.patrimonio);
    expect(debtReading(doc(), HOY).byCurrency[0]?.loansMinor ?? 0).toBe(0);
    expect(debtsAside(doc(), HOY)).toEqual([]);
    expect(validateDocumentIntegrity(doc()).errors).toEqual([]);
    expect(store.undo()).toBe(true);
    expect(accountBalance(doc(), cuenta)).toBe(antes.cuenta + 600_000);
    expect(debtReading(doc(), HOY).byCurrency[0]!.loansMinor).toBe(600_000);
  });

  it("con un pago registrado no se elimina, y al eliminar ese pago sí", () => {
    const { store, doc, cuenta, id } = conPrestamo(false);
    expect(store.addMovement({ kind: "transfer", amountMinor: 10_000, date: HOY, from: { kind: "account", id: cuenta }, to: { kind: "loan", id } })).toBe(true);
    expect(store.deleteLoan(id)).toBe(false);
    expect(store.getSnapshot().notice?.message).toContain("ya tiene pagos");
    expect(store.removeMovement(doc().movements.find((m) => m.kind === "transfer" && m.to.id === id)!.id)).toBe(true);
    expect(store.deleteLoan(id)).toBe(true);
  });
});
