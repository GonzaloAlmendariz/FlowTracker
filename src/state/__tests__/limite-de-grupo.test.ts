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

describe("un monto escrito en Plan vale para el ciclo que se ve", () => {
  const HOY = "2026-12-26";
  const con = (grupo: object = {}, categoria: object = {}) => {
    const store = new FlowStore(new MemoryAdapter());
    store.upsertCategoryGroup({ id: "comida", name: "Comida" });
    store.upsertCategoryGroup({ id: "comida", name: "Comida", ...grupo });
    store.upsertCategory({ id: "delivery", name: "Delivery", groupId: "comida" });
    store.upsertCategory({ id: "delivery", name: "Delivery", ...categoria });
    return { store, montos: () => ["2026-12", "2027-01", "2027-02"].map((ciclo) => groupLimitOn(store.getSnapshot().document, "comida", ciclo)) };
  };

  it("cambiar enero no cambia diciembre, y se deshace de una vez", () => {
    const { store, montos } = con({ budgetMinor: 120_000 });
    expect(store.setPlanAmount("comida", 70_000, "2027-01", HOY)).toBe(true);
    expect(montos()).toEqual([120_000, 70_000, 70_000]);
    store.undo();
    expect(montos()).toEqual([120_000, 120_000, 120_000]);
  });

  it("quitar el de enero deja el de diciembre, también si venía de sus subcategorías", () => {
    for (const { store, montos } of [con({ budgetMinor: 120_000 }), con({}, { budgetMinor: 120_000 })]) {
      expect(store.setPlanAmount("comida", 0, "2027-01", HOY)).toBe(true);
      expect(montos()).toEqual([120_000, 0, 0]);
    }
  });

  it("cambiar el del ciclo actual sigue reemplazando al programado", () => {
    const { store, montos } = con({ budgetMinor: 120_000, budgetNext: { fromCycle: "2027-01", amountMinor: 90_000 } });
    expect(store.setPlanAmount("comida", 70_000, "2026-12", HOY)).toBe(true);
    expect(montos()).toEqual([70_000, 70_000, 70_000]);
  });

  it("no pisa en silencio lo programado para otro ciclo", () => {
    const { store, montos } = con({ budgetMinor: 120_000, budgetNext: { fromCycle: "2027-01", amountMinor: 90_000 } });
    expect(store.setPlanAmount("comida", 50_000, "2027-02", HOY)).toBe(false);
    expect(store.getSnapshot().notice?.message).toContain("900.00");
    expect(montos()).toEqual([120_000, 90_000, 90_000]);
    expect(store.setPlanAmount("comida", 80_000, "2027-01", HOY)).toBe(true);
    expect(montos()).toEqual([120_000, 80_000, 80_000]);
  });

  it("al llegar enero, editarlo vale desde ese ciclo", () => {
    const { store, montos } = con({ budgetMinor: 120_000, budgetNext: { fromCycle: "2027-01", amountMinor: 90_000 } });
    expect(store.setPlanAmount("comida", 60_000, "2027-01", "2027-01-05")).toBe(true);
    expect(montos().slice(1)).toEqual([60_000, 60_000]);
  });
});
