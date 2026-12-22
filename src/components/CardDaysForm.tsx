import { useId, useRef, useState } from "react";
import { store } from "../state/useStore";
import type { CardView } from "../state/views";
import { dateLabel } from "../state/display";
import { addDays, addMonths, dayInMonthOf, daysBetween, todayISO } from "../data/dates";
import { monthName, withDate } from "../data/format";
import { cardCloseOf, cardCloseOfMonth, cardLastClose, dueDateForClose } from "../data/selectors";
import { FieldError } from "./FormFeedback";

type Which = "closing" | "due";
const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);
const KEY_STEP: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 };
const shortDate = (iso: string) => withDate(dateLabel, iso).replace(/\.$/, "");
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const daysWord = (count: number) => `${count} ${count === 1 ? "día" : "días"}`;

/* Cambiar los días de cierre y de pago. Antes sólo se escribían al crear la
 * tarjeta. Se pregunta desde cuándo valen, porque un día nuevo sin fecha movía
 * de estado las compras de meses ya pagados y las marcaba vencidas.
 *
 * El día se elige en un mes con los 31 a la vista, y debajo se lee qué hace:
 * qué compras entran en ese estado y cuántos días quedan para pagarlo. */
export function CardDaysForm({ card, onDone }: { card: CardView; onDone: (message: string) => void }) {
  const formId = useId();
  const [days, setDays] = useState<Record<Which, number>>({ closing: card.closingDay, due: card.dueDay });
  const [editing, setEditing] = useState<Which>("closing");
  const openMonth = cardCloseOf(card, addDays(cardLastClose(card, todayISO()), 1)).slice(0, 7);
  const months = [0, 1, 2].map((offset) => addMonths(`${openMonth}-01`, offset).slice(0, 7));
  const [from, setFrom] = useState(openMonth);
  const [error, setError] = useState<string>();
  const grid = useRef<HTMLDivElement>(null);
  const saved: Record<Which, number> = { closing: card.closingDay, due: card.dueDay };
  const changed = days.closing !== saved.closing || days.due !== saved.due || Boolean(card.pastCycles?.length);

  /* El estado que se dibuja: el primero que usa los días nuevos. El anterior
     cierra con los suyos, salvo que se corrija todo hacia atrás. */
  const month = from === "all" ? openMonth : from;
  const previousMonth = addMonths(`${month}-01`, -1).slice(0, 7);
  const closeOn = dayInMonthOf(`${month}-01`, days.closing);
  const startsOn = addDays(from === "all" ? dayInMonthOf(`${previousMonth}-01`, days.closing) : cardCloseOfMonth(card, previousMonth), 1);
  const dueOn = dueDateForClose(closeOn, days.due);
  const buying = Math.max(1, daysBetween(startsOn, closeOn) + 1);
  const paying = daysBetween(closeOn, dueOn);

  const pick = (day: number) => { setDays((current) => ({ ...current, [editing]: day })); setError(undefined); };
  const onGridKey = (event: React.KeyboardEvent) => {
    const step = KEY_STEP[event.key];
    if (!step) return;
    event.preventDefault();
    const next = days[editing] + step;
    if (next < 1 || next > 31) return;
    pick(next);
    grid.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus();
  };
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!store.setCardCycle(card.id, { closingDay: days.closing, dueDay: days.due, fromMonth: from === "all" ? undefined : from })) {
      setError(store.getSnapshot().notice?.message ?? "No se pudo guardar.");
      return;
    }
    onDone(`${card.name} cierra el ${days.closing} y se paga el ${days.due}.`);
  };
  const tile = (which: Which, label: string) => (
    <button type="button" role="tab" id={`${formId}-${which}`} aria-selected={editing === which} aria-controls={`${formId}-days`}
      className={`card-day-tile is-${which}`} onClick={() => setEditing(which)}>
      <span className="card-day-tile-label">{label}</span>
      <strong>{days[which]}</strong>
      <small>{days[which] === saved[which] ? "de cada mes" : `antes, el ${saved[which]}`}</small>
    </button>
  );
  return (
    <form className="inline-category-form card-days-form hoja-tarjeta" onSubmit={submit}>
      <div className="card-days-picker">
        <div className="card-day-tiles" role="tablist" aria-label="Qué día cambiar">
          {tile("closing", "Cierra el")}
          {tile("due", "Se paga el")}
        </div>
        <div id={`${formId}-days`} role="tabpanel" aria-labelledby={`${formId}-${editing}`}>
          <div ref={grid} className="card-days-grid" role="radiogroup" aria-label={editing === "closing" ? "Día de cierre" : "Día de pago"} onKeyDown={onGridKey}>
            {DAYS.map((day) => {
              const marks = [day === days.closing && "is-closing", day === days.due && "is-due"].filter(Boolean).join(" ");
              return <button key={day} type="button" role="radio" data-day={day} aria-checked={day === days[editing]} tabIndex={day === days[editing] ? 0 : -1}
                className={`card-day ${marks}`.trim()} onClick={() => pick(day)}><span>{day}</span></button>;
            })}
          </div>
        </div>
        {Math.max(days.closing, days.due) > 28 && <p className="card-ledger-hint">En los meses más cortos se usa el último día.</p>}
      </div>

      <div className="field field-wide">
        <span id={`${formId}-from`}>Desde qué estado valen</span>
        <div className="scope-chips rule-when" role="radiogroup" aria-labelledby={`${formId}-from`} aria-describedby={`${formId}-hint`}>
          {[...months, "all"].map((value) => (
            <button key={value} type="button" role="radio" aria-checked={from === value} className={`scope-chip ${from === value ? "is-on" : ""}`.trim()} onClick={() => setFrom(value)}>
              {value === "all" ? "Todos" : capital(monthName(value))}
            </button>
          ))}
        </div>
        <p id={`${formId}-hint`} className="card-ledger-hint card-days-hint" role="status">{from === "all"
          ? "Elígelo si los escribiste mal. Una compra de meses anteriores puede pasar a otro estado."
          : "Elígelo si el banco te los cambió. Lo de antes conserva sus días y no se mueve."}</p>
      </div>

      <section className="card-cycle" aria-label={`Estado de ${monthName(month)}`}>
        <h3>Estado de {monthName(month)}</h3>
        <div className="card-cycle-track" aria-hidden="true" style={{ gridTemplateColumns: `minmax(0, ${buying}fr) minmax(var(--space-4), ${Math.max(paying, 1)}fr)` }}>
          <i className="is-closing" /><i className="is-due" />
        </div>
        <dl>
          <div className="is-closing"><dt>Compras</dt><dd>{shortDate(startsOn)} al {shortDate(closeOn)}</dd></div>
          <div className="is-due"><dt>{daysWord(paying)} para pagar</dt><dd>hasta el {shortDate(dueOn)}</dd></div>
        </dl>
      </section>

      <FieldError id={`${formId}-error`}>{error}</FieldError>
      <div className="hoja-pie"><button className="button-primary" type="submit" disabled={!changed}>Guardar días</button></div>
    </form>
  );
}
