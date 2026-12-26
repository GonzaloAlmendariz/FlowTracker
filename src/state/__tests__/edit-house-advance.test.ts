/* Un gasto de la casa que alguien adelantó se edita entero (2026-10-03).
 *
 * «Comida» quedó a las 05:40 y no había cómo corregirla: en el perfil personal
 * la fila no abría, y desde la casa o con tarjeta se editaba UNA pierna — la
 * otra seguía diciendo otra cosa y, con otro monto, la caja dejaba de valer
 * cero. `editHouseholdAdvance` reescribe las tres piernas en un acto. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance } from "../../data/selectors";
import type { Movement } from "../../data/model";

const casa = (method: "debit" | "credit", installments?: { count: number; startMonth: string }) => {
  const store = new FlowStore(new MemoryAdapter());
  const mine = store.getSnapshot().registry.activeProfileId;
  store.createProfile("Rocco", "personal");
  const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
  store.createProfile("Casa", "shared", [mine, rocco]);
  const casaId = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
  store.switchProfile(casaId);
  store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [mine, rocco] });
  const cat = store.householdCategories(casaId)[0]!.id;
  store.switchProfile(mine);
  expect(store.upsertCard({ name: "Visa Clásica", currency: "PEN", creditLimitMinor: 470_000, closingDay: 21, dueDay: 15 })).toBe(true);
  const card = store.getSnapshot().document.creditCards[0]!.id;
  const instrument = method === "debit" ? { method: "debit", accountId: "acc-bank" } : { method: "credit", cardId: card };
  expect(store.addHouseholdAdvance({ sharedProfileId: casaId, payerProfileId: mine, amountMinor: 6_749, date: "2026-09-27", time: "05:40", note: "Comida", sharedCategoryId: cat, behavior: "flexible", instrument, ...(installments ? { installments } : {}) } as never)).toBe(true);
  const privado = store.getSnapshot().document.movements.find((m) => m.linkId && m.deletedAt == null)!;
  const legs = () => [...store.documentOf(mine)!.movements, ...store.documentOf(casaId)!.movements].filter((m) => m.linkId === privado.linkId && m.deletedAt == null);
  const caja = () => { const doc = store.documentOf(casaId)!; return accountBalance(doc, doc.accounts.find((a) => a.liquidity === "caja")!.id); };
  return { store, mine, casaId, privado, legs, caja };
};

const expense = (legs: Movement[]) => legs.filter((m) => m.kind === "expense");

describe("editar un gasto de la casa", () => {
  it("desde el perfil personal, con tarjeta: las tres piernas cambian y la caja sigue en cero", () => {
    const { store, privado, legs, caja } = casa("credit");
    expect(legs()).toHaveLength(3);

    expect(store.editHouseholdAdvance({ movementId: privado.id, amountMinor: 7_000, date: "2026-09-27", time: "17:40", note: "Comida del sábado" })).toBe(true);

    expect(legs().every((m) => m.amountMinor === 7_000 && m.date === "2026-09-27" && m.note === "Comida del sábado")).toBe(true);
    expect(expense(legs()).every((m) => m.time === "17:40")).toBe(true);
    expect(caja()).toBe(0);
  });

  it("con débito, la salida de la cuenta guarda la hora, y corregir sin ella no borra la de la casa", () => {
    const { store, mine, privado, legs } = casa("debit");
    expect(privado.time).toBe("05:40");
    // Un registro de antes: la salida quedó sin hora.
    const libro = store.documentOf(mine)!;
    expect(store.replaceActive({ ...libro, movements: libro.movements.map((m) => (m.id === privado.id ? { ...m, time: undefined } : m)) })).toBe(true);
    expect(store.editHouseholdAdvance({ movementId: privado.id, amountMinor: 7_000, date: "2026-09-27", note: "Comida" })).toBe(true);
    expect(expense(legs()).map((m) => m.time)).toEqual(["05:40"]);
    expect(store.editHouseholdAdvance({ movementId: privado.id, amountMinor: 7_000, date: "2026-09-27", time: "17:40", note: "Comida" })).toBe(true);
    expect(store.getSnapshot().document.movements.find((m) => m.id === privado.id)!.time).toBe("17:40");
    // Y quitarla a propósito, sí la quita.
    expect(store.editHouseholdAdvance({ movementId: privado.id, amountMinor: 7_000, date: "2026-09-27", note: "Comida" })).toBe(true);
    expect(expense(legs())[0]!.time).toBeUndefined();
  });

  it("con la subcategoría «Para la casa» archivada se sigue pagando la casa con tarjeta", () => {
    const { store, mine, casaId, privado } = casa("credit");
    const doc = store.getSnapshot().document;
    store.switchProfile(casaId);
    expect(store.upsertCategory({ id: "solo-casa", name: "Limpieza a fondo" } as never)).toBe(true);
    store.switchProfile(mine);
    const pagar = () => store.addHouseholdAdvance({ sharedProfileId: casaId, payerProfileId: mine, amountMinor: 1_000, date: "2026-09-28", sharedCategoryId: "solo-casa", behavior: "flexible", instrument: { method: "credit", cardId: doc.creditCards[0]!.id } });
    expect(privado).toBeTruthy();
    expect(pagar()).toBe(true);
    expect(store.setCategoryArchived("para-la-casa", true)).toBe(true);
    expect(pagar()).toBe(true);
  });

  it("desde la casa, con débito: igual, y la cuenta de quien pagó baja lo nuevo", () => {
    const { store, mine, casaId, legs, caja } = casa("debit");
    const before = accountBalance(store.documentOf(mine)!, "acc-bank");
    store.switchProfile(casaId);
    const gastoCasa = store.getSnapshot().document.movements.find((m) => m.kind === "expense" && m.linkId && m.deletedAt == null)!;

    expect(store.editHouseholdAdvance({ movementId: gastoCasa.id, amountMinor: 5_000, date: "2026-09-28", time: "17:40" })).toBe(true);

    expect(legs().every((m) => m.amountMinor === 5_000 && m.date === "2026-09-28")).toBe(true);
    expect(caja()).toBe(0);
    expect(accountBalance(store.documentOf(mine)!, "acc-bank")).toBe(before + 6_749 - 5_000);
  });

  it("un deshacer devuelve los dos libros", () => {
    const { store, privado, legs } = casa("credit");
    expect(store.editHouseholdAdvance({ movementId: privado.id, amountMinor: 7_000, date: "2026-09-27", time: "17:40" })).toBe(true);
    expect(store.undo()).toBe(true);
    expect(legs().every((m) => m.amountMinor === 6_749)).toBe(true);
    expect(expense(legs()).every((m) => m.time === "05:40")).toBe(true);
  });

  it("no toca nada si va en cuotas, ni si no es un gasto de la casa", () => {
    const { store, privado, legs } = casa("credit");
    const doc = store.getSnapshot().document;
    store.addMovement({ kind: "expense", amountMinor: 1_000, date: "2026-09-27", paymentMethod: "debit", accountId: "acc-bank", categoryId: doc.categories.find((c) => c.deletedAt == null)!.id, behavior: "flexible" });
    const propio = store.getSnapshot().document.movements[0]!;
    expect(store.editHouseholdAdvance({ movementId: propio.id, amountMinor: 2_000, date: "2026-09-27" })).toBe(false);
    expect(store.editHouseholdAdvance({ movementId: privado.id, amountMinor: 0, date: "2026-09-27" })).toBe(false);
    expect(legs().every((m) => m.amountMinor === 6_749)).toBe(true);

    const enCuotas = casa("credit", { count: 3, startMonth: "2026-10" });
    expect(enCuotas.store.editHouseholdAdvance({ movementId: enCuotas.privado.id, amountMinor: 7_000, date: "2026-09-27" })).toBe(false);
    expect(enCuotas.legs().every((m) => m.amountMinor === 6_749)).toBe(true);
  });
});
