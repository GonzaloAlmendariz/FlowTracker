/* 2026-12-25 · Pagos con el monto por definir y cuotas que cambian cada mes.
 * Los montos y fechas son inventados. */
import { describe, expect, it } from "vitest";
import { definedPayment, knownCashForecast, loanDuesInRange, loanOpenPayment, loanReading, loanSchedule, overdueInstallments } from "../selectors";
import { montosDelPago, upcomingPayments } from "../readings";
import { plannedInRange } from "../plannedDates";
import { agendaDeAvisos, buildReminders } from "../../lib/reminders";
import type { Loan } from "../model";
import { account, emptyDoc, ref, transfer } from "./helpers";

const HOY = "2026-12-25";
const base: Loan = { id: "l", name: "Préstamo de Rocco", currency: "PEN", openingBalanceMinor: 90_000, openingAsOf: "2026-11-20", installmentMinor: 0, dueDay: 1, colorRole: "debt", iconKey: "other", updatedAt: 1 };
const libro = (over: Partial<Loan>, pagos: [string, number][] = []) => emptyDoc({
  accounts: [account("bcp", "PEN", 500_000)], loans: [{ ...base, ...over }],
  movements: pagos.map(([date, amountMinor]) => transfer({ amountMinor, date, from: ref("account", "bcp"), to: ref("loan", "l") }))
});
const eventos = (doc: ReturnType<typeof libro>, dias = 70) => knownCashForecast(doc, HOY, dias, "PEN").events.map((e) => [e.date, e.amountMinor]);

describe("un día con el monto por definir", () => {
  const schedule = [{ date: "2026-12-26", open: true as const }, { date: "2027-01-30", amountMinor: 20_000 }];
  const doc = libro({ lenderKind: "person", schedule });
  it("se ve en su fecha y no resta en la proyección", () => {
    expect(eventos(doc)).toEqual([["2027-01-30", 20_000]]);
    expect(loanDuesInRange(doc, "l", { startDate: "2026-12-25", endDate: "2027-01-24" }, HOY)).toBe(0);
    expect(plannedInRange(doc, { startDate: "2026-12-25", endDate: "2027-01-24" }, HOY)).toMatchObject([{ date: "2026-12-26", amountMinor: 0, open: true }]);
    const pago = upcomingPayments(doc, HOY, 10).find((p) => p.sourceId === "l")!;
    expect([pago.date, montosDelPago(pago)]).toEqual(["2026-12-26", "Por definir"]);
  });
  it("se avisa la víspera sin inventar una cifra", () => {
    const aviso = buildReminders(doc, HOY).find((r) => r.id === "loan:l:2026-12-26:vispera")!;
    expect(aviso.title).toContain("programado para mañana");
    expect(aviso.body).not.toMatch(/S\/|0\.00/);
  });
  it("lo pagado queda como su monto y no cubre el día siguiente", () => {
    expect(loanOpenPayment(doc, doc.loans[0]!, HOY)).toEqual({ date: "2026-12-26", coveredMinor: 0 });
    const pagado = libro({ lenderKind: "person", ...definedPayment(doc.loans[0]!, { date: "2026-12-26", amountMinor: 7_000, paidBy: "p" }) }, [[HOY, 7_000]]);
    expect(loanSchedule(pagado, pagado.loans[0]!, HOY).map((d) => [d.amountMinor, d.pendingMinor])).toEqual([[7_000, 0], [20_000, 20_000]]);
    expect(loanReading(pagado, "l", HOY)!.balanceMinor).toBe(83_000);
  });
  it("lo pagado antes de programar los días no cubre ninguno", () => {
    const doc = libro({ lenderKind: "person", schedule, scheduleBaseMinor: 65_000 }, [["2026-12-20", 25_000]]);
    expect(loanSchedule(doc, doc.loans[0]!, HOY).map((d) => [d.open ?? false, d.pendingMinor])).toEqual([[true, 0], [false, 20_000]]);
  });
  it("con la deuda pagada ya no hay nada por definir", () => {
    const pagado = libro({ lenderKind: "person", schedule }, [[HOY, 90_000]]);
    expect(loanSchedule(pagado, pagado.loans[0]!, HOY).some((d) => d.open)).toBe(false);
    expect(loanOpenPayment(pagado, pagado.loans[0]!, HOY)).toBeUndefined();
  });
});

describe("una cuota que cambia cada mes", () => {
  const variable = { installmentMinor: 30_000, dueDay: 15, variable: true as const };
  it("usa el monto conocido del mes y la estimada en los demás", () => {
    const doc = libro({ ...variable, openingAsOf: "2026-12-20", installmentsOn: [{ month: "2027-02", amountMinor: 41_000 }] });
    expect(eventos(doc)).toEqual([["2027-01-15", 30_000], ["2027-02-15", 41_000]]);
    expect(knownCashForecast(doc, HOY, 70, "PEN").events.map((e) => e.label.endsWith("(estimada)"))).toEqual([true, false]);
    expect(loanReading(doc, "l", HOY)).toMatchObject({ nextDueDate: "2027-01-15", nextDueMinor: 30_000 });
  });
  it.each([25_000, 38_000])("pagar %i en vez de la estimada no deja vencido ni adelanto", (monto) => {
    const sin = libro(variable);
    const loan = sin.loans[0]!;
    expect(overdueInstallments(sin, "l", HOY)).toMatchObject({ installments: 1, amountMinor: 30_000 });
    const abierta = loanOpenPayment(sin, loan, HOY)!;
    expect(abierta).toEqual({ date: "2026-12-15", coveredMinor: 0 });
    const doc = libro({ ...variable, ...definedPayment(loan, { date: abierta.date, amountMinor: monto, paidBy: "p" }) }, [[HOY, monto]]);
    expect(overdueInstallments(doc, "l", HOY)).toBeNull();
    expect(loanReading(doc, "l", HOY)).toMatchObject({ nextDueDate: "2027-01-15", nextDueMinor: 30_000, balanceMinor: 90_000 - monto });
  });
  it("un mes ya confirmado y pagado en parte conserva lo que falta", () => {
    const doc = libro({ ...variable, openingAsOf: "2026-12-20", installmentsOn: [{ month: "2027-01", amountMinor: 11_000 }] }, [[HOY, 6_000]]);
    expect(loanOpenPayment(doc, doc.loans[0]!, HOY)).toBeUndefined();
    expect(loanReading(doc, "l", HOY)).toMatchObject({ nextDueDate: "2027-01-15", nextDueMinor: 5_000 });
  });
  it("completa una cuota pagada en parte", () => {
    const doc = libro({ ...variable, openingAsOf: "2026-12-20" }, [["2026-12-22", 10_000]]);
    expect(loanOpenPayment(doc, doc.loans[0]!, HOY)).toEqual({ date: "2027-01-15", coveredMinor: 10_000 });
  });
});

describe("los avisos de una deuda con una persona", () => {
  const avisos = (date: string, over: Partial<Loan> = {}) => {
    const doc = libro({ lenderKind: "person", schedule: [{ date }], ...over });
    return { aqui: buildReminders(doc, HOY).filter((r) => r.id.startsWith("loan:l:")).map((r) => r.title), servidor: agendaDeAvisos(doc, HOY).map((a) => a.dueOn) };
  };
  it("un día que ya pasó no se avisa", () => {
    expect(avisos("2026-12-15")).toEqual({ aqui: [], servidor: [] });
  });
  it.each([{}, { schedule: [{ date: HOY, open: true as const }] }])("el de hoy no llega mañana como vencido", (over) => {
    const { aqui, servidor } = avisos(HOY, over);
    expect(aqui).toEqual([expect.stringContaining("programado para hoy")]);
    expect(servidor).toEqual([]);
  });
  it("el que falta se avisa, y el de un banco también si es hoy", () => {
    expect(avisos("2026-12-30").servidor).toEqual(["2026-12-30"]);
    expect(avisos(HOY, { lenderKind: "bank" }).servidor).toEqual([HOY]);
  });
});
