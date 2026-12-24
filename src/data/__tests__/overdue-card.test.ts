/* Una tarjeta vencida e impaga se ve vencida en todas partes (2026-10-03).
 *
 * Gonzalo tenía la Visa Oro y la Mastercard vencidas el 1 oct. sin pago
 * registrado. Sólo la proyección lo sabía: Inicio pasaba la deuda al 1 nov.
 * con `overdue: false`, Tarjetas la borraba de «A pagar hasta…» y los avisos
 * la saltaban. `overdueStatement` es la única vara; aquí se mide que cada
 * lugar la use. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../repository";
import { cardRuleEvents, currentStatementBalance, nextStatementAccruing, overdueStatement } from "../selectors";
import { upcomingPayments } from "../readings";
import type { ExpenseMovement, ProfileDocument, RecurringRule } from "../model";
import { cardViews } from "../../state/views";
import { buildReminders } from "../../lib/reminders";
import { reminderItems, reminderMessage } from "../../lib/dueReminder";

const HOY = "2026-10-03";

// Cierra el 4, paga el 1: el consumo del 2 set. cae en el estado del 4 set., que vence el 1 oct.
const conVisaOro = (pagada = false) => {
  const store = new FlowStore(new MemoryAdapter());
  expect(store.upsertCard({ name: "Visa Oro", currency: "PEN", creditLimitMinor: 55_000, closingDay: 4, dueDay: 1 })).toBe(true);
  const card = store.getSnapshot().document.creditCards[0]!.id;
  const category = store.getSnapshot().document.categories.find((c) => c.deletedAt == null)!.id;
  expect(store.addMovement({ kind: "expense", amountMinor: 21_845, date: "2026-09-02", paymentMethod: "credit", cardId: card, categoryId: category, behavior: "flexible" })).toBe(true);
  if (pagada) {
    const account = store.getSnapshot().document.accounts.find((a) => a.deletedAt == null)!.id;
    expect(store.addMovement({ kind: "income", amountMinor: 50_000, date: "2026-09-25", accountId: account, sourceId: store.getSnapshot().document.incomeSources[0]!.id })).toBe(true);
    expect(store.addMovement({ kind: "transfer", amountMinor: 21_845, date: "2026-09-30", from: { kind: "account", id: account }, to: { kind: "card", id: card } })).toBe(true);
  }
  return { doc: store.getSnapshot().document, card };
};

describe("tarjeta vencida e impaga", () => {
  it("el selector la reconoce con su fecha y su monto, y no si se pagó", () => {
    const { doc, card } = conVisaOro();
    expect(overdueStatement(doc, card, HOY, "PEN")).toEqual({ dueOn: "2026-10-01", lastDueOn: "2026-10-01", statements: 1, amountMinor: 21_845 });
    // Antes del vencimiento no está vencida.
    expect(overdueStatement(doc, card, "2026-09-30", "PEN")).toBeNull();
    const pagada = conVisaOro(true);
    expect(overdueStatement(pagada.doc, pagada.card, HOY, "PEN")).toBeNull();
  });

  it("Inicio la lista vencida en su fecha, no en el próximo vencimiento", () => {
    const { doc, card } = conVisaOro();
    const pago = upcomingPayments(doc, HOY, 30).find((p) => p.sourceId === card)!;
    expect(pago).toMatchObject({ date: "2026-10-01", overdue: true, amountMinor: 21_845 });
    expect(pago.daysAway).toBe(-2);
  });

  it("la vista de la tarjeta dice que venció", () => {
    const { doc, card } = conVisaOro();
    expect(cardViews(doc, HOY).find((c) => c.id === card)?.overdue).toBe(true);
    const pagada = conVisaOro(true);
    expect(cardViews(pagada.doc, HOY).find((c) => c.id === pagada.card)?.overdue).toBe(false);
  });

  it("los avisos la dicen hoy, una vez por vencimiento", () => {
    const { doc } = conVisaOro();
    const avisos = buildReminders(doc, HOY).filter((r) => /vencido/.test(r.title));
    expect(avisos).toHaveLength(1);
    // El id lleva la fecha en que venció, no la de hoy: avisar dos veces lo mismo no se repite.
    expect(avisos[0]).toEqual(expect.objectContaining({ id: "vencido:Pago Visa Oro:2026-10-01", date: HOY, title: "Pago Visa Oro vencido" }));
  });

  /* Hueco 3: al cerrar el estado siguiente (la Visa Oro cierra el 4), lo impago
     del estado anterior se fundía con «Pago de este mes» y dejaba de leerse
     vencido. Sigue vencido, y lo nuevo se paga en su fecha. */
  it("sigue vencida después del cierre siguiente, separada de lo nuevo", () => {
    const store = new FlowStore(new MemoryAdapter());
    expect(store.upsertCard({ name: "Visa Oro", currency: "PEN", creditLimitMinor: 55_000, closingDay: 4, dueDay: 1 })).toBe(true);
    const card = store.getSnapshot().document.creditCards[0]!.id;
    const category = store.getSnapshot().document.categories.find((c) => c.deletedAt == null)!.id;
    const gasto = (date: string, amountMinor: number) => store.addMovement({ kind: "expense", amountMinor, date, paymentMethod: "credit", cardId: card, categoryId: category, behavior: "flexible" });
    expect(gasto("2026-09-02", 21_845)).toBe(true);
    expect(gasto("2026-09-20", 4_000)).toBe(true);
    const doc = store.getSnapshot().document;

    expect(overdueStatement(doc, card, "2026-10-04", "PEN")).toEqual({ dueOn: "2026-10-01", lastDueOn: "2026-10-01", statements: 1, amountMinor: 21_845 });
    const pagos = upcomingPayments(doc, "2026-10-04", 40).filter((p) => p.sourceId === card);
    expect(pagos.map((p) => [p.date, p.amountMinor, p.overdue])).toEqual([["2026-10-01", 21_845, true], ["2026-11-01", 4_000, false]]);
    const vista = cardViews(doc, "2026-10-04").find((c) => c.id === card)!;
    expect([vista.overdue, vista.overdueOn, vista.currencyLanes[0]!.overdueMinor]).toEqual([true, "2026-10-01", 21_845]);

    // Un pago del 5 oct. por lo vencido lo cancela y deja lo nuevo.
    const account = doc.accounts.find((a) => a.deletedAt == null)!.id;
    expect(store.addMovement({ kind: "income", amountMinor: 50_000, date: "2026-10-05", accountId: account, sourceId: doc.incomeSources[0]!.id })).toBe(true);
    expect(store.addMovement({ kind: "transfer", amountMinor: 21_845, date: "2026-10-05", from: { kind: "account", id: account }, to: { kind: "card", id: card } })).toBe(true);
    expect(overdueStatement(store.getSnapshot().document, card, "2026-10-06", "PEN")).toBeNull();
  });

  it("el aviso al abrir la app la nombra", () => {
    const items = reminderItems([], [], HOY, 3, [{ label: "Visa Oro", dueOn: "2026-10-01", amountMinor: 21_845 }]);
    const message = reminderMessage(items, HOY, (minor) => `S/ ${(minor / 100).toFixed(2)}`, (iso) => iso);
    expect(message).toBe("La Visa Oro venció el 2026-10-01 sin pago registrado (S/ 218.45).");
  });

  /* Lo devuelto baja la deuda aunque no sea un pago: si el día de pago no se
     debía nada, una compra de después no vuelve a abrir ese estado. */
  it("un estado cubierto por una devolución no vuelve a vencer con una compra nueva", () => {
    const { doc, card } = conVisaOro();
    const compra = doc.movements.find((m) => m.kind === "expense" && m.cardId === card) as ExpenseMovement;
    const con = (...extra: Partial<ExpenseMovement>[]): ProfileDocument => ({
      ...doc,
      creditCards: doc.creditCards.map((item) => ({ ...item, openingAsOf: "2026-08-01" })),
      movements: [compra, ...extra.map((one, i) => ({ ...compra, id: `x${i}`, ...one }))]
    });
    const devuelta = { date: "2026-09-20", refundOf: compra.id };
    const nueva = { date: "2026-10-02" };
    expect(overdueStatement(con(devuelta, nueva), card, HOY, "PEN")).toBeNull();
    expect(currentStatementBalance(con(devuelta, nueva), card, HOY, "PEN")).toBe(0);
    expect(nextStatementAccruing(con(devuelta, nueva), card, HOY, "PEN")).toBe(21_845);
    // Tampoco cuando ya cerró el estado que sigue, ni si se devolvió con el pago ya vencido.
    expect(overdueStatement(con(devuelta, nueva), card, "2026-10-10", "PEN")).toBeNull();
    expect(overdueStatement(con({ ...devuelta, date: "2026-10-02" }, { date: "2026-10-03" }), card, HOY, "PEN")).toBeNull();
    // Devuelta en parte, sigue vencido solo lo que faltaba ese día.
    expect(overdueStatement(con({ ...devuelta, amountMinor: 10_000 }, nueva), card, HOY, "PEN")?.amountMinor).toBe(11_845);
  });

  it("un gasto fijo de una tarjeta con saldo a favor sale de la cuenta solo por lo que falta", () => {
    const { doc, card } = conVisaOro(true);
    const compra = doc.movements.find((m) => m.kind === "expense" && m.cardId === card) as ExpenseMovement;
    const fijo = { id: "fijo", label: "Streaming", type: "expense", amountMinor: 30_000, cadence: "monthly", dueDay: 20, startDate: "2026-10-15", categoryId: compra.categoryId, paymentMethod: "credit", cardId: card, behavior: "fixed", updatedAt: 1 } as RecurringRule;
    const conFavor: ProfileDocument = { ...doc, creditCards: doc.creditCards.map((item) => ({ ...item, openingAsOf: "2026-08-01" })), recurringRules: [fijo], movements: [...doc.movements, { ...compra, id: "dev", date: "2026-10-02", refundOf: compra.id }] };
    expect(cardRuleEvents(conFavor, HOY, 60, "PEN").map((e) => e.amountMinor)).toEqual([8_155]);
  });
});
