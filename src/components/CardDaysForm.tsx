import { useId, useState } from "react";
import { store } from "../state/useStore";
import type { CardView } from "../state/views";
import { dateLabel } from "../state/display";
import { addDays, addMonths, dayInMonthOf, todayISO } from "../data/dates";
import { monthLabelShort, withDate } from "../data/format";
import { cardCloseOf, cardLastClose, dueDateForClose } from "../data/selectors";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Select } from "./Select";

/* Cambiar los días de cierre y de pago. Antes sólo se escribían al crear la
 * tarjeta. Se pregunta desde cuándo valen, porque un día nuevo sin fecha movía
 * de estado las compras de meses ya pagados y las marcaba vencidas. */
export function CardDaysForm({ card, onDone }: { card: CardView; onDone: () => void }) {
  const formId = useId();
  const [closing, setClosing] = useState(String(card.closingDay));
  const [due, setDue] = useState(String(card.dueDay));
  const openMonth = cardCloseOf(card, addDays(cardLastClose(card, todayISO()), 1)).slice(0, 7);
  const months = [0, 1, 2].map((offset) => addMonths(`${openMonth}-01`, offset).slice(0, 7));
  const [from, setFrom] = useState(openMonth);
  const [errors, setErrors] = useState<{ closing?: string; due?: string }>({});
  const day = (raw: string) => { const value = Number(raw); return Number.isInteger(value) && value >= 1 && value <= 31 ? value : undefined; };
  const closingDay = day(closing);
  const dueDay = day(due);
  const preview = closingDay && dueDay ? dueDateForClose(dayInMonthOf(`${from === "all" ? openMonth : from}-01`, closingDay), dueDay) : undefined;
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!closingDay || !dueDay) {
      setErrors({ closing: closingDay ? undefined : "Usa un día del 1 al 31.", due: dueDay ? undefined : "Usa un día del 1 al 31." });
      focusFirstInvalid(event.currentTarget);
      return;
    }
    if (!store.setCardCycle(card.id, { closingDay, dueDay, fromMonth: from === "all" ? undefined : from })) {
      setErrors({ closing: store.getSnapshot().notice?.message ?? "No se pudo guardar." });
      return;
    }
    onDone();
  };
  return (
    <form className="inline-category-form" onSubmit={submit}>
      <label className={`field ${errors.closing ? "is-error" : ""}`}><span>Día de cierre</span><input inputMode="numeric" value={closing} onChange={(event) => { setClosing(event.target.value); setErrors((current) => ({ ...current, closing: undefined })); }} aria-invalid={Boolean(errors.closing)} aria-describedby={errors.closing ? `${formId}-closing` : undefined} /><FieldError id={`${formId}-closing`}>{errors.closing}</FieldError></label>
      <label className={`field ${errors.due ? "is-error" : ""}`}><span>Día de pago</span><input inputMode="numeric" value={due} onChange={(event) => { setDue(event.target.value); setErrors((current) => ({ ...current, due: undefined })); }} aria-invalid={Boolean(errors.due)} aria-describedby={errors.due ? `${formId}-due` : undefined} /><FieldError id={`${formId}-due`}>{errors.due}</FieldError></label>
      <div className="field field-wide">
        <span>Desde cuándo</span>
        <Select value={from} onChange={setFrom} ariaLabel="Desde qué estado valen estos días" options={[
          ...months.map((month) => ({ value: month, label: `Desde el estado de ${monthLabelShort(month)}` })),
          { value: "all", label: "Siempre fueron estos, los escribí mal" }
        ]} />
        <p className="card-ledger-hint">{from === "all"
          ? "Se corrigen también los meses anteriores: una compra puede pasar a otro estado."
          : "Lo de antes conserva sus días y no se mueve."}{preview ? ` El estado de ${monthLabelShort(from === "all" ? openMonth : from)} se paga el ${withDate(dateLabel, preview).replace(/\.$/, "")}.` : ""}</p>
      </div>
      <button className="button-primary" type="submit">Guardar días</button>
    </form>
  );
}

