/* Deudas › Cuotas: cuándo termina cada compra en cuotas.
 *
 * Arriba, el total de cada mes; debajo, una fila por compra con sus meses
 * llenos hasta la última cuota. Las columnas iguales que había aquí repetían el
 * mismo monto cinco veces sin decir de qué compra era ni cuándo se terminaba. */
import type { CSSProperties } from "react";
import { addMonths } from "../data/dates";
import { monthLabelShort } from "../data/format";
import { formatMoney } from "../data/money";
import type { InstallmentQuota } from "../data/selectors";
import { Glifo } from "./Glifo";
import { useWidth } from "./Readings";

export interface InstallmentCalendarPlan {
  id: string;
  label: string;
  emoji?: string;
  color: string;
  remainingMinor: number;
}

const whole = (minor: number) => Math.round(minor / 100).toLocaleString("es-PE");
const AMOUNT_WIDTH = 46;

/** Todos los meses seguidos, también los que no traen cuota. */
export const quotaMonths = (schedule: readonly InstallmentQuota[]): string[] => {
  const used = schedule.map((quota) => quota.month).sort();
  if (!used.length) return [];
  const months = [used[0]];
  while (months.at(-1)! < used.at(-1)!) months.push(addMonths(`${months.at(-1)!}-01`, 1).slice(0, 7));
  return months;
};

/** Qué columnas llevan su cifra cuando no caben todas: la primera, las que
 *  cambian de monto y la última, sin que dos se encimen. */
export const shownColumns = (totals: readonly number[], columnWidth: number): Set<number> => {
  const room = Math.ceil(AMOUNT_WIDTH / Math.max(1, columnWidth));
  if (room <= 1) return new Set(totals.keys());
  const changed = totals.map((_, index) => index).filter((index) => index > 0 && Math.abs(totals[index] - totals[index - 1]) >= 100);
  const shown: number[] = [];
  for (const index of [0, totals.length - 1, ...changed, ...totals.keys()]) if (shown.every((other) => Math.abs(other - index) >= room)) shown.push(index);
  return new Set(shown);
};

export function InstallmentCalendar({ schedule, plans, currency, onOpen }: { schedule: readonly InstallmentQuota[]; plans: readonly InstallmentCalendarPlan[]; currency: string; onOpen: (id: string) => void }) {
  const [ref, width] = useWidth<HTMLDivElement>(320);
  const months = quotaMonths(schedule);
  if (!months.length) return null;
  const totals = months.map((month) => schedule.filter((quota) => quota.month === month).reduce((sum, quota) => sum + quota.amountMinor, 0));
  const top = Math.max(1, ...totals);
  const column = width / months.length;
  const shown = shownColumns(totals, column);
  const name = (month: string) => monthLabelShort(month);
  const rows = plans.flatMap((plan) => {
    const own = schedule.filter((quota) => quota.movementId === plan.id && quota.amountMinor > 0);
    if (!own.length) return [];
    const paid = new Set(own.map((quota) => quota.month));
    const last = [...paid].sort().at(-1)!;
    /* Con cuotas más allá de los meses que se ven, la última no está aquí. */
    const ends = own.reduce((sum, quota) => sum + quota.amountMinor, 0) >= plan.remainingMinor;
    const same = own.every((quota) => Math.abs(quota.amountMinor - own[0].amountMinor) < 100);
    return [{ plan, paid, last, ends, detail: `${own.length} ${own.length === 1 ? "cuota" : "cuotas"}${same ? ` de ${formatMoney(own[0].amountMinor, currency)}` : ""}` }];
  });
  return (
    <div ref={ref} className="quota-calendar" style={{ "--meses": months.length } as CSSProperties}>
      <ol className="quota-totals" aria-label="Total por mes">
        {months.map((month, index) => (
          <li key={month} aria-label={`${name(month)}: ${formatMoney(totals[index], currency)}`}>
            <b data-hidden={shown.has(index) ? undefined : ""}>{whole(totals[index])}</b>
            <i style={{ "--parte": Math.max(0, totals[index] / top) } as CSSProperties} aria-hidden="true" />
            <small data-hidden={shown.has(index) ? undefined : ""}>{name(month)}</small>
          </li>
        ))}
      </ol>
      <ul className="quota-rows">
        {rows.map(({ plan, paid, last, ends, detail }) => (
          <li key={plan.id}>
            <button type="button" onClick={() => onOpen(plan.id)} aria-haspopup="dialog" aria-label={`${plan.label}: ${detail}${ends ? `, última en ${name(last)}` : ""}`}>
              <span className="quota-name"><strong>{plan.emoji && <span className="quota-glyph" style={{ "--tono": plan.color } as CSSProperties} aria-hidden="true"><Glifo emoji={plan.emoji} /></span>}{plan.label}</strong><small>{detail}</small></span>
              <span className="quota-cells" aria-hidden="true">
                {months.map((month) => <i key={month} className={paid.has(month) ? "is-due" : undefined} style={{ "--tono": plan.color } as CSSProperties}>{ends && month === last && column >= 52 ? "Última" : ""}</i>)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
