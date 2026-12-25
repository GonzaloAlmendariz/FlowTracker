/* Una deuda que ya venía vencida cuando se registró (2026-12-22). El banco no
 * empezó a contar el día que se anotó: aquí se dice desde cuándo y cuánto. */
import { useId, useState, type FormEvent } from "react";
import type { ProfileDocument } from "../data/model";
import { FIGURES } from "../data/figures";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { compareISO, todayISO } from "../data/dates";
import { cardDebt, cardOpeningDebtForCurrency } from "../data/selectors";
import { store } from "../state/useStore";
import type { CardView } from "../state/views";
import { DateField } from "./DateField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { SwitchRow } from "./ProductPrimitives";
import { HojaPie } from "./HojaPie";

export interface OverdueDraft { on: boolean; negotiating?: boolean; since: string; amounts: Record<string, string> }
export const overdueDraft = (saved?: { dueOn: string; minorByCurrency: Record<string, number> }): OverdueDraft => ({
  on: saved != null,
  since: saved?.dueOn ?? "",
  amounts: Object.fromEntries(Object.entries(saved?.minorByCurrency ?? {}).map(([currency, minor]) => [currency, (minor / 100).toFixed(2)]))
});

/** Lo escrito, ya leído. Un monto vacío es toda la deuda de esa moneda. */
export const readOverdue = (draft: OverdueDraft, debts: Record<string, number>): { value?: { dueOn: string; minorByCurrency: Record<string, number> }; error?: string } => {
  if (!draft.on) return {};
  if (!draft.since) return { error: "Elige la fecha de vencimiento." };
  if (compareISO(draft.since, todayISO()) >= 0) return { error: "La fecha de vencimiento debe ser anterior a hoy." };
  const minorByCurrency: Record<string, number> = {};
  for (const [currency, debt] of Object.entries(debts)) {
    if (debt <= 0) continue;
    const text = draft.amounts[currency]?.trim();
    const minor = text ? parseMoneyToMinor(text, currency) : debt;
    if (minor == null || minor < 0) return { error: `Ingresa un monto vencido válido en ${currency}.` };
    if (minor > debt) return { error: `Lo vencido no puede superar la deuda: ${formatMoney(debt, currency)}.` };
    if (minor > 0) minorByCurrency[currency] = minor;
  }
  if (Object.keys(minorByCurrency).length === 0) return { error: "Ingresa el monto vencido." };
  return { value: { dueOn: draft.since, minorByCurrency } };
};

/** La parte vencida dentro de «Nueva tarjeta» y del formulario de préstamo. */
export function OverdueFields({ label, debts, draft, onChange, error, card = false }: {
  label: string; debts: Record<string, number>; draft: OverdueDraft; onChange: (draft: OverdueDraft) => void; error?: string; /** En una tarjeta se puede decir que se está negociando. */ card?: boolean;
}) {
  const id = useId();
  const lanes = Object.entries(debts).filter(([, debt]) => debt > 0);
  if (lanes.length === 0) return null;
  return (
    <div className="vencida-campos field-wide">
      <SwitchRow label={label} checked={draft.on} onChange={(on) => onChange({ ...draft, on })} />
      {draft.on && (
        <div className="hoja-par">
          <div className="field"><span>Fecha de vencimiento</span><DateField value={draft.since} onChange={(since) => onChange({ ...draft, since })} ariaLabel="Fecha del primer pago vencido" invalid={Boolean(error)} describedBy={error ? id : undefined} /></div>
          {lanes.map(([currency, debt]) => (
            <label className="field" key={currency}><span>Monto vencido{lanes.length > 1 ? ` · ${currency}` : ""} <small>opcional</small></span>
              <span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input inputMode="decimal" autoComplete="off" value={draft.amounts[currency] ?? ""} placeholder={(debt / 100).toFixed(2)}
                aria-label={`Monto vencido en ${currency}`} onChange={(event) => onChange({ ...draft, amounts: { ...draft.amounts, [currency]: event.target.value } })} /></span>
            </label>
          ))}
        </div>
      )}
      {draft.on && card && <SwitchRow label="En negociación" detail={`La deuda vencida no se resta de ${FIGURES.disponible.label}`} checked={Boolean(draft.negotiating)} onChange={(negotiating) => onChange({ ...draft, negotiating })} />}
      {draft.on && <FieldError id={id}>{error}</FieldError>}
    </div>
  );
}

/** Lo mismo en una tarjeta que ya está en la app. */
export function CardOverdueForm({ doc, card, onDone }: { doc: ProfileDocument; card: CardView; onDone: (message: string) => void }) {
  const formId = useId();
  const source = doc.creditCards.find((item) => item.id === card.id)!;
  const saved = source.checkpoints?.length ? [...source.checkpoints].sort((a, b) => compareISO(a.date, b.date) || a.at - b.at).at(-1)!.overdue : source.openingOverdue;
  const [since, setSince] = useState(saved?.dueOn ?? "");
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(card.currencyLanes.map((lane) => {
    const minor = saved?.minorByCurrency[lane.currency] ?? 0;
    return [lane.currency, minor > 0 ? (minor / 100).toFixed(2) : ""];
  })));
  const [error, setError] = useState<string>();
  /* Con compras ya registradas, escribir otra vez esa deuda la duplicaría: se dice antes de guardar. */
  const effect = (currency: string): string => {
    const debt = Math.max(0, cardDebt(doc, card.id, undefined, currency));
    const typed = parseMoneyToMinor(amounts[currency] || "0", currency) ?? 0;
    const rise = source.checkpoints?.length ? 0 : Math.max(0, typed - cardOpeningDebtForCurrency(source, currency));
    return rise > 0 ? `Deuda de la tarjeta: de ${formatMoney(debt, currency)} a ${formatMoney(debt + rise, currency)}` : `Deuda registrada: ${formatMoney(debt, currency)}`;
  };
  const save = (overdue: Parameters<typeof store.setCardOverdue>[1], message: string) => {
    if (store.setCardOverdue(card.id, overdue)) onDone(message);
    else setError(store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez.");
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!since) { setError("Elige la fecha de vencimiento."); return; }
    const minorByCurrency: Record<string, number> = {};
    for (const lane of card.currencyLanes) {
      const minor = parseMoneyToMinor(amounts[lane.currency] || "0", lane.currency);
      if (minor == null || minor < 0) { setError(`Ingresa un monto válido en ${lane.currency}.`); focusFirstInvalid(event.currentTarget); return; }
      if (minor > 0) minorByCurrency[lane.currency] = minor;
    }
    if (Object.keys(minorByCurrency).length === 0) { setError("Ingresa el monto vencido."); return; }
    save({ dueOn: since, minorByCurrency }, "Deuda vencida registrada.");
  };
  return (
    <form className="inline-category-form hoja-tarjeta acuerdo-form" onSubmit={submit}>
      <div className="field"><span>Fecha de vencimiento</span><DateField value={since} onChange={(value) => { setSince(value); setError(undefined); }} ariaLabel="Fecha del primer pago vencido" /></div>
      {card.currencyLanes.map((lane) => (
        <label className="field" key={lane.currency}><span>Monto vencido en {lane.currency === "PEN" ? "soles" : lane.currency === "USD" ? "dólares" : lane.currency}</span>
          <span className="input-affix"><b>{simboloDeMoneda(lane.currency)}</b><input inputMode="decimal" autoComplete="off" value={amounts[lane.currency] ?? ""} placeholder="0.00" aria-label={`Monto vencido en ${lane.currency}`}
            aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-error` : undefined} onChange={(event) => { setAmounts((current) => ({ ...current, [lane.currency]: event.target.value })); setError(undefined); }} /></span>
          <small className="field-hint" aria-live="polite">{effect(lane.currency)}</small>
        </label>
      ))}
      <p className="card-ledger-hint">Solo la deuda anterior a tu registro. Las compras registradas vencen según su fecha.</p>
      <FieldError id={`${formId}-error`}>{error}</FieldError>
      {saved && <button type="button" className="button-secondary" onClick={() => save(undefined, "La deuda inicial ya no figura vencida.")}>Quitar vencimiento</button>}
      <HojaPie><button className="button-primary" type="submit">Guardar</button></HojaPie>
    </form>
  );
}
