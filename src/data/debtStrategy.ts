/* Avalancha y bola de nieve (plan 2027, fase 6).
 *
 * Dado lo que debes y cuánto puedes destinar al mes, ¿en qué orden conviene
 * pagar? Avalancha: primero la tasa más alta (paga menos intereses). Bola de
 * nieve: primero el saldo más chico (cierra deudas antes). Cada mes se paga el
 * mínimo de cada deuda; lo que sobra del presupuesto va a la primera de la
 * fila, y lo que libera una deuda cerrada pasa a la siguiente.
 *
 * Aritmética sobre las cifras que la persona declaró, sin compras nuevas, sin
 * comisiones ni seguros: la pantalla lo dice. Sin TEA una deuda no genera
 * intereses aquí, igual que en el resto de la app. Es una lectura, no una
 * recomendación de inversión (ADR-0004). */
import type { Minor } from "./money";
import { monthlyRateFromAnnual } from "./selectors";

export interface DebtInput {
  id: string;
  name: string;
  balanceMinor: Minor;
  annualRatePercent?: number;
  /** Lo que se paga sí o sí cada mes (cuota o pago mínimo). */
  minimumMinor: Minor;
}

export type DebtOrder = "avalancha" | "bola-de-nieve";

export interface DebtPlanResult {
  order: DebtOrder;
  /** Meses hasta dejar todo en cero; null si el presupuesto no alcanza. */
  months: number | null;
  totalInterestMinor: Minor;
  /** En qué mes queda en cero cada deuda, en el orden en que se cierran. */
  payoffs: { id: string; name: string; month: number }[];
}

const CAP = 600;

export const orderDebts = (debts: DebtInput[], order: DebtOrder): DebtInput[] =>
  [...debts].sort((a, b) => order === "avalancha"
    ? (b.annualRatePercent ?? 0) - (a.annualRatePercent ?? 0) || a.balanceMinor - b.balanceMinor
    : a.balanceMinor - b.balanceMinor || (b.annualRatePercent ?? 0) - (a.annualRatePercent ?? 0));

export const planDebts = (debts: DebtInput[], monthlyBudgetMinor: Minor, order: DebtOrder): DebtPlanResult => {
  const live = orderDebts(debts.filter((d) => d.balanceMinor > 0), order)
    .map((d) => ({ ...d, balance: d.balanceMinor, rate: d.annualRatePercent && d.annualRatePercent > 0 ? monthlyRateFromAnnual(d.annualRatePercent) : 0 }));
  const payoffs: DebtPlanResult["payoffs"] = [];
  let totalInterest = 0;
  if (live.length === 0) return { order, months: 0, totalInterestMinor: 0, payoffs };
  for (let month = 1; month <= CAP; month++) {
    let available = monthlyBudgetMinor;
    for (const d of live) if (d.balance > 0) {
      const interest = Math.round(d.balance * d.rate);
      totalInterest += interest;
      d.balance += interest;
    }
    // Primero el mínimo de cada una.
    for (const d of live) if (d.balance > 0) {
      const pay = Math.min(d.balance, d.minimumMinor, Math.max(0, available));
      d.balance -= pay; available -= pay;
    }
    // Lo que sobra, a la primera de la fila (y a la siguiente si la cierra).
    for (const d of live) if (d.balance > 0 && available > 0) {
      const pay = Math.min(d.balance, available);
      d.balance -= pay; available -= pay;
    }
    for (const d of live) if (d.balance <= 0 && !payoffs.some((p) => p.id === d.id)) payoffs.push({ id: d.id, name: d.name, month });
    if (live.every((d) => d.balance <= 0)) return { order, months: month, totalInterestMinor: totalInterest, payoffs };
  }
  return { order, months: null, totalInterestMinor: totalInterest, payoffs };
};

/* Prepago de un préstamo: ¿cuánto ahorro si adelanto X hoy y sigo con la
 * misma cuota? Devuelve meses e intereses con y sin el adelanto. */
export interface PrepaymentResult {
  withoutMonths: number | null;
  withoutInterestMinor: Minor;
  withMonths: number | null;
  withInterestMinor: Minor;
}

const runLoan = (balance: Minor, rate: number, installment: Minor): { months: number | null; interest: Minor } => {
  let interest = 0;
  for (let month = 1; month <= CAP; month++) {
    if (balance <= 0) return { months: month - 1, interest };
    const i = Math.round(balance * rate);
    if (installment <= i) return { months: null, interest };
    interest += i;
    balance = balance + i - installment;
    if (balance <= 0) return { months: month, interest };
  }
  return { months: null, interest };
};

export const prepayment = (balanceMinor: Minor, annualRatePercent: number | undefined, installmentMinor: Minor, prepayMinor: Minor): PrepaymentResult => {
  const rate = annualRatePercent && annualRatePercent > 0 ? monthlyRateFromAnnual(annualRatePercent) : 0;
  const without = runLoan(balanceMinor, rate, installmentMinor);
  const withPrepay = runLoan(Math.max(0, balanceMinor - Math.max(0, prepayMinor)), rate, installmentMinor);
  return { withoutMonths: without.months, withoutInterestMinor: without.interest, withMonths: withPrepay.months, withInterestMinor: withPrepay.interest };
};
