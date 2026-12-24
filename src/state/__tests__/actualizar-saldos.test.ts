/* «Actualizar saldos» completo (DEU-63). Datos inventados. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { retakenDocument } from "../retake";
import { MemoryAdapter } from "../../data/repository";
import { addDays } from "../../data/dates";
import type { Loan, Movement, ProfileDocument } from "../../data/model";
import { accountBalance, cardDebt, cardOpeningParts, currentStatementBalance, loanBalance, loanReading, nextStatementAccruing, overdueInstallments } from "../../data/selectors";
import { debtCalendar } from "../debtCalendar";
import { fundirRegistro, marcarRegistro } from "../../sync/camposMarcados";

const HOY = "2026-12-25";
const ahora = (iso: string) => vi.setSystemTime(new Date(iso));
beforeEach(() => { vi.useFakeTimers(); ahora(`${HOY}T17:00:00Z`); });
afterEach(() => vi.useRealTimers());
const doc = (s: FlowStore) => s.getSnapshot().document;
const libro = () => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "sueldo", name: "Cuenta sueldo", currency: "PEN", openingBalanceMinor: 300_000, openingAsOf: "2026-06-01" });
  s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", currencies: ["PEN", "USD"], creditLimitMinor: 900_000, closingDay: 20, dueDay: 5, openingAsOf: "2026-06-01" });
  s.upsertLoan({ id: "auto", name: "Vehicular", currency: "PEN", openingBalanceMinor: 1_000_000, installmentMinor: 50_000, dueDay: 10, openingAsOf: "2026-06-15" });
  return s;
};
const pagar = (s: FlowStore, amountMinor: number, date: string) => s.payLoan({ kind: "transfer", amountMinor, date, from: { kind: "account", id: "sueldo" }, to: { kind: "loan", id: "auto" } });

describe("préstamos", () => {
  it("adopta el saldo del banco y conserva los pagos, el avance y la historia", () => {
    const s = libro();
    for (const month of [7, 8, 9, 10, 11, 12]) pagar(s, 50_000, `2026-${String(month).padStart(2, "0")}-10`);
    const antes = loanBalance(doc(s), "auto", "2026-10-31");
    expect(s.retakeFrom({ loans: [{ id: "auto", balanceMinor: 690_000 }] })).toBe(true);
    expect(loanReading(doc(s), "auto", HOY)).toMatchObject({ balanceMinor: 690_000, paidMinor: 300_000, overdue: null, nextDueDate: "2027-01-10", nextDueMinor: 50_000 });
    expect(loanBalance(doc(s), "auto", "2026-10-31")).toBe(antes);
    expect(s.removeCheckpoint(doc(s).loans![0]!.checkpoints![0]!.id)).toBe(true);
    expect(loanBalance(doc(s), "auto", HOY)).toBe(700_000);
  });

  it("lo vencido sigue pendiente, salvo que ya se haya pagado", () => {
    for (const paidOverdue of [false, true]) {
      const s = libro();
      for (const month of [7, 8, 9, 10, 11]) pagar(s, 50_000, `2026-${String(month).padStart(2, "0")}-10`);
      expect(overdueInstallments(doc(s), "auto", HOY)).toMatchObject({ amountMinor: 50_000, dueOn: "2026-12-10" });
      s.retakeFrom({ loans: [{ id: "auto", balanceMinor: 700_000, paidOverdue }] });
      if (paidOverdue) expect(overdueInstallments(doc(s), "auto", HOY)).toBeNull();
      else expect(overdueInstallments(doc(s), "auto", HOY)).toMatchObject({ amountMinor: 50_000, dueOn: "2026-12-10" });
      expect(loanReading(doc(s), "auto", HOY)!.nextDueDate).toBe("2027-01-10");
    }
  });

  it("guardar el mismo saldo no cambia el saldo, lo vencido ni la próxima cuota de los días siguientes", () => {
    const base = doc(libro());
    let seed = 7;
    const azar = (n: number) => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed % n; };
    for (let caso = 0; caso < 300; caso += 1) {
      const loan: Loan = { ...base.loans![0]!, dueDay: 1 + azar(28), openingBalanceMinor: 400_000 + azar(900_000) };
      const movements: Movement[] = Array.from({ length: azar(8) }, (_, i) => ({ id: `p${i}`, kind: "transfer", amountMinor: [50_000, 25_000, 100_000, 75_000, 180_000][azar(5)]!, date: addDays("2026-06-16", azar(185)), ...(azar(3) === 0 ? { excessTo: "next" as const } : {}), from: { kind: "account", id: "sueldo" }, to: { kind: "loan", id: "auto" }, createdAt: i + 1, updatedAt: 1 }));
      const sin: ProfileDocument = { ...base, loans: [loan], movements };
      const dia = addDays("2026-08-01", azar(120));
      const con = retakenDocument(sin, { loans: [{ id: "auto", balanceMinor: loanBalance(sin, "auto", dia) }] }, dia, 1_000, (p) => p);
      for (let paso = 0; paso < 6; paso += 1) {
        const luego = addDays(dia, paso * 17);
        expect(loanBalance(con, "auto", luego), `${caso} ${dia} ${luego}`).toBe(loanBalance(sin, "auto", luego));
        // La fecha exacta de una cuota pagada en parte puede variar; el monto, no.
        const siguientes = movements.some((m) => m.date > dia && m.date <= luego);
        if (siguientes) continue;
        expect(overdueInstallments(con, "auto", luego)?.amountMinor ?? 0, `${caso} ${dia} ${luego}`).toBe(overdueInstallments(sin, "auto", luego)?.amountMinor ?? 0);
        const [a, b] = [loanReading(con, "auto", luego)!, loanReading(sin, "auto", luego)!];
        expect([a.nextDueDate, a.nextDueMinor], `${caso} ${dia} ${luego}`).toEqual([b.nextDueDate, b.nextDueMinor]);
      }
    }
  });

  it("dos aparatos que ajustan el mismo préstamo conservan los dos saldos", () => {
    const s = libro();
    const previo = { ...doc(s).loans![0]!, updatedAt: 1 };
    const con = (id: string, at: number, balanceMinor: number) => marcarRegistro(previo, { ...previo, checkpoints: [{ id, date: HOY, at, balanceMinor }], updatedAt: at });
    const [x, y] = [con("a", 10, 1), con("b", 20, 2)];
    expect(fundirRegistro(x, y, (p) => p).checkpoints!.map((cp) => cp.id)).toEqual(["a", "b"]);
    expect(fundirRegistro(y, x, (p) => p).checkpoints).toEqual(fundirRegistro(x, y, (p) => p).checkpoints);
  });
});

describe("cuotas sin registrar", () => {
  it("reparte la deuda en sus meses y no cambia el total ni los meses pasados", () => {
    const s = libro();
    const pasado = cardDebt(doc(s), "visa", "2026-11-30");
    const card = { id: "visa", debtMinorByCurrency: { PEN: 240_000 }, statementMinorByCurrency: { PEN: 70_000 } };
    s.retakeFrom({ cards: [card] });
    expect(nextStatementAccruing(doc(s), "visa", HOY)).toBe(170_000);
    s.undo();
    expect(s.retakeFrom({ cards: [{ ...card, plans: [{ currency: "PEN", amountMinor: 10_000, count: 6 }] }] })).toBe(true);
    expect(cardDebt(doc(s), "visa")).toBe(240_000);
    expect(currentStatementBalance(doc(s), "visa", HOY)).toBe(70_000);
    expect(nextStatementAccruing(doc(s), "visa", HOY)).toBe(120_000);
    expect(cardDebt(doc(s), "visa", "2026-11-30")).toBe(pasado);
    const { months } = debtCalendar({ doc: { ...doc(s), loans: [] }, currency: "PEN" }, HOY, 12);
    expect(months.filter((m) => m.totalMinor > 0).map((m) => m.totalMinor)).toEqual([70_000, 120_000, 10_000, 10_000, 10_000, 10_000, 10_000]);
    // Quitar el punto de partida quita también sus cuotas.
    s.removeCheckpoint(doc(s).creditCards[0]!.checkpoints![0]!.id);
    expect(cardDebt(doc(s), "visa")).toBe(0);
    expect(cardOpeningParts(doc(s), doc(s).creditCards[0]!, "PEN").reduce((sum, part) => sum + part.amountMinor, 0)).toBe(0);
    expect(doc(s).creditCards[0]!.openingInstallments ?? []).toEqual([]);
  });

  it("rechaza cuotas que superan la deuda por facturar", () => {
    expect(libro().retakeFrom({ cards: [{ id: "visa", debtMinorByCurrency: { PEN: 80_000 }, statementMinorByCurrency: { PEN: 70_000 }, plans: [{ currency: "PEN", amountMinor: 10_000, count: 6 }] }] })).toBe(false);
  });
});

it("un saldo a favor en dólares no impide guardar los soles (DEU-55)", () => {
  const s = libro();
  s.upsertAccount({ id: "usd", name: "Dólares", currency: "USD", openingBalanceMinor: 50_000, openingAsOf: "2026-06-01" });
  s.payCard({ kind: "transfer", amountMinor: 2_000, date: "2026-12-20", from: { kind: "account", id: "usd" }, to: { kind: "card", id: "visa", currency: "USD" } }, undefined, true);
  expect(cardDebt(doc(s), "visa", undefined, "USD")).toBe(-2_000);
  expect(s.retakeFrom({ accounts: [{ id: "sueldo", balanceMinor: 200_000 }], cards: [{ id: "visa", debtMinorByCurrency: { PEN: 50_000, USD: -2_000 }, statementMinorByCurrency: { PEN: 0, USD: 0 } }] })).toBe(true);
  expect([cardDebt(doc(s), "visa"), cardDebt(doc(s), "visa", undefined, "USD")]).toEqual([50_000, -2_000]);
});

it("un pago del mismo día ya descontado no resta otra vez (DEU-60)", () => {
  for (const inBalance of [false, true]) {
    ahora(`${HOY}T17:00:00Z`);
    const s = libro();
    s.retakeFrom({ accounts: [{ id: "sueldo", balanceMinor: 260_000 }], cards: [{ id: "visa", debtMinorByCurrency: { PEN: 60_000 }, statementMinorByCurrency: { PEN: 60_000 } }], loans: [{ id: "auto", balanceMinor: 600_000, paidOverdue: true }] });
    ahora(`${HOY}T23:00:00Z`);
    const marca = inBalance ? { inBalance } : {};
    expect(s.payCard({ kind: "transfer", amountMinor: 40_000, date: HOY, ...marca, from: { kind: "account", id: "sueldo" }, to: { kind: "card", id: "visa", currency: "PEN" } })).toBe(true);
    expect(s.payLoan({ kind: "transfer", amountMinor: 50_000, date: HOY, ...marca, from: { kind: "account", id: "sueldo" }, to: { kind: "loan", id: "auto" } })).toBe(true);
    expect([accountBalance(doc(s), "sueldo"), cardDebt(doc(s), "visa"), loanBalance(doc(s), "auto")])
      .toEqual(inBalance ? [260_000, 60_000, 600_000] : [170_000, 20_000, 550_000]);
  }
});

it("todo lo guardado se deshace junto", () => {
  const s = libro();
  const antes = doc(s);
  s.retakeFrom({ accounts: [{ id: "sueldo", balanceMinor: 1 }], cards: [{ id: "visa", debtMinorByCurrency: { PEN: 90_000 }, statementMinorByCurrency: { PEN: 0 }, plans: [{ currency: "PEN", amountMinor: 1_000, count: 2 }] }], loans: [{ id: "auto", balanceMinor: 5 }] });
  s.undo();
  expect([accountBalance(doc(s), "sueldo"), cardDebt(doc(s), "visa"), loanBalance(doc(s), "auto")]).toEqual([accountBalance(antes, "sueldo"), 0, loanBalance(antes, "auto")]);
});
