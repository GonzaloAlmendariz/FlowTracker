/* Inicio › Resumen · «Hasta tu próximo sueldo» (Gonzalo, 2026-09-24): «una
 * proyección tomando en cuenta el salario y los gastos próximos de ciclo,
 * incluyendo el abono a la cuenta compartida que tiene fecha definida».
 *
 * Dos preguntas, en el orden en que se hacen:
 *   1. ¿Llego al sueldo? Lo que puedes gastar sin que el saldo pase por debajo
 *      de cero antes de que llegue, y cuánto es por día.
 *   2. ¿Qué me queda del sueldo? El sueldo contra lo que ya tiene fecha en el
 *      ciclo que abre: fijos, tarjetas, cuotas y el abono a la casa.
 * Sólo cuenta plata con fecha y monto (`paydayOutlook` → `knownCashForecast`);
 * el gasto del día a día se compara aparte, como ritmo medido en tu libro. */

import { formatMoney } from "../data/money";
import { dayMonthLabel } from "../data/format";
import type { PaydayOutlook, OutlookStage } from "../data/outlook";
import { knownCashEventKindLabel, type KnownCashEvent } from "../data/selectors";
import type { RouteId } from "../navigation";
import { IconOpen } from "../visual-kit/icons";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { TrendArea } from "./HomeSummary";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function EventList({ events, currency }: { events: KnownCashEvent[]; currency: string }) {
  if (!events.length) return null;
  return (
    <ul className="task-row-list outlook-events">
      {events.map((event) => (
        <li key={event.id} className="task-row-item">
          <div className="task-row reading-event">
            <span className="payment-date"><strong>{dayMonthLabel(event.date)}</strong></span>
            <span className="task-row-name">{event.label}<small>{event.overdue && event.dueOn
              ? `Atrasado · era el ${dayMonthLabel(event.dueOn)}`
              : knownCashEventKindLabel(event.kind)}</small></span>
            <strong className={`task-row-amount ${event.kind === "income" ? "tone-good" : ""}`}>{event.kind === "income" ? "+" : "−"}{formatMoney(event.amountMinor, currency)}</strong>
          </div>
        </li>
      ))}
    </ul>
  );
}

function paceSentence(outlook: PaydayOutlook, stage: OutlookStage): string | null {
  const pace = outlook.habitualPerDayMinor;
  if (pace == null) return outlook.habitualBasisDays > 0 ? "Aún no hay tres semanas de historia para comparar con tu ritmo de gasto." : null;
  const m = (minor: number) => formatMoney(minor, outlook.currency);
  const expected = pace * stage.days;
  if (expected <= stage.freeMinor) {
    return `A tu ritmo habitual (${m(pace)} al día con débito y efectivo) gastarías unos ${m(expected)}: te alcanza.`;
  }
  return `A tu ritmo habitual (${m(pace)} al día con débito y efectivo) gastarías unos ${m(expected)}: te pasarías por ${m(expected - stage.freeMinor)}.`;
}

export function PaydayOutlookPanel({ outlook, onNavigate }: { outlook: PaydayOutlook; onNavigate: (route: RouteId, tab?: string) => void }) {
  const m = (minor: number) => formatMoney(minor, outlook.currency);
  const { salary, beforePayday: before, salaryCycle: cycle } = outlook;
  const title = salary
    ? salary.overdue ? `Tu sueldo del ${dayMonthLabel(salary.dueOn)}` : `Hasta tu sueldo del ${dayMonthLabel(salary.dueOn)}`
    : "Hasta el fin del ciclo";
  const trend = outlook.points.map((point, index) => ({ label: index === 0 ? "Hoy" : dayMonthLabel(point.date), minor: point.balanceMinor }));
  const lowest = Math.min(...outlook.points.map((point) => point.balanceMinor));

  return (
    <DomainPanel className="summary-outlook">
      <PanelHeading title={title}>
        <button type="button" className="panel-link" onClick={() => onNavigate("overview", "calendario")}>Calendario <IconOpen size={14} aria-hidden="true" /></button>
      </PanelHeading>
      <div className="panel-body">
        {before && (
          <section className="outlook-stage" aria-label="Antes del sueldo">
            <div className="summary-hero-figure">
              <span className="task-block-label">{before.shortfallMinor > 0 ? "Te falta" : "Puedes gastar"}</span>
              <strong className={`summary-hero-value ${before.shortfallMinor > 0 ? "tone-bad-text" : ""}`}>{m(before.shortfallMinor > 0 ? before.shortfallMinor : before.freeMinor)}</strong>
              <span className="ref-line">
                {before.shortfallMinor > 0
                  ? `Lo comprometido supera tu saldo el ${dayMonthLabel(before.lowestDate)}`
                  : `${m(before.freePerDayMinor)} por día · ${plural(before.days, "día", "días")}`}
              </span>
            </div>
            <p className="detail-conclusion">
              {`Tienes ${m(outlook.openingMinor)}. `}
              {before.outflowMinor > 0
                ? `Antes ${salary ? "del sueldo" : "del cierre"} salen ${m(before.outflowMinor)} con fecha; el ${dayMonthLabel(before.lowestDate)} quedaría lo más bajo: ${m(before.lowestMinor)}.`
                : `No hay pagos con fecha antes ${salary ? "del sueldo" : "del cierre"}.`}
            </p>
            {before.shortfallMinor === 0 && paceSentence(outlook, before) && <p className="outlook-note">{paceSentence(outlook, before)}</p>}
            {before.events.length > 0 && (
              <details className="outlook-details">
                <summary>{plural(before.events.length, "pago", "pagos")} antes {salary ? "del sueldo" : "del cierre"}</summary>
                <EventList events={before.events} currency={outlook.currency} />
              </details>
            )}
          </section>
        )}

        {salary && cycle && (
          <section className="outlook-stage" aria-label="El ciclo del sueldo">
            <h3 className="outlook-stage-title">
              {salary.overdue
                ? `Debía llegar el ${dayMonthLabel(salary.dueOn)} y aún no lo anotas`
                : `Del ${dayMonthLabel(cycle.startDate)} al ${dayMonthLabel(cycle.endDate)}`}
            </h3>
            <div className="outlook-stats">
              <div><span className="task-block-label">Entra</span><strong className="tone-good-text">{m(cycle.incomeMinor)}</strong></div>
              <div><span className="task-block-label">Comprometido</span><strong>{m(cycle.outflowMinor)}</strong></div>
              <div><span className="task-block-label">{cycle.shortfallMinor > 0 ? "Falta" : "Libre"}</span><strong className={cycle.shortfallMinor > 0 ? "tone-bad-text" : ""}>{m(cycle.shortfallMinor > 0 ? cycle.shortfallMinor : cycle.freeMinor)}</strong></div>
            </div>
            <p className="outlook-note">
              {cycle.shortfallMinor > 0
                ? `Lo comprometido del ciclo supera lo que entra: el ${dayMonthLabel(cycle.lowestDate)} faltarían ${m(cycle.shortfallMinor)}.`
                : `${m(cycle.freePerDayMinor)} por día para el día a día durante ${plural(cycle.days, "día", "días")}, más lo que no gastes antes del sueldo.`}
            </p>
            {cycle.events.length > 0 && (
              <details className="outlook-details">
                <summary>Qué entra y qué sale en ese ciclo</summary>
                <EventList events={cycle.events} currency={outlook.currency} />
              </details>
            )}
          </section>
        )}

        {!before && !cycle && <p className="detail-conclusion">No hay pagos ni cobros con fecha por delante.</p>}

        {trend.length > 1 && (
          <TrendArea points={trend} tone={lowest < 0 ? "bad" : "neutral"}
            label={`Saldo proyectado de hoy al ${dayMonthLabel(outlook.points.at(-1)!.date)}, sólo con lo que tiene fecha. Lo más bajo: ${m(lowest)}.`} />
        )}
        <p className="household-empty">Sólo cuenta lo que tiene fecha y monto: gastos e ingresos fijos, pagos de tarjeta, cuotas y tu abono a la casa. Los consumos con tarjeta después de hoy entran cuando cierre el estado.</p>
      </div>
    </DomainPanel>
  );
}
