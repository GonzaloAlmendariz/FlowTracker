/* Solo se anima lo que hizo la persona en este aparato (lib/movimiento.ts). Un
 * cambio que llega de otro aparato se dibuja de una vez, aunque traiga cien. */
import { describe, expect, it } from "vitest";
import { leerCifra } from "../../lib/movimiento";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";

const gasto = (amountMinor: number) => ({ kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor } as const);
const abrir = () => {
  const store = new FlowStore(new MemoryAdapter());
  const animados: boolean[] = [];
  let dibujos = 0;
  store.subscribeScreen(() => { dibujos += 1; });
  store.alCambiarAqui = (dibujar, trasLaHoja) => { animados.push(trasLaHoja); dibujar(); };
  return { store, animados, dibujos: () => dibujos };
};

describe("qué cambio se anima", () => {
  it("registrar, eliminar y deshacer", () => {
    const { store, animados, dibujos } = abrir();
    store.addMovement(gasto(1200));
    store.removeMovement(store.getSnapshot().document.movements[0].id);
    store.undo();
    expect(animados).toEqual([false, false, false]);
    expect(dibujos()).toBe(3);
  });

  it("desde la hoja, espera a que la hoja empiece a irse", () => {
    const { store, animados } = abrir();
    store.holdScreens(() => store.addMovement(gasto(1200)));
    expect(animados).toEqual([]);
    store.releaseScreens();
    expect(animados).toEqual([true]);
  });

  it("lo que llega de otro aparato no, ni solo ni junto a un gasto que aún no se dibuja", () => {
    const { store, animados, dibujos } = abrir();
    const otro = new FlowStore(new MemoryAdapter());
    otro.replaceActive(structuredClone(store.getSnapshot().document));
    for (let i = 1; i <= 30; i += 1) otro.addMovement(gasto(i * 100));
    store.mergeRemote(structuredClone(otro.getSnapshot().document));
    expect(dibujos()).toBe(1);
    store.holdScreens(() => store.addMovement(gasto(1200)));
    store.mergeRemote(structuredClone(otro.getSnapshot().document));
    store.releaseScreens();
    expect(animados).toEqual([]);
  });
});

it("lee la cifra ya escrita, con su signo y su moneda", () => {
  expect(leerCifra("S/ 10,323.65")).toEqual({ simbolo: "S/", centimos: 1032365 });
  expect(leerCifra("−US$ 20.00")).toEqual({ simbolo: "US$", centimos: -2000 });
  expect(leerCifra("—")).toBeNull();
});
