import { describe, expect, it } from "vitest";
import { MemoryAdapter } from "../../data/repository";
import { availableReal, goalReserved, goalUsedOn } from "../../data/selectors";
import { goalViews } from "../views";
import { FlowStore } from "../store";

/* PLA-13: retirar para la compra cierra el ahorro sólo cuando el saldo llega a
 * cero, en un único acto que se deshace de una vez. */
const HOY = "2026-12-22";
const con = (funding: "earmark" | "backed") => {
  const store = new FlowStore(new MemoryAdapter());
  store.upsertAccount({ id: "banco", name: "Ahorros", currency: "PEN", kind: "bank", openingBalanceMinor: 300_000, openingAsOf: "2026-01-01" });
  store.upsertGoal({ id: "laptop", name: "Laptop", currency: "PEN", targetAmountMinor: 60_000, funding, backingAccountId: "banco" });
  if (funding === "earmark") store.allocateSavings("laptop", 60_000, HOY);
  else store.addMovement({ kind: "transfer", amountMinor: 60_000, date: HOY, from: { kind: "account", id: "banco" }, to: { kind: "savings", id: "laptop" }, goalId: "laptop" });
  const doc = () => store.getSnapshot().document;
  return { store, doc, meta: () => doc().savingsGoals[0], saldo: () => goalReserved(doc(), "laptop") };
};
const retiro = (purchase: boolean) => ({ accountId: "banco", date: HOY, purchase });

describe.each(["earmark", "backed"] as const)("retirar de un ahorro (%s)", (funding) => {
  it("la compra completa lo pasa a usados, y Deshacer lo devuelve entero", () => {
    const { store, doc, meta, saldo } = con(funding);
    expect(saldo()).toBe(60_000);
    expect(store.withdrawSavings("laptop", 60_000, retiro(true))).toBe(true);
    expect(goalViews(doc(), HOY)[0]).toMatchObject({ usedOn: HOY, usedMinor: 60_000, reservedMinor: 0 });
    expect(availableReal(doc(), "banco")).toBe(300_000);
    store.undo();
    expect(saldo()).toBe(60_000);
    expect(meta().usedAt).toBeUndefined();
  });
  it("una compra en partes se cierra con la última y suma las dos", () => {
    const { store, doc, meta } = con(funding);
    store.withdrawSavings("laptop", 20_000, retiro(true));
    expect(goalUsedOn(doc(), meta())).toBeUndefined();
    store.withdrawSavings("laptop", 40_000, retiro(true));
    expect(goalUsedOn(doc(), meta())).toBe(HOY);
    expect(meta().usedMinor).toBe(60_000);
  });
  it("otro uso no lo cierra, y no se retira más de lo apartado", () => {
    const { store, doc, meta } = con(funding);
    expect(store.withdrawSavings("laptop", 60_001, retiro(true))).toBe(false);
    store.withdrawSavings("laptop", 60_000, retiro(false));
    expect(goalUsedOn(doc(), meta())).toBeUndefined();
  });
  it("se puede reabrir", () => {
    const { store, doc, meta } = con(funding);
    store.withdrawSavings("laptop", 60_000, retiro(true));
    expect(store.reopenGoal("laptop")).toBe(true);
    expect(goalUsedOn(doc(), meta())).toBeUndefined();
  });
});
