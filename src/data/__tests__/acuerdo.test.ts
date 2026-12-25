/* Acuerdo con el banco por una deuda vencida (ADR-0013). La deuda se cuenta una
 * sola vez, ninguna cuenta se mueve al firmar y el descuento se reconoce al
 * terminar de pagar. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../repository";
import {
  accountBalance, agreementReading, cardDebt, cardLedger, convertDocumentTo, knownCashForecast, loanBalance, loanDuesInRange, loanReading,
  monthlyCardFlow, netWorthByCurrency, overdueInstallments, overdueStatement
} from "../selectors";
import { debtReading, upcomingPayments } from "../readings";
import { plannedInRange } from "../plannedDates";
import { documentSchema } from "../schema";
import { validateDocumentIntegrity } from "../validate";
import { addDays, addMonths, todayISO } from "../dates";
import type { AgreementStage } from "../model";

const HOY = todayISO();
const ATRAS = addMonths(HOY, -5);

const conDeuda = () => {
  const store = new FlowStore(new MemoryAdapter());
  const doc = () => store.getSnapshot().document;
  for (const name of ["Visa", "Master"]) expect(store.upsertCard({ name, currency: "PEN", currencies: ["PEN", "USD"], creditLimitMinor: 800_000, closingDay: 20, dueDay: 15, openingAsOf: addMonths(HOY, -8) })).toBe(true);
  const [visa, master] = doc().creditCards.map((card) => card.id) as [string, string];
  const categoryId = doc().categories.find((c) => c.deletedAt == null)!.id;
  const accountId = doc().accounts.find((a) => a.deletedAt == null)!.id;
  expect(store.addMovement({ kind: "income", amountMinor: 900_000, date: ATRAS, accountId, sourceId: doc().incomeSources[0]!.id })).toBe(true);
  const gasto = (cardId: string, amountMinor: number, cardCurrency = "PEN") => expect(store.addMovement({ kind: "expense", amountMinor, date: ATRAS, paymentMethod: "credit", cardId, cardCurrency, categoryId, behavior: "flexible" })).toBe(true);
  gasto(visa, 400_000);
  const pagar = (loanId: string, amountMinor: number, date = HOY) => store.addMovement({ kind: "transfer", amountMinor, date, from: { kind: "account", id: accountId }, to: { kind: "loan", id: loanId } });
  const acordar = (stage: Omit<AgreementStage, "id" | "at">, extra: { cardIds?: string[]; loanId?: string; currency?: string } = {}) =>
    store.recordAgreement({ name: "Acuerdo Visa", currency: "PEN", cardIds: extra.loanId ? undefined : [visa], stage, ...extra });
  const loan = () => doc().loans!.find((item) => item.deletedAt == null)!;
  return { store, doc, visa, master, accountId, gasto, pagar, acordar, loan };
};
const cuotas = (on: string, amountMinor: number, count: number, owedMinor = 400_000): Omit<AgreementStage, "id" | "at"> =>
  ({ on, form: "cuotas", owedMinor, dues: Array.from({ length: count }, (_, i) => ({ date: addMonths(on, i + 1), amountMinor })) });
const unico = (on: string, amountMinor: number, date: string, owedMinor = 450_000): Omit<AgreementStage, "id" | "at"> =>
  ({ on, form: "pago-unico", owedMinor, dues: [{ date, amountMinor }] });

describe("acuerdo en cuotas", () => {
  it("pasa la deuda de la tarjeta al acuerdo sin tocar cuentas ni contarla dos veces", () => {
    const { doc, visa, accountId, acordar, loan } = conDeuda();
    const antes = accountBalance(doc(), accountId);
    const patrimonio = netWorthByCurrency(doc()).PEN!;
    expect(overdueStatement(doc(), visa, HOY, "PEN")).not.toBeNull();
    expect(acordar(cuotas(HOY, 40_000, 12))).toBe(true);
    expect(cardDebt(doc(), visa, undefined, "PEN")).toBe(0);
    expect(overdueStatement(doc(), visa, HOY, "PEN")).toBeNull();
    expect(debtReading(doc(), HOY).byCurrency).toMatchObject([{ currency: "PEN", cardsMinor: 0, loansMinor: 480_000, totalMinor: 480_000 }]);
    expect(accountBalance(doc(), accountId)).toBe(antes);
    // Sólo baja por los intereses pactados.
    expect(netWorthByCurrency(doc()).PEN).toBe(patrimonio - 80_000);
    expect(loanReading(doc(), loan().id, HOY)).toMatchObject({ balanceMinor: 480_000, monthsRemaining: 12, nextDueDate: addMonths(HOY, 1), nextDueMinor: 40_000, overdue: null });
    expect(validateDocumentIntegrity(doc()).errors).toEqual([]);
    expect(documentSchema.parse(JSON.parse(JSON.stringify(doc()))).loans[0]!.agreement!.stages[0]!.dues).toHaveLength(12);
  });

  it("no cuenta el traspaso como pago de tarjeta", () => {
    const { doc, visa, acordar } = conDeuda();
    acordar(cuotas(HOY, 40_000, 12));
    expect(monthlyCardFlow(doc(), HOY.slice(0, 7), 3, "PEN", HOY).reduce((sum, point) => sum + point.paymentsMinor, 0)).toBe(0);
    expect(cardLedger(doc(), visa, HOY).find((entry) => entry.type === "payment")?.label).toBe("Acuerdo Visa");
  });

  it("la inicial y cada cuota entran en la proyección en su fecha y por su monto", () => {
    const { doc, acordar, loan } = conDeuda();
    const plan = cuotas(HOY, 30_000, 3);
    acordar({ ...plan, dues: [{ date: addDays(HOY, 2), amountMinor: 50_000, initial: true }, ...plan.dues] });
    const eventos = knownCashForecast(doc(), HOY, 95).events.filter((event) => event.id.startsWith("loan:"));
    expect(eventos.map((event) => [event.date, event.amountMinor])).toEqual([[addDays(HOY, 2), 50_000], ...plan.dues.map((due) => [due.date, 30_000])]);
    expect(loanDuesInRange(doc(), loan().id, { startDate: HOY, endDate: addDays(HOY, 5) }, HOY)).toBe(50_000);
    expect(plannedInRange(doc(), { startDate: HOY, endDate: addDays(HOY, 5) }, HOY)).toMatchObject([{ label: "Acuerdo Visa", amountMinor: 50_000 }]);
  });

  it("un pago cubre la fecha más antigua y lo que falta sigue vencido", () => {
    const { doc, acordar, loan, pagar } = conDeuda();
    const on = addMonths(HOY, -4);
    acordar(cuotas(on, 40_000, 12));
    const id = loan().id;
    const vencidas = agreementReading(doc(), id, HOY)!.dues.filter((due) => due.date < HOY).length;
    expect(overdueInstallments(doc(), id, HOY)).toMatchObject({ installments: vencidas, dueOn: addMonths(on, 1), amountMinor: vencidas * 40_000 });
    expect(pagar(id, 60_000)).toBe(true);
    expect(overdueInstallments(doc(), id, HOY)).toMatchObject({ installments: vencidas - 1, dueOn: addMonths(on, 2), amountMinor: vencidas * 40_000 - 60_000 });
    expect(upcomingPayments(doc(), HOY, 0).find((row) => row.kind === "prestamo")).toMatchObject({ overdue: true, agreement: true, count: vencidas - 1 });
  });

  it("junta varias tarjetas en un solo acuerdo", () => {
    const { doc, visa, master, gasto, acordar } = conDeuda();
    gasto(master, 100_000);
    expect(acordar(cuotas(HOY, 50_000, 12, 500_000), { cardIds: [visa, master] })).toBe(true);
    expect([visa, master].map((id) => cardDebt(doc(), id, undefined, "PEN"))).toEqual([0, 0]);
    expect(loanBalance(doc(), doc().loans![0]!.id)).toBe(600_000);
  });

  it("deja aparte la deuda en la otra moneda", () => {
    const { doc, visa, gasto, acordar } = conDeuda();
    gasto(visa, 4_500, "USD");
    acordar(cuotas(HOY, 40_000, 12));
    expect(cardDebt(doc(), visa, undefined, "USD")).toBe(4_500);
    expect(acordar(cuotas(HOY, 500, 10, 4_500), { currency: "USD" })).toBe(true);
    expect(cardDebt(doc(), visa, undefined, "USD")).toBe(0);
    expect(validateDocumentIntegrity(doc()).errors).toEqual([]);
  });
});

describe("un gasto anterior al acuerdo", () => {
  it("no se elimina ni se baja: dejaría un saldo a favor que no existe", () => {
    const { store, doc, visa, gasto, acordar, loan } = conDeuda();
    gasto(visa, 33_000);
    expect(acordar(cuotas(HOY, 40_000, 12, 433_000))).toBe(true);
    const patrimonio = netWorthByCurrency(doc()).PEN!;
    const viejo = doc().movements.find((m) => m.kind === "expense" && m.amountMinor === 33_000)!;
    if (viejo.kind !== "expense") throw new Error();
    const { id, createdAt: _c, updatedAt: _u, ...datos } = viejo;
    for (const cambio of [() => store.removeMovement(id), () => store.removeMovements([id]) !== null, () => store.editMovement(id, { ...datos, amountMinor: 10_000 })]) {
      store.clearNotice();
      expect(cambio()).toBe(false);
      expect(store.getSnapshot().notice?.message).toContain('ya pasó al acuerdo "Acuerdo Visa"');
    }
    expect(store.editMovement(id, { ...datos, note: "Con nota" })).toBe(true);
    expect(cardDebt(doc(), visa, undefined, "PEN")).toBe(0);
    expect(netWorthByCurrency(doc()).PEN).toBe(patrimonio);
    // Sin el acuerdo, se elimina como cualquier otro.
    expect(store.voidAgreement(loan().id)).toBe(true);
    expect(store.removeMovement(id)).toBe(true);
    expect(cardDebt(doc(), visa, undefined, "PEN")).toBe(400_000);
  });

  it("una compra posterior sí se elimina, y con un ajuste de deuda posterior también la anterior", () => {
    const { store, doc, visa, acordar } = conDeuda();
    const on = addDays(HOY, -10);
    expect(acordar(cuotas(on, 40_000, 12))).toBe(true);
    const categoryId = doc().categories.find((c) => c.deletedAt == null)!.id;
    expect(store.addMovement({ kind: "expense", amountMinor: 5_000, date: addDays(HOY, -5), paymentMethod: "credit", cardId: visa, cardCurrency: "PEN", categoryId, behavior: "flexible" })).toBe(true);
    const de = (amountMinor: number) => doc().movements.find((m) => m.deletedAt == null && m.kind === "expense" && m.amountMinor === amountMinor)!.id;
    expect(store.removeMovement(de(400_000))).toBe(false);
    expect(store.removeMovement(de(5_000))).toBe(true);
    expect(store.retakeFrom({ cards: [{ id: visa, debtMinorByCurrency: { PEN: 2_000 } }] })).toBe(true);
    expect(store.removeMovement(de(400_000))).toBe(true);
    expect(cardDebt(doc(), visa, undefined, "PEN")).toBe(2_000);
  });
});

describe("acuerdo con fecha pasada", () => {
  it("no entra antes del último ajuste de deuda: la contaría dos veces", () => {
    const { store, doc, visa, acordar } = conDeuda();
    const ajuste = addDays(HOY, -10);
    expect(store.retakeFrom({ date: ajuste, cards: [{ id: visa, debtMinorByCurrency: { PEN: 400_000 } }] })).toBe(true);
    const patrimonio = netWorthByCurrency(doc()).PEN!;
    expect(acordar(cuotas(addDays(ajuste, -1), 40_000, 10))).toBe(false);
    expect(store.getSnapshot().notice?.message).toContain("Ajustaste la deuda de Visa");
    expect(netWorthByCurrency(doc()).PEN).toBe(patrimonio);
    expect(acordar(cuotas(ajuste, 40_000, 10))).toBe(true);
    expect(cardDebt(doc(), visa, undefined, "PEN")).toBe(0);
    expect(netWorthByCurrency(doc()).PEN).toBe(patrimonio);
  });

  it("no entra si la tarjeta tiene pagos posteriores: dejarían de bajar la deuda", () => {
    const { store, doc, visa, accountId, acordar } = conDeuda();
    const pago = addDays(HOY, -10);
    expect(store.addMovement({ kind: "transfer", amountMinor: 100_000, date: pago, from: { kind: "account", id: accountId }, to: { kind: "card", id: visa, currency: "PEN" } })).toBe(true);
    const patrimonio = netWorthByCurrency(doc()).PEN!;
    expect(acordar(cuotas(addDays(pago, -1), 40_000, 10))).toBe(false);
    expect(store.getSnapshot().notice?.message).toContain("Visa tiene un pago del");
    expect(acordar(cuotas(pago, 30_000, 10, 300_000))).toBe(true);
    expect(netWorthByCurrency(doc()).PEN).toBe(patrimonio);
  });

  it("tampoco con una devolución posterior; una compra posterior queda en la tarjeta", () => {
    const { store, doc, visa, acordar } = conDeuda();
    const compra = doc().movements.find((m) => m.kind === "expense")!;
    const categoryId = doc().categories.find((c) => c.deletedAt == null)!.id;
    const nuevo = { kind: "expense" as const, amountMinor: 5_000, date: addDays(HOY, -5), paymentMethod: "credit" as const, cardId: visa, cardCurrency: "PEN", categoryId, behavior: "flexible" as const };
    expect(store.addMovement(nuevo)).toBe(true);
    const patrimonio = netWorthByCurrency(doc()).PEN!;
    expect(acordar(cuotas(addDays(HOY, -10), 40_000, 10))).toBe(true);
    expect(cardDebt(doc(), visa, undefined, "PEN")).toBe(5_000);
    expect(netWorthByCurrency(doc()).PEN).toBe(patrimonio);
    expect(store.voidAgreement(doc().loans!.find((item) => item.deletedAt == null)!.id)).toBe(true);
    expect(store.addMovement({ ...nuevo, refundOf: compra.id })).toBe(true);
    expect(acordar(cuotas(addDays(HOY, -10), 40_000, 10))).toBe(false);
    expect(store.getSnapshot().notice?.message).toContain("Visa tiene una devolución del");
  });
});

describe("pago único con descuento", () => {
  it("reconoce el descuento al completar el pago, no al firmar", () => {
    const { doc, accountId, acordar, loan, pagar } = conDeuda();
    acordar(unico(HOY, 200_000, addDays(HOY, 10)));
    const id = loan().id;
    expect(loanBalance(doc(), id)).toBe(450_000);
    expect(knownCashForecast(doc(), HOY, 30).events.find((event) => event.id.startsWith("loan:"))).toMatchObject({ amountMinor: 200_000 });
    const patrimonio = netWorthByCurrency(doc()).PEN!;
    const cuenta = accountBalance(doc(), accountId);
    pagar(id, 150_000);
    expect(agreementReading(doc(), id)).toMatchObject({ balanceMinor: 300_000, completed: false });
    expect(netWorthByCurrency(doc()).PEN).toBe(patrimonio);
    pagar(id, 50_000);
    expect(agreementReading(doc(), id)).toMatchObject({ balanceMinor: 0, completed: true, discountMinor: 250_000 });
    // Sube el patrimonio por lo perdonado, sin que entre dinero a ninguna cuenta.
    expect(netWorthByCurrency(doc()).PEN).toBe(patrimonio + 250_000);
    expect(accountBalance(doc(), accountId)).toBe(cuenta - 200_000);
  });

  it("pasada la fecha límite, falta lo acordado y se sigue debiendo todo", () => {
    const { doc, acordar, loan } = conDeuda();
    acordar(unico(addMonths(HOY, -1), 200_000, addDays(HOY, -3)));
    expect(overdueInstallments(doc(), loan().id, HOY)).toMatchObject({ amountMinor: 200_000, installments: 1 });
    expect(loanBalance(doc(), loan().id)).toBe(450_000);
  });
});

describe("después de firmar", () => {
  it("si se incumple, se debe el saldo que diga el banco y el pasado no cambia", () => {
    const { doc, acordar, loan, pagar } = conDeuda();
    const on = addMonths(HOY, -3);
    acordar(cuotas(on, 40_000, 12));
    const id = loan().id;
    pagar(id, 40_000, addMonths(on, 1));
    const antes = loanBalance(doc(), id, addDays(HOY, -1));
    expect(acordar({ on: HOY, form: "roto", owedMinor: 470_000, dues: [{ date: HOY, amountMinor: 470_000 }] }, { loanId: id })).toBe(true);
    expect(loanBalance(doc(), id, addDays(HOY, -1))).toBe(antes);
    expect(loanBalance(doc(), id)).toBe(470_000);
    // Un acuerdo nuevo parte de ahí; lo pagado antes no se descuenta otra vez.
    expect(acordar(cuotas(HOY, 50_000, 10, 470_000), { loanId: id })).toBe(true);
    expect(loanBalance(doc(), id)).toBe(500_000);
    expect(doc().loans).toHaveLength(1);
  });

  it("se anula sólo sin pagos, y la deuda vuelve a la tarjeta", () => {
    const { store, doc, visa, acordar, loan, pagar } = conDeuda();
    acordar(cuotas(HOY, 40_000, 12));
    const id = loan().id;
    const traspaso = doc().movements.find((m) => m.kind === "transfer" && m.from.kind === "loan")!;
    expect(store.removeMovement(traspaso.id)).toBe(false);
    pagar(id, 40_000);
    expect(store.voidAgreement(id)).toBe(false);
    expect(store.undo()).toBe(true);
    expect(store.voidAgreement(id)).toBe(true);
    expect(cardDebt(doc(), visa, undefined, "PEN")).toBe(400_000);
    expect(debtReading(doc(), HOY).byCurrency[0]).toMatchObject({ loansMinor: 0, totalMinor: 400_000 });
  });

  it("la constancia se anota sólo cuando está pagado", () => {
    const { store, acordar, loan, pagar } = conDeuda();
    acordar(unico(HOY, 200_000, HOY));
    const id = loan().id;
    expect(store.setAgreementCertificate(id, HOY)).toBe(false);
    pagar(id, 200_000);
    expect(store.setAgreementCertificate(id, HOY)).toBe(true);
    expect(loan().agreement!.certificateOn).toBe(HOY);
    expect(store.removeLoan(id)).toBe(true);
  });

  it("rechaza fechas futuras, tarjetas sin deuda y pagos anteriores al acuerdo", () => {
    const { doc, master, acordar } = conDeuda();
    expect(acordar(cuotas(addDays(HOY, 1), 40_000, 12))).toBe(false);
    expect(acordar(cuotas(HOY, 40_000, 12), { cardIds: [master] })).toBe(false);
    expect(acordar(unico(HOY, 200_000, addDays(HOY, -1)))).toBe(false);
    expect(doc().loans ?? []).toHaveLength(0);
  });

  it("se convierte entero al ver todo en una moneda", () => {
    const { doc, visa, gasto, acordar } = conDeuda();
    gasto(visa, 4_000, "USD");
    acordar(cuotas(HOY, 500, 10, 4_000), { currency: "USD" });
    const conTasa = { ...doc(), preferences: { ...doc().preferences, manualFxRate: { base: "PEN", rates: { USD: 4 }, asOf: HOY } } };
    const todo = convertDocumentTo(conTasa, "PEN");
    expect(todo).not.toBeNull();
    expect(loanBalance(todo!, doc().loans![0]!.id)).toBe(20_000);
  });
});
