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

import { Suspense, lazy, useId, useMemo, useState } from "react";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { dayMonthLabel } from "../data/format";
import type { PaydayOutlook, OutlookStage, WhatIfPurchase, WhatIfResult } from "../data/outlook";
import { knownCashEventKindLabel, type KnownCashEvent } from "../data/selectors";
import type { RouteId } from "../navigation";
import { IconOpen } from "../visual-kit/icons";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { Select } from "./Select";
import { ChartLoading } from "./FeedbackPrimitives";
import { DateField } from "./DateField";
import { FieldError } from "./FormFeedback";

/* El mismo gráfico que Inicio › Calendario («Saldo proyectado a 30 días»):
   con escala y la línea del cero. El trazo sin ejes de antes ponía el punto
   más bajo en el piso del recuadro, y S/ 17,961 se leía como si fuera cero. */
const KnownCashForecastChart = lazy(() => import("../visual-kit/charts").then((m) => ({ default: m.KnownCashForecastChart })));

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

export interface WhatIfSource { value: string; label: string; card: boolean }

/* «¿Y si compro…?»: la misma proyección con una compra que todavía no existe.
 * Responde en vivo, sin botón, porque no escribe nada: es una pregunta. */
function WhatIf({ outlook, sources, simulate }: {
  outlook: PaydayOutlook;
  sources: WhatIfSource[];
  simulate: (purchase: WhatIfPurchase) => WhatIfResult | null;
}) {
  const id = useId();
  const [amount, setAmount] = useState("");
  const [source, setSource] = useState(sources[0]?.value ?? "");
  const [installments, setInstallments] = useState("1");
  const [date, setDate] = useState(outlook.today);
  const isCard = sources.find((candidate) => candidate.value === source)?.card ?? false;
  const amountMinor = parseMoneyToMinor(amount, outlook.currency);
  const count = Math.min(48, Math.max(1, Math.trunc(Number(installments) || 1)));
  const result = useMemo(
    () => (amountMinor && amountMinor > 0 && source ? simulate({ amountMinor, date, source, installments: isCard ? count : undefined }) : null),
    [amountMinor, date, source, isCard, count, simulate]
  );
  const m = (minor: number) => formatMoney(minor, outlook.currency);
  const before = outlook.beforePayday;
  const cycle = outlook.salaryCycle;
  const after = result?.outlook;
  const invalid = amount.trim() !== "" && !(amountMinor && amountMinor > 0);

  return (
    <details className="outlook-details outlook-whatif">
      <summary>¿Y si compro algo?</summary>
      <div className="outlook-whatif-form">
        <label className={`field ${invalid ? "is-error" : ""}`.trim()}>
          <span>Monto</span>
          <span className="input-affix"><b>S/</b>
            <input inputMode="decimal" value={amount} placeholder="0.00" aria-invalid={invalid} aria-describedby={invalid ? `${id}-error` : undefined}
              onChange={(event) => setAmount(event.target.value)} />
          </span>
          <FieldError id={`${id}-error`}>{invalid ? "Escribe un monto mayor que cero." : undefined}</FieldError>
        </label>
        <label className="field">
          <span>Con</span>
          <Select value={source} onChange={setSource} ariaLabel="Con qué pagarías" options={sources.map(({ value, label }) => ({ value, label }))} />
        </label>
        {isCard && (
          <label className="field">
            <span>Cuotas</span>
            <input inputMode="numeric" value={installments} onChange={(event) => setInstallments(event.target.value.replace(/[^0-9]/g, ""))} />
          </label>
        )}
        <div className="field">
          <span id={`${id}-date`}>Fecha</span>
          <DateField value={date} onChange={setDate} ariaLabel="Fecha de la compra" />
        </div>
      </div>
      {result && after && (
        <ul className="outlook-whatif-result" aria-live="polite">
          {before && after.beforePayday && (
            <li>
              <span>Puedes gastar antes del sueldo</span>
              <strong><span className="outlook-was">{m(before.freeMinor)} →</span> <span className={after.beforePayday.shortfallMinor > 0 ? "tone-bad-text" : ""}>{after.beforePayday.shortfallMinor > 0 ? `faltan ${m(after.beforePayday.shortfallMinor)}` : m(after.beforePayday.freeMinor)}</span></strong>
            </li>
          )}
          {cycle && after.salaryCycle && (
            <li>
              <span>{outlook.salary ? "Libre del ciclo del sueldo" : "Libre del ciclo"}</span>
              <strong><span className="outlook-was">{m(cycle.freeMinor)} →</span> <span className={after.salaryCycle.shortfallMinor > 0 ? "tone-bad-text" : ""}>{after.salaryCycle.shortfallMinor > 0 ? `faltan ${m(after.salaryCycle.shortfallMinor)}` : m(after.salaryCycle.freeMinor)}</span></strong>
            </li>
          )}
          {result.laterMinor > 0 && (
            <li>
              <span>Más adelante</span>
              <strong>{m(result.laterMinor)}</strong>
              <small>{isCard && count > 1 ? "Las cuotas que se cobran después de esta proyección." : "Se cobra después de esta proyección."}</small>
            </li>
          )}
        </ul>
      )}
    </details>
  );
}

export function PaydayOutlookPanel({ outlook, onNavigate, whatIf }: {
  outlook: PaydayOutlook;
  onNavigate: (route: RouteId, tab?: string) => void;
  whatIf?: { sources: WhatIfSource[]; simulate: (purchase: WhatIfPurchase) => WhatIfResult | null };
}) {
  const m = (minor: number) => formatMoney(minor, outlook.currency);
  const { salary, beforePayday: before, salaryCycle: cycle } = outlook;
  const title = salary
    ? salary.overdue ? `Tu sueldo del ${dayMonthLabel(salary.dueOn)}` : `Hasta tu sueldo del ${dayMonthLabel(salary.dueOn)}`
    : "Hasta el fin del ciclo";
  // La misma unidad que usan las lecturas (`useReadingContext`).
  const unit = outlook.currency === "USD" ? "$" : outlook.currency === "PEN" ? "S/" : outlook.currency;

  return (
    <DomainPanel className="summary-outlook">
      {/* El enlace al Calendario vivía arriba a la derecha: en el teléfono,
          justo donde flota el «+», que lo tapaba. Baja al pie, a la izquierda. */}
      <PanelHeading title={title} />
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
            {/* Texto de apoyo, no titular: en negrita grande competía con la cifra. */}
            <p className="outlook-lede">
              {`En tus cuentas hay ${m(outlook.openingMinor)}. `}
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

        {outlook.points.length > 1 && (
          <section className="outlook-stage" aria-label="Saldo proyectado">
            <h3 className="outlook-stage-title">{`Tu saldo, de hoy al ${dayMonthLabel(outlook.points.at(-1)!.date)}`}</h3>
            <Suspense fallback={<ChartLoading label="Cargando el saldo proyectado" />}>
              <KnownCashForecastChart unit={unit} values={outlook.points.map((point) => point.balanceMinor / 100)} labels={outlook.points.map((point, index) => (index === 0 ? "Hoy" : dayMonthLabel(point.date)))} />
            </Suspense>
          </section>
        )}
        {whatIf && whatIf.sources.length > 0 && <WhatIf outlook={outlook} sources={whatIf.sources} simulate={whatIf.simulate} />}
        <p className="household-empty">Sólo cuenta lo que tiene fecha y monto: gastos e ingresos fijos, pagos de tarjeta, cuotas y tu abono a la casa. Los consumos con tarjeta después de hoy entran cuando cierre el estado.</p>
        <button type="button" className="panel-link outlook-calendar-link" onClick={() => onNavigate("overview", "calendario")}>Ver fecha por fecha en el Calendario <IconOpen size={14} aria-hidden="true" /></button>
      </div>
    </DomainPanel>
  );
}
