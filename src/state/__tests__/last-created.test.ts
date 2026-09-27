/* U8.2 · El voucher de un gasto nuevo se guarda con el id de `movements[0]`
 * (App.tsx, onAttachPending), suponiendo que el recién creado es el primero
 * del libro. Revisado: se sostiene —addMovement lo antepone y la fusión remota
 * conserva primero el orden local—. Esta prueba fija ese invariante: si
 * mañana la fusión reordena, el voucher iría a OTRO movimiento y esto se pone
 * en rojo antes de que pase. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";

const gasto = (amountMinor: number) => ({ kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor } as const);

describe("el recién creado es el primero del libro (lo usa el voucher)", () => {
  it("aunque entre una fusión remota antes de adjuntar", () => {
    const s = new FlowStore(new MemoryAdapter());
    const otro = new FlowStore(new MemoryAdapter());
    otro.replaceActive(structuredClone(s.getSnapshot().document));
    otro.addMovement(gasto(111));

    expect(s.addMovement(gasto(222))).toBe(true);
    s.mergeRemote(structuredClone(otro.getSnapshot().document));

    expect(s.getSnapshot().document.movements[0].amountMinor).toBe(222);
  });
});
