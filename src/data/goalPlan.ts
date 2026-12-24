/* Metas (Gonzalo, 2026-12-23: «más claro para qué sirve»). Una meta contesta
 * tres cosas: cuánto toca aportar en este ciclo, cuándo se completaría al ritmo
 * de ahora y qué parte de cada cuenta ya tiene destino. Aquí se calculan las
 * tres; la pantalla sólo las pinta. */
import { addDays, addMonths, compareISO, cyclesUntil, financialMonthKeyOf, financialMonthRange, todayISO } from "./dates";
import type { ProfileDocument } from "./model";
import type { Minor } from "./money";
import { accountBalance, averageMonthlyExpense, earmarkedForAccount, goalFundingForPeriod, goalProgress, isLive, loanDuesInRange, recentGoalFunding } from "./selectors";

export interface GoalPlan {
  goalId: string;
  remainingMinor: Minor;
  /** Aportes menos retiros de este ciclo. */
  contributedMinor: Minor;
  /** Lo que toca aportar en este ciclo para llegar a la fecha. Se fija con lo
   *  pendiente al ABRIR el ciclo: si bajara con cada aporte, nunca se cumpliría.
   *  Null sin fecha, con la fecha vencida o con la meta completa desde antes. */
  dueMinor: Minor | null;
  /** De eso, lo que todavía no se aporta. */
  pendingMinor: Minor;
  averageMinor: Minor;
  /** El mes («2027-06») en que se completaría al ritmo promedio. */
  estimatedMonth: string | null;
}

/** Más allá de esto, la estimación no dice nada útil. */
const MAX_MONTHS = 600;

export const goalPlan = (doc: ProfileDocument, goalId: string, today = todayISO()): GoalPlan | null => {
  const goal = doc.savingsGoals.find((candidate) => candidate.id === goalId && isLive(candidate));
  const progress = goal && goalProgress(doc, goalId);
  if (!goal || !progress) return null;
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const cycle = financialMonthRange(financialMonthKeyOf(today, startDay), startDay);
  const funding = goalFundingForPeriod(doc, goalId, { startDate: cycle.startDate, endDate: today });
  const contributedMinor = funding.contributedMinor - funding.releasedMinor;
  const remainingMinor = Math.max(0, progress.targetMinor - progress.reservedMinor);
  const atOpening = Math.max(0, progress.targetMinor - (progress.reservedMinor - contributedMinor));
  const live = goal.targetDate != null && compareISO(goal.targetDate, today) >= 0;
  const dueMinor = live && progress.targetMinor > 0 && atOpening > 0 ? Math.round(atOpening / cyclesUntil(goal.targetDate!, today, startDay)) : null;
  /* El promedio es de ciclos cerrados: el que recién empieza, todavía en cero,
     lo bajaba y la fecha saltaba meses sin que nadie hiciera nada. En el actual
     se espera el aporte habitual. Sin ciclos cerrados, vale lo aportado en éste. */
  const recent = recentGoalFunding(doc, goalId, addDays(cycle.startDate, -1));
  const averageMinor = recent.averageMinor !== 0 ? recent.averageMinor : contributedMinor;
  const afterCycle = remainingMinor - Math.max(0, averageMinor - contributedMinor);
  const months = averageMinor > 0 && remainingMinor > 0 ? Math.max(0, Math.ceil(afterCycle / averageMinor)) : null;
  return {
    goalId, remainingMinor, contributedMinor, dueMinor,
    pendingMinor: dueMinor == null ? 0 : Math.min(remainingMinor, Math.max(0, dueMinor - contributedMinor)),
    averageMinor,
    estimatedMonth: months != null && months <= MAX_MONTHS ? addMonths(`${financialMonthKeyOf(today, startDay)}-01`, months).slice(0, 7) : null
  };
};

export interface GoalEntry { id: string; date: string; amountMinor: Minor; accountId?: string }

/** Los aportes y retiros de una meta, del más nuevo al más viejo. */
export const goalEntries = (doc: ProfileDocument, goalId: string): GoalEntry[] => {
  const goal = doc.savingsGoals.find((candidate) => candidate.id === goalId);
  if (!goal) return [];
  const isPot = (leg: { kind: string; id: string; profileId?: string }) => leg.kind === "savings" && leg.id === goalId && (leg.profileId == null || leg.profileId === doc.profileId);
  const rows: GoalEntry[] = goal.funding === "earmark"
    ? doc.savingsAllocations.filter((row) => isLive(row) && row.goalId === goalId).map((row) => ({ id: row.id, date: row.date, amountMinor: row.amountMinor, accountId: row.accountId ?? goal.backingAccountId }))
    : doc.movements.flatMap((m): GoalEntry[] => {
      if (!isLive(m) || m.kind !== "transfer") return [];
      if (isPot(m.to)) return [{ id: m.id, date: m.date, amountMinor: m.amountToMinor ?? m.amountMinor, accountId: m.from.id }];
      if (isPot(m.from)) return [{ id: m.id, date: m.date, amountMinor: -m.amountMinor, accountId: m.to.id }];
      return [];
    });
  return rows.sort((a, b) => compareISO(b.date, a.date));
};

export interface AccountSplit {
  accountId: string;
  name: string;
  currency: string;
  balanceMinor: Minor;
  parts: { goalId: string; amountMinor: Minor }[];
  /** Lo que no tiene meta. Cero si se apartó más de lo que hay. */
  freeMinor: Minor;
}

/** Cada cuenta que guarda dinero de alguna meta, repartida entre ellas. */
export const goalAccountSplits = (doc: ProfileDocument, today = todayISO()): AccountSplit[] =>
  doc.accounts.filter(isLive).flatMap((account): AccountSplit[] => {
    const reservedMinor = earmarkedForAccount(doc, account.id);
    if (reservedMinor <= 0) return [];
    const parts = doc.savingsGoals.filter((goal) => isLive(goal) && goal.funding === "earmark").flatMap((goal) => {
      const amountMinor = doc.savingsAllocations
        .filter((row) => isLive(row) && row.goalId === goal.id && (row.accountId ?? goal.backingAccountId) === account.id)
        .reduce((sum, row) => sum + row.amountMinor, 0);
      return amountMinor > 0 ? [{ goalId: goal.id, amountMinor }] : [];
    });
    const balanceMinor = accountBalance(doc, account.id, today);
    return [{ accountId: account.id, name: account.name, currency: account.currency, balanceMinor, parts, freeMinor: Math.max(0, balanceMinor - reservedMinor) }];
  });

/** Lo que se paga en un mes si los ingresos se detienen: es la base de un ahorro
 *  de emergencia. El gasto promedio ya deja fuera la casa y los préstamos, así que
 *  las tres líneas no se repiten. */
export const monthlyPaymentsNow = (doc: ProfileDocument, houseMinor: Minor, currency = "PEN", today = todayISO()): Required<NonNullable<ProfileDocument["savingsGoals"][number]["monthlyPayments"]>> => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  // El ciclo que viene: en el actual, una parte ya puede estar pagada.
  const next = financialMonthRange(addMonths(`${financialMonthKeyOf(today, startDay)}-01`, 1).slice(0, 7), startDay);
  return {
    personalMinor: averageMonthlyExpense(doc, today)[currency] ?? 0,
    houseMinor,
    loanMinor: (doc.loans ?? []).filter((loan) => isLive(loan) && loan.currency === currency).reduce((sum, loan) => sum + loanDuesInRange(doc, loan.id, next, today), 0)
  };
};
