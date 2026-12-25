/* Deudas › Tarjetas: en qué mes se paga lo que ya debes. Una barra por mes,
 * apilada con el color de cada tarjeta. La suma de las barras es la deuda. */
import { useMemo, type CSSProperties } from "react";
import type { ProfileDocument } from "../data/model";
import type { CardView } from "../state/views";
import { moneyLens } from "../data/figures";
import { formatMoney } from "../data/money";
import { todayISO } from "../data/dates";
import { debtCalendar } from "../state/debtCalendar";

export interface MonthBar {
  key: string;
  label: string;
  totalMinor: number;
  /** Lo que dice la barra a quien no la ve. */
  reading: string;
  parts: { key: string; minor: number; color: string }[];
}

/** Una barra por mes con su cifra encima. Llena el alto que le den. */
export function MonthBars({ months }: { months: MonthBar[] }) {
  const top = Math.max(1, ...months.map((month) => month.totalMinor));
  const peak = months.findIndex((month) => month.totalMinor === top);
  /* Con muchos meses, en el teléfono las cifras no caben una al lado de otra:
     ahí quedan la primera y la más alta. */
  const tight = months.length > 7;
  return (
    <ol className="deuda-meses-barras" style={{ "--meses": months.length } as CSSProperties}>
      {months.map((month, index) => (
        <li key={month.key} aria-label={`${month.label}: ${month.reading}`}>
          <b className={`${month.totalMinor > 0 ? "" : "is-zero"} ${tight && index !== 0 && index !== peak ? "is-extra" : ""}`.trim() || undefined}>{Math.round(month.totalMinor / 100).toLocaleString("es-PE")}</b>
          <span className="deuda-meses-barra" aria-hidden="true">
            <span style={{ blockSize: `${(month.totalMinor / top) * 100}%` }}>
              {month.parts.map((part) => <i key={part.key} style={{ flexGrow: part.minor, background: part.color }} />)}
            </span>
          </span>
          <small>{month.label}</small>
        </li>
      ))}
    </ol>
  );
}

export function DebtCalendar({ doc, cards, today = todayISO() }: { doc: ProfileDocument; cards: CardView[]; today?: string }) {
  const lens = useMemo(() => moneyLens(doc, "PEN"), [doc]);
  const calendar = useMemo(() => debtCalendar(lens, today), [lens, today]);
  const cardOf = new Map(cards.map((card) => [card.id, card]));
  const used = cards.filter((card) => calendar.months.some((month) => month.parts.some((part) => part.cardId === card.id)));
  /* La marca de estimado sólo si de verdad se convirtió algo. */
  const estimate = cards.some((card) => card.currencyLanes.some((lane) => lane.currency !== lens.currency && lane.debtMinor > 0)) ? lens.estimateShort : undefined;
  const money = (minor: number) => formatMoney(minor, lens.currency);
  return (
    <section className="house-card deuda-meses" aria-label="Pagos de la deuda por mes">
      <header>
        <h2>Pagos por mes</h2>
        <span>{calendar.totalMinor > 0 ? <>Total <strong>{money(calendar.totalMinor)}</strong></> : "Sin deuda en tarjetas"}</span>
      </header>
      <MonthBars months={calendar.months.map((month) => ({
        key: month.month,
        label: month.label,
        totalMinor: month.totalMinor,
        reading: month.totalMinor > 0 ? month.parts.map((part) => `${cardOf.get(part.cardId)?.name ?? "Tarjeta"} ${money(part.amountMinor)}`).join(", ") : "nada",
        parts: month.parts.map((part) => ({ key: part.cardId, minor: part.amountMinor, color: cardOf.get(part.cardId)?.color ?? "var(--deuda-ahora)" }))
      }))} />
      {(used.length > 1 || calendar.laterMinor > 0 || calendar.asideMinor > 0 || estimate) && (
        <footer>
          {used.length > 1 && used.map((card) => <span key={card.id} className="deuda-llave"><i style={{ background: card.color }} aria-hidden="true" />{card.name}</span>)}
          {calendar.laterMinor > 0 && <span>Después: {money(calendar.laterMinor)}</span>}
          {calendar.asideMinor > 0 && <span>En negociación: {money(calendar.asideMinor)}</span>}
          {estimate && <span>{estimate}</span>}
        </footer>
      )}
    </section>
  );
}
