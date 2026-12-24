import { describe, expect, it } from "vitest";
import { groupAlert } from "../../data/limits";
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

  it("un monto guardado sin decir el programado, lo reemplaza", () => {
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

  // El programado puede ser del grupo o venir de sus subcategorías.
  const programado = { budgetMinor: 120_000, budgetNext: { fromCycle: "2027-01", amountMinor: 90_000 } };
  it("cambiar o quitar el del ciclo actual conserva el programado, y se deshace de una vez", () => {
    for (const monto of [70_000, 0]) for (const { store, montos } of [con(programado), con({}, programado)]) {
      expect(store.setPlanAmount("comida", monto, "2026-12", HOY)).toBe(true);
      expect(montos()).toEqual([monto, 90_000, 90_000]);
      store.undo();
      expect(montos()).toEqual([120_000, 90_000, 90_000]);
    }
  });

  it("solo este ciclo: enero conserva el de antes, también si no había", () => {
    const { store, montos } = con({ budgetMinor: 120_000 });
    expect(store.setPlanAmount("comida", 160_000, "2026-12", HOY, { only: true, alert: true })).toBe(true);
    expect(montos()).toEqual([160_000, 120_000, 120_000]);
    expect(groupAlert(store.getSnapshot().document, "comida")).toBe(true);
    const nuevo = con();
    nuevo.store.setPlanAmount("comida", 50_000, "2026-12", HOY, { only: true });
    expect(nuevo.montos()).toEqual([50_000, 0, 0]);
  });

  it("quitar solo el programado deja el actual para todos los ciclos", () => {
    for (const { store, montos } of [con(programado), con({}, programado)]) {
      expect(store.dropScheduledLimit("comida", HOY)).toBe(true);
      expect(montos()).toEqual([120_000, 120_000, 120_000]);
      expect(store.dropScheduledLimit("comida", HOY)).toBe(false);
    }
  });

  it("varios límites se guardan juntos: un solo Deshacer, con lo programado y el aviso intactos", () => {
    const { store, montos } = con({ ...programado, budgetAlert: true });
    store.upsertCategoryGroup({ id: "ocio", name: "Ocio", budgetMinor: 30_000 });
    const ocio = () => groupLimitOn(store.getSnapshot().document, "ocio", MES);
    expect(store.setPlanAmounts([{ id: "comida", amountMinor: 70_000 }, { id: "ocio", amountMinor: 0 }], HOY)).toBe(true);
    expect([montos(), ocio(), groupAlert(store.getSnapshot().document, "comida")]).toEqual([[70_000, 90_000, 90_000], 0, true]);
    store.undo();
    expect([montos(), ocio()]).toEqual([[120_000, 90_000, 90_000], 30_000]);
    expect(store.setPlanAmounts([{ id: "comida", amountMinor: 1 }, { id: "otra", amountMinor: 1 }], HOY)).toBe(false);
    expect(montos()[0]).toBe(120_000);
  });

  it("quitar el actual respeta que desde enero no haya monto", () => {
    const { store, montos } = con({ budgetMinor: 120_000 });
    store.setPlanAmount("comida", 0, "2027-01", HOY);
    expect(store.setPlanAmount("comida", 70_000, "2026-12", HOY)).toBe(true);
    expect(montos()).toEqual([70_000, 0, 0]);
    expect(store.setPlanAmount("comida", 0, "2026-12", HOY)).toBe(true);
    expect(montos()).toEqual([0, 0, 0]);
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
