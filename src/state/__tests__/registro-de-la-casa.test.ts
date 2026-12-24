/* Registrar de quién es un gasto en un solo acto (REG-97): a medias, de la casa
 * con la devolución ya recibida, y un gasto personal que pasa a la casa. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance, householdCashBoxId, householdCommonAccountId, receivables } from "../../data/selectors";
import { displayTransactions } from "../display";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-23T17:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

const HOY = "2026-12-23";
const cena = { kind: "expense", date: HOY, paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 9_001, note: "Cena", reimbursable: true, owedBy: "Rocco", owedMinor: 4_500 } as const;

const conCasa = () => {
  const store = new FlowStore(new MemoryAdapter());
  const mine = store.getSnapshot().registry.activeProfileId;
  store.createProfile("Rocco", "personal");
  const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
  store.createProfile("Casa", "shared", [mine, rocco]);
  const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
  store.switchProfile(casa);
  store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [mine, rocco], openingBalanceMinor: 60_000, openingAsOf: "2026-11-01" } as never);
  store.switchProfile(mine);
  const sharedCategoryId = store.householdCategories(casa)[0]!.id;
  const compra = { sharedProfileId: casa, payerProfileId: mine, amountMinor: 15_000, date: HOY, note: "Mercado", sharedCategoryId, behavior: "flexible" as const, instrument: { method: "debit" as const, accountId: "acc-bank" } };
  const comun = () => { const house = store.documentOf(casa)!; return accountBalance(house, householdCommonAccountId(house, [mine, rocco])!); };
  const caja = () => { const house = store.documentOf(casa)!; return accountBalance(house, householdCashBoxId(house)!); };
  return { store, mine, casa, compra, comun, caja };
};

describe("a medias", () => {
  it("sólo queda por cobrar la parte de la otra persona", () => {
    const { store } = conCasa();
    expect(store.addMovement(cena)).toBe(true);
    expect(receivables(store.getSnapshot().document)[0]).toMatchObject({ owedBy: "Rocco", amountMinor: 9_001, owedMinor: 4_500, pendingMinor: 4_500 });
  });
  it("con la devolución recibida guarda las dos cosas, y un Deshacer quita ambas", () => {
    const { store } = conCasa();
    const antes = accountBalance(store.getSnapshot().document, "acc-bank");
    expect(store.addMovement(cena, { returnedTo: "acc-bank" })).toBe(true);
    const doc = store.getSnapshot().document;
    expect(doc.movements[0]).toMatchObject({ note: "Cena" });
    expect(doc.movements[1]).toMatchObject({ refundOf: doc.movements[0]!.id, amountMinor: 4_500, note: "Devolución de Rocco" });
    expect(accountBalance(doc, "acc-bank")).toBe(antes - 4_501);
    expect(receivables(doc).filter((row) => row.pendingMinor > 0)).toHaveLength(0);
    store.undo();
    expect(store.getSnapshot().document.movements.some((m) => m.deletedAt == null && (m.note === "Cena" || m.note === "Devolución de Rocco"))).toBe(false);
  });
  it("un gasto por cobrar de antes, sin parte, se sigue cobrando entero", () => {
    const { store } = conCasa();
    const { owedMinor: _parte, ...entero } = cena;
    store.addMovement(entero);
    expect(receivables(store.getSnapshot().document)[0]).toMatchObject({ pendingMinor: 9_001 });
  });
});

describe("de la casa con la devolución recibida", () => {
  it("deja tu cuenta y la caja como estaban, y descuenta la cuenta común", () => {
    const { store, mine, compra, comun, caja } = conCasa();
    const antes = { mia: accountBalance(store.getSnapshot().document, "acc-bank"), comun: comun() };
    expect(store.addHouseholdAdvance({ ...compra, returnedTo: "acc-bank" })).toBe(true);
    expect(accountBalance(store.getSnapshot().document, "acc-bank")).toBe(antes.mia);
    expect(comun()).toBe(antes.comun - 15_000);
    expect(caja()).toBe(0);
    expect(store.houseTransfer(mine)!.returns).toHaveLength(0);
    store.undo();
    expect(comun()).toBe(antes.comun);
    expect(accountBalance(store.getSnapshot().document, "acc-bank")).toBe(antes.mia);
  });
});

describe("un gasto personal que pasa a la casa", () => {
  it("se reemplaza en el mismo acto", () => {
    const { store, compra } = conCasa();
    store.addMovement({ ...cena, reimbursable: undefined, owedBy: undefined, owedMinor: undefined });
    const original = store.getSnapshot().document.movements[0]!;
    const antes = accountBalance(store.getSnapshot().document, "acc-bank");
    expect(store.addHouseholdAdvance({ ...compra, amountMinor: 9_001, replaces: { movementId: original.id, createdAt: original.createdAt } })).toBe(true);
    const doc = store.getSnapshot().document;
    expect(doc.movements.find((m) => m.id === original.id)!.deletedAt).toBeDefined();
    expect(accountBalance(doc, "acc-bank")).toBe(antes);
  });
  it("con una devolución registrada se rechaza y no cambia nada", () => {
    const { store, compra, casa } = conCasa();
    store.addMovement(cena, { returnedTo: "acc-bank" });
    const original = store.getSnapshot().document.movements[0]!;
    const antes = store.documentOf(casa)!.movements.length;
    expect(store.addHouseholdAdvance({ ...compra, replaces: { movementId: original.id, createdAt: original.createdAt } })).toBe(false);
    expect(store.getSnapshot().notice?.message).toContain("Elimina la devolución");
    expect(store.getSnapshot().document.movements.find((m) => m.id === original.id)!.deletedAt).toBeUndefined();
    expect(store.documentOf(casa)!.movements).toHaveLength(antes);
  });
});

describe("un reembolso de la casa", () => {
  it("parcial: dice qué gasto devuelve, con qué se pagó y cuánto sigue pendiente", () => {
    const { store, mine, casa, compra, comun, caja } = conCasa();
    expect(store.addHouseholdAdvance(compra)).toBe(true);
    const gasto = store.houseTransfer(mine)!.returns[0]!;
    expect(gasto).toMatchObject({ label: "Mercado", amountMinor: 15_000, paidWith: store.getSnapshot().document.accounts.find((account) => account.id === "acc-bank")!.name });
    const antes = { mia: accountBalance(store.getSnapshot().document, "acc-bank"), comun: comun() };
    expect(store.addHouseholdSettlement({ sharedProfileId: casa, memberProfileId: mine, amountMinor: 6_000, date: HOY, note: "Devolución de Mercado", target: { kind: "account", id: "acc-bank" }, returnOf: gasto.linkId })).toBe(true);
    expect(accountBalance(store.getSnapshot().document, "acc-bank")).toBe(antes.mia + 6_000);
    expect(comun()).toBe(antes.comun - 6_000);
    expect(caja()).toBe(0);
    expect(store.houseTransfer(mine)!.returns[0]).toMatchObject({ amountMinor: 9_000 });
    const filas = displayTransactions(store.getSnapshot().document);
    expect(filas.find((fila) => fila.refund)).toMatchObject({ refundOfLabel: "Mercado", refundBy: "La casa" });
    expect(filas.find((fila) => fila.description === "Mercado")).toMatchObject({ refundedMinor: 6_000 });
  });
});
