// Financial guidance layer (ADR-0004) — FACTUAL, NOT ADVICE. This module reads the
// user's OWN numbers (via the pure selectors) and emits INDICATIVE statements:
// number first, verdict second; never an imperative; never an investment
// recommendation. A word blacklist guards the phrasing, and every surface that
// renders guidance must show GUIDANCE_DISCLAIMER. Isolated from the facts: it
// computes nothing that isn't already derivable, and it stores nothing.

import type { ProfileDocument } from "../data/model";
import { formatMoney, type Minor } from "../data/money";
import { averageMonthlyExpense, balancesByCurrency, currentStatementBalance, netWorthByCurrency, totals } from "../data/selectors";

export const GUIDANCE_DISCLAIMER = "Guía informativa basada en tus propios datos. No es asesoría financiera licenciada.";

// Phrasings that would turn a factual reading into (regulated) advice. The templates
// below never use these; the test suite asserts no emitted string contains them.
export const ADVICE_BLACKLIST = ["deberías", "deberias", "te conviene", "invierte", "invertir", "inversión", "recomiendo", "recomendamos", "recomendable", "cripto", "acciones", "rendimiento"];

export interface GuidanceItem {
  id: string;
  label: string;
  value: string; // formatted headline number
  detail: string; // indicative reading — no imperative, no investment
}

const pct = (part: Minor, whole: Minor): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);

// Guidance for the profile's base currency (multi-currency guidance stays per-currency
// elsewhere; the panel focuses on the primary currency to stay legible).
export function guidance(doc: ProfileDocument, monthKey: string, currency = "PEN"): GuidanceItem[] {
  const items: GuidanceItem[] = [];
  const t = totals(doc, monthKey);
  const income = t.incomeMinor[currency] ?? 0;
  const accrual = t.expenseAccrualMinor[currency] ?? 0;
  const cash = t.cashOutMinor[currency] ?? 0;
  const fixed = t.fixedMinor[currency] ?? 0;
  const balance = balancesByCurrency(doc)[currency] ?? 0;
  const avgMonthly = averageMonthlyExpense(doc)[currency] ?? 0;
  const netWorth = netWorthByCurrency(doc)[currency] ?? 0;

  // Net worth (always)
  items.push({
    id: "net-worth",
    label: "Patrimonio neto",
    value: formatMoney(netWorth, currency),
    detail: "Suma de tus cuentas y ahorros respaldados, menos la deuda de tus tarjetas."
  });

  // Savings rate
  if (income > 0) {
    const surplus = income - accrual;
    const rate = pct(Math.max(0, surplus), income);
    items.push({
      id: "savings-rate",
      label: "Tasa de ahorro",
      value: `${rate}%`,
      detail: surplus >= 0
        ? `Este mes queda ${formatMoney(surplus, currency)} sobre ${formatMoney(income, currency)} de ingreso.`
        : `Este mes gastas ${formatMoney(-surplus, currency)} más de lo que entró.`
    });

    // Fixed / income ratio
    items.push({
      id: "fixed-ratio",
      label: "Gasto fijo / ingreso",
      value: `${pct(fixed, income)}%`,
      detail: `Tus compromisos fijos equivalen a esa parte de lo que entró este mes.`
    });
  }

  // Burn rate + runway
  if (avgMonthly > 0) {
    const dailyBurn = avgMonthly / 30;
    const runwayDays = balance > 0 ? Math.floor(balance / dailyBurn) : 0;
    items.push({
      id: "runway",
      label: "Cobertura de tu saldo",
      value: `~${runwayDays} días`,
      detail: `A tu ritmo de gasto promedio (${formatMoney(avgMonthly, currency)}/mes), tu saldo líquido cubre ese tiempo.`
    });

    // Emergency-fund months of coverage
    const months = balance > 0 ? (balance / avgMonthly).toFixed(1) : "0";
    items.push({
      id: "emergency-months",
      label: "Meses de cobertura",
      value: months,
      detail: "Cuántos meses de gasto promedio cubriría tu saldo líquido actual."
    });
  }

  // Accrual vs cash gap (unpaid credit this month)
  const gap = accrual - cash;
  if (gap > 0) {
    items.push({
      id: "accrual-gap",
      label: "Gasto a crédito sin pagar",
      value: formatMoney(gap, currency),
      detail: "Diferencia entre lo que gastaste (devengado) y lo que salió de tu banco (caja) este mes."
    });
  }

  // Debt-service ratio (this month's card statements vs. income)
  const dueThisMonth = doc.creditCards.filter((c) => c.deletedAt == null).reduce((s, c) => s + currentStatementBalance(doc, c.id, `${monthKey}-28`), 0);
  if (income > 0 && dueThisMonth > 0) {
    items.push({
      id: "dti",
      label: "Pago de tarjetas / ingreso",
      value: `${pct(dueThisMonth, income)}%`,
      detail: `El pago de este mes de tus tarjetas (${formatMoney(dueThisMonth, currency)}) frente a tu ingreso.`
    });
  }

  return items;
}
