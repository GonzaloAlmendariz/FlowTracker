/* Lo que no se acepta al editar categorías y medios de pago (T-65 y T-09). */
import { describe, expect, it } from "vitest";
import { MemoryAdapter } from "../../data/repository";
import { FlowStore } from "../store";
import { instrumentInUse } from "../storeRules";

const abrir = () => { const s = new FlowStore(new MemoryAdapter()); return { s, doc: () => s.getSnapshot().document }; };

describe("subcategorías con el mismo nombre", () => {
  it("no se crean ni se renombran así, aunque cambien las mayúsculas", () => {
    const { s, doc } = abrir();
    expect(s.upsertCategory({ id: "a", name: "Jardín" })).toBe(true);
    const antes = doc().categories.length;
    expect(s.upsertCategory({ id: "b", name: " jardín " })).toBe(false);
    expect(s.getSnapshot().notice?.message).toBe('Ya existe la subcategoría "Jardín".');
    expect(doc().categories).toHaveLength(antes);
    expect(s.upsertCategory({ id: "c", name: "Patio" })).toBe(true);
    expect(s.upsertCategory({ id: "c", name: "JARDÍN" })).toBe(false);
  });

  it("la misma cambia de mayúsculas, y el nombre de una retirada queda libre", () => {
    const { s } = abrir();
    s.upsertCategory({ id: "a", name: "jardín" });
    expect(s.upsertCategory({ id: "a", name: "Jardín" })).toBe(true);
    expect(s.removeCategory("a")).toBe(true);
    expect(s.upsertCategory({ id: "b", name: "Jardín" })).toBe(true);
  });

  it("dos que ya se llamaban igual se siguen pudiendo editar", () => {
    const { s, doc } = abrir();
    s.upsertCategory({ id: "a", name: "Jardín" });
    s.upsertCategory({ id: "b", name: "Patio" });
    s.replaceActive({ ...doc(), categories: doc().categories.map((one) => (one.id === "b" ? { ...one, name: "Jardín" } : one)) });
    expect(s.upsertCategory({ id: "b", name: "Jardín", budgetMinor: 10_000 })).toBe(true);
  });
});

it("un medio de pago con movimientos no se retira", () => {
  const { s, doc } = abrir();
  s.upsertAccount({ id: "bcp", name: "BCP", currency: "PEN" });
  s.upsertInstrument({ id: "yape", name: "Yape", accountId: "bcp" });
  expect(instrumentInUse(doc(), "yape")).toBe(false);
  expect(s.addMovement({ kind: "expense", amountMinor: 1_000, date: "2026-12-05", paymentMethod: "debit", accountId: "bcp", instrumentId: "yape", categoryId: doc().categories[0]!.id, behavior: "flexible" })).toBe(true);
  expect(instrumentInUse(doc(), "yape")).toBe(true);
  expect(s.removeInstrument("yape")).toBe(false);
});
