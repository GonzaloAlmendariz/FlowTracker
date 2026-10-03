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
import { overdueStatement } from "../selectors";
import { upcomingPayments } from "../readings";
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
    expect(overdueStatement(doc, card, HOY, "PEN")).toEqual({ dueOn: "2026-10-01", amountMinor: 21_845 });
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

  it("el aviso al abrir la app la nombra", () => {
    const items = reminderItems([], [], HOY, 3, [{ label: "Visa Oro", dueOn: "2026-10-01", amountMinor: 21_845 }]);
    const message = reminderMessage(items, HOY, (minor) => `S/ ${(minor / 100).toFixed(2)}`, (iso) => iso);
    expect(message).toBe("La Visa Oro venció el 2026-10-01 sin pago registrado (S/ 218.45).");
  });
});
