/* ¿Cuánto puedo ahorrar? (Gonzalo, 2026-12-12: «sugerencia de ahorro»).
 *
 * Sólo números, nunca dónde invertir (ADR-0004; Gonzalo eligió «Solo ahorro
 * con números»). Del ciclo que abre tu sueldo se toma lo LIBRE —sueldo menos
 * lo que ya tiene fecha: la casa, los fijos, las tarjetas— y se le resta tu
 * gasto habitual del día a día, medido en tu propio libro. Lo que queda es lo
 * que podrías apartar sin cambiar nada. Con eso, cada meta dice en cuántos
 * meses llega, y si tiene fecha, cuánto pediría al mes. */
import type { Minor } from "./money";
import type { ProfileDocument } from "./model";
import type { PaydayOutlook } from "./outlook";
import { goalProgress, isLive } from "./selectors";

export interface SavingsGoalPlan {
  goalId: string;
  name: string;
  emoji?: string;
  remainingMinor: Minor;
  /** Meses para llegar apartando todo lo que sobra. null si no sobra nada. */
  monthsAtRoom: number | null;
  /** Con fecha: lo que pide al mes para llegar a tiempo. */
  requiredMonthlyMinor?: Minor;
  targetDate?: string;
}

export interface SavingsRoom {
  currency: string;
  salaryMinor: Minor;
  /** Lo libre del ciclo del sueldo, después de lo que tiene fecha. */
  freeMinor: Minor;
  /** Tu gasto habitual del día a día en un ciclo, o null sin historia. */
  habitualCycleMinor: Minor | null;
  /** Lo que podrías apartar: libre − habitual (nunca negativo). */
  roomMinor: Minor;
  /** Qué parte del sueldo es eso (0–1). */
  roomShare: number;
  goals: SavingsGoalPlan[];
}

const monthsBetween = (from: string, to: string) => {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return (ty - fy) * 12 + tm - fm;
};

export const savingsRoom = (doc: ProfileDocument, outlook: PaydayOutlook): SavingsRoom | null => {
  const stage = outlook.salaryCycle;
  if (!outlook.salary || !stage) return null;
  const habitualCycleMinor = outlook.habitualPerDayMinor != null ? outlook.habitualPerDayMinor * stage.days : null;
  const roomMinor = Math.max(0, stage.freeMinor - (habitualCycleMinor ?? 0));
  const salaryMinor = outlook.salary.amountMinor;
  const goals = doc.savingsGoals
    .filter((goal) => isLive(goal) && goal.currency === outlook.currency && !goal.archived)
    .flatMap((goal): SavingsGoalPlan[] => {
      const progress = goalProgress(doc, goal.id);
      if (!progress || progress.targetMinor <= 0) return [];
      const remainingMinor = Math.max(0, progress.targetMinor - progress.reservedMinor);
      if (remainingMinor === 0) return [];
      const monthsLeft = goal.targetDate ? Math.max(1, monthsBetween(outlook.today, goal.targetDate)) : undefined;
      return [{
        goalId: goal.id,
        name: goal.name,
        emoji: goal.emoji,
        remainingMinor,
        monthsAtRoom: roomMinor > 0 ? Math.ceil(remainingMinor / roomMinor) : null,
        requiredMonthlyMinor: monthsLeft ? Math.ceil(remainingMinor / monthsLeft) : undefined,
        targetDate: goal.targetDate
      }];
    });
  return {
    currency: outlook.currency,
    salaryMinor,
    freeMinor: stage.freeMinor,
    habitualCycleMinor,
    roomMinor,
    roomShare: salaryMinor > 0 ? roomMinor / salaryMinor : 0,
    goals
  };
};
