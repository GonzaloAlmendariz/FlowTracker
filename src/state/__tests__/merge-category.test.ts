// Fase 7: fusionar una categoría en otra, con un solo Deshacer.
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { totals } from "../../data/selectors";

const freshStore = () => new FlowStore(new MemoryAdapter());
const gasto = { kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 1_500 } as const;

describe("mergeCategory", () => {
  it("pasa gastos, partes de un reparto y presupuesto; retira la de origen; los totales no cambian", () => {
    const s = freshStore();
    s.upsertCategory({ id: "snacks", name: "Antojos", budgetMinor: 5_000 });
    s.upsertCategory({ id: "transport", name: "Transporte" });
    s.addMovement({ ...gasto, categoryId: "snacks" });
    s.addMovement({ ...gasto, splits: [{ categoryId: "food", amountMinor: 1_000 }, { categoryId: "snacks", amountMinor: 500 }] });
    s.addMovement({ ...gasto, splits: [{ categoryId: "transport", amountMinor: 1_000 }, { categoryId: "snacks", amountMinor: 500 }] });
    const foodBudget = s.getSnapshot().document.categories.find((c) => c.id === "food")?.budgetMinor ?? 0;
    const before = totals(s.getSnapshot().document, "2026-07");

    expect(s.mergeCategory("snacks", "food")).toEqual({ moved: 3 });

    const doc = s.getSnapshot().document;
    const live = doc.movements.filter((m) => m.deletedAt == null);
    expect(live.some((m) => m.kind === "expense" && (m.categoryId === "snacks" || m.splits?.some((x) => x.categoryId === "snacks")))).toBe(false);
    // El reparto food+snacks queda en una sola categoría; el transport+snacks sigue repartido.
    expect(live.filter((m) => m.kind === "expense" && m.splits?.length).length).toBe(1);
    expect(doc.categories.find((c) => c.id === "snacks")?.deletedAt).toBeTypeOf("number");
    expect(doc.categories.find((c) => c.id === "food")?.budgetMinor).toBe(foodBudget + 5_000);
    expect(totals(doc, "2026-07")).toEqual(before);
  });

  it("un solo Deshacer la revierte entera", () => {
    const s = freshStore();
    s.upsertCategory({ id: "snacks", name: "Antojos" });
    s.addMovement({ ...gasto, categoryId: "snacks" });
    /* Deshacer es una escritura nueva para la sincronización: puede volver a
       sellar updatedAt un milisegundo después. Lo que debe volver es el contenido. */
    const sinSello = () => JSON.stringify(s.getSnapshot().document.movements.map(({ updatedAt: _sello, fieldUpdatedAt: _sellos, ...resto }) => resto));
    const antes = sinSello();
    s.mergeCategory("snacks", "food");
    expect(s.undo()).toBeTruthy();
    expect(sinSello()).toBe(antes);
    expect(s.getSnapshot().document.categories.find((c) => c.id === "snacks")?.deletedAt).toBeUndefined();
  });

  it("no fusiona consigo misma ni con una que no existe", () => {
    const s = freshStore();
    expect(s.mergeCategory("food", "food")).toBeNull();
    expect(s.mergeCategory("food", "nope")).toBeNull();
  });
});
