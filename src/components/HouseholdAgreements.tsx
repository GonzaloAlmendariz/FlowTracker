import { DetailSheet } from "./TaskPrimitives";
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
import { householdAgreementsOf } from "../data/selectors";
import { financialMonthKeyOf } from "../data/dates";
import { todayISO } from "../data/dates";
import { Select } from "./Select";
import { RecurrencesView } from "./Recurrences";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import type { ProfileDocument } from "../data/model";
import type { HouseholdCyclePlan } from "../data/selectors";

export interface HouseholdAgreementsProps {
  doc: ProfileDocument;
  members: { id: string; name: string }[];
  currency: string;
}

/* El plan del ciclo VIVÍA aquí, junto al catálogo del que sale, por decisión
 * suya del 2026-09-20 en contra de darle pestaña propia. La revirtió el
 * 2026-09-22: «necesitamos un presupuesto del ciclo que hogar como perfil
 * compartido no tiene». Existía, tercera sección hacia abajo dentro de
 * Acuerdos, y desde fuera la casa no parecía tener presupuesto. Ahora es
 * Hogar › Plan. */
export function HouseholdAgreements({ doc, members, currency }: HouseholdAgreementsProps) {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  return (
    <>
      {/* El día en que abre el ciclo es lo primero que hay que acordar: de él
          depende qué gastos entran, cuándo se espera cada abono y qué es
          «este ciclo». Para una casa es un pacto, no una cuestión de formato. */}
      <DomainPanel className="household-cycle">
        <PanelHeading title="Ciclo mensual de la casa" />
        <div className="panel-body household-cycle-row">
          <label className="field">
            <span>Abre el día</span>
            <Select
              value={String(startDay)}
              onChange={(value) => store.setPreference("startDayOfMonth", Number(value))}
              ariaLabel="Día en que abre el ciclo mensual de la casa"
              options={Array.from({ length: 31 }, (_, index) => ({ value: String(index + 1), label: `Día ${String(index + 1).padStart(2, "0")}` }))}
            />
          </label>
          <p className="household-rule">{`El ciclo en curso va del ${financialMonthLabel(financialMonthKeyOf(todayISO(), startDay), startDay)}.`}</p>
        </div>
      </DomainPanel>

      <DomainPanel className="household-agreements">
        <PanelHeading title="Aporte de cada integrante" />
        <div className="panel-body">
          <p className="household-rule">Con tope, cada uno aporta lo menor entre su parte y ese tope; el resto lo cubren los demás. El día es cuando se espera el abono.</p>
          <ul className="task-row-list household-agreement-list">
            {members.map((member) => (
              <MemberAgreement key={member.id} doc={doc} member={member} currency={currency} />
            ))}
          </ul>
        </div>
      </DomainPanel>

      <RecurrencesView doc={doc} type="expense" />
    </>
  );
}

function MemberAgreement({ doc, member, currency }: { doc: ProfileDocument; member: { id: string; name: string }; currency: string }) {
  const rule = householdAgreementsOf(doc);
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
    store.setHouseholdAgreement(member.id, { capMinor: capMinor ?? undefined, contributionDay: dayNumber });
    setErrors({}); setEditing(false);
  };

  const resumen = mine?.capMinor != null
    ? `Pone hasta ${formatMoney(mine.capMinor, currency)}${mine.contributionDay ? `, el día ${mine.contributionDay}` : ""}`
    : mine?.contributionDay
      ? `Abona el día ${mine.contributionDay}; su parte se calcula sola`
      : "Cubre lo que quede, sin tope ni día declarado";

  return (
    <li className="task-row-item household-agreement">
      <button type="button" className="task-row category-row" onClick={() => setEditing(true)} aria-haspopup="dialog">
        <span className="task-row-glyph" aria-hidden="true"><span className="member-initials">{member.name.slice(0, 1).toUpperCase()}</span></span>
        <span className="task-row-name">{member.name}<small>{resumen}</small></span>
        <span className="task-row-amount task-row-chevron" aria-hidden="true">Cambiar</span>
      </button>
      <DetailSheet open={editing} title={`Acuerdo de ${member.name}`} onClose={() => setEditing(false)}>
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
      </DetailSheet>
    </li>
  );
}
