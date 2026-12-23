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
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { dayMonthLabel, financialMonthLabel } from "../data/format";
import { accountBalance, householdAgreementsOf, householdCommonAccountId, householdFunding } from "../data/selectors";
import { addDays, financialMonthKeyOf, financialMonthRange } from "../data/dates";
import { todayISO } from "../data/dates";
import { Select } from "./Select";
import { DateField } from "./DateField";
import { RecurrencesView } from "./Recurrences";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import type { ProfileDocument } from "../data/model";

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
          <p className="household-rule">Cada uno pone su porcentaje del plan del ciclo; sin porcentaje, partes iguales. Con tope, aporta lo menor entre su parte y ese tope, y el resto lo cubren los demás. El día es cuando se espera el abono.</p>
          <ul className="task-row-list household-agreement-list">
            {members.map((member) => (
              <MemberAgreement key={member.id} doc={doc} member={member} memberIds={members.map((entry) => entry.id)} others={members} currency={currency} />
            ))}
          </ul>
        </div>
      </DomainPanel>

      <RecurrencesView doc={doc} type="expense" />
    </>
  );
}

/** Un porcentaje legible: entero si lo es, con un decimal si no. */
const pctLabel = (value: number) => `${(Math.round(value * 10) / 10).toLocaleString("es-PE", { maximumFractionDigits: 1 })} %`;

export function MemberAgreement({ doc, member, memberIds, others, currency, cycle: shownCycle, title }: { doc: ProfileDocument; member: { id: string; name: string }; memberIds: string[]; others?: { id: string; name: string }[]; currency: string; cycle?: string; /** Cómo se llama la fila; sin él, la persona. */ title?: string }) {
  const rule = householdAgreementsOf(doc);
  const mine = rule.find((entry) => entry.profileId === member.id);
  /* Lo que pone en el ciclo en curso, ya con su porcentaje y los topes: la
     misma cifra que usan el abono de la casa y el «disponible» de su perfil. */
  /* El ciclo que se está mirando en el presupuesto, o el de hoy: un monto se
     convierte en % contra el plan que tiene delante quien lo escribe. */
  const cycle = shownCycle ?? financialMonthKeyOf(todayISO(), doc.preferences.startDayOfMonth ?? 1);
  const funding = householdFunding(doc, cycle, memberIds, currency);
  const targetMinor = funding.targetMinor;
  const dueMinor = funding.members.find((row) => row.profileId === member.id)?.dueMinor ?? 0;
  const realPct = targetMinor > 0 ? (dueMinor / targetMinor) * 100 : undefined;

  const [editing, setEditing] = useState(false);
  const [mode, setMode] = useState<"pct" | "monto">("pct");
  const [part, setPart] = useState(mine?.sharePercent != null ? String(Math.round(mine.sharePercent * 10) / 10) : "");
  const [cap, setCap] = useState(mine?.capMinor != null ? String(mine.capMinor / 100) : "");
  /* El tope de siempre, o uno suelto para el ciclo que se mira («Rocco pone 700
     sólo este mes»): el siguiente vuelve solo al de siempre. */
  const capByCycle = (doc.householdAgreements ?? []).find((row) => row.profileId === member.id && row.deletedAt == null)?.capByCycle;
  const cycleCapMinor = capByCycle?.[cycle];
  const cycleRange = financialMonthRange(cycle, doc.preferences.startDayOfMonth ?? 1);
  const [capScope, setCapScope] = useState<"siempre" | "ciclo">(cycleCapMinor != null ? "ciclo" : "siempre");
  const [cycleCap, setCycleCap] = useState(cycleCapMinor != null ? String(cycleCapMinor / 100) : "");
  const [day, setDay] = useState(mine?.contributionDay != null ? String(mine.contributionDay) : "");
  const [errors, setErrors] = useState<{ part?: string; cap?: string; day?: string }>({});
  const formId = useId();

  /* Se escribe como se piensa —«pongo 1,600» o «pongo 60 %»— y se guarda
     siempre el porcentaje: el monto cambia con el plan de cada ciclo, la
     proporción es lo que acordaron. */
  const partPercent = (): number | undefined | null => {
    if (!part.trim()) return undefined;
    if (mode === "pct") {
      const value = Number(part.replace(",", ".").replace("%", "").trim());
      return Number.isFinite(value) && value >= 0 && value <= 100 ? Math.round(value * 10) / 10 : null;
    }
    const minor = parseMoneyToMinor(part, currency);
    if (minor == null || minor < 0 || targetMinor <= 0 || minor > targetMinor) return null;
    return Math.round((minor / targetMinor) * 1000) / 10;
  };
  /* En una casa de dos, la parte del otro es lo que falta para 100: se dice
     aquí con su nombre y su monto, y al guardar se le quita el % que tuviera
     declarado para que nunca sumen más de 100. */
  const other = memberIds.length === 2 ? (others ?? []).find((entry) => entry.id !== member.id) : undefined;
  const preview = (() => {
    const value = partPercent();
    if (value == null) return undefined;
    const rest = Math.max(0, Math.round((100 - value) * 10) / 10);
    return [{ ...member, percent: value }, ...(other ? [{ ...other, percent: rest }] : [])];
  })();

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const capMinor = cap.trim() ? parseMoneyToMinor(cap, currency) : undefined;
    const cycleMinor = cycleCap.trim() ? parseMoneyToMinor(cycleCap, currency) : undefined;
    const capBad = Boolean(cap.trim()) && (capMinor == null || capMinor < 0);
    const cycleBad = Boolean(cycleCap.trim()) && (cycleMinor == null || cycleMinor < 0);
    const dayNumber = day.trim() ? Number(day) : undefined;
    const sharePercent = partPercent();
    const next = {
      part: sharePercent === null
        ? mode === "pct" ? "Usa un porcentaje del 0 al 100." : targetMinor <= 0 ? "Arma primero el plan del ciclo, para saber de cuánto es." : `Escribe un monto hasta ${formatMoney(targetMinor, currency)}.`
        : undefined,
      cap: capBad || cycleBad ? "Escribe un monto válido, o déjalo vacío si no hay tope." : undefined,
      day: dayNumber != null && !(Number.isInteger(dayNumber) && dayNumber >= 1 && dayNumber <= 31) ? "Usa un día del 1 al 31." : undefined
    };
    if (Object.values(next).some(Boolean)) {
      if (capBad !== cycleBad) setCapScope(cycleBad ? "ciclo" : "siempre");
      setErrors(next); focusFirstInvalid(event.currentTarget); return;
    }
    const { [cycle]: _previous, ...otherCycles } = capByCycle ?? {};
    const nextByCycle = cycleMinor != null ? { ...otherCycles, [cycle]: cycleMinor } : otherCycles;
    /* Una sola escritura: el otro queda con lo que falta para 100 y su % propio
       se borra en el mismo acto. Eran dos, y si la segunda no entraba la casa
       se quedaba sumando 115 %. */
    if (!store.setHouseholdAgreement(member.id, { sharePercent: sharePercent ?? undefined, capMinor: capMinor ?? undefined, capByCycle: Object.keys(nextByCycle).length > 0 ? nextByCycle : undefined, contributionDay: dayNumber }, { restTo: other?.id })) {
      setErrors({ part: store.getSnapshot().notice?.message ?? "No se pudo guardar. Inténtalo otra vez." });
      return;
    }
    if (sharePercent != null) { setPart(String(sharePercent)); setMode("pct"); }
    setErrors({}); setEditing(false);
  };

  /* En una casa de dos, el acuerdo de uno es el resto del otro: se dice igual
     en las dos filas. «Acuerdo 60 %» arriba y «41.3 %» abajo no cuadraban. */
  const otherPct = mine?.sharePercent == null && other ? rule.find((entry) => entry.profileId === other.id)?.sharePercent : undefined;
  const agreedPct = mine?.sharePercent ?? (otherPct != null ? Math.max(0, 100 - otherPct) : undefined);
  const parte = targetMinor > 0 && realPct != null
    ? pctLabel(realPct)
    : agreedPct != null ? `${pctLabel(agreedPct)} del ciclo` : "Partes iguales";
  const extras = [
    agreedPct != null && targetMinor > 0 && realPct != null ? `${title ? "" : "Acuerdo "}${pctLabel(agreedPct)}` : undefined,
    cycleCapMinor != null ? `Tope ${formatMoney(cycleCapMinor, currency)}, solo este ciclo`
      : mine?.capMinor != null ? `Tope ${formatMoney(mine.capMinor, currency)}` : undefined,
    mine?.contributionDay ? `Día ${mine.contributionDay}` : undefined
  ].filter(Boolean);
  // El monto ya va a la derecha: con un acuerdo dicho, el % real sobra.
  const resumen = agreedPct != null && targetMinor > 0 && extras.length > 0 ? extras.join(" · ") : [parte, ...extras].join(" · ");

  return (
    <li className="task-row-item household-agreement">
      <button type="button" className="task-row category-row" onClick={() => setEditing(true)} aria-haspopup="dialog">
        <span className="task-row-glyph" aria-hidden="true"><span className="member-initials" data-tone={Math.max(0, memberIds.indexOf(member.id)) % 4}>{member.name.slice(0, 1).toUpperCase()}</span></span>
        <span className="task-row-name">{title ?? member.name}<small>{resumen}</small></span>
        <span className="household-agreement-end">{targetMinor > 0 && <b>{formatMoney(dueMinor, currency)}</b>}<i aria-hidden="true">›</i></span>
      </button>
      <DetailSheet open={editing} title={`Acuerdo de ${member.name}`} onClose={() => setEditing(false)}>
        <form className="household-agreement-form" onSubmit={save}>
          <span className="house-seg household-part-mode" role="group" aria-label="Escribir su parte como">
            <button type="button" aria-pressed={mode === "pct"} onClick={() => { setMode("pct"); setPart(""); }}>En %</button>
            <button type="button" aria-pressed={mode === "monto"} onClick={() => { setMode("monto"); setPart(""); }} disabled={targetMinor <= 0}>En monto</button>
          </span>
          <label className={`field ${errors.part ? "is-error" : ""}`}>
            <span>Parte del ciclo</span>
            <span className="input-affix">
              <b>{mode === "pct" ? "%" : simboloDeMoneda(currency)}</b>
              <input
                autoFocus
                inputMode="decimal"
                value={part}
                placeholder={mode === "pct" ? "50" : "0.00"}
                onChange={(event) => { setPart(event.target.value); setErrors((current) => ({ ...current, part: undefined })); }}
                aria-invalid={Boolean(errors.part)}
                aria-describedby={`${formId}-part-hint${errors.part ? ` ${formId}-part-error` : ""}`}
              />
            </span>
            {preview && (
              <span className="house-split-preview" id={`${formId}-part-hint`}>
                <span className="house-bar is-thick" aria-hidden="true">
                  {preview.map((entry) => <i key={entry.id} className="is-person" data-tone={Math.max(0, memberIds.indexOf(entry.id)) % 4} style={{ width: `${entry.percent}%` }} />)}
                </span>
                {preview.map((entry) => (
                  <span key={entry.id} className="house-split-part"><span>{entry.name} · {pctLabel(entry.percent)}</span>{targetMinor > 0 && <b>{formatMoney(Math.round((targetMinor * entry.percent) / 100), currency)}</b>}</span>
                ))}
              </span>
            )}
            {!preview && <small className="field-hint" id={`${formId}-part-hint`}>{(targetMinor > 0 ? `Total del ciclo: ${formatMoney(targetMinor, currency)}. Vacío: 50 · 50 %` : "Vacío: 50 · 50 %")}</small>}
            <FieldError id={`${formId}-part-error`}>{errors.part}</FieldError>
          </label>
          <span className="house-seg household-part-mode" role="group" aria-label="Hasta cuándo vale el tope">
            <button type="button" aria-pressed={capScope === "siempre"} onClick={() => setCapScope("siempre")}>Tope de siempre</button>
            <button type="button" aria-pressed={capScope === "ciclo"} onClick={() => setCapScope("ciclo")}>Solo este ciclo</button>
          </span>
          <label className={`field ${errors.cap ? "is-error" : ""}`}>
            <span>{capScope === "ciclo" ? `Tope del ${dayMonthLabel(cycleRange.startDate)} al ${dayMonthLabel(cycleRange.endDate)}` : "Tope"}</span>
            <input
              inputMode="decimal"
              value={capScope === "ciclo" ? cycleCap : cap}
              placeholder={capScope === "ciclo" ? (cap.trim() ? `Igual que siempre: ${cap}` : "Igual que siempre") : "Sin tope"}
              onChange={(event) => { (capScope === "ciclo" ? setCycleCap : setCap)(event.target.value); setErrors((current) => ({ ...current, cap: undefined })); }}
              aria-invalid={Boolean(errors.cap)}
              aria-describedby={errors.cap ? `${formId}-cap-error` : undefined}
            />
            <FieldError id={`${formId}-cap-error`}>{errors.cap}</FieldError>
          </label>
          <label className={`field ${errors.day ? "is-error" : ""}`}>
            <span>Día de depósito</span>
            <input
              inputMode="numeric"
              value={day}
              placeholder="Sin día"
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

/* Empezar de cero en la casa (Gonzalo, 2026-12-12: «cortar cuentas desde el
   30»). Lo anterior al corte queda como historial; desde el corte nadie le
   debe nada a nadie y la cuenta común arranca con su saldo real. */
export function HouseFreshStartSheet({ doc, memberIds, currency: fallbackCurrency, open, onClose }: { doc: ProfileDocument; memberIds: string[]; currency: string; open: boolean; onClose: () => void }) {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const cycleStart = financialMonthRange(financialMonthKeyOf(todayISO(), startDay), startDay).startDate;
  const commonId = householdCommonAccountId(doc, memberIds);
  const common = commonId ? doc.accounts.find((account) => account.id === commonId) : undefined;
  const currency = common?.currency ?? fallbackCurrency;
  const [date, setDate] = useState(cycleStart);
  const [balance, setBalance] = useState("");
  const [error, setError] = useState<string>();
  const formId = useId();
  const past = date <= todayISO();
  const derived = common && past ? accountBalance(doc, common.id, addDays(date, -1)) : undefined;

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = balance.trim() ? parseMoneyToMinor(balance, currency) : undefined;
    if (balance.trim() && minor == null) { setError("Escribe un monto válido, o déjalo vacío."); return; }
    const ok = store.setHouseholdFreshStart({ date, commonAccountId: common?.id, commonBalanceMinor: past && common && minor != null ? minor : undefined });
    if (!ok) { setError(store.getSnapshot().notice?.message ?? "No se pudo guardar."); return; }
    setError(undefined); setBalance(""); onClose();
  };

  return (
      <DetailSheet open={open} title="Empezar de cero" onClose={onClose}>
        <form className="panel-form" onSubmit={submit}>
          <p className="household-rule">Desde el día que elijas, nadie le debe nada a nadie. Los movimientos anteriores no se borran: quedan como historial.</p>
          <label className="field">
            <span>Desde el</span>
            <DateField value={date} onChange={(iso) => { setDate(iso); setError(undefined); }} ariaLabel="Día del corte" />
            <small className="field-hint">{date === cycleStart ? "Es el día en que abrió este ciclo." : `Este ciclo abrió el ${dayMonthLabel(cycleStart)}.`}</small>
          </label>
          {common && past && (
            <label className={`field ${error ? "is-error" : ""}`}>
              <span>{`Saldo real de ${common.name} al abrir ese día`}</span>
              <span className="input-affix"><b>{simboloDeMoneda(currency)}</b>
                <input inputMode="decimal" value={balance} placeholder={derived != null ? (derived / 100).toFixed(2) : "0.00"}
                  onChange={(event) => { setBalance(event.target.value); setError(undefined); }}
                  aria-invalid={Boolean(error)} aria-describedby={`${formId}-hint${error ? ` ${formId}-error` : ""}`} />
              </span>
              <small className="field-hint" id={`${formId}-hint`}>{derived != null ? `La app calcula ${formatMoney(derived, currency)}. Vacío: se queda con eso. Lo que haya es reserva de la casa, de nadie en particular.` : "Lo que haya es reserva de la casa, de nadie en particular."}</small>
            </label>
          )}
          <FieldError id={`${formId}-error`}>{error}</FieldError>
          <button className="button-primary" type="submit">Cortar cuentas</button>
        </form>
      </DetailSheet>
  );
}
