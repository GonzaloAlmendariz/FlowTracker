/* Lo que el calendario de Plan › Próximos anuncia y todavía no se registró.
 *
 * Leía sólo los gastos mensuales con día y no miraba la fecha de fin: un curso
 * terminado seguía apareciendo, y ni la limpieza de los sábados ni el seguro
 * anual ni el sueldo salían nunca. Ahora usa las mismas fechas que los avisos y
 * la proyección. */
import { compareISO, dayInMonthOf, isWithinRange, monthKeyOf } from "./dates";
import { juntaCuotaLabel, juntaDues, juntaPotsAhead } from "./juntas";
import type { Minor } from "./money";
import type { ProfileDocument } from "./model";
import { recurringOccurrenceDates } from "./recurrenceSchedule";
import { agreementReading, matchesInRange, dueAmountOf, isEstimatedInstallment, isLive, isUndatedRule, loanDueLabel, loanDuesInRange, loanSchedule, recurringRuleCurrency } from "./selectors";

export interface PlannedDate { date: string; label: string; kind: "fijo" | "cobro" | "junta"; amountMinor: Minor; currency: string; /** El monto está por definir. */ open?: true }

export const plannedInRange = (doc: ProfileDocument, range: { startDate: string; endDate: string }, today: string): PlannedDate[] => {
  const out: PlannedDate[] = [];
  for (const rule of doc.recurringRules.filter(isLive)) {
    if (isUndatedRule(rule)) continue;
    const dates = recurringOccurrenceDates(rule, range.endDate).filter((date) => isWithinRange(date, range));
    if (dates.length === 0) continue;
    const done = matchesInRange(doc, rule, dates);
    const amountOn = dueAmountOf(doc, rule);
    for (const date of dates) {
      if (!done.has(date)) out.push({ date, label: rule.label, kind: rule.type === "income" ? "cobro" : "fijo", amountMinor: amountOn(date), currency: recurringRuleCurrency(doc, rule) ?? "PEN" });
    }
  }
  for (const loan of (doc.loans ?? []).filter(isLive)) {
    if (loan.agreement) {
      for (const due of agreementReading(doc, loan.id, today)?.dues ?? []) {
        if (due.pendingMinor > 0 && isWithinRange(due.date, range) && compareISO(due.date, today) >= 0) out.push({ date: due.date, label: loanDueLabel(loan), kind: "fijo", amountMinor: due.pendingMinor, currency: loan.currency });
      }
      continue;
    }
    if (loan.schedule) {
      for (const due of loanSchedule(doc, loan, today)) {
        if ((due.pendingMinor > 0 || due.open) && isWithinRange(due.date, range) && compareISO(due.date, today) >= 0) out.push({ date: due.date, label: loanDueLabel(loan), kind: "fijo", amountMinor: due.pendingMinor, currency: loan.currency, ...(due.open ? { open: true as const } : {}) });
      }
      continue;
    }
    for (const month of new Set([monthKeyOf(range.startDate), monthKeyOf(range.endDate)])) {
      const date = dayInMonthOf(`${month}-01`, loan.dueDay);
      if (!isWithinRange(date, range) || compareISO(date, today) < 0) continue;
      const amountMinor = loanDuesInRange(doc, loan.id, { startDate: date, endDate: date }, today);
      if (amountMinor > 0) out.push({ date, label: `Cuota ${loan.name}${isEstimatedInstallment(loan, date) ? " (estimada)" : ""}`, kind: "fijo", amountMinor, currency: loan.currency });
    }
  }
  for (const { junta, cuota } of juntaDues(doc, today, range.endDate)) {
    if (isWithinRange(cuota.date, range) && compareISO(cuota.date, today) >= 0) out.push({ date: cuota.date, label: juntaCuotaLabel(junta, cuota), kind: "junta", amountMinor: cuota.pendingMinor, currency: junta.currency });
  }
  /* El pozo, en su fecha: un cobro previsto. Pasada la fecha ya no se sabe cuándo llega. */
  for (const { junta, expectedMinor } of juntaPotsAhead(doc, today)) {
    if (junta.turnOn && isWithinRange(junta.turnOn, range) && compareISO(junta.turnOn, today) >= 0) out.push({ date: junta.turnOn, label: `Pozo de ${junta.name}`, kind: "cobro", amountMinor: expectedMinor, currency: junta.currency });
  }
  return out.sort((a, b) => compareISO(a.date, b.date) || a.label.localeCompare(b.label, "es"));
};
