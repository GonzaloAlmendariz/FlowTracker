import { useState } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { financialMonthKeyOf, financialMonthRange, todayISO } from "../data/dates";
import { houseCycle, nextDeposits } from "../data/houseCycle";
import { publishAviso } from "../account/session";
import { store } from "../state/useStore";
import { FieldError } from "./FormFeedback";
import { Select } from "./Select";

/** El día en que abre el ciclo. Moverlo cambia de ciclo lo ya pagado, y con eso lo
 *  que deposita cada persona: se muestra antes de guardar. */
export function HouseCycleStart({ doc, members, currency }: { doc: ProfileDocument; members: { id: string; name: string }[]; currency: string }) {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const [chosen, setChosen] = useState<number>();
  const [error, setError] = useState<string>();
  const day = chosen ?? startDay;
  const today = todayISO();
  const changing = day !== startDay;
  const range = financialMonthRange(financialMonthKeyOf(today, day), day);
  const ids = members.map((member) => member.id);
  const deposits = (start: number) => new Map(nextDeposits(start === startDay ? doc : { ...doc, preferences: { ...doc.preferences, startDayOfMonth: start } }, ids, today, currency).map((entry) => [entry.row.profileId, entry.amountMinor]));
  const before = changing ? deposits(startDay) : undefined;
  const after = changing ? deposits(day) : undefined;
  const spent = (start: number) => houseCycle(start === startDay ? doc : { ...doc, preferences: { ...doc.preferences, startDayOfMonth: start } }, financialMonthKeyOf(today, start), ids, today, currency).members.reduce((sum, row) => sum + row.depositedMinor + row.advancedMinor - row.returnedMinor, 0);
  const change = (from: number, to: number) => from === to ? `${formatMoney(from, currency)}, sin cambio` : `${formatMoney(from, currency)} → ${formatMoney(to, currency)}`;
  const save = () => {
    if (!store.setPreference("startDayOfMonth", day)) { setError(store.getSnapshot().notice?.message ?? "No se pudo guardar. Inténtalo de nuevo."); return; }
    setChosen(undefined);
    publishAviso({ message: `Ciclo de la casa desde el día ${day}.`, undo: true });
  };
  return (
    <>
      <label className="field">
        <span>Inicio del ciclo</span>
        <Select value={String(day)} onChange={(value) => { setChosen(Number(value)); setError(undefined); }} ariaLabel="Día de inicio del ciclo de la casa"
          options={Array.from({ length: 31 }, (_, index) => ({ value: String(index + 1), label: `Día ${index + 1}` }))} />
        <small className="field-hint">{changing ? "Ciclo nuevo" : "Ciclo actual"}: {dayMonthLabel(range.startDate)} – {dayMonthLabel(range.endDate)}</small>
      </label>
      {changing && (
        <section className="house-cycle-change" aria-label="Efecto del cambio">
          <dl>
            <div><dt>Aportado en el ciclo</dt><dd>{change(spent(startDay), spent(day))}</dd></div>
            {members.map((member) => <div key={member.id}><dt>Depósito de {member.name}</dt><dd>{change(before!.get(member.id) ?? 0, after!.get(member.id) ?? 0)}</dd></div>)}
          </dl>
          <p className="field-hint">El cambio vale para toda la casa.</p>
          <FieldError id="house-cycle-change-error">{error}</FieldError>
          <div className="house-actions">
            <button type="button" className="button-secondary" onClick={() => { setChosen(undefined); setError(undefined); }}>Cancelar</button>
            <button type="button" className="button-primary" onClick={save}>Guardar cambio</button>
          </div>
        </section>
      )}
    </>
  );
}
