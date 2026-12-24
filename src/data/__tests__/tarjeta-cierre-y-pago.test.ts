/* La proyección no cambia de un día a otro si no se registró nada (2026-12-24).
 *
 * Una tarjeta que cierra y se paga el mismo día del mes mostraba «por pagar hoy»
 * el estado que acababa de cerrar, y al día siguiente lo pasaba un mes. Y un pago
 * anotado para después bajaba lo vencido sin descontarse de la cuenta. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../repository";
import { upcomingPayments } from "../readings";
import { knownCashForecast } from "../selectors";
import { cardPaymentsAfter } from "../personalCycle";
import { cardDuesInCycle } from "../../state/cardDues";
import { debtAlerts } from "../../state/debtAlerts";
import { cardViews } from "../../state/views";

const FIN = "2026-12-20";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-10-01T15:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

const libro = (closingDay: number, dueDay: number) => {
  const store = new FlowStore(new MemoryAdapter());
  expect(store.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 900_000, closingDay, dueDay })).toBe(true);
  const base = store.getSnapshot().document;
  const card = base.creditCards[0]!.id;
  const account = base.accounts.find((a) => a.deletedAt == null)!.id;
  const categoryId = base.categories.find((c) => c.deletedAt == null)!.id;
  expect(store.addMovement({ kind: "income", amountMinor: 500_000, date: "2026-10-01", accountId: account, sourceId: base.incomeSources[0]!.id })).toBe(true);
  return {
    store, card, account, doc: () => store.getSnapshot().document,
    compra: (date: string, amountMinor: number) => expect(store.addMovement({ kind: "expense", amountMinor, date, paymentMethod: "credit", cardId: card, categoryId, behavior: "flexible" })).toBe(true),
    pago: (date: string, amountMinor: number) => expect(store.addMovement({ kind: "transfer", amountMinor, date, from: { kind: "account", id: account }, to: { kind: "card", id: card } })).toBe(true)
  };
};

const saldoAl = (doc: ReturnType<ReturnType<typeof libro>["doc"]>, hoy: string, fecha: string) =>
  knownCashForecast(doc, hoy, 60).points.find((point) => point.date === fecha)!.balanceMinor;

describe("tarjeta que cierra y se paga el mismo día", () => {
  it("el estado que cierra hoy se paga el mes que viene, y el anterior hoy", () => {
    const { doc, compra, card } = libro(17, 17);
    compra("2026-10-10", 30_000); // cierra el 17 oct., se paga el 17 nov.
    compra("2026-11-05", 20_000); // cierra el 17 nov., se paga el 17 dic.
    const pagos = upcomingPayments(doc(), "2026-11-17", 40).filter((p) => p.sourceId === card);
    expect(pagos.map((p) => [p.date, p.amountMinor, p.overdue])).toEqual([["2026-11-17", 30_000, false], ["2026-12-17", 20_000, false]]);
    const eventos = knownCashForecast(doc(), "2026-11-17", 40).events.map((event) => [event.date, event.amountMinor]);
    expect(eventos).toEqual([["2026-11-17", 30_000], ["2026-12-17", 20_000]]);
    // Y el aviso y la cabecera de Tarjetas dicen lo que vence hoy.
    expect(debtAlerts(doc(), "2026-11-17", 0).due.map((alert) => [alert.date, alert.amounts[0]!.amountMinor])).toEqual([["2026-11-17", 30_000]]);
    expect(cardDuesInCycle(cardViews(doc(), "2026-11-17"), { startDate: "2026-11-01", endDate: "2026-11-30" }, "2026-11-17").map((due) => [due.date, due.amountMinor])).toEqual([["2026-11-17", 30_000]]);
  });

  it("con el anterior ya pagado, el próximo pago no es hoy", () => {
    const { doc, compra, pago } = libro(17, 17);
    compra("2026-10-10", 30_000);
    compra("2026-11-05", 20_000);
    pago("2026-11-12", 30_000);
    expect(cardViews(doc(), "2026-11-17")[0]!.dueDate).toBe("2026-12-17");
    // Al 30 nov. queda lo mismo visto el 16, el 17 y el 18.
    expect(["2026-11-16", "2026-11-17", "2026-11-18"].map((hoy) => saldoAl(doc(), hoy, "2026-11-30"))).toEqual([470_000, 470_000, 470_000]);
  });
});

describe("pago de una deuda anotado para después", () => {
  it("no sube el saldo previsto de una tarjeta vencida", () => {
    const { doc, compra, pago } = libro(4, 1);
    compra("2026-10-02", 40_000); // cierra el 4 oct., vence el 1 nov.
    const antes = saldoAl(doc(), "2026-11-10", FIN);
    expect(antes).toBe(460_000);
    pago("2026-11-20", 25_000);
    expect(["2026-11-10", "2026-11-19", "2026-11-20", "2026-11-21"].map((hoy) => saldoAl(doc(), hoy, FIN))).toEqual([antes, antes, antes, antes]);
  });

  it("lo que pasa de lo que se debe también sale de la cuenta", () => {
    const { doc, compra, pago } = libro(4, 1);
    compra("2026-10-02", 40_000);
    compra("2026-11-06", 15_000); // se paga el 1 ene., después de la fecha que se mira.
    pago("2026-11-20", 55_000);
    expect(["2026-11-10", "2026-11-20", "2026-11-21"].map((hoy) => saldoAl(doc(), hoy, FIN))).toEqual([445_000, 445_000, 445_000]);
    // Y lo que se paga antes no se vuelve a restar el 1 ene.
    expect(cardPaymentsAfter(doc(), "2026-11-10", FIN, "PEN")).toEqual([]);
  });

  it("en un préstamo tampoco cambia el saldo previsto al llegar el día", () => {
    const { doc, store, account } = libro(4, 1);
    expect(store.upsertLoan({ name: "Banco", currency: "PEN", openingBalanceMinor: 120_000, openingAsOf: "2026-10-01", installmentMinor: 10_000, dueDay: 15 })).toBe(true);
    const loan = doc().loans![0]!.id;
    expect(store.addMovement({ kind: "transfer", amountMinor: 35_000, date: "2026-11-20", from: { kind: "account", id: account }, to: { kind: "loan", id: loan } })).toBe(true);
    const saldos = ["2026-11-10", "2026-11-19", "2026-11-20", "2026-11-21"].map((hoy) => saldoAl(doc(), hoy, "2026-12-10"));
    expect(new Set(saldos).size).toBe(1);
  });
});
