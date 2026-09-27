/* Y12 · Emparejar el teléfono reemplazaba EN SILENCIO su perfil activo con el
 * libro de la laptop: si ese perfil tenía movimientos propios, se perdían sin
 * aviso. Ahora, si el perfil activo tiene algo, el libro llega a un perfil
 * nuevo; si está vacío (teléfono recién estrenado), se usa ése. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../../../state/store";
import { MemoryAdapter } from "../../../data/repository";
import { perfilParaEmparejar } from "../pairTarget";

const gasto = { kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 1_500 } as const;

describe("a qué perfil llega el libro al emparejar", () => {
  it("si el perfil activo tiene movimientos, se crea uno nuevo y no se toca el que había", () => {
    const store = new FlowStore(new MemoryAdapter());
    store.addMovement(gasto);
    const mio = store.getSnapshot().document.profileId;

    const destino = perfilParaEmparejar(store, "Gonzalo");

    expect(destino).not.toBe(mio);
    expect(store.getSnapshot().document.profileId).toBe(destino);
    expect(store.getSnapshot().registry.profiles.find((p) => p.id === destino)?.name).toBe("Gonzalo");
    expect(store.documentOf(mio)!.movements.filter((m) => m.deletedAt == null)).toHaveLength(1);
  });

  it("si el perfil activo está vacío, es ése", () => {
    const store = new FlowStore(new MemoryAdapter());
    const mio = store.getSnapshot().document.profileId;
    expect(perfilParaEmparejar(store, "Gonzalo")).toBe(mio);
    expect(store.getSnapshot().registry.profiles).toHaveLength(1);
  });
});
