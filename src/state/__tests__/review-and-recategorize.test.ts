// Tocar da más (revamp): cambiar la categoría desde la fila y marcar como
// revisados de a varios, sin abrir el formulario.
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { totals } from "../../data/selectors";

const freshStore = () => new FlowStore(new MemoryAdapter());
const gasto = { kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 1_500 } as const;

describe("recategorizeMovement", () => {
  it("mueve el gasto a otra categoría y deja el resto del hecho intacto", () => {
    const s = freshStore();
    expect(s.upsertCategory({ id: "transport", name: "Transporte" })).toBe(true);
    expect(s.addMovement({ ...gasto, note: "Taxi" })).toBe(true);
    const id = s.getSnapshot().document.movements[0].id;
    const before = totals(s.getSnapshot().document, "2026-07");

    expect(s.recategorizeMovement(id, "transport")).toBe(true);

    const after = s.getSnapshot().document.movements[0];
    expect(after).toMatchObject({ categoryId: "transport", note: "Taxi", amountMinor: 1_500, date: "2026-07-03" });
    expect(totals(s.getSnapshot().document, "2026-07")).toEqual(before);
  });

  it("rechaza una categoría que no existe, como cualquier edición", () => {
    const s = freshStore();
    s.addMovement(gasto);
    const id = s.getSnapshot().document.movements[0].id;
    expect(s.recategorizeMovement(id, "no-existe")).toBe(false);
    expect(s.getSnapshot().document.movements[0]).toMatchObject({ categoryId: "food" });
  });

  it("un gasto repartido se abre para editarlo: no tiene UNA categoría", () => {
    const s = freshStore();
    s.upsertCategory({ id: "transport", name: "Transporte" });
    s.addMovement({ ...gasto, splits: [{ categoryId: "food", amountMinor: 1_000 }, { categoryId: "transport", amountMinor: 500 }] });
    const id = s.getSnapshot().document.movements[0].id;
    expect(s.recategorizeMovement(id, "transport")).toBe(false);
    expect(s.getSnapshot().notice?.message).toMatch(/repartido/);
  });

  it("en un ingreso, la categoría es la fuente", () => {
    const s = freshStore();
    s.addMovement({ kind: "income", amountMinor: 50_000, date: "2026-07-01", accountId: "acc-bank", sourceId: "src-salary" });
    expect(s.upsertIncomeSource({ id: "src-otro", name: "Otro" })).toBe(true);
    const id = s.getSnapshot().document.movements[0].id;
    expect(s.recategorizeMovement(id, "src-otro")).toBe(true);
    expect(s.getSnapshot().document.movements[0]).toMatchObject({ kind: "income", sourceId: "src-otro", amountMinor: 50_000 });
  });
});

describe("markReviewed", () => {
  it("marca varios a la vez, sube updatedAt para que la marca viaje, y no toca totales", () => {
    const s = freshStore();
    s.addMovement(gasto);
    s.addMovement({ ...gasto, amountMinor: 700 });
    const ids = s.getSnapshot().document.movements.map((m) => m.id);
    const before = s.getSnapshot().document.movements.map((m) => m.updatedAt);
    const totalsBefore = totals(s.getSnapshot().document, "2026-07");

    expect(s.markReviewed(ids)).toBe(true);

    const after = s.getSnapshot().document.movements;
    expect(after.every((m) => typeof m.reviewedAt === "number")).toBe(true);
    after.forEach((m, i) => expect(m.updatedAt).toBeGreaterThanOrEqual(before[i]));
    expect(totals(s.getSnapshot().document, "2026-07")).toEqual(totalsBefore);
  });

  it("desmarcar quita la marca; repetir lo mismo no escribe nada", () => {
    const s = freshStore();
    s.addMovement(gasto);
    const id = s.getSnapshot().document.movements[0].id;
    expect(s.markReviewed([id])).toBe(true);
    expect(s.markReviewed([id])).toBe(false);
    expect(s.markReviewed([id], false)).toBe(true);
    expect(s.getSnapshot().document.movements[0].reviewedAt).toBeUndefined();
  });
});

describe("abreviatura de la tarjeta", () => {
  it("se guarda en mayúsculas y hasta tres letras; vacía vuelve a las iniciales", () => {
    const s = freshStore();
    expect(s.upsertCard({ id: "c1", name: "Visa Oro", currency: "PEN", issuerName: "Scotiabank", shortLabel: " sco tia " } as never)).toBe(true);
    expect(s.getSnapshot().document.creditCards.find((c) => c.id === "c1")?.shortLabel).toBe("SCO");
    s.upsertCard({ id: "c1", name: "Visa Oro", currency: "PEN", shortLabel: "" });
    expect(s.getSnapshot().document.creditCards.find((c) => c.id === "c1")?.shortLabel).toBeUndefined();
  });
});
