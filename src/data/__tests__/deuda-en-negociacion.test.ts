/* La deuda vencida en negociación va aparte (ADR-0016). Datos inventados:
 * saldo 800, deuda 5,000 y 4,400 vencidos desde agosto. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildReminders } from "../../lib/reminders";
import { cardDuesInCycle } from "../../state/cardDues";
import { debtAlerts } from "../../state/debtAlerts";
import { debtCalendar } from "../../state/debtCalendar";
import { retakenDocument } from "../../state/retake";
import { FlowStore } from "../../state/store";
import { cardViews } from "../../state/views";
import { outlookEvents, paydayOutlook, salaryRulesOf } from "../outlook";
import { personalCycleView } from "../personalCycle";
import { upcomingPayments } from "../readings";
import { MemoryAdapter } from "../repository";
import { documentSchema } from "../schema";
import { cardDebt, debtsAside, knownCashForecast, negotiationEndedMinor, netWorthByCurrency, overdueStatement } from "../selectors";
import { upcomingCycles } from "../upcomingCycles";
import type { CreditCard, Movement, ProfileDocument, RecurringRule } from "../model";
import { account, card, emptyDoc, expense, ref, transfer } from "./helpers";

const HOY = "2026-12-25";
const sueldo = { id: "sueldo", label: "Sueldo", type: "income", amountMinor: 100_000, cadence: "monthly", dueDay: 30, accountId: "acc", sourceId: "empresa", startDate: "2026-12-30", updatedAt: 0 } as RecurringRule;
const libro = (over: Partial<CreditCard> = {}, movements: Movement[] = [], saldo = 80_000): ProfileDocument => emptyDoc({
  accounts: [account("acc", "PEN", saldo)],
  creditCards: [card("norte", { name: "Tarjeta Norte", closingDay: 7, dueDay: 4, creditLimitMinor: 0, openingDebtMinor: 500_000, openingAsOf: HOY, openingOverdue: { dueOn: "2026-08-04", minorByCurrency: { PEN: 440_000 } }, ...over })],
  recurringRules: [sueldo], movements
});
const enNegociacion = { negotiatingSince: HOY };
const vista = (doc: ProfileDocument, today = HOY) => personalCycleView(doc, paydayOutlook(doc, today, "PEN", outlookEvents(doc, today, [])));
const pago = (amountMinor: number, date: string) => transfer({ amountMinor, date, from: ref("account", "acc"), to: ref("card", "norte") });

describe("deuda vencida en negociación", () => {
  it("sin la marca, todo lo vencido se resta", () => {
    expect(vista(libro()).marginMinor).toBeLessThanOrEqual(80_000 - 440_000);
    expect(debtsAside(libro(), HOY)).toEqual([]);
  });

  it("con la marca va aparte en todas las cifras a la vez, y la deuda no cambia", () => {
    const [antes, doc] = [libro(), libro(enNegociacion)];
    expect(documentSchema.safeParse(JSON.parse(JSON.stringify(doc))).success).toBe(true);
    expect(debtsAside(doc, HOY)).toEqual([{ cardId: "norte", name: "Tarjeta Norte", currency: "PEN", amountMinor: 440_000, dueOn: "2026-08-04" }]);
    const view = vista(doc);
    expect([view.shortfallMinor, view.availableMinor]).toEqual([0, 80_000]);
    expect(view.path.some((row) => row.overdue)).toBe(false);
    expect(view.upcoming.forecast[0]!.balanceMinor).toBe(80_000);
    expect(view.capacity!.lowestMinor - vista(antes).capacity!.lowestMinor).toBe(440_000);
    // Lo que aún no vence se sigue restando en su fecha.
    expect(knownCashForecast(doc, HOY, 60).events.filter((event) => event.kind === "cardDue").map((event) => [event.date, event.amountMinor])).toEqual([["2027-02-04", 60_000]]);
    expect(cardDebt(doc, "norte")).toBe(500_000);
    expect(netWorthByCurrency(doc, HOY)).toEqual(netWorthByCurrency(antes, HOY));
  });

  it("lo que vence ya en negociación se explica un mes", () => {
    const doc = libro(enNegociacion);
    const reciente = (dia: string) => debtsAside(doc, dia)[0]?.recent;
    expect(reciente("2027-02-04")).toBeUndefined();
    expect(reciente("2027-02-05")).toEqual({ amountMinor: 60_000, dueOn: "2027-02-04" });
    expect(reciente("2027-03-08")).toBeUndefined();
    expect(debtsAside(doc, "2027-02-05")[0]!.amountMinor).toBe(500_000);
  });

  it("Deudas, Próximos y los avisos dicen lo mismo", () => {
    const doc = libro(enNegociacion);
    const dues = cardDuesInCycle(cardViews(doc, HOY), { startDate: "2026-12-01", endDate: "2026-12-31" }, HOY);
    expect(dues).toMatchObject([{ amountMinor: 440_000, overdue: true, aside: true }]);
    const calendar = debtCalendar({ doc, currency: "PEN" }, HOY);
    expect([calendar.asideMinor, calendar.totalMinor, calendar.months[0]!.totalMinor]).toEqual([440_000, 500_000, 0]);
    expect(calendar.months.reduce((sum, month) => sum + month.totalMinor, 0) + calendar.asideMinor + calendar.laterMinor).toBe(500_000);
    const ciclo = (one: ProfileDocument) => upcomingCycles(one, { salaryRules: salaryRulesOf(one, "PEN", HOY), from: HOY, today: HOY })[0]!.cardMinor;
    expect(ciclo(doc)).toBe(0);
    expect(upcomingPayments(doc, HOY, 30)[0]).toMatchObject({ overdue: true, aside: true });
    expect(debtAlerts(libro(), HOY, 3).late).toHaveLength(1);
    expect(debtAlerts(doc, HOY, 3).late).toHaveLength(0);
    expect(buildReminders(libro(), HOY).map((one) => one.id.split(":")[0])).toEqual(["shortfall", "vencido", "income"]);
    expect(buildReminders(doc, HOY).map((one) => one.id.split(":")[0])).toEqual(["income"]);
  });

  it("una parte pagada baja lo que va aparte, y la negociación sigue meses después", () => {
    const doc = libro(enNegociacion, [pago(20_000, "2027-01-10")]);
    expect(overdueStatement(doc, "norte", "2027-01-15")).toMatchObject({ amountMinor: 420_000, aside: true });
    expect(overdueStatement(doc, "norte", "2027-03-20")).toMatchObject({ amountMinor: 480_000, aside: true });
  });

  it("pagado lo que se negociaba, un atraso nuevo se vuelve a restar", () => {
    const compra = expense({ amountMinor: 9_000, date: "2027-02-01", paymentMethod: "credit", accountId: undefined, cardId: "norte", cardCurrency: "PEN" });
    const doc = libro(enNegociacion, [pago(500_000, "2027-01-10"), compra], 900_000);
    const late = overdueStatement(doc, "norte", "2027-03-10")!;
    expect(late.amountMinor).toBe(9_000);
    expect(late.aside).toBeUndefined();
    expect(debtsAside(doc, "2027-03-10")).toEqual([]);
  });

  it("un pago anotado para después sale de la cuenta ese día, sin tapar lo que vence", () => {
    const salidas = (doc: ProfileDocument) => knownCashForecast(doc, HOY, 60).events.filter((event) => event.kind === "cardDue").map((event) => [event.date, event.amountMinor]);
    expect(salidas(libro(enNegociacion, [pago(20_000, "2026-12-28")]))).toEqual([["2026-12-28", 20_000], ["2027-02-04", 60_000]]);
    expect(salidas(libro(enNegociacion, [pago(440_000, "2026-12-28")]))).toEqual([["2026-12-28", 440_000], ["2027-02-04", 60_000]]);
  });

  it("ajustar la deuda conserva la negociación solo si lo vencido sigue", () => {
    const ajustar = (paidOverdue?: string[]) => retakenDocument(libro(enNegociacion), { cards: [{ id: "norte", debtMinorByCurrency: { PEN: 510_000 }, statementMinorByCurrency: { PEN: 460_000 }, paidOverdue }] }, "2027-01-20", 5, (prefix) => `${prefix}1`);
    const sigue = ajustar();
    expect(sigue.creditCards[0]!.negotiatingSince).toBe("2027-01-20");
    expect(overdueStatement(sigue, "norte", "2027-01-20")?.aside).toBe(true);
    expect(ajustar(["PEN"]).creditCards[0]!.negotiatingSince).toBeUndefined();
  });

  it("una tarjeta sin línea no muestra un uso de la línea", () => {
    const [view] = cardViews(libro(), HOY);
    expect([view!.utilizationPercent, view!.availableLabel]).toEqual([null, "Sin línea registrada"]);
  });
});

describe("el interruptor", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(`${HOY}T12:00:00-05:00`)); });
  afterEach(() => vi.useRealTimers());

  it("se guarda, se apaga y se rechaza sin deuda vencida", () => {
    const store = new FlowStore(new MemoryAdapter());
    const base = { currency: "PEN", creditLimitMinor: 100_000, closingDay: 7, dueDay: 4, openingAsOf: HOY, openingDebtMinor: 50_000 };
    expect(store.upsertCard({ ...base, name: "Norte", openingOverdue: { dueOn: "2026-08-04", minorByCurrency: { PEN: 40_000 } } })).toBe(true);
    expect(store.upsertCard({ ...base, name: "Sur" })).toBe(true);
    const [norte, sur] = ["Norte", "Sur"].map((name) => store.getSnapshot().document.creditCards.find((one) => one.name === name)!.id) as [string, string];
    const aparte = () => debtsAside(store.getSnapshot().document, HOY).length;
    expect(store.setCardNegotiating(norte, true)).toBe(true);
    expect(aparte()).toBe(1);
    expect(store.setCardNegotiating(norte, false)).toBe(true);
    expect(aparte()).toBe(0);
    expect(store.setCardNegotiating(sur, true)).toBe(false);
  });

  it("registrar el acuerdo termina la negociación, salvo en la otra moneda que sigue vencida", () => {
    const registrar = (minorByCurrency: Record<string, number>) => {
      const store = new FlowStore(new MemoryAdapter());
      expect(store.upsertCard({ name: "Norte", currency: "PEN", currencies: ["PEN", "USD"], creditLimitMinor: 600_000, closingDay: 7, dueDay: 4, openingAsOf: HOY, openingDebtMinor: minorByCurrency.PEN, openingDebtMinorByCurrency: minorByCurrency, openingOverdue: { dueOn: "2026-08-04", minorByCurrency }, negotiatingSince: HOY })).toBe(true);
      const id = store.getSnapshot().document.creditCards[0]!.id;
      expect(store.recordAgreement({ name: "Acuerdo", currency: "PEN", cardIds: [id], stage: { on: HOY, form: "cuotas", owedMinor: 440_000, dues: [{ date: "2027-01-20", amountMinor: 440_000 }] } })).toBe(true);
      return store.getSnapshot().document;
    };
    expect(registrar({ PEN: 440_000 }).creditCards[0]!.negotiatingSince).toBeUndefined();
    const conDolares = registrar({ PEN: 440_000, USD: 20_000 });
    expect(debtsAside(conDolares, HOY)).toMatchObject([{ currency: "USD", amountMinor: 20_000 }]);
  });

  it("un pago que cubre lo negociado dice cuánto se vuelve a restar", () => {
    const compra = expense({ amountMinor: 9_000, date: "2027-02-01", paymentMethod: "credit", accountId: undefined, cardId: "norte", cardCurrency: "PEN" });
    const [hoy, antes] = ["2027-03-10", libro(enNegociacion, [compra], 900_000)];
    const tras = (...pagos: Movement[]) => negotiationEndedMinor(antes, { ...antes, movements: [compra, ...pagos] }, "norte", "PEN", hoy);
    expect(tras(pago(10_000, hoy))).toBe(0);
    expect(tras(pago(509_000, hoy))).toBe(0);
    expect(tras(pago(500_000, hoy))).toBe(9_000);
  });
});
