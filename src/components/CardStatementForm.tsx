/* Anotar lo que dice el estado de cuenta del banco (dic. 2026).
 *
 * Los intereses, las comisiones y el pago mínimo los pone el banco: la app sólo
 * podía suponerlos. Aquí se copian tres datos del papel. Si el banco cobra más
 * de lo que la app calculaba, se pregunta qué fue; si cobra menos no se toca
 * nada, porque lo que falta es un pago o una devolución sin anotar. */
import { useId, useState, type CSSProperties } from "react";
import type { ProfileDocument } from "../data/model";
import { exponentOf, formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { addDays, compareISO, todayISO } from "../data/dates";
import { withDate } from "../data/format";
import { cardDueForClose, cardCloseOf, cardLastClose, cardStatementOf, statementGap, statementTotalAt } from "../data/selectors";
import { dateLabel } from "../state/display";
import { store } from "../state/useStore";
import type { CardView } from "../state/views";
import { DateField } from "./DateField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Select } from "./Select";
import { dueCountdown } from "./BankStatement";
import { IconConfirmed, IconDelete } from "../visual-kit/icons";
import { HojaPie } from "./HojaPie";

const NOTHING = "";
/** «Deudas y comisiones» si sigue existiendo; si no, la que más se parezca.
 *  Antes caía en la primera de la lista y proponía «Vivienda» para un interés. */
export const feesCategoryId = (doc: ProfileDocument): string => {
  const live = doc.categories.filter((category) => category.deletedAt == null && !category.archived);
  const named = (pattern: RegExp) => live.find((category) => pattern.test(category.name));
  return (live.find((category) => category.id === "fees") ?? named(/inter[eé]s|comisi/i) ?? named(/deuda|banc|financ/i)
    ?? live.find((category) => category.id === "other") ?? named(/^otr[oa]s|imprevist|varios/i) ?? live[0])?.id ?? NOTHING;
};
export const categoryOptions = (doc: ProfileDocument) => doc.categories
  .filter((category) => category.deletedAt == null && !category.archived)
  .map((category) => ({ value: category.id, label: category.name, emoji: category.emoji }));

const asText = (minor: number | undefined, currency: string) => {
  if (minor == null) return "";
  const digits = exponentOf(currency);
  return (minor / 10 ** digits).toLocaleString("es-PE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
};
const inWords = (currency: string) => currency === "PEN" ? "en soles" : currency === "USD" ? "en dólares" : `en ${currency}`;

export function CardStatementForm({ doc, card, initialClose, onDone, onAdjust }: { doc: ProfileDocument; card: CardView; initialClose?: string; onDone: (message: string) => void; /** Sin un estado cerrado, lo que sí se puede corregir. */ onAdjust?: () => void }) {
  const formId = useId();
  const today = todayISO();
  const source = doc.creditCards.find((candidate) => candidate.id === card.id)!;
  const closes: string[] = [];
  for (let close = cardLastClose(source, today); closes.length < 3 && compareISO(close, source.openingAsOf) >= 0; close = cardLastClose(source, addDays(close, -1))) closes.push(close);
  const firstClose = initialClose && closes.includes(initialClose) ? initialClose : closes[0] ?? "";
  const [closeOn, setCloseOn] = useState(firstClose);
  const read = (close: string) => {
    const saved = cardStatementOf(source, close);
    return {
      totals: Object.fromEntries(card.currencyLanes.map((lane) => [lane.currency, asText(saved?.totalMinorByCurrency[lane.currency], lane.currency)])),
      minimums: Object.fromEntries(card.currencyLanes.map((lane) => [lane.currency, asText(saved?.minimumMinorByCurrency?.[lane.currency], lane.currency)])),
      due: close ? cardDueForClose(source, close) : ""
    };
  };
  const [draft, setDraft] = useState(() => read(firstClose));
  const [categoryId, setCategoryId] = useState(() => feesCategoryId(doc));
  const [error, setError] = useState<string>();
  const saved = closeOn ? cardStatementOf(source, closeOn) : undefined;

  if (!closeOn) return (
    <div className="hoja-tarjeta">
      <p className="detail-note">Sin estados de cuenta cerrados desde que registraste esta tarjeta. El {withDate(dateLabel, cardCloseOf(source, today))} cierra el próximo.</p>
      {onAdjust && <HojaPie><button type="button" className="button-primary" onClick={onAdjust}>Ajustar deuda a hoy</button></HojaPie>}
    </div>
  );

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
  const several = lanes.length > 1;
  /* Al salir del campo el monto queda como en el papel: 9,720.96. */
  const tidy = (field: "totals" | "minimums", currency: string) => {
    const minor = parseMoneyToMinor(draft[field][currency] ?? "", currency);
    if (minor != null) setDraft((current) => ({ ...current, [field]: { ...current[field], [currency]: asText(minor, currency) } }));
  };
  const minimumTooHigh = (lane: (typeof lanes)[number]) => lane.minimumMinor != null && lane.totalMinor != null && lane.minimumMinor > lane.totalMinor;
  const compared = lanes.filter((lane) => lane.totalMinor != null && lane.computedMinor != null);
  const over = lanes.filter((lane) => lane.gapMinor > 0);
  const under = lanes.filter((lane) => lane.gapMinor < 0);
  const list = (some: typeof lanes) => some.map((lane) => formatMoney(Math.abs(lane.gapMinor), lane.currency)).join(" y ");

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const written = lanes.filter((lane) => lane.totalMinor != null);
    const fail = (message: string) => { setError(message); focusFirstInvalid(event.currentTarget); };
    if (lanes.some((lane) => lane.totalMinor === null || lane.minimumMinor === null)) return fail("Revisa los montos. Uno no es válido.");
    if (written.length === 0) return fail("Escribe el pago total de tu estado de cuenta.");
    if (lanes.some((lane) => lane.minimumMinor != null && lane.totalMinor == null)) return fail("Escribe también el pago total de esa moneda.");
    if (lanes.some(minimumTooHigh)) return fail("El pago mínimo no puede ser mayor que el pago total.");
    const ok = store.saveCardStatement(card.id, {
      closeOn,
      dueOn: draft.due || undefined,
      totalMinorByCurrency: Object.fromEntries(written.map((lane) => [lane.currency, lane.totalMinor!])),
      minimumMinorByCurrency: Object.fromEntries(written.filter((lane) => lane.minimumMinor != null).map((lane) => [lane.currency, lane.minimumMinor!])),
      differenceCategoryId: categoryId || undefined
    });
    if (!ok) return fail(store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez.");
    onDone(over.length > 0 && categoryId ? `Diferencia registrada: ${list(over)}.` : `Estado de ${card.name} guardado.`);
  };

  const amountRow = (lane: (typeof lanes)[number], field: "totals" | "minimums") => {
    const main = field === "totals";
    const value = draft[field][lane.currency] ?? "";
    const name = `${main ? "Pago total" : "Pago mínimo"}${several ? ` ${inWords(lane.currency)}` : main ? " del mes" : ""}`;
    const invalid = main
      ? lane.totalMinor === null || (Boolean(error) && lane.totalMinor == null && (lane.minimumMinor != null || lanes.every((one) => one.totalMinor == null)))
      : lane.minimumMinor === null || minimumTooHigh(lane);
    const reading = main && lane.computedMinor != null ? `La app calcula ${formatMoney(Math.abs(lane.computedMinor), lane.currency)}${lane.computedMinor < 0 ? " a tu favor" : ""}` : undefined;
    const input = <input inputMode="decimal" autoComplete="off" value={value} style={{ "--largo": `${Math.max(4, value.length)}ch` } as CSSProperties} onChange={(event) => change(field, lane.currency, event.target.value)} onBlur={() => tidy(field, lane.currency)} placeholder="0.00" aria-invalid={invalid} aria-describedby={error ? `${formId}-error` : undefined} />;
    /* Con una moneda, el pago total manda como el monto en Pagar tarjeta. Con
       dos, cada una lleva el suyo dentro del papel, junto a su mínimo. */
    if (main && !several) return (
      <label className={`hoja-monto bank-total${invalid ? " is-error" : ""}`}>
        <span className="bank-total-name">{name}</span>
        <span className="hoja-monto-cifra"><b aria-hidden="true">{simboloDeMoneda(lane.currency)}</b>{input}</span>
        {reading && <small>{reading}</small>}
      </label>
    );
    return (
      <label className={`bank-row${main ? " is-main" : ""}`}>
        <span className="bank-row-label">{name}
          {reading && <small>{reading}</small>}
          {!main && minimumTooHigh(lane) && <small className="is-wrong">Mayor que el pago total</small>}
        </span>
        <span className="bank-amount"><b aria-hidden="true">{simboloDeMoneda(lane.currency)}</b>{input}</span>
      </label>
    );
  };

  return (
    <form className="inline-category-form hoja-tarjeta bank-form" onSubmit={submit} noValidate>
      <div className="bank-period">
        <span id={`${formId}-close`}>Cerró el</span>
        {closes.length > 1
          ? <div className="scope-chips" role="radiogroup" aria-labelledby={`${formId}-close`}>
              {[...closes].reverse().map((close) => {
                const noted = Boolean(cardStatementOf(source, close));
                return (
                  <button key={close} type="button" role="radio" aria-checked={close === closeOn} className={`scope-chip${close === closeOn ? " is-on" : ""}`}
                    aria-label={`${withDate(dateLabel, close)}${noted ? ", ya anotado" : ""}`}
                    onClick={() => { setCloseOn(close); setDraft(read(close)); setError(undefined); }}>
                    {withDate(dateLabel, close)}{noted && <IconConfirmed size={14} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          : <strong>{withDate(dateLabel, closeOn)}</strong>}
      </div>

      {!several && amountRow(lanes[0]!, "totals")}

      <div className="bank-paper">
        {lanes.map((lane) => <div className="bank-paper-lane" key={lane.currency}>{several && amountRow(lane, "totals")}{amountRow(lane, "minimums")}</div>)}
        <div className="bank-row">
          <span className="bank-row-label">Último día de pago{draft.due && <small>{dueCountdown(draft.due, today)}</small>}</span>
          <DateField value={draft.due} onChange={(value) => { setDraft((current) => ({ ...current, due: value })); setError(undefined); }} ariaLabel="Último día de pago" />
        </div>
      </div>

      {compared.length > 0 && (
        <section className="hoja-bloque bank-check" aria-label="Comparación con la app" role="status">
          {compared.map((lane) => {
            const app = Math.max(0, lane.computedMinor!), bank = lane.totalMinor!, gap = lane.gapMinor;
            return (
              <div className={`hoja-efecto bank-check-lane${gap > 0 ? " is-over" : gap < 0 ? " is-under" : " is-even"}`} key={lane.currency}>
                <p className={gap === 0 ? "bank-check-title" : "hoja-efecto-fila"}>{gap === 0
                  ? <><IconConfirmed size={16} aria-hidden="true" />Coincide con la app{several ? ` ${inWords(lane.currency)}` : ""}</>
                  : <><span>El banco cobra {gap > 0 ? "más" : "menos"}</span><strong>{formatMoney(Math.abs(gap), lane.currency)}</strong></>}</p>
                {gap !== 0 && <div className="hoja-barra bank-check-bar" aria-hidden="true">
                  <span style={{ flexGrow: Math.min(app, bank) }} /><span className="is-gap" style={{ flexGrow: Math.abs(gap) }} />
                </div>}
              </div>
            );
          })}
          {over.length > 0 && <div className="field">
            <span>Registrar la diferencia en</span>
            <Select value={categoryId} onChange={setCategoryId} ariaLabel="Motivo de la diferencia" options={[...categoryOptions(doc), { value: NOTHING, label: "Sin registrar" }]} />
            <p className="bank-check-note">{categoryId
              ? "Se registra como gasto de la tarjeta con la fecha del cierre. Suele corresponder a intereses, comisiones o seguros."
              : "La app mantiene su propio cálculo."}</p>
          </div>}
          {under.length > 0 && <p className="bank-check-note">Puede haber un pago o una devolución sin registrar. Tus registros no cambian.</p>}
        </section>
      )}

      {saved && <button type="button" className="button-danger bank-remove" onClick={() => { if (store.removeCardStatement(card.id, closeOn)) onDone("Estado del banco quitado."); }}><IconDelete size={16} aria-hidden="true" />Quitar estado del banco</button>}

      <HojaPie>
        <FieldError id={`${formId}-error`}>{error}</FieldError>
        <button className="button-primary" type="submit">{saved ? "Guardar cambios" : "Guardar estado"}</button>
      </HojaPie>
    </form>
  );
}
