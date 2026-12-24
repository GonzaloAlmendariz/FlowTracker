/* Avisos antes del vencimiento (DEU-01, 20, 21 y 51) y pagos que el saldo del
 * banco ya incluye (DEU-60). Datos inventados. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance, cardDebt, loanBalance, loanReading, loanReadingWithPayment } from "../../data/selectors";
import { alertAmount, debtAlerts, markAlertsSeen, unseenAlerts } from "../debtAlerts";
import { missedTotals, nextDebtPayments, retakeRows } from "../retakeView";
import { paymentDateFor, savedBalanceFor } from "../savedBalance";
import { buildReminders } from "../../lib/reminders";
import { reminderItems, reminderMessage } from "../../lib/dueReminder";

/** Los montos llevan un espacio duro. */
const plano = <T,>(value: T): T => JSON.parse(JSON.stringify(value).replaceAll("\u00a0", " ")) as T;
const dia = (iso: string) => vi.setSystemTime(new Date(`${iso}T17:00:00Z`));
beforeEach(() => {
  vi.useFakeTimers(); dia("2026-12-22");
  const caja = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => caja.get(k) ?? null, setItem: (k: string, v: string) => { caja.set(k, v); } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const doc = (s: FlowStore) => s.getSnapshot().document;
const libro = () => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "sueldo", name: "Cuenta sueldo", currency: "PEN", openingBalanceMinor: 300_000, openingAsOf: "2026-11-01" });
  s.upsertCard({ id: "black", name: "Mastercard Black", currency: "PEN", currencies: ["PEN", "USD"], creditLimitMinor: 900_000, closingDay: 10, dueDay: 1, openingAsOf: "2026-11-01" });
  s.upsertLoan({ id: "auto", name: "Vehicular", currency: "PEN", openingBalanceMinor: 1_000_000, installmentMinor: 50_000, dueDay: 2, openingAsOf: "2026-12-05" });
  const categoryId = doc(s).categories[0]!.id;
  for (const [amountMinor, cardCurrency] of [[52_050, "PEN"], [2_000, "USD"]] as const)
    expect(s.addMovement({ kind: "expense", amountMinor, date: "2026-12-02", paymentMethod: "credit", cardId: "black", cardCurrency, categoryId, behavior: "flexible" })).toBeTruthy();
  return s;
};

describe("avisos antes del vencimiento", () => {
  it("la víspera junta soles y dólares de una tarjeta, y suma la cuota del préstamo", () => {
    const { late, due } = debtAlerts(doc(libro()), "2026-12-31", 3);
    expect(late).toEqual([]);
    expect(plano(due.map((one) => [one.name, one.daysAway, alertAmount(one)]))).toEqual([["Mastercard Black", 1, "S/ 520.50 y USD 20.00"], ["Vehicular", 2, "S/ 500.00"]]);
    expect(debtAlerts(doc(libro()), "2026-12-31", 1).due).toHaveLength(1);
    expect(debtAlerts(doc(libro()), "2026-12-31", -1)).toEqual({ late: [], due: [] });
  });

  it("una deuda vencida solo en dólares también se avisa", () => {
    const s = libro();
    expect(s.payCard({ kind: "transfer", amountMinor: 52_050, date: "2026-12-22", from: { kind: "account", id: "sueldo" }, to: { kind: "card", id: "black", currency: "PEN" } })).toBe(true);
    const { late } = debtAlerts(doc(s), "2027-01-05", 0);
    expect(late.find((one) => one.id === "black")?.amounts).toEqual([{ currency: "USD", amountMinor: 2_000 }]);
  });

  it("cada pago se avisa dos veces: al empezar la anticipación y el día en que vence", () => {
    const d = doc(libro());
    let avisos = 0;
    for (const hoy of ["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"]) {
      const due = unseenAlerts(debtAlerts(d, hoy, 3).due).filter((one) => one.id === "black");
      avisos += due.length; markAlertsSeen(due); markAlertsSeen(due);
    }
    expect(avisos).toBe(2);
  });

  it("un solo pago se dice en una frase", () => {
    const [black] = debtAlerts(doc(libro()), "2026-12-31", 1).due;
    const items = reminderItems([], [], "2026-12-31", 1, [], [{ label: black!.name, dueOn: black!.date, amountMinor: 52_050, amountLabel: alertAmount(black!), kind: "tarjeta" }]);
    expect(plano(reminderMessage(items, "2026-12-31", String, String))).toBe("Mañana vence Mastercard Black: S/ 520.50 y USD 20.00.");
  });

  it("la agenda de avisos incluye los dólares y las cuotas de préstamo", () => {
    const agenda = buildReminders(doc(libro()), "2026-12-22", "PEN").filter((one) => one.id.endsWith(":vispera"));
    expect(plano(agenda.map((one) => [one.date, one.title, one.body]))).toEqual([
      ["2026-12-31", "Pago Mastercard Black: vence mañana", "S/ 520.50 el 1 ene."],
      ["2026-12-31", "Pago Mastercard Black: vence mañana", "USD 20.00 el 1 ene."],
      ["2027-01-01", "Cuota Vehicular: vence mañana", "S/ 500.00 el 2 ene."]
    ]);
    expect(new Set(agenda.map((one) => one.id)).size).toBe(agenda.length);
  });
});

describe("un pago y el último saldo guardado", () => {
  const conSaldo = () => {
    const s = libro();
    expect(s.retakeFrom({ accounts: [{ id: "sueldo", balanceMinor: 260_000 }], cards: [{ id: "black", debtMinorByCurrency: { PEN: 60_000, USD: 2_000 }, statementMinorByCurrency: { PEN: 52_050, USD: 2_000 } }] })).toBe(true);
    dia("2026-12-23");
    return s;
  };
  const card = { kind: "card" as const, id: "black" };

  it("anterior al saldo no cambia nada; del mismo día depende de la persona; después sí cambia", () => {
    const d = doc(conSaldo());
    expect(savedBalanceFor(d, card, "sueldo", "2026-12-21", false)).toMatchObject({ date: "2026-12-22", sameDay: false, accountKept: true, debtKept: true });
    expect(savedBalanceFor(d, card, "sueldo", "2026-12-22", false)).toMatchObject({ sameDay: true, accountKept: false, debtKept: false });
    expect(savedBalanceFor(d, card, "sueldo", "2026-12-22", true)).toMatchObject({ sameDay: true, accountKept: true, debtKept: true });
    expect(savedBalanceFor(d, card, "sueldo", "2026-12-23", false).date).toBeUndefined();
  });

  it.each([["2026-12-21", false, true], ["2026-12-22", true, true], ["2026-12-22", false, false]] as const)("%s, incluido %s: lo que la hoja anuncia es lo que queda", (date, inBalance, kept) => {
    const s = conSaldo();
    expect(s.payCard({ kind: "transfer", amountMinor: 40_000, date, ...(inBalance ? { inBalance } : {}), from: { kind: "account", id: "sueldo" }, to: { kind: "card", id: "black", currency: "PEN" } })).toBe(true);
    expect(accountBalance(doc(s), "sueldo")).toBe(kept ? 260_000 : 220_000);
    expect(cardDebt(doc(s), "black", undefined, "PEN")).toBe(kept ? 60_000 : 20_000);
  });

  it("un pago ya incluido puede superar la deuda que quedó", () => {
    const s = libro();
    s.retakeFrom({ loans: [{ id: "auto", balanceMinor: 10_000 }], cards: [{ id: "black", debtMinorByCurrency: { PEN: 0, USD: 0 }, statementMinorByCurrency: { PEN: 0, USD: 0 } }] });
    vi.advanceTimersByTime(60_000);
    const pago = { kind: "transfer" as const, amountMinor: 52_050, date: "2026-12-22", from: { kind: "account" as const, id: "sueldo" }, to: { kind: "card" as const, id: "black", currency: "PEN" } };
    expect(s.payCard(pago)).toBe(false);
    expect(s.payCard({ ...pago, inBalance: true })).toBe(true);
    expect(s.payLoan({ ...pago, date: "2026-12-10", to: { kind: "loan", id: "auto" } })).toBe(true);
    expect(loanBalance(doc(s), "auto")).toBe(10_000);
  });

  it("la fecha queda por elegir solo si lo vencido es anterior al saldo guardado", () => {
    const d = doc(conSaldo());
    expect(paymentDateFor(d, card, undefined)).toBe("2026-12-23");
    expect(paymentDateFor(d, card, "2026-12-15")).toBe("");
    expect(paymentDateFor(d, card, "2027-01-01")).toBe("2026-12-23");
    expect(paymentDateFor(doc(libro()), card, "2026-12-15")).toBe("2026-12-23");
  });
});

it("los próximos pagos suman la deuda de cada tarjeta, sin contar cuotas por venir", () => {
  const d = doc(libro());
  for (const row of retakeRows(d, null, "2026-12-31").cards) {
    const pagos = nextDebtPayments(d, "2026-12-31").filter((one) => one.id === row.id && one.currency === row.currency);
    expect(pagos.reduce((sum, one) => sum + one.amountMinor, 0)).toBe(row.appMinor);
  }
});

it("la última cuota que anuncia un pago del mismo día del saldo es la que queda al guardarlo", () => {
  const s = libro();
  s.retakeFrom({ loans: [{ id: "auto", balanceMinor: 800_000 }] });
  vi.advanceTimersByTime(60_000);
  const antes = loanReading(doc(s), "auto")!.monthsRemaining!;
  const previsto = loanReadingWithPayment(doc(s), "auto", { amountMinor: 200_000, date: "2026-12-22", accountId: "sueldo" })!;
  expect(previsto.monthsRemaining).toBeLessThan(antes);
  expect(s.payLoan({ kind: "transfer", amountMinor: 200_000, date: "2026-12-22", from: { kind: "account", id: "sueldo" }, to: { kind: "loan", id: "auto" } })).toBe(true);
  expect(loanReading(doc(s), "auto")).toMatchObject({ monthsRemaining: previsto.monthsRemaining, nextDueDate: previsto.nextDueDate, balanceMinor: previsto.balanceMinor });
});

it("los fijos en dólares no se suman con los de soles", () => {
  expect(plano(missedTotals([{ amountMinor: 10_000, currency: "PEN" }, { amountMinor: 10_000, currency: "USD" }, { amountMinor: 500, currency: "PEN" }]))).toEqual(["S/ 105.00", "USD 100.00"]);
});
