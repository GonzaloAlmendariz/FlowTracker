/* Correcciones de Deudas y Cuentas (2026-12-24). Datos inventados. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { todayISO } from "../../data/dates";
import { accountBalance, cardAllocation, convertDocumentTo, cardCloseOf, cardDebt, cardDueForClose, cardLastClose, currentStatementBalance, loanBalance, loanPrepayments, loanReading, overdueInstallments, overdueStatement } from "../../data/selectors";
import { debtCalendar } from "../debtCalendar";

const HOY = "2026-12-22";
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(`${HOY}T17:00:00Z`)); });
afterEach(() => vi.useRealTimers());
const libro = () => {
  const s = new FlowStore(new MemoryAdapter());
  for (const [id, name, currency] of [["sueldo", "Cuenta sueldo", "PEN"], ["ahorro", "Ahorros", "PEN"], ["dolares", "Dólares", "USD"]] as const) {
    expect(s.upsertAccount({ id, name, currency, openingBalanceMinor: 1_000_000, openingAsOf: "2026-01-01" })).toBe(true);
  }
  return s;
};
const doc = (s: FlowStore) => s.getSnapshot().document;
const pago = (loanId: string, amountMinor: number, date = todayISO()) => ({ kind: "transfer" as const, amountMinor, date, from: { kind: "account" as const, id: "sueldo" }, to: { kind: "loan" as const, id: loanId } });
const tarjeta = { name: "Visa", currency: "PEN", currencies: ["PEN", "USD"], creditLimitMinor: 900_000, closingDay: 20, dueDay: 5 };
const conPrestamo = (over = {}) => {
  const s = libro();
  expect(s.upsertLoan({ id: "auto", name: "Vehicular", currency: "PEN", openingBalanceMinor: 600_000, installmentMinor: 50_000, dueDay: 10, openingAsOf: "2026-12-15", ...over })).toBe(true);
  return s;
};

describe("pagos de un préstamo", () => {
  it("un pago anticipado no oculta las cuotas que vencen después (DEU-44)", () => {
    const s = conPrestamo();
    expect(s.payLoan(pago("auto", 200_000))).toBe(true);
    expect(overdueInstallments(doc(s), "auto", "2027-01-20")).toBeNull();
    expect(overdueInstallments(doc(s), "auto", "2027-03-20")).toMatchObject({ installments: 2, amountMinor: 100_000, dueOn: "2027-02-10" });
    expect(loanReading(doc(s), "auto", HOY)).toMatchObject({ nextDueDate: "2027-02-10", nextDueMinor: 50_000, balanceMinor: 400_000 });
  });

  it("el tipo se corrige sin borrar el pago, y el adelanto cubre las cuotas siguientes", () => {
    const s = conPrestamo();
    s.payLoan(pago("auto", 200_000));
    const id = doc(s).movements.find((m) => m.kind === "transfer")!.id;
    expect(loanPrepayments(doc(s), "auto").get(id)).toBe("anticipado");
    expect(s.setLoanPaymentType(id, "adelanto")).toBe(true);
    expect(loanPrepayments(doc(s), "auto").get(id)).toBe("adelanto");
    expect(overdueInstallments(doc(s), "auto", "2027-04-20")).toBeNull();
    expect(loanReading(doc(s), "auto", HOY)!.nextDueDate).toBe("2027-05-10");
    expect(overdueInstallments(doc(s), "auto", "2027-05-20")).toMatchObject({ installments: 1 });
  });

  it("dos cuotas o menos siguen cubriendo las siguientes", () => {
    const s = conPrestamo();
    s.payLoan(pago("auto", 100_000));
    expect(overdueInstallments(doc(s), "auto", "2027-02-20")).toBeNull();
    expect(overdueInstallments(doc(s), "auto", "2027-03-20")).toMatchObject({ installments: 1 });
  });

  it("reducir la cuota no cambia lo que ya se pagó con la anterior", () => {
    const s = conPrestamo({ openingAsOf: "2026-09-15" });
    for (const date of ["2026-10-10", "2026-11-10", "2026-12-10"]) s.payLoan(pago("auto", 50_000, date));
    expect(s.payLoan(pago("auto", 200_000), { installmentMinor: 30_000 })).toBe(true);
    // Enero va con la cuota anterior, que el pago cubrió; desde febrero rige la nueva.
    expect(loanReading(doc(s), "auto", HOY)).toMatchObject({ nextDueDate: "2027-02-10", nextDueMinor: 30_000, overdue: null });
    expect(overdueInstallments(doc(s), "auto", "2027-02-20")).toMatchObject({ installments: 1, amountMinor: 30_000 });
    expect(s.payLoan(pago("auto", 10_000), { installmentMinor: 40_000 })).toBe(false);
  });

  it("pagar unos días tarde cuesta esos días de interés, no un mes (DEU-57)", () => {
    const s = conPrestamo({ annualRatePercent: 24, openingAsOf: "2026-10-22" });
    s.payLoan(pago("auto", 300_000, "2026-11-26"));
    const mensual = Math.pow(1.24, 1 / 12) - 1;
    const aTiempo = 600_000 * (1 + mensual);
    const tarde = aTiempo * (1 + mensual * (4 / 30)) - 300_000;
    expect(Math.abs(loanBalance(doc(s), "auto", "2026-11-26") - tarde)).toBeLessThan(5);
    expect(loanBalance(doc(s), "auto", "2026-12-22")).toBeLessThan(aTiempo * (1 + mensual) - 300_000);
  });

  it("lo que pasa del saldo se rechaza, o va como intereses (DEU-22)", () => {
    const s = conPrestamo();
    expect(s.payLoan(pago("auto", 700_000))).toBe(false);
    expect(s.getSnapshot().notice?.message).toMatch(/supera el saldo del préstamo/);
    const categoryId = "other";
    expect(s.payLoan(pago("auto", 600_000), { over: { amountMinor: 20_000, categoryId } })).toBe(true);
    expect(loanBalance(doc(s), "auto")).toBe(0);
    expect(accountBalance(doc(s), "sueldo")).toBe(1_000_000 - 620_000);
    s.undo();
    expect(accountBalance(doc(s), "sueldo")).toBe(1_000_000);
  });
});

describe("tarjetas", () => {
  it("una tarjeta nueva separa el pago de este mes del próximo (DEU-31)", () => {
    const s = libro();
    expect(s.upsertCard({ id: "visa", ...tarjeta, openingDebtMinor: 80_000, openingDebtMinorByCurrency: { PEN: 80_000 } }, { PEN: 65_000 })).toBe(true);
    const card = doc(s).creditCards[0]!;
    expect(cardDueForClose(card, cardLastClose(card, HOY))).toBe("2027-01-05");
    expect(currentStatementBalance(doc(s), "visa", HOY)).toBe(65_000);
    expect(cardDebt(doc(s), "visa")).toBe(80_000);
    const { months } = debtCalendar({ doc: doc(s), currency: "PEN" }, HOY);
    expect(months.filter((m) => m.totalMinor > 0).map((m) => [m.month, m.totalMinor])).toEqual([["2027-01", 65_000], ["2027-02", 15_000]]);
  });

  it("rechaza un pago del mes mayor que la deuda o que no incluye lo vencido", () => {
    const s = libro();
    expect(s.upsertCard({ ...tarjeta, openingDebtMinor: 80_000 }, { PEN: 90_000 })).toBe(false);
    expect(s.upsertCard({ ...tarjeta, openingDebtMinor: 80_000, openingOverdue: { dueOn: "2026-12-05", minorByCurrency: { PEN: 30_000 } } }, { PEN: 10_000 })).toBe(false);
  });

  it("habilitar dólares después conserva su deuda aunque haya un punto de partida", () => {
    const s = libro();
    s.upsertCard({ id: "visa", ...tarjeta, currencies: ["PEN"], openingDebtMinor: 80_000 }, { PEN: 80_000 });
    s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", currencies: ["PEN", "USD"], openingDebtMinorByCurrency: { PEN: 80_000, USD: 12_000 } });
    expect(cardDebt(doc(s), "visa", undefined, "USD")).toBe(12_000);
    expect(cardDebt(doc(s), "visa", undefined, "PEN")).toBe(80_000);
  });

  it("la deuda de una moneda habilitada hoy no sale vencida desde que se registró la tarjeta", () => {
    for (const ajustada of [false, true]) {
      const s = libro();
      s.upsertCard({ id: "visa", ...tarjeta, currencies: ["PEN"], openingAsOf: "2026-06-10", openingDebtMinor: 0 });
      if (ajustada) expect(s.retakeFrom({ cards: [{ id: "visa", debtMinorByCurrency: { PEN: 20_000 } }], date: "2026-10-10" })).toBe(true);
      s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", currencies: ["PEN", "USD"], openingDebtMinorByCurrency: { PEN: 0, USD: 12_000 } });
      expect(cardDebt(doc(s), "visa", undefined, "USD")).toBe(12_000);
      expect(cardDebt(doc(s), "visa", "2026-11-30", "USD")).toBe(0);
      expect(overdueStatement(doc(s), "visa", HOY, "USD")).toBeNull();
      const nueva = libro();
      nueva.upsertCard({ id: "visa", ...tarjeta, openingAsOf: HOY, openingDebtMinorByCurrency: { PEN: 0, USD: 12_000 } });
      expect(currentStatementBalance(doc(s), "visa", HOY, "USD")).toEqual(currentStatementBalance(doc(nueva), "visa", HOY, "USD"));
      // Con las dos monedas juntas, tampoco.
      const juntas = convertDocumentTo({ ...doc(s), preferences: { ...doc(s).preferences, manualFxRate: { base: "PEN", rates: { USD: 3 }, asOf: HOY } } }, "PEN")!;
      expect(overdueStatement(juntas, "visa", HOY, "PEN")?.amountMinor ?? 0).toBe(ajustada ? 20_000 : 0);
      expect(cardDebt(juntas, "visa")).toBe((ajustada ? 20_000 : 0) + 36_000);
    }
  });

  it("ajustar la deuda conserva lo vencido, salvo que ya se haya pagado (DEU-54)", () => {
    const ajustar = (paidOverdue?: string[]) => {
      const s = libro();
      s.upsertCard({ id: "visa", ...tarjeta, openingAsOf: HOY, openingDebtMinor: 57_030, openingOverdue: { dueOn: "2026-12-05", minorByCurrency: { PEN: 41_230 } } }, { PEN: 57_030 });
      expect(overdueStatement(doc(s), "visa", HOY)?.amountMinor).toBe(41_230);
      expect(s.retakeFrom({ cards: [{ id: "visa", debtMinorByCurrency: { PEN: 90_000 }, statementMinorByCurrency: { PEN: 57_030 }, paidOverdue }] })).toBe(true);
      expect(currentStatementBalance(doc(s), "visa", HOY)).toBe(57_030);
      return overdueStatement(doc(s), "visa", HOY);
    };
    expect(ajustar()).toMatchObject({ amountMinor: 41_230, dueOn: "2026-12-05" });
    expect(ajustar(["PEN"])).toBeNull();
  });

  it("tras una devolución acepta el monto del banco como saldo a favor, solo si se elige (DEU-56)", () => {
    const s = libro();
    s.upsertCard({ id: "visa", ...tarjeta, openingDebtMinor: 40_016 });
    const pagoTarjeta = { kind: "transfer" as const, amountMinor: 61_195, date: HOY, from: { kind: "account" as const, id: "sueldo" }, to: { kind: "card" as const, id: "visa", currency: "PEN" } };
    expect(s.payCard(pagoTarjeta)).toBe(false);
    expect(s.payCard(pagoTarjeta, undefined, true)).toBe(true);
    expect(cardDebt(doc(s), "visa")).toBe(40_016 - 61_195);
    // Corregir su nota no lo rechaza; subirle el monto, sí.
    const id = doc(s).movements[0]!.id;
    expect(s.editMovement(id, { ...pagoTarjeta, note: "Pago de diciembre" })).toBe(true);
    expect(s.editMovement(id, { ...pagoTarjeta, amountMinor: 70_000 })).toBe(false);
  });

  it("una devolución del estado abierto no hace que el pago de la cuota de hoy quite cuotas (DEU-42)", () => {
    const s = libro();
    s.upsertCard({ id: "visa", ...tarjeta, openingAsOf: "2026-08-01" });
    const categoryId = "other";
    const compra = (amountMinor: number, date: string, extra = {}) => s.addMovement({ kind: "expense", amountMinor, date, paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", categoryId, behavior: "flexible", ...extra } as Parameters<FlowStore["addMovement"]>[0]);
    expect(compra(60_000, "2026-12-01", { installments: { count: 6, startMonth: "2026-12" } })).toBe(true);
    expect(compra(50_000, "2026-11-25")).toBe(true);
    const original = doc(s).movements[0]!.id;
    expect(s.refundCardPurchase(original, { amountMinor: 45_000, date: "2026-12-21" })).toBe(true);
    const close = cardCloseOf(doc(s).creditCards[0]!, "2026-12-01");
    const debe = currentStatementBalance(doc(s), "visa", close);
    expect(debe).toBeGreaterThan(0);
    const antes = cardDebt(doc(s), "visa");
    expect(s.payCard({ kind: "transfer", amountMinor: Math.min(debe, antes), date: HOY, from: { kind: "account", id: "sueldo" }, to: { kind: "card", id: "visa", currency: "PEN" } })).toBe(true);
    expect(cardAllocation(doc(s), "visa", "PEN", HOY).prepaidMinor).toBe(0);
    const { totalMinor } = debtCalendar({ doc: doc(s), currency: "PEN" }, HOY, 12);
    expect(totalMinor).toBe(cardDebt(doc(s), "visa"));
  });
});

describe("archivar una cuenta (DEC-09)", () => {
  it("con saldo pide su destino; al transferir, el total no cambia", () => {
    const s = libro();
    expect(s.removeAccount("ahorro")).toBe(false);
    expect(s.removeAccount("ahorro", { transferTo: "dolares" })).toBe(false);
    expect(s.removeAccount("ahorro", { transferTo: "sueldo" })).toBe(true);
    expect(accountBalance(doc(s), "sueldo")).toBe(2_000_000);
    expect(doc(s).accounts.find((a) => a.id === "ahorro")).toMatchObject({ archived: true });
    s.undo();
    expect(accountBalance(doc(s), "sueldo")).toBe(1_000_000);
    expect(doc(s).accounts.find((a) => a.id === "ahorro")!.archived).toBeFalsy();
  });

  it("con saldo real cero no registra un gasto, y se recupera", () => {
    const s = libro();
    expect(s.removeAccount("ahorro", { emptied: true })).toBe(true);
    expect(doc(s).movements).toHaveLength(0);
    expect(accountBalance(doc(s), "ahorro")).toBe(0);
    expect(s.restoreAccount("ahorro")).toBe(true);
    expect(doc(s).accounts.find((a) => a.id === "ahorro")!.archived).toBe(false);
  });
});
