/* Guardar escribe y avisa a la cuenta en el acto; sólo la pantalla espera. */
import { describe, expect, it, vi } from "vitest";
import { MemoryAdapter } from "../../data/repository";
import { FlowStore } from "../store";

const gasto = (store: FlowStore, note: string) => ({ kind: "expense" as const, amountMinor: 1_500, date: "2026-09-10", paymentMethod: "debit" as const, accountId: store.getSnapshot().document.accounts[0].id, categoryId: store.getSnapshot().document.categories[0].id, behavior: "flexible" as const, note });

describe("guardar sin esperar a la pantalla", () => {
  it("el gasto queda escrito y la cuenta se entera antes que la pantalla", () => {
    const adapter = new MemoryAdapter();
    const store = new FlowStore(adapter);
    const cuenta = vi.fn(); const pantalla = vi.fn();
    store.subscribe(cuenta); store.subscribeScreen(pantalla);
    expect(store.holdScreens(() => store.addMovement(gasto(store, "Pan")))).toBe(true);
    expect(adapter.keys().some((k) => adapter.read(k)!.includes('"Pan"'))).toBe(true);
    expect(cuenta).toHaveBeenCalledTimes(1);
    expect(pantalla).not.toHaveBeenCalled();
    store.releaseScreens();
    store.releaseScreens();
    expect(pantalla).toHaveBeenCalledTimes(1);
  });

  it("dos seguidos: cada uno avisa, y lo que llegue en medio no se retiene", () => {
    const store = new FlowStore(new MemoryAdapter());
    const pantalla = vi.fn();
    store.subscribeScreen(pantalla);
    store.holdScreens(() => store.addMovement(gasto(store, "Uno")));
    store.addMovement(gasto(store, "Dos"));
    expect(pantalla).toHaveBeenCalledTimes(1);
    store.releaseScreens();
    expect(pantalla).toHaveBeenCalledTimes(1);
  });

  it("si la escritura lanza, la pantalla no queda retenida", () => {
    const store = new FlowStore(new MemoryAdapter());
    const pantalla = vi.fn();
    store.subscribeScreen(pantalla);
    expect(() => store.holdScreens(() => { throw new Error("x"); })).toThrow();
    store.addMovement(gasto(store, "Tres"));
    expect(pantalla).toHaveBeenCalledTimes(1);
  });
});
