import { describe, expect, it } from "vitest";
import { groupLimitOn } from "../../data/selectors";
import { MemoryAdapter } from "../../data/repository";
import { FlowStore } from "../store";

const MES = "2026-12";

describe("quitar el límite de un grupo", () => {
  it("quita también los que quedaban en sus categorías, y se deshace de una vez", () => {
    const store = new FlowStore(new MemoryAdapter());
    store.upsertCategoryGroup({ id: "comida", name: "Comida" });
    store.upsertCategory({ id: "delivery", name: "Delivery", groupId: "comida", budgetMinor: 20_000 });
    const limite = () => groupLimitOn(store.getSnapshot().document, "comida", MES);
    expect(limite()).toBe(20_000);
    store.upsertCategoryGroup({ id: "comida", name: "Comida", budgetMinor: 50_000 });
    expect(limite()).toBe(50_000);
    expect(store.clearGroupLimit("comida")).toBe(true);
    expect(limite()).toBe(0);
    store.undo();
    expect(limite()).toBe(50_000);
  });

  it("un monto escrito en Plan reemplaza al que esperaba al ciclo siguiente", () => {
    const store = new FlowStore(new MemoryAdapter());
    store.upsertCategoryGroup({ id: "comida", name: "Comida" });
    store.upsertCategoryGroup({ id: "comida", name: "Comida", budgetMinor: 10_000, budgetNext: { fromCycle: "2027-01", amountMinor: 90_000 } });
    store.upsertCategoryGroup({ id: "comida", name: "Comida", budgetMinor: 30_000 });
    expect(groupLimitOn(store.getSnapshot().document, "comida", "2027-01")).toBe(30_000);
  });
});
