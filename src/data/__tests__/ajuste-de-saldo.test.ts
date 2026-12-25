/* Ajustar un saldo sin registrar todo (Gonzalo, 2026-12-25). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../repository";
import { accountBalance, balanceAdjustments, cardDebt, gapsToReview, totals } from "../selectors";

const HOY = "2027-01-10";
let store: FlowStore;
const doc = () => store.getSnapshot().document;
const cuentas = () => doc().accounts.filter((a) => a.deletedAt == null && a.currency === "PEN");
const minuto = () => vi.setSystemTime(Date.now() + 60_000);
const ajustar = (id: string, balanceMinor: number) => { minuto(); expect(store.retakeFrom({ accounts: [{ id, balanceMinor }] })).toBe(true); };
const gastar = (accountId: string, amountMinor: number, date = HOY) => {
  minuto();
  const categoryId = doc().categories.find((c) => c.deletedAt == null)!.id;
  expect(store.addMovement({ kind: "expense", amountMinor, date, paymentMethod: "debit", accountId, categoryId, behavior: "flexible" })).toBeTruthy();
};
let id = "";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${HOY}T12:00:00-05:00`));
  store = new FlowStore(new MemoryAdapter());
  expect(store.upsertAccount({ name: "Sueldo", currency: "PEN", kind: "bank", openingBalanceMinor: 32_700, openingAsOf: "2026-12-01" })).toBe(true);
  id = cuentas().find((a) => a.name === "Sueldo")!.id;
  gastar(id, 1_000, "2027-01-08");
});

describe("ajuste de saldo", () => {
  it("S/ 3 de menos cambian el saldo, no el gasto, y no dejan una tarea en Inicio", () => {
    const antes = totals(doc(), "2027-01").expenseAccrualMinor;
    ajustar(id, 31_400);
    expect(accountBalance(doc(), id)).toBe(31_400);
    expect(totals(doc(), "2027-01").expenseAccrualMinor).toEqual(antes);
    expect(gapsToReview(doc())).toEqual([]);
    expect(balanceAdjustments(doc(), "2027-01", "PEN")).toEqual({ count: 1, netMinor: -300 });
  });

  it("de más y de menos se suman con su signo, y deber más resta", () => {
    ajustar(id, 31_400);
    ajustar(id, 31_900);
    minuto();
    expect(store.upsertCard({ name: "Visa", currency: "PEN", closingDay: 15, dueDay: 5, openingDebtMinor: 10_000, openingAsOf: "2026-12-01" })).toBeTruthy();
    const visa = doc().creditCards.find((c) => c.name === "Visa")!.id;
    const deuda = cardDebt(doc(), visa);
    minuto();
    expect(store.retakeFrom({ cards: [{ id: visa, debtMinorByCurrency: { PEN: deuda + 700 } }] })).toBe(true);
    expect(balanceAdjustments(doc(), "2027-01", "PEN")).toEqual({ count: 3, netMinor: -300 + 500 - 700 });
    expect(balanceAdjustments(doc(), "2026-12", "PEN").count).toBe(0);
  });

  it("registrar después el gasto olvidado achica el ajuste", () => {
    ajustar(id, 31_400);
    gastar(id, 300, "2027-01-09");
    expect(accountBalance(doc(), id)).toBe(31_400);
    expect(balanceAdjustments(doc(), "2027-01", "PEN").count).toBe(0);
  });

  it("desde S/ 50 Inicio propone repartirlo, salvo al volver después de semanas", () => {
    ajustar(id, 31_700 - 5_000);
    expect(gapsToReview(doc()).map((gap) => gap.amountMinor)).toEqual([5_000]);
    vi.setSystemTime(new Date("2027-03-01T12:00:00-05:00"));
    ajustar(id, 5_000);
    expect(gapsToReview(doc()).map((gap) => gap.amountMinor)).toEqual([5_000]);
  });
});
