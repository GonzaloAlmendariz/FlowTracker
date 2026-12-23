/* Retirar o archivar algo que un gasto fijo, una meta o una regla automática
 * todavía usan dejaba el documento inválido: `validateDocumentIntegrity` lo
 * rechazaba y desde ese momento la sincronización y la restauración quedaban
 * bloqueadas con un mensaje críptico. Ahora el store lo rechaza ANTES,
 * diciendo quién lo usa. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { validateDocumentIntegrity } from "../../data/validate";
import { todayISO } from "../../data/dates";
import { mergeDocuments } from "../../sync/merge";

const preparado = () => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", closingDay: 20, dueDay: 5 });
  s.upsertCategory({ id: "netflix", name: "Netflix" });
  s.upsertAccount({ id: "ahorro", name: "Ahorro", currency: "PEN", openingBalanceMinor: 0 } as never);
  s.upsertRecurringRule({ label: "Netflix", type: "expense", amountMinor: 4_490, paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", categoryId: "netflix", behavior: "fixed", dueDay: 10 } as never);
  s.upsertRecurringRule({ label: "Luz", type: "expense", amountMinor: 9_000, paymentMethod: "debit", accountId: "ahorro", categoryId: "food", behavior: "fixed", dueDay: 10 } as never);
  expect(validateDocumentIntegrity(s.getSnapshot().document).ok).toBe(true);
  return s;
};
const sigueValido = (s: FlowStore) => expect(validateDocumentIntegrity(s.getSnapshot().document).errors).toEqual([]);

describe("no se retira lo que otro todavía usa", () => {
  it("una tarjeta que paga un gasto fijo", () => {
    const s = preparado();
    expect(s.removeCard("visa")).toBe(false);
    expect(s.getSnapshot().notice?.message).toMatch(/Netflix/);
    sigueValido(s);
  });

  it("una categoría que usa un gasto fijo, ni retirada ni archivada", () => {
    const s = preparado();
    expect(s.removeCategory("netflix")).toBe(false);
    expect(s.getSnapshot().notice?.message).toMatch(/Netflix/);
    expect(s.setCategoryArchived("netflix", true)).toBe(false);
    sigueValido(s);
  });

  it("una cuenta de la que sale un gasto fijo", () => {
    const s = preparado();
    expect(s.removeAccount("ahorro")).toBe(false);
    expect(s.getSnapshot().notice?.message).toMatch(/Luz/);
    sigueValido(s);
  });

  it("una cuenta que respalda una meta", () => {
    const s = new FlowStore(new MemoryAdapter());
    s.upsertAccount({ id: "ahorro", name: "Ahorro", currency: "PEN", openingBalanceMinor: 0 } as never);
    expect(s.upsertGoal({ name: "Viaje", currency: "PEN", targetAmountMinor: 100_000, backingAccountId: "ahorro" } as never)).toBe(true);
    expect(s.removeAccount("ahorro")).toBe(false);
    expect(s.getSnapshot().notice?.message).toMatch(/Viaje/);
    sigueValido(s);
  });

  it("lo que nadie usa se sigue retirando", () => {
    const s = new FlowStore(new MemoryAdapter());
    s.upsertCategory({ id: "suelta", name: "Suelta" });
    expect(s.removeCategory("suelta")).toBe(true);
  });
});

describe("una tarjeta sin deuda", () => {
  it("se borra aunque tenga consumos y pagos, que se conservan, y no vuelve al sincronizar", () => {
    const s = new FlowStore(new MemoryAdapter());
    s.upsertAccount({ id: "sueldo", name: "Sueldo", currency: "PEN", openingBalanceMinor: 100_000 } as never);
    s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", closingDay: 15, dueDay: 3 });
    expect(s.addMovement({ kind: "expense", amountMinor: 20_000, date: todayISO(), paymentMethod: "credit", cardId: "visa", categoryId: "food", behavior: "flexible" })).toBeTruthy();
    expect(s.removeCard("visa")).toBe(false);
    expect(s.addMovement({ kind: "transfer", amountMinor: 20_000, date: todayISO(), from: { kind: "account", id: "sueldo" }, to: { kind: "card", id: "visa" } })).toBeTruthy();
    const antes = s.getSnapshot().document;
    expect(s.removeCard("visa")).toBe(true);
    const despues = s.getSnapshot().document;
    expect(despues.movements).toEqual(antes.movements);
    sigueValido(s);
    expect(mergeDocuments(despues, antes).creditCards.find((card) => card.id === "visa")?.deletedAt).toBeDefined();
  });
});
