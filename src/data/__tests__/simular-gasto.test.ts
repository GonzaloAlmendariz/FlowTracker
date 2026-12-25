/* PLA-04, 22 y 29: un gasto simulado cae en el mismo mes y por el mismo monto
   que si se registrara, y no cambia el libro. */
import { bookWithExpense } from "../afterExpense";
import { describe, expect, it } from "vitest";
import { emptyDoc, account, card } from "./helpers";
import { cardCreditOf, cardPaymentsOf, cardRouteOf, coveredByCredit, cyclesBetween, cyclesWithMonthly, cyclesWithPayments, firstDayIn, routeSpan, sharedPayments } from "../simulateSpend";
import { upcomingCycles, type UpcomingCycleRow } from "../upcomingCycles";
import type { ExpenseMovement } from "../model";

const TODAY = "2026-12-22";
const doc = emptyDoc({ accounts: [account("acc", "PEN", 500_000)], creditCards: [card("norte", { name: "Tarjeta Norte", closingDay: 4, dueDay: 1 })] });
const row = (cycle: string, over: Partial<UpcomingCycleRow> = {}): UpcomingCycleRow => ({ cycle, salaryMinor: 300_000, houseMinor: 50_000, cuotasMinor: 0, fixedMinor: 20_000, ...over });
const ROWS = ["2026-12", "2027-01", "2027-02", "2027-03"].map((cycle) => row(cycle));
const compra = (over = {}) => ({ amountMinor: 120_000, count: 1, date: TODAY, currency: "PEN", ...over });

describe("Simular un gasto, mes a mes", () => {
  it("la compra se paga en el mes de su estado y no en el de la compra", () => {
    const payments = cardPaymentsOf(doc, "norte", compra());
    expect(payments).toEqual([{ dueOn: "2027-02-01", amountMinor: 120_000 }]);
    const cycles = cyclesWithPayments(ROWS, payments, 1);
    expect(cycles.map((cycle) => cycle.chargeMinor)).toEqual([0, 0, 120_000, 0]);
    expect(cycles[2]).toMatchObject({ beforeMinor: 230_000, afterMinor: 110_000 });
  });

  it("seis cuotas ocupan seis meses, con los intereses dentro y sin perder céntimos", () => {
    const payments = cardPaymentsOf(doc, "norte", compra({ amountMinor: 100_000, interestMinor: 1_001, count: 6 }));
    expect(payments.map((payment) => payment.dueOn.slice(0, 7))).toEqual(["2027-02", "2027-03", "2027-04", "2027-05", "2027-06", "2027-07"]);
    expect(payments.reduce((sum, payment) => sum + payment.amountMinor, 0)).toBe(101_001);
  });

  it("dice lo mismo que Próximos después de registrar la compra", () => {
    const purchase: ExpenseMovement = {
      id: "real", kind: "expense", date: TODAY, amountMinor: 120_000, categoryId: "varios", behavior: "flexible", paymentMethod: "credit", cardId: "norte", cardCurrency: "PEN",
      installments: { count: 3, startMonth: "2027-01" }, createdAt: 1, updatedAt: 1
    };
    const input = { salaryRules: [], from: TODAY, today: TODAY };
    const real = upcomingCycles({ ...doc, movements: [purchase] }, input).map((entry) => entry.cardMinor);
    const simulated = cyclesWithPayments(upcomingCycles(doc, input), cardPaymentsOf(doc, "norte", compra({ count: 3 })), 1).map((entry) => entry.chargeMinor);
    expect(simulated).toEqual(real);
    expect(simulated.filter(Boolean)).toHaveLength(3);
  });

  it("cada mes: se descuenta desde el ciclo elegido", () => {
    expect(cyclesWithMonthly(ROWS, 35_000, "2027-02").map((cycle) => cycle.afterMinor)).toEqual([230_000, 230_000, 195_000, 195_000]);
  });

  it("el gasto fijo empieza hoy si el ciclo ya está en curso", () => {
    expect(firstDayIn("2026-12", 1, TODAY)).toBe(TODAY);
    expect(firstDayIn("2027-02", 1, TODAY)).toBe("2027-02-01");
  });

  it("el recorrido usa el cierre de la tarjeta: un día después cambia el mes del pago", () => {
    expect(cardRouteOf(doc, "norte", "2027-01-04")).toEqual({ purchaseOn: "2027-01-04", closeOn: "2027-01-04", dueOn: "2027-02-01" });
    expect(cardRouteOf(doc, "norte", "2027-01-05")).toMatchObject({ closeOn: "2027-02-04", dueOn: "2027-03-01" });
    const { reachDays, axisDays } = routeSpan(doc, "norte", TODAY, TODAY);
    expect(reachDays).toBe(35);
    expect(axisDays).toBeGreaterThan(69);
  });

  it("la suma de las partes es siempre el pago, y tu parte sigue el acuerdo de la casa", () => {
    const casa = emptyDoc({ householdAgreements: [{ id: "a", profileId: "ana", sharePercent: 60, updatedAt: 1 }, { id: "r", profileId: "rocco", sharePercent: 40, updatedAt: 1 }] });
    const payments = cardPaymentsOf(doc, "norte", compra({ amountMinor: 100_001, count: 3 }));
    const house = { doc: casa, members: ["ana", "rocco"], me: "ana" };
    for (const scope of ["personal", "casa", "medias"] as const) {
      const parts = sharedPayments(payments, scope, house);
      expect(parts.map((part) => part.mineMinor + part.otherMinor)).toEqual(payments.map((payment) => payment.amountMinor));
    }
    const other = (scope: "personal" | "casa" | "medias") => sharedPayments(payments, scope, house).reduce((sum, part) => sum + part.otherMinor, 0);
    expect(other("personal")).toBe(0);
    expect(other("medias")).toBe(50_000);
    expect(Math.abs(other("casa") - 40_000)).toBeLessThanOrEqual(3);
  });

  it("el saldo a favor de la tarjeta cubre primero la compra, igual que al registrarla", () => {
    const input = { salaryRules: [], from: TODAY, today: TODAY };
    const pago = { id: "pago", kind: "transfer" as const, date: "2026-12-10", amountMinor: 90_000, from: { kind: "account" as const, id: "acc" }, to: { kind: "card" as const, id: "norte", currency: "PEN" }, createdAt: 1, updatedAt: 1 };
    const book = { ...doc, movements: [pago] };
    expect(cardCreditOf(doc, "norte", "PEN", TODAY)).toBe(0);
    expect(cardCreditOf(book, "norte", "PEN", TODAY)).toBe(90_000);
    const purchase: ExpenseMovement = {
      id: "real", kind: "expense", date: TODAY, amountMinor: 120_000, categoryId: "varios", behavior: "flexible", paymentMethod: "credit", cardId: "norte", cardCurrency: "PEN",
      installments: { count: 3, startMonth: "2027-01" }, createdAt: 2, updatedAt: 2
    };
    const real = upcomingCycles({ ...book, movements: [pago, purchase] }, input).map((entry) => entry.cardMinor ?? 0);
    const parts = coveredByCredit(sharedPayments(cardPaymentsOf(book, "norte", compra({ count: 3 })), "personal"), 90_000);
    expect(cyclesWithPayments(upcomingCycles(book, input), parts, 1).map((entry) => entry.chargeMinor)).toEqual(real);
    expect(real.filter(Boolean)).toEqual([30_000]);
  });

  it("un gasto de la casa se lee en el libro como quedaría al registrarlo", () => {
    const input = { salaryRules: [], from: TODAY, today: TODAY };
    const { book, house } = bookWithExpense(doc, { amountMinor: 120_000, currency: "PEN", date: TODAY, forHousehold: true, source: { kind: "card", id: "norte" }, installments: 3 });
    expect(house).toMatchObject({ amountMinor: 120_000, installmentCount: 3, returned: false });
    expect(book.movements[0]).toMatchObject({ advanceFor: "casa", cardId: "norte" });
    const real = upcomingCycles(book, input);
    const simulated = cyclesBetween(upcomingCycles(doc, input), real);
    expect(simulated.map((cycle) => cycle.chargeMinor)).toEqual(real.map((entry) => entry.cardMinor ?? 0));
    // La casa devuelve la primera cuota en el depósito: ese mes no pierde nada.
    const covered = real.map((entry) => ({ ...entry, houseMinor: entry.houseMinor - (entry.cardMinor ?? 0) }));
    expect(cyclesBetween(upcomingCycles(doc, input), covered).every((cycle) => cycle.chargeMinor === 0)).toBe(true);
  });
});
