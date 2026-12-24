/* Un registro que reemplaza a otro conserva lo que el otro ya decía: si un
 * ajuste de saldo posterior ya lo resumía, si pagaba un fijo, a qué ciclo de la
 * casa iba. Todo lo que se fusiona, se reclasifica o se pasa a la casa cambia
 * de forma, no de saldo. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { displayTransactions } from "../display";
import { accountBalance, confirmedRecurrenceDates } from "../../data/selectors";

const HOY = "2026-12-23";
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-23T17:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });
const pasaUnRato = () => vi.advanceTimersByTime(60_000);

const personal = () => {
  const store = new FlowStore(new MemoryAdapter());
  const cuenta = "acc-bank";
  store.upsertAccount({ ...store.getSnapshot().document.accounts.find((a) => a.id === cuenta)!, openingAsOf: "2026-09-01", openingBalanceMinor: 100_000 });
  const gasto = (date: string, extra = {}) => {
    expect(store.addMovement({ kind: "expense", amountMinor: 1_000, date, paymentMethod: "debit", accountId: cuenta, categoryId: "food", behavior: "flexible", ...extra } as never)).toBe(true);
    pasaUnRato();
    return store.getSnapshot().document.movements[0]!.id;
  };
  const ajustar = (balanceMinor: number, date = HOY) => { expect(store.retakeFrom({ date, accounts: [{ id: cuenta, balanceMinor }] })).toBe(true); pasaUnRato(); };
  const saldo = () => accountBalance(store.getSnapshot().document, cuenta);
  return { store, cuenta, gasto, ajustar, saldo };
};

const conCasa = () => {
  const base = personal();
  const { store } = base;
  const mine = store.getSnapshot().registry.activeProfileId;
  store.createProfile("Rocco", "personal");
  const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
  store.createProfile("Casa", "shared", [mine, rocco]);
  const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
  store.switchProfile(casa);
  store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [mine, rocco], openingBalanceMinor: 60_000, openingAsOf: "2026-11-01" } as never);
  const comun = store.getSnapshot().document.accounts.find((a) => a.name === "Cuenta común")!.id;
  return { ...base, mine, rocco, casa, comun };
};

describe("fusionar gastos con un ajuste de saldo de por medio", () => {
  it("dos gastos que el ajuste del mismo día ya resumía no se restan otra vez", () => {
    const { store, gasto, ajustar, saldo } = personal();
    const ids = [gasto(HOY), gasto(HOY)];
    ajustar(50_000);
    expect(store.mergeMovements(ids)).toMatchObject({ merged: 2 });
    expect(saldo()).toBe(50_000);
  });

  it("dos gastos posteriores al ajuste del mismo día siguen restando", () => {
    const { store, gasto, ajustar, saldo } = personal();
    ajustar(50_000);
    const ids = [gasto(HOY), gasto(HOY)];
    expect(store.mergeMovements(ids)).toMatchObject({ merged: 2 });
    expect(saldo()).toBe(48_000);
  });

  it("uno de antes y otro de después no se fusionan", () => {
    const { store, gasto, ajustar, saldo } = personal();
    const antes = gasto("2026-12-20");
    ajustar(50_000);
    const despues = gasto(HOY);
    expect(store.mergeMovements([antes, despues])).toBeNull();
    expect(store.getSnapshot().notice?.message).toMatch(/se ajustó entre estos gastos/);
    expect(saldo()).toBe(49_000);
  });
});

describe("un ingreso de la casa que en realidad era un aporte", () => {
  it("con el saldo ajustado después, el mismo día, la cuenta común no lo suma otra vez", () => {
    const { store, comun, rocco } = conCasa();
    store.upsertIncomeSource({ id: "src-otros", name: "Otros" });
    const fuente = "src-otros";
    expect(store.addMovement({ kind: "income", amountMinor: 30_000, date: HOY, accountId: comun, sourceId: fuente } as never)).toBe(true);
    const ingreso = store.getSnapshot().document.movements[0]!.id;
    pasaUnRato();
    expect(store.retakeFrom({ accounts: [{ id: comun, balanceMinor: 90_000 }] })).toBe(true);
    pasaUnRato();
    expect(store.reclassifyHouseIncomeAsContribution({ movementId: ingreso, fromProfileId: rocco })).toBe(true);
    expect(accountBalance(store.getSnapshot().document, comun)).toBe(90_000);
  });
});

describe("el pago de un fijo que pasa a la casa", () => {
  it("no vuelve como atrasado, y deshacer lo deja como estaba", () => {
    const { store, mine, casa, cuenta, gasto } = conCasa();
    store.switchProfile(mine);
    store.upsertRecurringRule({ label: "Internet", type: "expense", amountMinor: 1_000, cadence: "monthly", dueDay: 20, categoryId: "food", accountId: cuenta, paymentMethod: "debit", behavior: "fixed", startDate: "2026-12-20" } as never);
    const regla = () => store.getSnapshot().document.recurringRules.find((r) => r.label === "Internet")!;
    const pago = gasto("2026-12-20", { recurringRuleId: regla().id });
    const pagadas = () => [...confirmedRecurrenceDates(store.getSnapshot().document, regla(), ["2026-12-20", "2027-01-20"])];
    expect(pagadas()).toEqual(["2026-12-20"]);
    expect(store.moveExpenseToHousehold(pago, { sharedProfileId: casa, sharedCategoryId: store.householdCategories(casa)[0]!.id })).toBe(true);
    expect(pagadas()).toEqual(["2026-12-20"]);
    expect(store.undo()).toBe(true);
    expect(regla().skippedDates ?? []).toEqual([]);
    expect(pagadas()).toEqual(["2026-12-20"]);
  });
});

describe("las etiquetas de un gasto que pasa a la casa", () => {
  it("siguen en el libro personal, y la fila las muestra", () => {
    const { store, mine, casa, gasto } = conCasa();
    store.switchProfile(mine);
    const id = gasto(HOY, { tags: ["viaje"] });
    expect(store.moveExpenseToHousehold(id, { sharedProfileId: casa, sharedCategoryId: store.householdCategories(casa)[0]!.id })).toBe(true);
    expect(displayTransactions(store.getSnapshot().document)[0]).toMatchObject({ type: "household", tags: ["viaje"] });
    expect(store.documentOf(casa)!.movements.some((m) => m.tags?.length)).toBe(false);
  });
});

describe("fusionar subcategorías con un gasto repartido", () => {
  it("si el reparto queda en una sola parte, el gasto toma esa subcategoría", () => {
    const { store, gasto } = personal();
    const id = gasto(HOY, { categoryId: "groceries", splits: [{ categoryId: "food", amountMinor: 400 }, { categoryId: "delivery", amountMinor: 600 }] });
    expect(store.mergeCategory("food", "delivery")).toEqual({ moved: 1 });
    const gastoFinal = store.getSnapshot().document.movements.find((m) => m.id === id)!;
    expect(gastoFinal).toMatchObject({ categoryId: "delivery" });
    expect((gastoFinal as { splits?: unknown }).splits).toBeUndefined();
  });
});
