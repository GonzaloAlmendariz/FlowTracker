/* La palta y el culantro de S/ 1.40 cayeron en Despensa y en la casa no había
 * cómo moverlos: cambiar de categoría se saltaba todo gasto con `linkId`
 * (Gonzalo, 2026-10-03). Un gasto que alguien adelantó lleva su categoría sólo
 * en el libro de la casa, así que ahí se cambia; el libro de quien pagó, si
 * vive en el aparato, pone al día su rótulo en el mismo acto. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";

const casaConAdelanto = () => {
  const store = new FlowStore(new MemoryAdapter());
  const mine = store.getSnapshot().registry.activeProfileId;
  store.createProfile("Rocco", "personal");
  const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
  store.createProfile("Casa", "shared", [mine, rocco]);
  const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
  store.switchProfile(casa);
  store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [mine, rocco] });
  const despensa = store.householdCategories(casa)[0]!;
  store.switchProfile(mine);
  expect(store.addHouseholdAdvance({ sharedProfileId: casa, payerProfileId: mine, amountMinor: 140, date: "2026-09-28", note: "Cena", sharedCategoryId: despensa.id, behavior: "flexible", instrument: { method: "debit", accountId: "acc-bank" } } as never)).toBe(true);
  store.switchProfile(casa);
  expect(store.upsertCategory({ id: "h-bodega", name: "Compras menores Bodega", groupId: despensa.groupId })).toBe(true);
  const gasto = store.getSnapshot().document.movements.find((m) => m.kind === "expense" && m.deletedAt == null)!;
  const pierna = () => store.documentOf(mine)!.movements.find((m) => m.linkId === gasto.linkId && m.deletedAt == null)!;
  return { store, gasto, pierna, despensa };
};

describe("cambiar de categoría un gasto de la casa", () => {
  it("lo mueve en la casa y el perfil de quien pagó dice la categoría nueva", () => {
    const { store, gasto, pierna } = casaConAdelanto();

    expect(store.recategorizeMovements([gasto.id], "h-bodega")).toEqual({ changed: 1, skipped: 0 });

    const moved = store.getSnapshot().document.movements.find((m) => m.id === gasto.id)!;
    expect(moved.kind === "expense" && moved.categoryId).toBe("h-bodega");
    expect(pierna().forHousehold?.categoryLabel).toBe("Compras menores Bodega");
  });

  it("un deshacer devuelve los dos libros", () => {
    const { store, gasto, pierna, despensa } = casaConAdelanto();
    expect(store.recategorizeMovements([gasto.id], "h-bodega")).not.toBeNull();

    expect(store.undo()).toBe(true);

    const back = store.getSnapshot().document.movements.find((m) => m.id === gasto.id)!;
    expect(back.kind === "expense" && back.categoryId).toBe(despensa.id);
    expect(pierna().forHousehold?.categoryLabel).toBe(despensa.name);
  });

  it("la reposición de la caja no es un gasto y se salta", () => {
    const { store, gasto } = casaConAdelanto();
    const reposicion = store.getSnapshot().document.movements.find((m) => m.kind === "transfer" && m.linkId === gasto.linkId)!;
    expect(store.recategorizeMovements([reposicion.id], "h-bodega")).toBeNull();
  });
});
