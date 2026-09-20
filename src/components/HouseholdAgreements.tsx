/* Lo que la casa ACUERDA, que no es lo que a la casa le pasó.
 *
 * Identidad 3.5.0. Las otras tres pestañas del hogar cuentan el pasado: cuánto
 * costó, cómo se repartió, qué entró. Lo que dos personas que comparten casa
 * discuten no es el pasado, es el acuerdo: quién pone cuánto y qué día, y qué
 * paga la casa y cuándo. Esa pregunta no tenía dónde vivir, así que el reparto
 * sólo existía si alguien editaba el dato a mano y el día de abono no se podía
 * ni decir.
 *
 * Aquí no se registra ningún movimiento. Se declara lo pactado, y los
 * compromisos de la casa son las mismas reglas recurrentes de siempre —una
 * regla no postea nada, dice lo que se repite—, así que se reutiliza su
 * superficie en vez de escribir un segundo editor de lo mismo.
 */

import { useId, useState } from "react";
import { store } from "../state/useStore";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { financialMonthLabel } from "../data/format";
import { financialMonthKeyOf } from "../data/dates";
import { todayISO } from "../data/dates";
import { Select } from "./Select";
import { RecurrencesView } from "./Recurrences";
import { HouseholdPlanSurface } from "./HouseholdPlan";
import { SectionHeading } from "./ProductPrimitives";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import type { ProfileDocument } from "../data/model";
import type { HouseholdCyclePlan } from "../data/selectors";

export interface HouseholdAgreementsProps {
  doc: ProfileDocument;
  members: { id: string; name: string }[];
  currency: string;
  /** El plan del ciclo vive aquí, junto al catálogo del que sale: se declara el
   *  alquiler y justo debajo se decide si entra este ciclo. Decisión de Gonzalo
   *  el 2026-09-20, sobre darle una quinta pestaña. */
  plan?: HouseholdCyclePlan;
  cycleLabel?: string;
}

export function HouseholdAgreements({ doc, members, currency, plan, cycleLabel }: HouseholdAgreementsProps) {
  return (
    <div className="household-agreements">
      {/* El día en que abre el ciclo es lo primero que hay que acordar: de él
          depende qué gastos entran, cuándo se espera cada abono y qué mes es
          «este mes». Vivía en Ajustes, entre las preferencias de visualización,
          como si fuera una cuestión de formato. Para una casa es un pacto. */}
      <section className="paper-section" aria-label="El ciclo de la casa">
        <SectionHeading eyebrow="EL CICLO" title="Cuándo empieza el mes de la casa" />
        <div className="household-cycle-row">
          <label className="field">
            <span>Abre el día</span>
            <Select
              value={String(doc.preferences.startDayOfMonth ?? 1)}
              onChange={(value) => store.setPreference("startDayOfMonth", Number(value))}
              ariaLabel="Día en que abre el ciclo de la casa"
              options={Array.from({ length: 31 }, (_, index) => ({ value: String(index + 1), label: `Día ${String(index + 1).padStart(2, "0")}` }))}
            />
          </label>
          {/* Con apertura el 1 el ciclo ES un mes y se nombra así; con
              cualquier otro día es un rango y hay que decirlo entero, o
              «octubre» significaría algo que empieza en setiembre. */}
          <p>{(doc.preferences.startDayOfMonth ?? 1) === 1
            ? `El ciclo en curso es ${financialMonthLabel(financialMonthKeyOf(todayISO(), 1), 1)}.`
            : `El ciclo en curso va del ${financialMonthLabel(financialMonthKeyOf(todayISO(), doc.preferences.startDayOfMonth ?? 1), doc.preferences.startDayOfMonth ?? 1)}.`}</p>
        </div>
      </section>

      {plan && <HouseholdPlanSurface plan={plan} currency={currency} rangeLabel={cycleLabel ?? ""} />}

      <section className="paper-section" aria-label="El aporte de cada integrante">
        <SectionHeading eyebrow="EL ACUERDO" title="Quién pone cuánto, y qué día" />
        <p className="household-agreements-note">
          Un tope es un techo, no una cuota: quien lo tiene pone lo menor entre su parte pareja y su tope, y el resto lo cubren los demás.
          El día es cuando se espera ese abono; sin él la casa no puede decirte que no llegó.
        </p>
        <ul className="household-agreement-list">
          {members.map((member) => (
            <MemberAgreement key={member.id} doc={doc} member={member} currency={currency} />
          ))}
        </ul>
      </section>

      <section className="paper-section" aria-label="Los pagos fijos de la casa">
        <SectionHeading eyebrow="LO QUE LA CASA PAGA" title="Compromisos y sus fechas" />
        <RecurrencesView doc={doc} type="expense" />
      </section>
    </div>
  );
}

function MemberAgreement({ doc, member, currency }: { doc: ProfileDocument; member: { id: string; name: string }; currency: string }) {
  const rule = doc.preferences.householdSplitRule ?? [];
  const mine = rule.find((entry) => entry.profileId === member.id);
  const [editing, setEditing] = useState(false);
  const [cap, setCap] = useState(mine?.capMinor != null ? String(mine.capMinor / 100) : "");
  const [day, setDay] = useState(mine?.contributionDay != null ? String(mine.contributionDay) : "");
  const [errors, setErrors] = useState<{ cap?: string; day?: string }>({});
  const formId = useId();

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const capMinor = cap.trim() ? parseMoneyToMinor(cap, currency) : undefined;
    const dayNumber = day.trim() ? Number(day) : undefined;
    const next = {
      cap: cap.trim() && (capMinor == null || capMinor < 0) ? "Escribe un monto válido, o déjalo vacío si no hay tope." : undefined,
      day: dayNumber != null && !(Number.isInteger(dayNumber) && dayNumber >= 1 && dayNumber <= 31) ? "Usa un día del 1 al 31." : undefined
    };
    if (Object.values(next).some(Boolean)) { setErrors(next); focusFirstInvalid(event.currentTarget); return; }
    const rest = rule.filter((entry) => entry.profileId !== member.id);
    // Sin tope y sin día no hay acuerdo que guardar: la entrada se retira en vez
    // de quedarse como un registro vacío que luego nadie entiende.
    const entry = capMinor == null && dayNumber == null ? [] : [{ profileId: member.id, capMinor: capMinor ?? undefined, contributionDay: dayNumber }];
    store.setPreference("householdSplitRule", [...rest, ...entry]);
    setErrors({}); setEditing(false);
  };

  const resumen = mine?.capMinor != null
    ? `Pone hasta ${formatMoney(mine.capMinor, currency)}${mine.contributionDay ? `, el día ${mine.contributionDay}` : ""}`
    : mine?.contributionDay
      ? `Abona el día ${mine.contributionDay}; su parte se calcula sola`
      : "Cubre lo que quede, sin tope ni día declarado";

  return (
    <li className="household-agreement">
      <div className="household-agreement-head">
        <strong>{member.name}</strong>
        <span>{resumen}</span>
        <button type="button" className="button-secondary" onClick={() => setEditing(!editing)} aria-expanded={editing}>
          {editing ? "Cancelar" : "Cambiar"}
        </button>
      </div>
      {editing && (
        <form className="household-agreement-form" onSubmit={save}>
          <label className={`field ${errors.cap ? "is-error" : ""}`}>
            <span>Pone hasta</span>
            <input
              autoFocus
              inputMode="decimal"
              value={cap}
              placeholder="sin tope"
              onChange={(event) => { setCap(event.target.value); setErrors((current) => ({ ...current, cap: undefined })); }}
              aria-invalid={Boolean(errors.cap)}
              aria-describedby={errors.cap ? `${formId}-cap-error` : undefined}
            />
            <FieldError id={`${formId}-cap-error`}>{errors.cap}</FieldError>
          </label>
          <label className={`field ${errors.day ? "is-error" : ""}`}>
            <span>Día del mes</span>
            <input
              inputMode="numeric"
              value={day}
              placeholder="sin día"
              onChange={(event) => { setDay(event.target.value); setErrors((current) => ({ ...current, day: undefined })); }}
              aria-invalid={Boolean(errors.day)}
              aria-describedby={errors.day ? `${formId}-day-error` : undefined}
            />
            <FieldError id={`${formId}-day-error`}>{errors.day}</FieldError>
          </label>
          <button className="button-primary" type="submit">Guardar</button>
        </form>
      )}
    </li>
  );
}
