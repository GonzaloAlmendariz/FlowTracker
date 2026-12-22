/* La deuda que ya venía vencida al registrarla (Gonzalo, 2026-12-22). Antes la
 * deuda inicial la cobraba el estado abierto ese día: una tarjeta impaga hacía
 * meses salía «por pagar el mes que viene». */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../repository";
import { cardDebt, cardDebtBreakdown, knownCashForecast, loanBalance, loanReading, overdueInstallments, overdueStatement } from "../selectors";
import { upcomingPayments } from "../readings";
import { documentSchema } from "../schema";
import { account, emptyDoc, ref, transfer } from "./helpers";
import type { CreditCard, Loan } from "../model";

const HOY = "2026-12-22";
const tarjeta = (extra: Partial<CreditCard> = {}) => {
  const store = new FlowStore(new MemoryAdapter());
  expect(store.upsertCard({ name: "Visa", currency: "PEN", currencies: ["PEN", "USD"], creditLimitMinor: 800_000, closingDay: 20, dueDay: 15, openingAsOf: HOY, openingDebtMinor: 400_000, openingDebtMinorByCurrency: { PEN: 400_000, USD: 0 }, ...extra })).toBe(true);
  const doc = () => store.getSnapshot().document;
  return { store, doc, card: doc().creditCards[0]!.id };
};

describe("tarjeta registrada con deuda vencida", () => {
  it("sin declararlo, la deuda se cobra el mes que viene", () => {
    const { doc, card } = tarjeta();
    expect(overdueStatement(doc(), card, HOY, "PEN")).toBeNull();
  });

  it("se cuenta desde la fecha declarada y el total no cambia", () => {
    const { doc, card } = tarjeta({ openingOverdue: { dueOn: "2026-08-18", minorByCurrency: { PEN: 300_000 } } });
    expect(overdueStatement(doc(), card, HOY, "PEN")).toEqual({ dueOn: "2026-08-18", lastDueOn: "2026-12-15", statements: 5, amountMinor: 300_000 });
    expect(cardDebt(doc(), card, undefined, "PEN")).toBe(400_000);
    const breakdown = cardDebtBreakdown(doc(), card, HOY, "PEN")!;
    expect(breakdown.parts.reduce((sum, part) => sum + part.amountMinor, 0)).toBe(400_000);
    expect(breakdown.parts.map((part) => [part.key, part.amountMinor])).toEqual([["current", 300_000], ["next", 100_000]]);
    expect(upcomingPayments(doc(), HOY, 0)[0]).toMatchObject({ overdue: true, date: "2026-08-18", amountMinor: 300_000 });
    expect(knownCashForecast(doc(), HOY, 10).events[0]).toMatchObject({ overdue: true, amountMinor: 300_000 });
    expect(documentSchema.safeParse(JSON.parse(JSON.stringify(doc()))).success).toBe(true);
  });

  it("en una tarjeta ya guardada, la deuda inicial sube si lo vencido es mayor", () => {
    const { store, doc, card } = tarjeta({ openingDebtMinor: 0, openingDebtMinorByCurrency: { PEN: 0, USD: 0 } });
    expect(store.setCardOverdue(card, { dueOn: "2026-10-15", minorByCurrency: { PEN: 250_000, USD: 3_000 } })).toBe(true);
    expect([cardDebt(doc(), card, undefined, "PEN"), cardDebt(doc(), card, undefined, "USD")]).toEqual([250_000, 3_000]);
    expect(overdueStatement(doc(), card, HOY, "USD")).toMatchObject({ dueOn: "2026-10-15", statements: 3, amountMinor: 3_000 });
    expect(store.setCardOverdue(card, undefined)).toBe(true);
    expect(overdueStatement(doc(), card, HOY, "PEN")).toBeNull();
    expect(store.setCardOverdue(card, { dueOn: "2999-01-01", minorByCurrency: { PEN: 1 } })).toBe(false);
  });

  it("con un punto de partida, la marca va en él y no supera su deuda", () => {
    const { store, doc, card } = tarjeta({ checkpoints: undefined });
    const conPunto = { ...doc().creditCards[0]!, checkpoints: [{ id: "cp", date: "2026-12-01", at: 1, debtMinorByCurrency: { PEN: 200_000 }, statementMinorByCurrency: { PEN: 50_000 } }] };
    expect(store.upsertCard(conPunto)).toBe(true);
    expect(store.setCardOverdue(card, { dueOn: "2026-09-15", minorByCurrency: { PEN: 250_000 } })).toBe(false);
    expect(store.setCardOverdue(card, { dueOn: "2026-09-15", minorByCurrency: { PEN: 150_000 } })).toBe(true);
    expect(cardDebt(doc(), card, undefined, "PEN")).toBe(200_000);
    expect(overdueStatement(doc(), card, HOY, "PEN")).toMatchObject({ dueOn: "2026-09-15", amountMinor: 150_000 });
  });

  it("al pagarla deja de estar vencida", () => {
    const { store, doc, card } = tarjeta({ openingAsOf: "2026-12-01", openingOverdue: { dueOn: "2026-08-15", minorByCurrency: { PEN: 400_000 } } });
    const accountId = doc().accounts[0]!.id;
    expect(store.addMovement({ kind: "income", amountMinor: 900_000, date: "2026-12-01", accountId, sourceId: doc().incomeSources[0]!.id })).toBe(true);
    expect(store.addMovement({ kind: "transfer", amountMinor: 400_000, date: HOY, from: { kind: "account", id: accountId }, to: { kind: "card", id: card } })).toBe(true);
    expect(overdueStatement(doc(), card, HOY, "PEN")).toBeNull();
  });
});

describe("préstamo registrado con cuotas vencidas", () => {
  const prestamo = (extra: Partial<Loan> = {}): Loan => ({
    id: "l1", name: "Personal", currency: "PEN", openingBalanceMinor: 480_000, openingAsOf: HOY, installmentMinor: 40_000, dueDay: 15,
    openingOverdue: { dueOn: "2026-09-15", minorByCurrency: { PEN: 160_000 } }, colorRole: "debt", iconKey: "other", updatedAt: 1, ...extra
  });
  const doc = (loan: Loan, pagado = 0) => emptyDoc({
    accounts: [account("bcp", "PEN", 900_000)], loans: [loan],
    movements: pagado ? [transfer({ amountMinor: pagado, date: HOY, from: ref("account", "bcp"), to: ref("loan", "l1") })] : []
  });

  it("cuenta las cuotas desde la fecha declarada, dentro del saldo", () => {
    expect(overdueInstallments(doc(prestamo()), "l1", HOY)).toEqual({ dueOn: "2026-09-15", lastDueOn: "2026-12-15", installments: 4, amountMinor: 160_000 });
    expect(loanBalance(doc(prestamo()), "l1", HOY)).toBe(480_000);
    expect(loanReading(doc(prestamo()), "l1", HOY)!.nextDueDate).toBe("2027-01-15");
  });

  it("un pago cubre primero la más antigua", () => {
    expect(overdueInstallments(doc(prestamo(), 60_000), "l1", HOY)).toMatchObject({ dueOn: "2026-10-15", installments: 3, amountMinor: 100_000 });
  });

  it("lo que pasa de las cuotas del periodo va con la última", () => {
    expect(overdueInstallments(doc(prestamo({ openingOverdue: { dueOn: "2026-11-15", minorByCurrency: { PEN: 100_000 } } })), "l1", HOY))
      .toMatchObject({ installments: 2, lastDueOn: "2026-12-15", amountMinor: 100_000 });
  });

  it("una cuota a medio pagar y una última más chica cuentan como dos fechas", () => {
    const casi = emptyDoc({
      accounts: [account("bcp", "PEN", 900_000)], loans: [prestamo({ openingBalanceMinor: 15_000, installmentMinor: 10_000, openingAsOf: "2026-08-20", openingOverdue: undefined })],
      movements: [transfer({ amountMinor: 5_000, date: "2026-09-20", from: ref("account", "bcp"), to: ref("loan", "l1") })]
    });
    expect(overdueInstallments(casi, "l1", "2026-10-22")).toEqual({ dueOn: "2026-09-15", lastDueOn: "2026-10-15", installments: 2, amountMinor: 10_000 });
  });

  it("vale también sin una cuota pactada", () => {
    const suelto = doc(prestamo({ installmentMinor: 0 }));
    expect(overdueInstallments(suelto, "l1", HOY)).toMatchObject({ installments: 1, amountMinor: 160_000 });
    expect(knownCashForecast(suelto, HOY, 40).events.map((event) => event.amountMinor)).toEqual([160_000]);
  });
});
