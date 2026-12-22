/* El atraso se cuenta desde la primera fecha incumplida (2026-12-22).
 *
 * Una tarjeta impaga desde agosto se leía «venció el 15 dic.» porque cada
 * estado nuevo reemplazaba la fecha del anterior, y un préstamo con cuatro
 * cuotas sin pagar sólo decía «toca el 15 ene.». */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../repository";
import { knownCashForecast, loanDuesInRange, overdueInstallments, overdueStatement } from "../selectors";
import { juntarMonedasDeTarjeta, upcomingPayments } from "../readings";
import { buildReminders } from "../../lib/reminders";
import { reminderItems, reminderMessage } from "../../lib/dueReminder";
import { cardViews } from "../../state/views";
import { debtCalendar } from "../../state/debtCalendar";
import { account, emptyDoc, ref, transfer } from "./helpers";
import type { Loan } from "../model";

const HOY = "2026-12-22";

// Cierra el 20 y paga el 15: lo de julio vence el 15 ago.
const tarjeta = () => {
  const store = new FlowStore(new MemoryAdapter());
  expect(store.upsertCard({ name: "Visa", currency: "PEN", currencies: ["PEN", "USD"], creditLimitMinor: 800_000, closingDay: 20, dueDay: 15 })).toBe(true);
  const doc = () => store.getSnapshot().document;
  const card = doc().creditCards[0]!.id;
  const categoryId = doc().categories.find((c) => c.deletedAt == null)!.id;
  const accountId = doc().accounts.find((a) => a.deletedAt == null)!.id;
  expect(store.addMovement({ kind: "income", amountMinor: 900_000, date: "2026-07-01", accountId, sourceId: doc().incomeSources[0]!.id })).toBe(true);
  const gasto = (date: string, amountMinor: number, cardCurrency = "PEN") =>
    expect(store.addMovement({ kind: "expense", amountMinor, date, paymentMethod: "credit", cardId: card, cardCurrency, categoryId, behavior: "flexible" })).toBe(true);
  const pago = (date: string, amountMinor: number) =>
    expect(store.addMovement({ kind: "transfer", amountMinor, date, from: { kind: "account", id: accountId }, to: { kind: "card", id: card } })).toBe(true);
  return { store, doc, card, gasto, pago };
};

describe("tarjeta con varios meses sin pagar", () => {
  it("se cuenta desde el primer estado, aunque hayan cerrado otros después", () => {
    const { doc, card, gasto } = tarjeta();
    gasto("2026-07-10", 300_000); gasto("2026-08-05", 60_000); gasto("2026-09-05", 40_000);
    expect(overdueStatement(doc(), card, HOY, "PEN")).toEqual({ dueOn: "2026-08-15", lastDueOn: "2026-12-15", statements: 5, amountMinor: 400_000 });
    expect(upcomingPayments(doc(), HOY, 0)[0]).toMatchObject({ date: "2026-08-15", daysAway: -129, count: 5, overdue: true });
    expect(cardViews(doc(), HOY)[0]).toMatchObject({ overdueOn: "2026-08-15", overdueStatements: 5 });
  });

  it("lo vencido se paga este mes aunque el último estado venza el que viene", () => {
    const { doc, gasto } = tarjeta();
    gasto("2026-07-10", 300_000); gasto("2026-12-10", 20_000);
    const { months } = debtCalendar({ doc: doc(), currency: "PEN" }, HOY);
    expect(months.slice(0, 2).map((month) => [month.month, month.totalMinor])).toEqual([["2026-12", 300_000], ["2027-01", 20_000]]);
  });

  it("no retrocede más allá de lo que sigue impago", () => {
    const { doc, card, gasto, pago } = tarjeta();
    gasto("2026-07-10", 300_000); pago("2026-08-10", 300_000);
    gasto("2026-09-05", 40_000);
    expect(overdueStatement(doc(), card, HOY, "PEN")).toMatchObject({ dueOn: "2026-10-15", statements: 3, amountMinor: 40_000 });
  });

  it("un pago en el camino corta la cuenta: pudo ser el mínimo", () => {
    const { doc, card, gasto, pago } = tarjeta();
    gasto("2026-07-10", 300_000); pago("2026-10-10", 20_000);
    expect(overdueStatement(doc(), card, HOY, "PEN")).toMatchObject({ dueOn: "2026-11-15", statements: 2, amountMinor: 280_000 });
  });

  it("un pago después del último cierre no borra la antigüedad", () => {
    const { doc, card, gasto, pago } = tarjeta();
    gasto("2026-07-10", 300_000); pago("2026-12-21", 20_000);
    expect(overdueStatement(doc(), card, HOY, "PEN")).toMatchObject({ dueOn: "2026-08-15", partlyPaid: true, amountMinor: 280_000 });
  });

  it("dos monedas atrasadas en fechas distintas son una tarjeta, con la fecha más antigua", () => {
    const { doc, gasto } = tarjeta();
    gasto("2026-07-10", 300_000); gasto("2026-10-10", 5_000, "USD");
    const filas = juntarMonedasDeTarjeta(upcomingPayments(doc(), HOY, 0));
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ date: "2026-08-15", count: 5, otrasMonedas: [{ amountMinor: 5_000, currency: "USD" }] });
    expect(cardViews(doc(), HOY)[0]!.currencyLanes.map((lane) => lane.overdueOn)).toEqual(["2026-08-15", "2026-11-15"]);
  });

  it("vuelve a avisar con cada estado nuevo, y dice cuántos van", () => {
    const { doc, gasto } = tarjeta();
    gasto("2026-07-10", 300_000);
    const aviso = (today: string) => buildReminders(doc(), today).find((r) => r.id.startsWith("vencido:"))!;
    expect(aviso(HOY).body).toMatch(/^5 estados vencidos desde el 15 ago\.: S\/\s3,000\.00\.$/);
    expect(aviso("2026-11-16").id).not.toBe(aviso(HOY).id);
  });
});

const prestamo = (over: Partial<Loan> = {}): Loan => ({
  id: "auto", name: "Auto", currency: "PEN", openingBalanceMinor: 480_000, openingAsOf: "2026-08-20",
  installmentMinor: 40_000, dueDay: 15, colorRole: "debt", iconKey: "other", updatedAt: 0, ...over
});
const conPrestamo = (loan: Loan, ...pagos: [string, number][]) => emptyDoc({
  accounts: [account("a", "PEN", 1_000_000)], loans: [loan],
  movements: pagos.map(([date, amountMinor]) => transfer({ amountMinor, date, from: ref("account", "a"), to: ref("loan", "auto") }))
});

describe("cuotas de préstamo vencidas", () => {
  it("cuenta las que pasaron sin pago y las pone primero", () => {
    const doc = conPrestamo(prestamo());
    expect(overdueInstallments(doc, "auto", HOY)).toEqual({ dueOn: "2026-09-15", lastDueOn: "2026-12-15", installments: 4, amountMinor: 160_000 });
    expect(upcomingPayments(doc, HOY, 30).map((p) => [p.date, p.amountMinor, p.overdue])).toEqual([["2026-09-15", 160_000, true], ["2027-01-15", 40_000, false]]);
  });

  it("al día no hay nada vencido, tampoco el mismo día de la cuota", () => {
    const pagos: [string, number][] = [["2026-09-15", 40_000], ["2026-10-15", 40_000], ["2026-11-14", 40_000]];
    expect(overdueInstallments(conPrestamo(prestamo(), ...pagos), "auto", "2026-12-15")).toBeNull();
    expect(overdueInstallments(conPrestamo(prestamo(), ...pagos), "auto", "2026-12-16")).toMatchObject({ dueOn: "2026-12-15", installments: 1 });
  });

  it("un pago cubre primero la más antigua, y una a medias sigue vencida", () => {
    expect(overdueInstallments(conPrestamo(prestamo(), ["2026-12-20", 60_000]), "auto", HOY))
      .toEqual({ dueOn: "2026-10-15", lastDueOn: "2026-12-15", installments: 3, amountMinor: 100_000 });
  });

  it("nunca pide más que el saldo", () => {
    expect(overdueInstallments(conPrestamo(prestamo({ openingBalanceMinor: 50_000 })), "auto", HOY))
      .toEqual({ dueOn: "2026-09-15", lastDueOn: "2026-10-15", installments: 2, amountMinor: 50_000 });
  });

  it("la proyección la cobra hoy una sola vez, y las que vienen suman el resto", () => {
    const doc = conPrestamo(prestamo({ openingBalanceMinor: 200_000 }));
    const cuotas = knownCashForecast(doc, HOY, 120).events.filter((event) => event.id.startsWith("loan:"));
    expect(cuotas.map((event) => [event.date, event.amountMinor])).toEqual([[HOY, 160_000], ["2027-01-15", 40_000]]);
    expect(["2027-01", "2027-02"].map((m) => loanDuesInRange(doc, "auto", { startDate: `${m}-01`, endDate: `${m}-28` }, HOY))).toEqual([40_000, 0]);
  });

  it("los avisos la nombran", () => {
    expect(buildReminders(conPrestamo(prestamo()), HOY).find((r) => r.id.startsWith("vencido:")))
      .toMatchObject({ title: "Cuota Auto vencida", body: expect.stringMatching(/^4 cuotas vencidas desde el 15 set\.: S\/\s1,600\.00\.$/) });
    const items = reminderItems([], [], HOY, 3, [{ label: "Auto", dueOn: "2026-09-15", amountMinor: 160_000, kind: "prestamo" }]);
    expect(reminderMessage(items, HOY, (minor) => `S/ ${minor / 100}`, (iso) => iso)).toBe("La cuota de Auto venció el 2026-09-15 sin pago registrado (S/ 1600).");
  });
});
