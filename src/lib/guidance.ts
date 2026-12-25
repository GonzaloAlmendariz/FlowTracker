// Financial guidance layer (ADR-0004) — FACTUAL, NOT ADVICE. This module reads the
// user's OWN numbers (via the pure selectors) and emits INDICATIVE statements:
// number first, verdict second; never an imperative; never an investment
// recommendation. A word blacklist guards the phrasing, and every surface that
// renders guidance must show GUIDANCE_DISCLAIMER. Isolated from the facts: it
// computes nothing that isn't already derivable, and it stores nothing.

import type { ProfileDocument } from "../data/model";
import { factOr, formatMoney, type Minor } from "../data/money";
import { averageMonthlyExpense, balancesByCurrency, closedExpenseMonths, currentStatementBalance, netWorthByCurrency, totals } from "../data/selectors";

export const GUIDANCE_DISCLAIMER = "Guía informativa basada en tus propios datos. No es asesoría financiera licenciada.";

/** The same statement in the house's voice. A shared book has no "your" data in it —
 *  it has theirs — and a tool that says "tus propios datos" to two people is talking to
 *  one of them. */
export const HOUSEHOLD_GUIDANCE_DISCLAIMER = "Guía informativa basada en los datos de la casa. No es asesoría financiera licenciada.";

export const disclaimerFor = (shared: boolean): string => (shared ? HOUSEHOLD_GUIDANCE_DISCLAIMER : GUIDANCE_DISCLAIMER);

// Phrasings that would turn a factual reading into (regulated) advice. The templates
// below never use these; the test suite asserts no emitted string contains them.
export const ADVICE_BLACKLIST = ["deberías", "deberias", "te conviene", "invierte", "invertir", "inversión", "recomiendo", "recomendamos", "recomendable", "cripto", "acciones", "rendimiento"];

export interface GuidanceItem {
  id: string;
  label: string;
  value: string; // formatted headline number
  /** Si la lectura es un porcentaje, su número (0–100+): la barra lo usa en vez
   *  de volver a leer el texto formateado (U8.7). */
  percent?: number;
  detail: string; // indicative reading — no imperative, no investment
  formula: string; // factual derivation shown on demand in the Analysis workbench
}

const pct = (part: Minor, whole: Minor): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);

// Guidance for the profile's base currency (multi-currency guidance stays per-currency
// elsewhere; the panel focuses on the primary currency to stay legible).
export function guidance(doc: ProfileDocument, monthKey: string, currency = "PEN", shared = false): GuidanceItem[] {
  const items: GuidanceItem[] = [];
  const t = totals(doc, monthKey);
  const income = t.incomeMinor[currency] ?? 0;
  const accrual = t.expenseAccrualMinor[currency] ?? 0;
  const cash = t.cashOutMinor[currency] ?? 0;
  const fixed = t.fixedMinor[currency] ?? 0;
  const balance = balancesByCurrency(doc)[currency] ?? 0;
  const avgMonthly = averageMonthlyExpense(doc)[currency] ?? 0;
  const netWorth = netWorthByCurrency(doc)[currency] ?? 0;

  // Net worth (always). A balance sheet with nothing on it has no figure to state:
  // it reads "—", the same convention Cuentas and Metas already use.
  const hasHoldings = doc.accounts.length > 0 || doc.creditCards.length > 0 || doc.loans.length > 0 || (doc.juntas ?? []).length > 0;
  items.push({
    id: "net-worth",
    label: "Patrimonio neto",
    value: factOr(hasHoldings, formatMoney(netWorth, currency)),
    detail: shared ? "Cuentas y ahorros de la casa. Las tarjetas de cada quien no entran: viven en su propio libro." : "Cuentas y ahorros respaldados, menos deuda de tarjetas y préstamos.",
    formula: "Cuentas + ahorros respaldados − deuda de tarjetas − saldo de préstamos."
  });

  // Savings rate
  if (income > 0) {
    const surplus = income - accrual;
    const rate = pct(Math.max(0, surplus), income);
    items.push({
      id: "savings-rate",
      label: "Tasa de ahorro",
      value: `${rate}%`,
      percent: rate,
      detail: surplus >= 0
        ? `Quedan ${formatMoney(surplus, currency)} de ${formatMoney(income, currency)} ingresados.`
        : `Los gastos superan los ingresos por ${formatMoney(-surplus, currency)}.`,
      formula: "Máx(ingreso − gasto devengado, 0) ÷ ingreso × 100."
    });

    // Fixed / income ratio
    items.push({
      id: "fixed-ratio",
      label: "Gasto fijo / ingreso",
      value: `${pct(fixed, income)}%`,
      percent: pct(fixed, income),
      detail: "Parte del ingreso destinada a gastos fijos.",
      formula: "Gasto fijo del mes ÷ ingreso del mes × 100."
    });
  }

  /* Ritmo y cobertura, sólo con un mes CERRADO del que promediar.
     Con el libro de prueba de la demo —un gasto de S/ 6.70 en el único mes
     registrado, que además sigue abierto— estos dos indicadores decían
     «~2786 días» y «92.9 meses» mientras el panel de liquidez de la misma
     pantalla declaraba «Sin base». Si no hay de dónde promediar, el
     indicador dice eso y no una cifra. */
  const baseDeMeses = closedExpenseMonths(doc, currency).length;
  if (avgMonthly > 0 && baseDeMeses > 0) {
    const dailyBurn = avgMonthly / 30;
    const runwayDays = balance > 0 ? Math.floor(balance / dailyBurn) : 0;
    items.push({
      id: "runway",
      label: shared ? "Cobertura del saldo de la casa" : "Cobertura de tu saldo",
      value: `~${runwayDays} ${runwayDays === 1 ? "día" : "días"}`,
      detail: `Basado en un gasto promedio de ${formatMoney(avgMonthly, currency)} al mes.`,
      formula: "Saldo líquido ÷ (gasto promedio mensual ÷ 30)."
    });

    // Emergency-fund months of coverage
    const months = balance > 0 ? (balance / avgMonthly).toFixed(1) : "0";
    items.push({
      id: "emergency-months",
      label: "Meses de cobertura",
      value: months,
      detail: "La cobertura del saldo expresada en meses.",
      formula: "Saldo líquido ÷ gasto promedio mensual."
    });
  } else if (balance > 0) {
    items.push({
      id: "runway",
      label: shared ? "Cobertura del saldo de la casa" : "Cobertura de tu saldo",
      value: "—",
      detail: "Hace falta un mes cerrado con gasto para promediar; el mes en curso no se promedia a sí mismo.",
      formula: "Saldo líquido ÷ (gasto promedio mensual ÷ 30), con al menos un mes cerrado."
    });
  }

  // Accrual vs cash gap (unpaid credit this month)
  const gap = accrual - cash;
  if (gap > 0) {
    items.push({
      id: "accrual-gap",
      label: "Gasto a crédito sin pagar",
      value: formatMoney(gap, currency),
      detail: "Gastos a crédito que aún no salieron de tus cuentas.",
      formula: "Gasto devengado del mes − gasto pagado desde cuentas del mes."
    });
  }

  // Debt-service ratio (this month's card statements vs. income)
  const dueThisMonth = doc.creditCards.filter((c) => c.deletedAt == null).reduce((s, c) => s + currentStatementBalance(doc, c.id, `${monthKey}-28`), 0);
  if (income > 0 && dueThisMonth > 0) {
    items.push({
      id: "dti",
      label: "Pago de tarjetas / ingreso",
      value: `${pct(dueThisMonth, income)}%`,
      percent: pct(dueThisMonth, income),
      detail: `${formatMoney(dueThisMonth, currency)} en pagos de tarjetas frente al ingreso.`,
      formula: "Estados de cuenta a pagar este mes ÷ ingreso del mes × 100."
    });
  }

  return items;
}
