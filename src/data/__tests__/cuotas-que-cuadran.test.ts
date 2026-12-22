/* Adelantar cuotas y devolver una compra en cuotas: Tarjetas, Cuotas y la
 * proyección tienen que contar el mismo calendario (dic. 2026). Casos inventados. */
import { describe, expect, it } from "vitest";
import type { Movement } from "../model";
import { cardDebt, cardDebtBreakdown, cardLedger, currentStatementBalance, futureInstallmentBalance, installmentOutlook, knownCashForecast, nextStatementAccruing, previewPrepaidPlans } from "../selectors";
import { account, card, emptyDoc, expense, ref, transfer } from "./helpers";

const doc = (movements: Movement[], over = {}) => emptyDoc({
  accounts: [account("bcp", "PEN", 1_000_000)],
  creditCards: [card("visa", { closingDay: 22, dueDay: 16, creditLimitMinor: 2_000_000, ...over })],
  movements
});
const buy = (amountMinor: number, date: string, over = {}) => expense({ amountMinor, date, paymentMethod: "credit", cardId: "visa", ...over });
const pay = (amountMinor: number, date: string, over = {}) => ({ ...transfer({ amountMinor, date, from: ref("account", "bcp"), to: ref("card", "visa") }), ...over });
const tv = (over = {}) => buy(120_000, "2026-10-12", { id: "tv", note: "TV", installments: { count: 12, startMonth: "2026-10" }, ...over });
const split = (d: ReturnType<typeof doc>, today: string) => ({
  debt: cardDebt(d, "visa"),
  current: currentStatementBalance(d, "visa", today),
  next: nextStatementAccruing(d, "visa", today),
  future: futureInstallmentBalance(d, "visa", today)
});
const plan = (d: ReturnType<typeof doc>, today: string, id = "tv") => installmentOutlook(d, today.slice(0, 7), 24, today).plans.find((entry) => entry.movementId === id)!;

describe("adelantar cuotas", () => {
  const d = doc([tv(), pay(10_000, "2026-11-10"), pay(50_000, "2026-11-11")]);
  it("quita cuotas del final y deja igual la del próximo mes", () => {
    expect(split(d, "2026-11-11")).toEqual({ debt: 60_000, current: 0, next: 10_000, future: 50_000 });
    expect(split(d, "2026-11-23")).toEqual({ debt: 60_000, current: 10_000, next: 10_000, future: 40_000 });
  });
  it("Cuotas cuenta lo mismo que Tarjetas y termina antes", () => {
    const outlook = installmentOutlook(d, "2026-11", 24, "2026-11-11");
    expect(outlook.committedMinorByCurrency.PEN).toBe(60_000);
    expect(outlook.byMonth.map((entry) => entry.month)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04"]);
    expect(plan(d, "2026-11-11")).toMatchObject({ paidCount: 1, prepaidCount: 5, refundedCount: 0, remainingMinor: 60_000, financedMinor: 120_000, perInstallmentMinor: 10_000 });
  });
  it("la proyección vuelve a tener el pago del próximo mes", () => {
    expect(knownCashForecast(d, "2026-11-23", 30).events.filter((event) => event.kind === "cardDue")).toMatchObject([{ date: "2026-12-16", amountMinor: 10_000 }]);
  });
  it("hasta dos cuotas de más queda a favor del próximo estado", () => {
    const small = doc([tv(), pay(10_000, "2026-11-10"), pay(20_000, "2026-11-11")]);
    expect(split(small, "2026-11-11")).toEqual({ debt: 90_000, current: 0, next: 0, future: 90_000 });
    expect(plan(small, "2026-11-11").prepaidCount).toBe(0);
  });
  it("si se le pidió al banco dejarlo a favor, baja lo próximo", () => {
    const next = doc([tv(), pay(10_000, "2026-11-10"), pay(50_000, "2026-11-11", { excessTo: "next" })]);
    expect(split(next, "2026-11-11")).toEqual({ debt: 60_000, current: 0, next: 0, future: 60_000 });
  });
  it("primero paga los consumos sin cuotas del estado abierto", () => {
    const mixed = doc([tv(), buy(30_000, "2026-11-01"), pay(10_000, "2026-11-10"), pay(50_000, "2026-11-11")]);
    // 300 al consumo suelto; los 200 que sobran no pasan de dos cuotas.
    expect(plan(mixed, "2026-11-11").prepaidCount).toBe(0);
    expect(split(mixed, "2026-11-11").debt).toBe(90_000);
  });
  it("empieza por la compra con intereses", () => {
    const two = doc([tv(), buy(60_000, "2026-10-14", { id: "cama", note: "Cama", installments: { count: 6, startMonth: "2026-10", interestMinor: 6_000 } }), pay(21_000, "2026-11-10"), pay(33_000, "2026-11-11")]);
    expect(plan(two, "2026-11-11", "cama").prepaidCount).toBe(3);
    expect(plan(two, "2026-11-11").prepaidCount).toBe(0);
  });
  it("avisa antes de registrar qué cuotas quitaría", () => {
    const before = doc([tv(), pay(10_000, "2026-11-10")]);
    expect(previewPrepaidPlans(before, "visa", "PEN", 55_000, "2026-11-11")).toEqual([{ movementId: "tv", label: "TV", cutMinor: 55_000, removedCount: 5 }]);
    expect(previewPrepaidPlans(before, "visa", "PEN", 20_000, "2026-11-11")).toEqual([]);
  });
});

describe("devolver una compra en cuotas", () => {
  it("devuelta entera, no queda nada en ninguna de las dos pantallas", () => {
    const d = doc([tv(), pay(10_000, "2026-11-10"), buy(110_000, "2026-11-12", { refundOf: "tv" })]);
    expect(split(d, "2026-11-13")).toEqual({ debt: 0, current: 0, next: 0, future: 0 });
    expect(installmentOutlook(d, "2026-11", 24, "2026-11-13").committedMinorByCurrency).toEqual({});
    expect(plan(d, "2026-11-13")).toMatchObject({ paidCount: 1, refundedCount: 11, remainingMinor: 0 });
  });
  it("devuelta a medias, la próxima cuota se sigue mostrando", () => {
    const d = doc([tv(), pay(10_000, "2026-11-10"), buy(40_000, "2026-11-12", { refundOf: "tv" })]);
    expect(split(d, "2026-11-13")).toEqual({ debt: 70_000, current: 0, next: 10_000, future: 60_000 });
    expect(installmentOutlook(d, "2026-11", 24, "2026-11-13").committedMinorByCurrency.PEN).toBe(70_000);
    expect(cardLedger(d, "visa", "2026-11-13").filter((entry) => entry.label === "Devolución de TV")).toMatchObject([{ type: "payment", amountMinor: 40_000 }]);
  });
  it("lo que no cabe en las cuotas pendientes queda como abono", () => {
    const d = doc([tv(), pay(10_000, "2026-11-10"), buy(120_000, "2026-11-12", { refundOf: "tv" })]);
    expect(split(d, "2026-11-13").debt).toBe(-10_000);
  });
  it("devuelta entera, el interés de las cuotas sin facturar no se cobra", () => {
    const d = doc([tv({ installments: { count: 12, startMonth: "2026-10", interestMinor: 12_000 } }), buy(120_000, "2026-10-14", { refundOf: "tv" })]);
    expect(split(d, "2026-10-15")).toEqual({ debt: 0, current: 0, next: 0, future: 0 });
  });
});

it("en cualquier fecha las partes suman la deuda, y el detalle cuadra con ellas", () => {
  const d = doc([tv(), buy(30_000, "2026-11-01"), pay(10_000, "2026-11-10"), pay(75_000, "2026-11-11"), buy(20_000, "2026-11-20", { refundOf: "tv" }), buy(45_000, "2026-12-02", { installments: { count: 3, startMonth: "2026-12" } }), pay(5_000, "2026-12-15")]);
  for (const today of ["2026-12-15", "2026-12-22", "2026-12-23", "2027-01-17", "2027-03-30", "2027-12-31"]) {
    const { debt, current, next, future } = split(d, today);
    expect(current + next + future).toBe(debt);
    for (const part of cardDebtBreakdown(d, "visa", today)!.parts) expect(part.lines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(part.amountMinor);
  }
});

describe("devoluciones en su fecha", () => {
  it("un punto de partida anterior a la devolución no la cuenta como deuda", () => {
    // TV de 12 × 100. El 1 nov se declara: debe 1,200 y 100 ya están cerrados. El 12 nov devuelven 400.
    const d = doc([tv({ createdAt: 1 }), buy(40_000, "2026-11-12", { id: "dev", refundOf: "tv", createdAt: 9 })], {
      checkpoints: [{ id: "cp", date: "2026-11-01", at: 5, debtMinorByCurrency: { PEN: 120_000 }, statementMinorByCurrency: { PEN: 10_000 } }]
    });
    expect(split(d, "2026-11-13")).toEqual({ debt: 80_000, current: 10_000, next: 10_000, future: 60_000 });
    expect(split(d, "2026-11-23")).toEqual({ debt: 80_000, current: 20_000, next: 10_000, future: 50_000 });
  });
  it("una devolución posterior no reescribe lo que un pago anterior ya hizo", () => {
    const d = doc([tv(), pay(60_000, "2026-11-10"), buy(60_000, "2026-12-12", { id: "dev", refundOf: "tv" })]);
    // El 11 nov: 100 al estado cerrado y 500 en quitar cinco cuotas. Quedan seis.
    expect(plan(d, "2026-11-11")).toMatchObject({ prepaidCount: 5, refundedCount: 0, remainingMinor: 60_000 });
    // El 13 dic: quedaban cinco por facturar (500) y se devuelven; los otros 100 pagan la que ya se facturó.
    expect(split(d, "2026-12-13")).toEqual({ debt: 0, current: 0, next: 0, future: 0 });
    expect(plan(d, "2026-12-13")).toMatchObject({ prepaidCount: 5, refundedCount: 5, remainingMinor: 0 });
  });
  it("devolver todo después de adelantar deja la misma deuda que devolverlo primero", () => {
    const conInteres = tv({ installments: { count: 12, startMonth: "2026-10", interestMinor: 12_000 } });
    const d = doc([conInteres, pay(11_000, "2026-11-10"), pay(55_000, "2026-11-11"), buy(120_000, "2026-11-20", { id: "dev", refundOf: "tv" })]);
    const { debt, current, next, future } = split(d, "2026-11-21");
    expect(debt).toBe(11_000 * 12 - 66_000 - 120_000 - (11_000 * 11 - 120_000));
    expect([current, next, future]).toEqual([0, 0, 0]); // quedó saldo a favor
    expect(plan(d, "2026-11-21").remainingMinor).toBe(0);
  });
});
