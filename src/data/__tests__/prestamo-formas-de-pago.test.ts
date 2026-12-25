/* 2026-12-25 · Un préstamo se paga de una vez, en cuotas o, con una persona,
 * cuando se puede. Los montos y fechas son inventados. */
import { describe, expect, it } from "vitest";
import { loanBalance, loanDuesInRange, loanReading, loanSchedule, nextLoanDueDate, overdueInstallments, knownCashForecast } from "../selectors";
import { nextDebtPayments } from "../../state/retakeView";
import { plannedInRange } from "../plannedDates";
import { mergeDocuments } from "../../sync/merge";
import { marcarRegistro } from "../../sync/camposMarcados";
import type { Loan } from "../model";
import { account, emptyDoc, ref, transfer } from "./helpers";

const HOY = "2026-12-25";
const base: Loan = { id: "l", name: "Préstamo de Rocco", currency: "PEN", openingBalanceMinor: 20_000, openingAsOf: "2026-12-01", installmentMinor: 0, dueDay: 1, colorRole: "debt", iconKey: "other", updatedAt: 1 };
const libro = (over: Partial<Loan>, pagos: [string, number][] = []) => emptyDoc({
  accounts: [account("bcp", "PEN", 100_000)], loans: [{ ...base, ...over }],
  movements: pagos.map(([date, amountMinor]) => transfer({ amountMinor, date, from: ref("account", "bcp"), to: ref("loan", "l") }))
});
const eventos = (doc: ReturnType<typeof libro>, dias = 90) => knownCashForecast(doc, HOY, dias, "PEN").events.map((e) => [e.date, e.amountMinor, Boolean(e.overdue)]);

describe("un solo pago", () => {
  it("se debe entero en su fecha y no antes", () => {
    const doc = libro({ schedule: [{ date: "2027-01-31" }] });
    expect(nextLoanDueDate(doc, "l", HOY)).toBe("2027-01-31");
    expect(eventos(doc)).toEqual([["2027-01-31", 20_000, false]]);
    expect(loanDuesInRange(doc, "l", { startDate: "2027-01-25", endDate: "2027-02-24" }, HOY)).toBe(20_000);
    expect(plannedInRange(doc, { startDate: "2027-01-01", endDate: "2027-01-31" }, HOY).map((p) => p.amountMinor)).toEqual([20_000]);
  });
  it("un pago parcial baja lo que se debe ese día", () => {
    expect(eventos(libro({ schedule: [{ date: "2027-01-31" }] }, [["2026-12-20", 5_000]]))).toEqual([["2027-01-31", 15_000, false]]);
  });
  it("con un banco vence; con una persona sigue pendiente y se cuenta hoy", () => {
    const schedule = [{ date: "2026-12-20" }];
    const banco = libro({ schedule });
    expect(overdueInstallments(banco, "l", HOY)).toEqual({ dueOn: "2026-12-20", lastDueOn: "2026-12-20", installments: 1, amountMinor: 20_000 });
    expect(eventos(banco)).toEqual([[HOY, 20_000, true]]);
    const persona = libro({ schedule, lenderKind: "person" });
    expect(overdueInstallments(persona, "l", HOY)).toBeNull();
    expect(eventos(persona)).toEqual([[HOY, 20_000, false]]);
    expect(nextDebtPayments(persona, HOY)).toEqual([]);
  });
  it("con tasa, incluye el interés hasta el día del pago", () => {
    const doc = libro({ annualRatePercent: 40, openingAsOf: HOY, schedule: [{ date: "2027-03-25" }] });
    expect(loanSchedule(doc, doc.loans[0]!, HOY)[0]!.pendingMinor).toBe(loanBalance(doc, "l", "2027-03-25"));
    expect(loanReading(doc, "l", HOY)!.balanceMinor).toBe(20_000);
  });
});

describe("varios pagos a una persona", () => {
  const schedule = [{ date: "2027-01-10", amountMinor: 5_000 }, { date: "2026-12-15", amountMinor: 5_000 }, { date: "2027-02-10", amountMinor: 7_000 }];
  it("lo pagado cubre primero la fecha más antigua y lo demás sigue sin fecha", () => {
    const doc = libro({ schedule, lenderKind: "person" }, [["2026-12-18", 8_000]]);
    expect(loanSchedule(doc, doc.loans[0]!, HOY).map((d) => d.pendingMinor)).toEqual([0, 2_000, 7_000]);
    expect(loanReading(doc, "l", HOY)).toMatchObject({ balanceMinor: 12_000, nextDueDate: "2027-01-10", nextDueMinor: 2_000, overdue: null });
    expect(eventos(doc).reduce((sum, e) => sum + (e[1] as number), 0)).toBe(9_000);
  });
  it("sin fechas, se debe pero no se proyecta", () => {
    const doc = libro({ schedule: [], lenderKind: "person" });
    expect(eventos(doc)).toEqual([]);
    expect(loanReading(doc, "l", HOY)).toMatchObject({ balanceMinor: 20_000, monthsRemaining: 0 });
  });
  it("un pago programado para después no se cuenta dos veces", () => {
    const doc = libro({ schedule, lenderKind: "person" }, [["2027-01-10", 10_000]]);
    expect(knownCashForecast(doc, HOY, 90, "PEN").points.at(-1)!.balanceMinor).toBe(100_000 - 17_000);
  });
  it("al ajustar el saldo, lo que bajó cubre las fechas más antiguas", () => {
    const doc = libro({ schedule, lenderKind: "person", checkpoints: [{ id: "c", at: 9e15, date: HOY, balanceMinor: 9_000 }] });
    expect(loanSchedule(doc, doc.loans[0]!, HOY).map((d) => d.pendingMinor)).toEqual([0, 0, 6_000]);
  });
});

describe("cuotas mensuales", () => {
  it("el día 31 cae en el último de cada mes", () => {
    const doc = libro({ installmentMinor: 5_000, dueDay: 31, firstDueOn: "2027-01-31" });
    expect(eventos(doc, 120).map((e) => e[0])).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
  it("nada vence antes de la primera cuota", () => {
    const con = libro({ installmentMinor: 5_000, dueDay: 20, firstDueOn: "2027-01-20" });
    expect(overdueInstallments(con, "l", HOY)).toBeNull();
    expect(nextLoanDueDate(con, "l", HOY)).toBe("2027-01-20");
    expect(overdueInstallments(libro({ installmentMinor: 5_000, dueDay: 20 }), "l", HOY)?.installments).toBe(1);
  });
});

it("cambiar la forma de pago en un aparato no deja una mezcla con el otro", () => {
  const previo = { ...base, installmentMinor: 5_000, dueDay: 20 };
  const uno = { ...emptyDoc(), loans: [marcarRegistro(previo, { ...previo, installmentMinor: 0, dueDay: 3, schedule: [{ date: "2027-02-03" }], updatedAt: 5 })] };
  const dos = { ...emptyDoc(), loans: [marcarRegistro(previo, { ...previo, dueDay: 28, installmentMinor: 6_000, updatedAt: 9 })] };
  const junto = mergeDocuments(uno, dos).loans[0]!;
  expect([junto.installmentMinor, junto.dueDay, junto.schedule]).toEqual([6_000, 28, undefined]);
});
