/* Lo que dice el estado de cuenta del banco, ya anotado (dic. 2026).
 *
 * Vive en la hoja de la tarjeta y en su ficha. El pago mínimo es una marca
 * sobre la barra del pago total: se ve si lo pagado ya la pasó, que es lo que
 * decide si lo que falta sale vencido. */
import { useId } from "react";
import type { ProfileDocument } from "../data/model";
import { addDays, compareISO, daysBetween } from "../data/dates";
import { formatMoney } from "../data/money";
import { dayMonthMaybeYear } from "../data/format";
import { bankMinimumLeft, cardDueForClose, cardLastClose, cardStatementOf, overdueStatement, paidSinceClose } from "../data/selectors";
import type { CardView } from "../state/views";
import { IconConfirmed, IconWarning } from "../visual-kit/icons";
import { Cifra } from "./Cifra";

/** «Vence en 16 días», «Vence hoy», «Venció hace 3 días». */
export const dueCountdown = (dueOn: string, today: string): string => {
  const days = daysBetween(today, dueOn);
  if (days === 0) return "Vence hoy";
  const count = `${Math.abs(days)} ${Math.abs(days) === 1 ? "día" : "días"}`;
  return days > 0 ? `Vence en ${count}` : `Venció hace ${count}`;
};

export function BankStatementSection({ doc, card, today, onNote }: { doc: ProfileDocument; card: CardView; today: string; onNote?: () => void }) {
  const source = doc.creditCards.find((candidate) => candidate.id === card.id);
  const close = cardLastClose(card, today);
  const noted = source && cardStatementOf(source, close);
  if (!source || (!noted && !onNote)) return null;
  const dueOn = cardDueForClose(source, close);
  const extras = doc.movements.filter((m) => m.deletedAt == null && m.kind === "expense" && noted?.differenceIds?.includes(m.id));
  const categoryOf = (id?: string) => doc.categories.find((category) => category.id === id)?.name;

  return (
    <section className="statement-section bank-statement" aria-label="Estado de cuenta del banco">
      <header className="statement-section-head"><h3>Estado de cuenta del banco</h3><span>Cerró el {dayMonthMaybeYear(close, today)}</span></header>
      {noted ? <>
        {Object.entries(noted.totalMinorByCurrency).map(([currency, totalMinor]) => {
          const minimumMinor = noted.minimumMinorByCurrency?.[currency];
          const paidMinor = Math.min(totalMinor, paidSinceClose(doc, source, currency, close, today));
          const leftMinor = bankMinimumLeft(doc, card.id, close, today, currency);
          const share = (minor: number) => totalMinor > 0 ? Math.min(100, (minor / totalMinor) * 100) : 0;
          const status = totalMinor === 0 ? "Nada por pagar"
            : paidMinor >= totalMinor ? "Pagado completo"
            : minimumMinor == null ? "Sin pago mínimo registrado"
            : leftMinor === 0 ? "Mínimo cubierto"
            : `Pendiente del mínimo: ${formatMoney(leftMinor!, currency)}`;
          const covered = totalMinor === 0 || paidMinor >= totalMinor || leftMinor === 0;
          return (
            <div className="bank-lane" key={currency}>
              <dl className="bank-figures">
                <div><dt>Pago total</dt><dd className="is-main"><Cifra texto={formatMoney(totalMinor, currency)} /></dd></div>
                {minimumMinor != null && <div><dt>Pago mínimo</dt><dd>{formatMoney(minimumMinor, currency)}</dd></div>}
              </dl>
              {totalMinor > 0 && (
                <div className="bank-track" role="img" aria-label={`Pagaste ${formatMoney(paidMinor, currency)} de ${formatMoney(totalMinor, currency)}. ${status}.`}>
                  <span className="bank-track-paid" style={{ width: `${share(paidMinor)}%` }} />
                  {minimumMinor != null && minimumMinor > 0 && minimumMinor < totalMinor && <i style={{ insetInlineStart: `${share(minimumMinor)}%` }} />}
                </div>
              )}
              <p className="bank-lane-foot">
                <span>{totalMinor > 0 && (paidMinor > 0 ? `Pagaste ${formatMoney(paidMinor, currency)}` : "Sin pagos desde el cierre")}</span>
                <span className={covered ? "is-covered" : undefined}>{covered && <IconConfirmed size={14} aria-hidden="true" />}{status}</span>
              </p>
            </div>
          );
        })}
        <dl className="bank-facts">
          <div><dt>Último día de pago</dt><dd>{dayMonthMaybeYear(dueOn, today)}<small className={compareISO(dueOn, today) < 0 ? "is-late" : undefined}>{dueCountdown(dueOn, today)}</small></dd></div>
          {extras.map((m) => m.kind === "expense" && (
            <div key={m.id}><dt>Diferencia registrada</dt><dd>{formatMoney(m.amountMinor, m.cardCurrency ?? card.currency)}<small>{categoryOf(m.categoryId) ?? "Sin categoría"}</small></dd></div>
          ))}
        </dl>
      </> : <p className="card-ledger-empty">{card.overdueOn
        ? "Calculado con tus registros. El banco puede cobrar más por intereses y mora."
        : "Calculado con tus registros. No incluye intereses ni comisiones."}</p>}
      {onNote && <button type="button" className="button-secondary" onClick={onNote}>{noted ? "Corregir estado del banco" : "Registrar estado del banco"}</button>}
    </section>
  );
}

/** El estado vencido que se pagó a medias, con el cierre al que pertenece. */
export const partialStatement = (doc: ProfileDocument, card: CardView, today: string) => {
  const source = doc.creditCards.find((candidate) => candidate.id === card.id);
  if (!source) return undefined;
  for (const lane of card.currencyLanes) {
    const late = overdueStatement(doc, card.id, today, lane.currency);
    if (!late?.partlyPaid) continue;
    let close = cardLastClose(source, today);
    for (let guard = 0; cardDueForClose(source, close) !== late.lastDueOn && guard < 3; guard += 1) close = cardLastClose(source, addDays(close, -1));
    return { ...late, close, currency: lane.currency, noted: cardStatementOf(source, close) != null, minimumLeftMinor: bankMinimumLeft(doc, card.id, close, today, lane.currency) };
  }
  return undefined;
};

/** Un pago parcial puede ser el mínimo, y entonces lo que falta no está
 *  vencido: sólo el estado del banco lo dice. Abre el cierre que se debe, no el
 *  último, y con el mínimo ya anotado dice cuánto falta en vez de pedirlo. */
export function PartialPaymentNotice({ doc, card, today, onNote }: { doc: ProfileDocument; card: CardView; today: string; onNote: (close: string) => void }) {
  const titleId = useId();
  const late = partialStatement(doc, card, today);
  if (!late) return null;
  /* «5 dic.» ya trae su punto: el de la oración no se repite. */
  const dueLabel = dayMonthMaybeYear(late.lastDueOn, today).replace(/\.$/, "");
  const origin = late.statements > 1
    ? `${late.statements} estados vencidos. El último venció el ${dueLabel}.`
    : `Corresponde al estado que venció el ${dueLabel}.`;
  return (
    <section className="partial-payment" aria-labelledby={titleId}>
      <IconWarning size={18} aria-hidden="true" />
      <div className="partial-payment-text">
        <strong id={titleId}>Pago pendiente: {formatMoney(late.amountMinor, late.currency)}</strong>
        <p>{late.minimumLeftMinor != null
          ? `${origin} Con ${formatMoney(late.minimumLeftMinor, late.currency)} más cubres el pago mínimo.`
          : `${origin} Si pagaste el mínimo, registra el estado del banco.`}</p>
      </div>
      {late.minimumLeftMinor == null && <button type="button" className="button-secondary" onClick={() => onNote(late.close)}>{late.noted ? "Registrar pago mínimo" : "Registrar estado del banco"}</button>}
    </section>
  );
}
