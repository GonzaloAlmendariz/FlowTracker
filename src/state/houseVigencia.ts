/* Desde qué ciclo vale lo que la casa acuerda: el monto de una partida y el
 * porcentaje de cada persona. Son preguntas sobre un documento, sin estado, y el
 * resultado siempre deja iguales los ciclos anteriores (CAS-01 y CAS-05). */
import { idDerivado } from "../data/derivedId";
import { addDays, financialMonthKeyOf, financialMonthRange } from "../data/dates";
import type { Minor } from "../data/money";
import type { HouseholdAgreement, HouseholdPlanLine, ProfileDocument } from "../data/model";
import { householdAgreementsOf, householdWeights, inheritedPlanAmount, isLive, shareChangeCycle } from "../data/selectors";

type PlanLineInput = Partial<HouseholdPlanLine> & { cycle: string; label: string; plannedMinor: Minor; included: boolean };

/** El presupuesto con una línea guardada. Sin `vigencia`, un monto nuevo vale en
 *  adelante, y encender o apagar no decide ningún monto. */
export function planWithLine(doc: ProfileDocument, line: PlanLineInput, vigencia: "desde" | "solo" | undefined, t: number, uid: () => string): HouseholdPlanLine[] {
  const plan = doc.householdPlan ?? [];
  const existing = line.id
    ? plan.find((item) => item.id === line.id)
    : line.ruleId ? plan.find((item) => isLive(item) && item.cycle === line.cycle && item.ruleId === line.ruleId) : undefined;
  const rule = line.ruleId ? doc.recurringRules.find((item) => item.id === line.ruleId) : undefined;

  let scope: Pick<HouseholdPlanLine, "onlyThisCycle" | "onwardMinor"> = {};
  if (rule) {
    const changed = line.plannedMinor !== (existing?.plannedMinor ?? inheritedPlanAmount(doc, rule, line.cycle));
    const kept = existing?.onlyThisCycle ? existing.onwardMinor : existing?.plannedMinor;
    const choice = vigencia ?? (changed ? "desde" : undefined);
    if (choice === "desde") scope = { onlyThisCycle: false, onwardMinor: undefined };
    /* Con el mismo monto se corrige la vigencia: lo de este ciclo deja de valer
       después. Con otro, lo que ya valía desde aquí se conserva aparte. */
    else if (choice === "solo") scope = { onlyThisCycle: true, onwardMinor: changed || existing?.onlyThisCycle ? kept : undefined };
    else scope = existing ? { onlyThisCycle: existing.onlyThisCycle ?? false, onwardMinor: existing.onwardMinor } : { onlyThisCycle: true };
  }

  let next: HouseholdPlanLine[];
  if (existing) next = plan.map((item) => (item.id === existing.id ? { ...item, ...line, ...scope, id: existing.id, updatedAt: t } : item));
  else {
    // La partida de un fijo en un ciclo es UNA: el mismo id en los dos teléfonos.
    const fijo = line.ruleId ? `plan-${line.cycle}-${line.ruleId}` : undefined;
    next = [...plan, {
      id: line.id ?? (fijo && !plan.some((item) => item.id === fijo) ? fijo : uid()),
      cycle: line.cycle,
      ruleId: line.ruleId,
      label: line.label.trim(),
      categoryId: line.categoryId,
      plannedMinor: line.plannedMinor,
      included: line.included,
      channel: line.channel,
      ...scope,
      updatedAt: t
    }];
  }
  if (!rule) return next;
  /* Un ciclo posterior donde sólo se encendió o apagó no decidió su monto: sigue al nuevo. */
  const after = { ...doc, householdPlan: next };
  return next.map((item) => {
    if (!isLive(item) || item.ruleId !== rule.id || item.cycle <= line.cycle || !item.onlyThisCycle || item.onwardMinor != null) return item;
    if (item.plannedMinor !== inheritedPlanAmount(doc, rule, item.cycle)) return item;
    const plannedMinor = inheritedPlanAmount(after, rule, item.cycle);
    return plannedMinor === item.plannedMinor ? item : { ...item, plannedMinor, updatedAt: t };
  });
}

/** Los acuerdos con el porcentaje nuevo desde `from`: antes de ese ciclo cada
 *  persona conserva el que tenía. Sin `from`, desde el ciclo que conviene. */
export function withShareHistory(doc: ProfileDocument, before: HouseholdAgreement[], next: HouseholdAgreement[], members: string[], from: string | undefined, t: number): HouseholdAgreement[] {
  const percents = (rows: HouseholdAgreement[], cycle?: string) => {
    const weights = householdWeights(members, householdAgreementsOf({ ...doc, householdAgreements: rows }, cycle));
    const total = [...weights.values()].reduce((sum, weight) => sum + weight, 0) || 1;
    return new Map([...weights].map(([id, weight]) => [id, (weight / total) * 100]));
  };
  const same = (a: Map<string, number>, b: Map<string, number>) => members.every((id) => Math.abs((a.get(id) ?? 0) - (b.get(id) ?? 0)) < 0.001);
  const agreed = percents(next);
  if (!members.length || (!from && same(percents(before), agreed))) return next;

  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const start = from ?? shareChangeCycle({ ...doc, householdAgreements: before }, members).suggested;
  const last = financialMonthKeyOf(addDays(financialMonthRange(start, startDay).startDate, -1), startDay);
  const was = percents(before, last);
  const changes = !same(was, agreed);
  const missing = changes ? members.filter((id) => !next.some((row) => isLive(row) && row.profileId === id))
    .map((profileId): HouseholdAgreement => ({ id: idDerivado("agree", [doc.profileId, profileId], (id) => next.some((row) => row.id === id)), profileId, updatedAt: t })) : [];
  return [...next, ...missing].map((row) => {
    if (!isLive(row) || !members.includes(row.profileId)) return row;
    const kept = Object.entries(row.shareUntil ?? {}).filter(([cycle]) => cycle < last);
    const entries = changes ? [...kept, [last, was.get(row.profileId)!] as const] : kept;
    return { ...row, shareUntil: entries.length ? Object.fromEntries(entries) : undefined, updatedAt: t };
  });
}
