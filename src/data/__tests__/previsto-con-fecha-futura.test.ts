/* Dejar anotado algo con una fecha que todavía no llega no cambia lo que se
 * prevé: el aporte del 30 se restaba como pendiente y, al anotarlo, dejaba de
 * restarse hasta el 30. Lo mismo con el pago de la tarjeta. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../repository";
import { cardPaymentsAhead, knownCashForecast } from "../selectors";

const HOY = "2026-12-10";
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-10T17:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

const libro = () => {
  const store = new FlowStore(new MemoryAdapter());
  const doc = () => store.getSnapshot().document;
  store.upsertAccount({ ...doc().accounts.find((a) => a.id === "acc-bank")!, openingAsOf: "2026-09-01", openingBalanceMinor: 100_000 });
  const cuenta = (extra: { name: string; currency?: string; liquidity?: string }) => {
    store.upsertAccount({ openingBalanceMinor: 0, openingAsOf: "2026-09-01", currency: "PEN", ...extra } as never);
    return doc().accounts.find((a) => a.name === extra.name)!.id;
  };
  const alFinal = () => knownCashForecast(doc(), HOY, 25, "PEN").points.at(-1)!.balanceMinor;
  return { store, doc, cuenta, alFinal };
};

describe("lo previsto con registros de fecha futura", () => {
  it("una transferencia futura a otra moneda se resta de lo previsto", () => {
    const { store, cuenta, alFinal } = libro();
    const dolares = cuenta({ name: "Dólares", currency: "USD" });
    store.addMovement({ kind: "transfer", amountMinor: 37_000, amountToMinor: 10_000, date: "2026-12-20", from: { kind: "account", id: "acc-bank" }, to: { kind: "account", id: dolares } } as never);
    expect(alFinal()).toBe(63_000);
  });

  it("una transferencia futura entre dos cuentas propias en soles no cambia lo previsto", () => {
    const { store, cuenta, alFinal } = libro();
    const otra = cuenta({ name: "Otra", currency: "PEN" });
    store.addMovement({ kind: "transfer", amountMinor: 37_000, date: "2026-12-20", from: { kind: "account", id: "acc-bank" }, to: { kind: "account", id: otra } } as never);
    expect(alFinal()).toBe(100_000);
  });

  it("el aporte a la casa anotado con fecha futura se resta de lo previsto", () => {
    const { store, doc, alFinal } = libro();
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Rocco", "personal");
    const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    store.createProfile("Casa", "shared", [mine, rocco]);
    const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    store.switchProfile(casa);
    store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [mine, rocco], openingBalanceMinor: 0, openingAsOf: "2026-09-01" } as never);
    store.switchProfile(mine);
    expect(store.addContribution({ amountMinor: 40_000, date: "2026-12-20", fromAccountId: "acc-bank", toProfileId: casa })).toBeTruthy();
    expect(alFinal()).toBe(60_000);
    expect(knownCashForecast(doc(), HOY, 25, "PEN").events).toMatchObject([{ kind: "houseContribution", date: "2026-12-20", amountMinor: 40_000 }]);
  });

  it("el pago de la tarjeta anotado con fecha futura no sube lo previsto", () => {
    const { store, doc, alFinal } = libro();
    store.upsertCard({ name: "Visa", creditLimitMinor: 500_000, currency: "PEN", closingDay: 5, dueDay: 20, openingDebtMinor: 0, openingAsOf: "2026-09-01" } as never);
    const card = doc().creditCards.find((c) => c.name === "Visa")!;
    store.addMovement({ kind: "expense", amountMinor: 30_000, date: "2026-11-20", paymentMethod: "credit", cardId: card.id, categoryId: "food", behavior: "flexible" } as never);
    expect(alFinal()).toBe(70_000);
    expect(store.payCard({ kind: "transfer", amountMinor: 30_000, date: "2026-12-18", from: { kind: "account", id: "acc-bank" }, to: { kind: "card", id: card.id, currency: "PEN" } } as never)).toBe(true);
    expect(alFinal()).toBe(70_000);
    // Sale el día en que se anotó, no el del vencimiento: sigue siendo un solo pago.
    expect(cardPaymentsAhead(doc(), doc().creditCards.find((c) => c.id === card.id)!, HOY, "PEN")).toMatchObject([{ date: "2026-12-18", amountMinor: 30_000 }]);
  });

  it("el ingreso fijo que entra a la CTS no sube lo previsto", () => {
    const { store, doc, cuenta, alFinal } = libro();
    const cts = cuenta({ name: "CTS", liquidity: "cts" });
    expect(store.upsertRecurringRule({ label: "Depósito de CTS", type: "income", amountMinor: 90_000, cadence: "monthly", dueDay: 15, sourceId: doc().incomeSources[0]!.id, accountId: cts, startDate: "2026-12-01" } as never)).toBe(true);
    expect(alFinal()).toBe(100_000);
  });
});
