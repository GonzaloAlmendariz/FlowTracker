/* D13 · El gasto mensual promedio (base de «meses de gastos», el ritmo de
 *   gasto y los consejos) sumaba lo adelantado a la casa —que no es gasto
 *   propio— y dividía también por el mes en curso, recién empezado.
 * D14 · Un préstamo cobraba el interés de un mes entero el día siguiente de
 *   registrarlo, y restaba otra vez pagos anteriores a su ancla. */
import { describe, expect, it } from "vitest";
import { averageMonthlyExpense, loanBalance } from "../selectors";
import { account, emptyDoc, expense, ref, transfer } from "./helpers";
import type { Loan } from "../model";

describe("gasto mensual promedio", () => {
  it("promedia sólo los meses cerrados y sólo el gasto propio", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 0)],
      movements: [
        expense({ amountMinor: 300_000, date: "2026-06-10", accountId: "acc" }),
        expense({ amountMinor: 300_000, date: "2026-07-10", accountId: "acc" }),
        expense({ amountMinor: 300_000, date: "2026-08-10", accountId: "acc" }),
        expense({ amountMinor: 200_000, date: "2026-08-15", accountId: "acc", advanceFor: { profileId: "casa" } } as never),
        expense({ amountMinor: 10_000, date: "2026-09-01", accountId: "acc" })
      ]
    });
    expect(averageMonthlyExpense(doc, "2026-09-02").PEN).toBe(300_000);
  });
});

describe("saldo de un préstamo", () => {
  const prestamo: Loan = { id: "auto", name: "Auto", currency: "PEN", openingBalanceMinor: 1_800_000, openingAsOf: "2026-09-20", annualRatePercent: 14.5, installmentMinor: 72_000, dueDay: 10, termMonths: 36, colorRole: "transport", iconKey: "transport", updatedAt: 0 } as Loan;
  const base = (movements: never[] = []) => emptyDoc({ accounts: [account("acc", "PEN", 5_000_000)], loans: [prestamo], movements });

  it("al día siguiente de abrirlo no debe un mes entero de interés", () => {
    const manana = loanBalance(base(), "auto", "2026-09-21");
    const unMes = loanBalance(base(), "auto", "2026-10-20");
    expect(manana).toBeLessThan(unMes);
    expect(manana - 1_800_000).toBeLessThan(1_000);
  });

  it("un pago anterior al ancla ya está dentro del saldo de apertura", () => {
    const pagoViejo = transfer({ amountMinor: 72_000, date: "2026-09-10", from: ref("account", "acc"), to: ref("loan", "auto") });
    expect(loanBalance(base([pagoViejo as never]), "auto", "2026-09-20")).toBe(1_800_000);
  });
});
