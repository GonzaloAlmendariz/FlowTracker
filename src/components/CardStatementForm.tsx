/* Anotar lo que dice el estado de cuenta del banco (dic. 2026).
 *
 * Los intereses, las comisiones y el pago mínimo los pone el banco: la app sólo
 * podía suponerlos. Aquí se copian tres datos del papel. Si el banco cobra más
 * de lo que la app calculaba, se pregunta qué fue; si cobra menos no se toca
 * nada, porque lo que falta es un pago o una devolución sin anotar. */
import { Fragment, useId, useState } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { addDays, compareISO, todayISO } from "../data/dates";
import { withDate } from "../data/format";
import { cardDueForClose, cardLastClose, cardStatementOf, statementGap, statementTotalAt } from "../data/selectors";
import { dateLabel } from "../state/display";
import { store } from "../state/useStore";
import type { CardView } from "../state/views";
import { DateField } from "./DateField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Select } from "./Select";

const NOTHING = "";
/** «Deudas y comisiones» si sigue existiendo; si no, la primera que haya. */
export const feesCategoryId = (doc: ProfileDocument): string => {
  const live = doc.categories.filter((category) => category.deletedAt == null && !category.archived);
  return (live.find((category) => category.id === "fees") ?? live.find((category) => /inter[eé]s|comisi/i.test(category.name)) ?? live[0])?.id ?? NOTHING;
};
export const categoryOptions = (doc: ProfileDocument) => doc.categories
  .filter((category) => category.deletedAt == null && !category.archived)
  .map((category) => ({ value: category.id, label: `${category.emoji ? `${category.emoji} ` : ""}${category.name}` }));

const asText = (minor?: number) => minor == null ? "" : (minor / 100).toFixed(2);

export function CardStatementForm({ doc, card, onDone }: { doc: ProfileDocument; card: CardView; onDone: (message: string) => void }) {
  const formId = useId();
  const today = todayISO();
  const source = doc.creditCards.find((candidate) => candidate.id === card.id)!;
  const closes: string[] = [];
  for (let close = cardLastClose(source, today); closes.length < 3 && compareISO(close, source.openingAsOf) >= 0; close = cardLastClose(source, addDays(close, -1))) closes.push(close);
  const [closeOn, setCloseOn] = useState(closes[0] ?? "");
  const read = (close: string) => {
    const saved = cardStatementOf(source, close);
    return {
      totals: Object.fromEntries(card.currencyLanes.map((lane) => [lane.currency, asText(saved?.totalMinorByCurrency[lane.currency])])),
      minimums: Object.fromEntries(card.currencyLanes.map((lane) => [lane.currency, asText(saved?.minimumMinorByCurrency?.[lane.currency])])),
      due: close ? cardDueForClose(source, close) : ""
    };
  };
  const [draft, setDraft] = useState(() => read(closes[0] ?? ""));
  const [categoryId, setCategoryId] = useState(() => feesCategoryId(doc));
  const [error, setError] = useState<string>();
  const saved = closeOn ? cardStatementOf(source, closeOn) : undefined;

  if (!closeOn) return <p className="card-ledger-empty">Todavía no cierra ningún estado de cuenta desde que registraste esta tarjeta.</p>;

  const change = (field: "totals" | "minimums", currency: string, value: string) => { setDraft((current) => ({ ...current, [field]: { ...current[field], [currency]: value } })); setError(undefined); };
  /* Contra qué se compara: lo que la app calculaba, sin el gasto que creó una
     anotación anterior del mismo cierre. */
  const ownDifference = (currency: string) => doc.movements.filter((m) => m.deletedAt == null && m.kind === "expense" && saved?.differenceIds?.includes(m.id) && m.cardCurrency === currency).reduce((sum, m) => sum + m.amountMinor, 0);
  const lanes = card.currencyLanes.map((lane) => {
    const raw = draft.totals[lane.currency]?.trim() ?? "";
    const totalMinor = raw ? parseMoneyToMinor(raw, lane.currency) : undefined;
    const rawMinimum = draft.minimums[lane.currency]?.trim() ?? "";
    const minimumMinor = rawMinimum ? parseMoneyToMinor(rawMinimum, lane.currency) : undefined;
    const computed = statementTotalAt(doc, card.id, closeOn, lane.currency);
    const computedMinor = computed == null ? undefined : computed - ownDifference(lane.currency);
    return { currency: lane.currency, totalMinor, minimumMinor, computedMinor, gapMinor: totalMinor != null && computedMinor != null ? statementGap(totalMinor, computedMinor) : 0 };
  });
  const over = lanes.filter((lane) => lane.gapMinor > 0);
  const under = lanes.filter((lane) => lane.gapMinor < 0);
  const list = (some: typeof lanes) => some.map((lane) => formatMoney(Math.abs(lane.gapMinor), lane.currency)).join(" y ");

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const written = lanes.filter((lane) => lane.totalMinor != null);
    const fail = (message: string) => { setError(message); focusFirstInvalid(event.currentTarget); };
    if (lanes.some((lane) => lane.totalMinor === null || lane.minimumMinor === null)) return fail("Revisa los montos: hay uno que no se entiende.");
    if (written.length === 0) return fail("Escribe el pago total que dice tu estado de cuenta.");
    if (lanes.some((lane) => lane.minimumMinor != null && lane.totalMinor == null)) return fail("Escribe también el pago total de esa moneda.");
    const ok = store.saveCardStatement(card.id, {
      closeOn,
      dueOn: draft.due || undefined,
      totalMinorByCurrency: Object.fromEntries(written.map((lane) => [lane.currency, lane.totalMinor!])),
      minimumMinorByCurrency: Object.fromEntries(written.filter((lane) => lane.minimumMinor != null).map((lane) => [lane.currency, lane.minimumMinor!])),
      differenceCategoryId: categoryId || undefined
    });
    if (!ok) return fail(store.getSnapshot().notice?.message ?? "No se pudo guardar.");
    onDone(over.length > 0 && categoryId ? `Listo: se registraron ${list(over)} de diferencia.` : `Listo: anotaste el estado de ${card.name}.`);
  };

  return (
    <form className="inline-category-form" onSubmit={submit} noValidate>
      {closes.length > 1
        ? <label className="field field-wide"><span>Estado de cuenta</span><Select value={closeOn} onChange={(value) => { setCloseOn(value); setDraft(read(value)); setError(undefined); }} ariaLabel="Qué estado de cuenta vas a anotar" options={closes.map((close) => ({ value: close, label: `Cerró el ${withDate(dateLabel, close)}` }))} /></label>
        : <div className="field field-wide"><span>Estado de cuenta</span><p className="card-ledger-hint">Cerró el {withDate(dateLabel, closeOn)}</p></div>}
      {lanes.map((lane) => (
        <Fragment key={lane.currency}>
          <label className="field"><span>Pago total del mes · {lane.currency}</span><span className="input-affix"><b>{simboloDeMoneda(lane.currency)}</b><input inputMode="decimal" autoComplete="off" value={draft.totals[lane.currency] ?? ""} onChange={(event) => change("totals", lane.currency, event.target.value)} placeholder="0.00" aria-invalid={Boolean(error) && lane.totalMinor == null} /></span>
            {lane.computedMinor != null && <small className="field-hint">{lane.computedMinor < 0 ? `La app calcula ${formatMoney(-lane.computedMinor, lane.currency)} a tu favor` : `La app calcula ${formatMoney(lane.computedMinor, lane.currency)}`}</small>}</label>
          <label className="field"><span>Pago mínimo · {lane.currency}</span><span className="input-affix"><b>{simboloDeMoneda(lane.currency)}</b><input inputMode="decimal" autoComplete="off" value={draft.minimums[lane.currency] ?? ""} onChange={(event) => change("minimums", lane.currency, event.target.value)} placeholder="0.00" aria-invalid={Boolean(error) && lane.minimumMinor === null} /></span></label>
        </Fragment>
      ))}
      <div className="field"><span>Último día de pago</span><DateField value={draft.due} onChange={(value) => { setDraft((current) => ({ ...current, due: value })); setError(undefined); }} ariaLabel="Último día de pago" /></div>
      {over.length > 0 && (
        <div className="field field-wide">
          <span>El banco cobra {list(over)} más</span>
          <Select value={categoryId} onChange={setCategoryId} ariaLabel="Qué fue la diferencia" options={[
            ...categoryOptions(doc).map((option) => ({ ...option, label: `Registrar en ${option.label}` })),
            { value: NOTHING, label: "No registrarlo todavía" }
          ]} />
          <p className="card-ledger-hint" role="status">{categoryId
            ? "Suelen ser intereses, comisiones o seguros. Si fue una compra que no anotaste, elige su categoría. Se guarda como un gasto de la tarjeta con la fecha del cierre."
            : "La app va a seguir mostrando su propio cálculo."}</p>
        </div>
      )}
      {under.length > 0 && <p className="card-ledger-hint field-wide" role="status">El banco cobra {list(under)} menos de lo que calcula la app. Puede faltar anotar un pago o una devolución. Lo que tienes registrado no cambia.</p>}
      <div className="field field-wide"><FieldError id={`${formId}-error`}>{error}</FieldError></div>
      <button className="button-primary" type="submit">Guardar estado</button>
      {saved && <button type="button" className="button-secondary" onClick={() => { if (store.removeCardStatement(card.id, closeOn)) onDone("Listo: se quitó lo que habías anotado."); }}>Quitar lo anotado</button>}
    </form>
  );
}
