import { DetailSheet } from "./TaskPrimitives";
/* El plan del ciclo: qué esperamos que cueste la casa, cosa por cosa.
 *
 * El catálogo de fijos ya existe —las reglas recurrentes de la casa— y aquí no
 * se duplica: lo que se decide es QUÉ TOCA este ciclo. «La comida de Antonia
 * dura mes y medio o dos meses», así que una cadencia mensual mentiría la mitad
 * de las veces y la selección tiene que ser un acto, no un cálculo.
 *
 * Nada se escribe al abrir. Lo que se ve es un borrador heredado del ciclo
 * anterior; sólo al tocar una línea se guarda esa línea. Es la misma regla que
 * ya gobierna los vencimientos: la app propone, la persona confirma.
 */

import { useState } from "react";
import { store } from "../state/useStore";
import { formatMoney, parseMoneyToMinor, NO_FIGURE } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { SectionHeading, Toggle } from "./ProductPrimitives";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import type { HouseholdCyclePlan, HouseholdFunding, HouseholdPlanReading } from "../data/selectors";

export interface HouseholdPlanProps {
  plan: HouseholdCyclePlan;
  currency: string;
  rangeLabel: string;
  /** El plan cierra su propio círculo: de decidir qué entra sale cuánto hay
   *  que poner en la común, y eso vivía en otra pestaña. «Poder definir el
   *  abono a la cuenta mancomunada de este mes» (2026-09-22). */
  funding?: HouseholdFunding;
  memberName?: (profileId: string) => string;
}

export function HouseholdPlanSurface({ plan, currency, rangeLabel, funding, memberName }: HouseholdPlanProps) {
  const incluidas = plan.lines.filter((line) => line.included).length;
  return (
    <section className="paper-section household-plan" aria-label="El plan de este ciclo">
      <SectionHeading eyebrow="EL PLAN" title="Qué esperamos que cueste este ciclo" />
      <p className="household-plan-note">
        Ciclo {rangeLabel}. Marca lo que entra y ajusta el monto si ya sabes que va a ser otro.
        Lo que decidas se hereda al ciclo siguiente, así que esto se toca una vez y se corrige cuando cambia.
      </p>

      <dl className="household-plan-totals">
        <div><dt>Planeado</dt><dd>{plan.plannedMinor > 0 ? formatMoney(plan.plannedMinor, currency) : NO_FIGURE}</dd></div>
        <div><dt>Va gastado</dt><dd>{plan.actualMinor > 0 ? formatMoney(plan.actualMinor, currency) : NO_FIGURE}</dd></div>
        <div>
          <dt>{plan.varianceMinor > 0 ? "Por encima" : "Por debajo"}</dt>
          <dd>{plan.plannedMinor > 0 || plan.actualMinor > 0 ? formatMoney(Math.abs(plan.varianceMinor), currency) : NO_FIGURE}</dd>
        </div>
        <div><dt>Partidas</dt><dd>{incluidas} de {plan.lines.length}</dd></div>
      </dl>

      {plan.lines.length === 0 ? (
        <div className="panel-empty">
          <strong>La casa todavía no declaró ningún gasto fijo</strong>
          <span>Declara el alquiler, la luz o el agua en «Lo que la casa paga» y aparecerán aquí para decidir si entran este ciclo.</span>
        </div>
      ) : (
        <ul className="household-plan-list">
          {plan.lines.map((line) => <PlanLine key={line.lineId ?? line.ruleId ?? line.label} line={line} cycle={plan.cycle} currency={currency} />)}
        </ul>
      )}

      {/* Lo que pasó sin estar previsto, con nombre y fecha. El total suelto
          —«S/ 484.00 no corresponde a ninguna partida»— no dejaba hacer nada:
          no se sabía qué pasó ni si volvería a pasar. Y se dice de dónde
          sale, que es la regla de la casa: de lo que ya está puesto, sin que
          nadie le deba nada a nadie. */}
      {plan.unplanned.length > 0 && (
        <div className="household-plan-unplanned">
          <SectionHeading eyebrow="FUERA DEL PLAN" title="Lo que pasó sin estar previsto" />
          <p className="household-plan-note">
            {formatMoney(plan.unplannedMinor, currency)} en este ciclo. Sale de lo que ya está en la cuenta común;
            si alguno se repite, conviene declararlo en «Lo que la casa paga» para que entre al plan del ciclo siguiente.
          </p>
          <ul className="household-plan-unplanned-list">
            {plan.unplanned.map((row) => (
              <li key={row.movementId}>
                <strong>{row.label}</strong>
                <span className="household-plan-amount">{formatMoney(row.amountMinor, currency)}</span>
                <small>
                  {dayMonthLabel(row.date)}
                  {row.spread && ` · cuota ${row.spread.index} de ${row.spread.count}`}
                </small>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* El plan termina donde empieza el acto: decidir qué entra sirve para
          poner la plata en la común. Vivía en otra pestaña, así que la
          decisión y su consecuencia no se veían juntas. */}
      {funding && (
        <div className="household-plan-deposit">
          <SectionHeading eyebrow="EL ABONO" title="Cuánto poner en la cuenta común" />
          <p className="household-plan-note">
            Sale del plan de arriba: lo que se marque cambia esta cifra. Se pone al abrir el ciclo y de ahí salen los gastos del mes.
          </p>
          <dl className="household-plan-totals">
            <div><dt>Para este ciclo</dt><dd>{funding.targetMinor > 0 ? formatMoney(funding.targetMinor, currency) : NO_FIGURE}</dd></div>
            <div><dt>Ya está puesto</dt><dd>{formatMoney(funding.depositedMinor, currency)}</dd></div>
            <div><dt>Falta poner</dt><dd>{funding.missingMinor > 0 ? formatMoney(funding.missingMinor, currency) : "nada"}</dd></div>
          </dl>
          <ul className="household-plan-deposit-list">
            {funding.members.map((row) => (
              <li key={row.profileId}>
                <strong>{memberName?.(row.profileId) ?? row.profileId}</strong>
                <span className="household-plan-amount">{formatMoney(row.dueMinor, currency)}</span>
                <small>{row.missingMinor > 0 ? `faltan ${formatMoney(row.missingMinor, currency)}` : "al día"}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function PlanLine({ line, cycle, currency }: { line: HouseholdPlanReading; cycle: string; currency: string }) {
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState(String(line.plannedMinor / 100));
  const [error, setError] = useState<string>();

  const guardar = (over: Partial<{ plannedMinor: number; included: boolean }>) => store.setPlanLine({
    id: line.lineId, cycle, ruleId: line.ruleId, label: line.label, categoryId: line.categoryId,
    plannedMinor: over.plannedMinor ?? line.plannedMinor,
    included: over.included ?? line.included
  });

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, currency);
    if (minor == null || minor < 0) { setError("Escribe un monto válido."); focusFirstInvalid(event.currentTarget); return; }
    if (!guardar({ plannedMinor: minor })) { setError(store.getSnapshot().notice?.message ?? "No se pudo guardar."); return; }
    setError(undefined); setEditing(false);
  };

  return (
    <li className="household-plan-line" data-included={line.included ? "true" : "false"} data-draft={line.draft ? "true" : undefined}>
      <div className="household-plan-line-head">
        {/* El interruptor de la casa, no uno a medida. Era un recuadro con «✓»
            o «—» dentro: se leía como una casilla de verificación y no como un
            interruptor, y él pidió expresamente «switch elegante» para lo que
            entra y no entra cada ciclo. El de la app ya resuelve la pista, el
            pulgar y el área tocable de 44 por fuera de la píldora. */}
        <Toggle
          checked={line.included}
          onChange={(value) => guardar({ included: value })}
          label={`${line.label}: ${line.included ? "entra este ciclo" : "no entra este ciclo"}`}
        />
        <strong>{line.label}</strong>
        <span className="household-plan-amount">{formatMoney(line.plannedMinor, currency)}</span>
        <button type="button" className="button-secondary" onClick={() => setEditing(true)} aria-haspopup="dialog">
          {"Ajustar"}
        </button>
      </div>
      {/* La fecha de pago, y su ausencia con el mismo peso: «con sus fechas de
          pago y las que no la tengan por igual». Una partida sin fecha no es
          un renglón incompleto — el agua llega cuando llega—, pero la casa no
          puede avisar de algo que no tiene día, y eso hay que decirlo. */}
      <p className="household-plan-line-detail">
        {line.dueOn ? `Se paga el ${dayMonthLabel(line.dueOn)}` : "Sin fecha declarada"}
        {" · "}
        {line.actualMinor > 0
          ? `va gastado ${formatMoney(line.actualMinor, currency)}`
          : line.included ? "todavía sin registrar" : "no entra este ciclo"}
        {line.draft && " · propuesto, aún sin confirmar"}
      </p>
      <DetailSheet open={editing} title="Ajustar la partida" onClose={() => setEditing(false)}>
        <form className="household-plan-line-form" onSubmit={submit}>
          <label className={`field ${error ? "is-error" : ""}`}>
            <span>Monto de {line.label}</span>
            <input autoFocus inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} />
            <FieldError id={`plan-${line.lineId ?? line.ruleId}-error`}>{error}</FieldError>
          </label>
          <button className="button-primary" type="submit">Guardar</button>
        </form>
      </DetailSheet>
    </li>
  );
}
