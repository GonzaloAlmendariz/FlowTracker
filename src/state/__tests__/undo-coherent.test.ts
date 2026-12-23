/* E6 · Restaurar un respaldo dejaba `canUndo: true` con la pila vacía: el
 *   botón decía que había algo que deshacer y no lo había.
 * E7 · El «Deshacer» de un aviso deshacía lo que estuviera ARRIBA de la pila,
 *   no la acción que nombraba: si entre medio se marcaba algo como revisado o
 *   se omitía una fecha, se deshacía eso y el gasto seguía ahí. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";

const gasto = { kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 1_500 } as const;

describe("deshacer coherente", () => {
  it("después de restaurar un respaldo no hay nada que deshacer", () => {
    const s = new FlowStore(new MemoryAdapter());
    s.addMovement(gasto);
    const respaldo = s.exportEverything();
    s.addMovement({ ...gasto, amountMinor: 2_000 });

    expect(s.restoreEverything(respaldo)).toBe(true);

    expect(s.getSnapshot().canUndo).toBe(false);
    expect(s.undo()).toBe(false);
  });

  it("el deshacer de un aviso deshace SU acción, o avisa que ya no es la última", () => {
    const s = new FlowStore(new MemoryAdapter());
    expect(s.addMovement(gasto)).toBe(true);
    const deEsteAviso = s.undoToken();
    const id = s.getSnapshot().document.movements[0].id;
    expect(s.markReviewed([id])).toBe(true);

    expect(s.undoIf(deEsteAviso)).toBe(false);
    expect(s.getSnapshot().document.movements).toHaveLength(1);
    expect(s.getSnapshot().notice?.message).toMatch(/cambio más reciente/i);
  });

  it("si sigue siendo la última, la deshace", () => {
    const s = new FlowStore(new MemoryAdapter());
    s.addMovement(gasto);
    const token = s.undoToken();
    expect(s.undoIf(token)).toBe(true);
    expect(s.getSnapshot().document.movements.filter((m) => m.deletedAt == null)).toHaveLength(0);
  });
});
