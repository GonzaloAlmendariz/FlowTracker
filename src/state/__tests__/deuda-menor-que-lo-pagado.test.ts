/* Corregir una deuda por debajo de lo ya pagado la dejaba en cero y subía el patrimonio
 * neto sin que entrara dinero. Los montos son inventados. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { loanBalance } from "../../data/selectors";
import { addDays, todayISO } from "../../data/dates";
import type { Loan } from "../../data/model";

const HOY = todayISO();
const con = (over: Partial<Loan> = {}, desde = HOY) => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "bcp", name: "BCP", currency: "PEN", openingBalanceMinor: 500_000, openingAsOf: desde });
  s.upsertLoan({ id: "p", name: "Préstamo", currency: "PEN", openingBalanceMinor: 100_000, openingAsOf: desde, installmentMinor: 10_000, dueDay: 5, ...over }, null);
  const loan = () => s.getSnapshot().document.loans![0]!;
  return {
    s, loan,
    pagar: (amountMinor: number, date = HOY) => expect(s.addMovement({ kind: "transfer", amountMinor, date, from: { kind: "account", id: "bcp" }, to: { kind: "loan", id: "p" } })).toBe(true),
    cambiar: (cambio: Partial<Loan>) => s.upsertLoan({ ...loan(), ...cambio }),
    saldo: () => loanBalance(s.getSnapshot().document, "p")
  };
};

describe("saldo inicial de una deuda con pagos", () => {
  it("no acepta menos de lo pagado, y sí lo justo", () => {
    const { s, loan, pagar, cambiar, saldo } = con();
    pagar(40_000);
    expect(cambiar({ openingBalanceMinor: 39_999 })).toBe(false);
    expect(s.getSnapshot().notice?.message).toContain("menor que los pagos registrados");
    expect([loan().openingBalanceMinor, saldo()]).toEqual([100_000, 60_000]);
    expect(cambiar({ openingBalanceMinor: 40_000 })).toBe(true);
    expect(saldo()).toBe(0);
  });

  it("con tasa, los pagos pueden superar el saldo inicial porque incluyen interés", () => {
    const { pagar, cambiar, saldo } = con({ annualRatePercent: 60 }, addDays(HOY, -365));
    pagar(99_000);
    expect(cambiar({ openingBalanceMinor: 90_000 })).toBe(true);
    expect(saldo()).toBeGreaterThan(0);
    expect(cambiar({ openingBalanceMinor: 30_000 })).toBe(false);
  });

  it("una deuda pagada de más antes de esta regla se puede seguir editando", () => {
    const { pagar, cambiar } = con();
    pagar(100_000);
    expect(cambiar({ name: "Préstamo del auto" })).toBe(true);
    expect(cambiar({ openingBalanceMinor: 120_000 })).toBe(true);
  });

  it("con el saldo ajustado, decide el ajuste", () => {
    const { s, pagar, cambiar, saldo } = con();
    pagar(40_000);
    const { checkpoints: _, ...sin } = s.getSnapshot().document.loans![0]!;
    expect(cambiar({ ...sin, checkpoints: [{ id: "cp", date: HOY, at: Date.now() + 1, balanceMinor: 55_000 }] })).toBe(true);
    expect(cambiar({ openingBalanceMinor: 30_000 })).toBe(true);
    expect(saldo()).toBe(55_000);
  });
});
