// Governed financial calendar shared by Inicio and its Living Kit specimen. It surfaces
// credit due dates, strong-spend days and income days for the selected month. Peru
// wall-clock today. Presentational and accessible (roving grid + exact text summary).

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { motion } from "motion/react";
import { EASE_OUT, MOTION_DURATION, useMotionReduced } from "./Motion";
import { cardViews } from "../state/views";
import { activeCurrencies, cardCloseOfMonth, cardDueForClose, cardPaymentsAhead } from "../data/selectors";
import { plannedInRange } from "../data/plannedDates";
import { heatCuts, heatLevel } from "../data/heatLevels";
import { formatMoney, NO_FIGURE } from "../data/money";
import { currency, displayCategories, displayTransactions } from "../state/display";
import { addDays, addMonths, compareISO, datesInRange, dayOfMonth, financialMonthToDate, isWithinRange, localNoon, monthKeyOf, todayISO } from "../data/dates";
import { dayMonthLabel } from "../data/format";
import type { ProfileDocument } from "../data/model";
import { KIT_CALENDAR_GEOMETRY } from "../visual-kit/foundations";
import { IconCard, IconInflow, IconOutflow, IconTransactions } from "../visual-kit/icons";
import { Glifo } from "./Glifo";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const fullDateFmt = new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long" });
/* La celda del calendario redondea a soles ENTEROS, no a un decimal.
 *
 * Con un decimal, S/ 6.70 se imprimía «S/ 6.7»: ni compacto ni correcto, y
 * la única cifra de toda la app escrita con un solo centavo. Una celda de
 * ~50 px no admite «S/ 500.00», así que la compactación hace falta; lo que
 * no puede es recortar el centavo a la mitad. El importe EXACTO no se
 * pierde: vive en el nombre accesible de la celda (`dayAria`) y en la
 * lectura del día, que dice entradas, gastos y balance sin redondear. */
const compactNumber = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 0 });
const compactThousands = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 1 });
const sentenceCase = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);
/* La marca de la celda: la cifra SIN moneda y entera —«−16», «+500», «1.2k»—,
   con su signo, que es lo que la lee sin leyenda. El importe exacto sigue en
   el nombre accesible y en la lectura del día. */
const cellFigure = (value: number): string => !Number.isFinite(value) ? NO_FIGURE
  : value >= 1000 ? `${compactThousands.format(value / 1000)}k` : compactNumber.format(value);

const gridForRange = (startDate: string, endDate: string): string[] => {
  const start = localNoon(startDate);
  const mondayOffset = (start.getDay() + 6) % 7;
  const gridStart = addDays(startDate, -mondayOffset);
  // Las semanas que toca el ciclo, y ninguna más: una fila entera de otro mes
  // no dice nada y empujaba el detalle fuera de la pantalla.
  const weeks = Math.ceil((datesInRange(startDate, endDate).length + mondayOffset) / 7);
  return datesInRange(gridStart, addDays(gridStart, weeks * 7 - 1));
};

/** Lo gastado cada día, en una moneda. Una devolución resta: el día puede quedar en negativo. */
export const spendingByDay = (doc: ProfileDocument, range: { startDate: string; endDate: string }, money = "PEN"): Map<string, number> => {
  const days = new Map<string, number>();
  for (const transaction of displayTransactions(doc)) {
    if (transaction.type === "expense" && transaction.currency === money && isWithinRange(transaction.date, range)) days.set(transaction.date, Math.round(((days.get(transaction.date) ?? 0) + (transaction.refund ? -transaction.amount : transaction.amount)) * 100) / 100);
  }
  return days;
};

/** Una fecha de otro libro o una expectativa: el aporte a la casa, un gasto fijo
 *  o un cobro que todavía no llega. */
export interface CalendarEvent { date: string; label: string; kind: "casa" | "fijo" | "cobro" | "junta"; amountMinor?: number; currency?: string; open?: true }
const EVENT_WORD: Record<CalendarEvent["kind"], string> = { casa: "Casa", fijo: "Fijo", cobro: "Cobro", junta: "Junta" };

export function FinancialCalendar({ doc, monthKey, expanded = false, events = [], money = "PEN" }: { doc: ProfileDocument; monthKey: string; expanded?: boolean; events?: CalendarEvent[]; money?: string }) {
  const today = todayISO();
  const period = financialMonthToDate(monthKey, doc.preferences.startDayOfMonth ?? 1, today);
  const defaultFocusDay = isWithinRange(today, period) ? today : period.startDate;
  const [hover, setHover] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState(defaultFocusDay);
  const [focusDay, setFocusDay] = useState(defaultFocusDay);
  const dayRefs = useRef(new Map<string, HTMLButtonElement>());
  const reduced = useMotionReduced();
  useEffect(() => {
    setHover(null);
    setSelectedDay(defaultFocusDay);
    setFocusDay(defaultFocusDay);
  }, [defaultFocusDay]);
  const txs = displayTransactions(doc).filter((transaction) => transaction.currency === money && isWithinRange(transaction.date, period));
  const categories = displayCategories(doc);
  const categoryById = new Map(categories.map((category) => [category.id, category.name]));
  const colorById = new Map(categories.map((category) => [category.id, category.color]));
  const emojiById = new Map(categories.map((category) => [category.id, category.emoji]));
  const spendByDay = spendingByDay(doc, period, money);
  const incomeByDay = new Map<string, number>();
  txs.forEach((t) => {
    if (t.type === "income") incomeByDay.set(t.date, (incomeByDay.get(t.date) ?? 0) + t.amount);
  });
  const spends = [...spendByDay.values()].filter((value) => value > 0);
  const avg = spends.length ? spends.reduce((a, b) => a + b, 0) / spends.length : 0;
  const cuts = heatCuts(spends);
  const m = (major: number) => money === "PEN" ? currency.format(major) : formatMoney(Math.round(major * 100), money);
  // "desfase": a day that spends more than a full day's budget allowance
  // (monthly budget ÷ days in the financial period). Falls back to 1.8× its daily average.
  // El límite del mes está en soles: con el calendario en dólares no hay con qué comparar.
  const monthlyBudget = money === "PEN" ? (doc.preferences.monthlyExpenseBudgetMinor ?? 0) / 100 : 0;
  const periodDates = datesInRange(period.startDate, period.endDate);
  const daysInMonth = periodDates.length;
  const dailyAllowance = monthlyBudget > 0 ? monthlyBudget / daysInMonth : 0;
  const strong = dailyAllowance > 0 ? dailyAllowance : avg * 1.8;

  // Credit-card due days across every calendar month touched by this financial period.
  const due = new Map<string, string[]>();
  /** Lo que se paga ese día por tarjeta, en su moneda, si todavía viene. */
  const dueAmounts = new Map<string, string>();
  /* Y los CIERRES de facturación, que el calendario callaba (Gonzalo,
     2026-09-22: «debe distinguir mejor las fechas de facturación de las de
     pago»). Se distinguen con palabras —«Pago», «Cierre»— y no con colores;
     el color de la tarjeta sólo dice CUÁL, en el subrayado. */
  const closing = new Map<string, string[]>();
  const cardColor = new Map<string, string>();
  const calendarMonths = [...new Set(periodDates.map(monthKeyOf))];
  cardViews(doc).forEach((c) => cardColor.set(c.name, c.color));
  /* La fecha de pago sale del estado que se paga, no del mes en que cae: si los
     días cambiaron en noviembre, lo que cerró en octubre conserva su fecha. */
  const statementMonths = [...new Set([-2, -1].map((offset) => addMonths(`${calendarMonths[0]}-01`, offset).slice(0, 7)).concat(calendarMonths))];
  doc.creditCards.filter((card) => card.deletedAt == null).forEach((card) => statementMonths.forEach((month) => {
    const close = cardCloseOfMonth(card, month);
    if (isWithinRange(close, period)) closing.set(close, [...(closing.get(close) ?? []), card.name]);
    const date = cardDueForClose(card, close);
    if (isWithinRange(date, period)) due.set(date, [...(due.get(date) ?? []), card.name]);
  }));
  doc.creditCards.filter((card) => card.deletedAt == null).forEach((card) => {
    const totals = new Map<string, string[]>();
    for (const code of activeCurrencies(doc)) for (const payment of cardPaymentsAhead(doc, card, today, code)) {
      totals.set(payment.date, [...(totals.get(payment.date) ?? []), formatMoney(payment.amountMinor, code)]);
    }
    totals.forEach((amounts, date) => dueAmounts.set(`${date}|${card.name}`, amounts.join(" y ")));
  });

  /* Lo que el calendario callaba (Gonzalo, 2026-09-26): el aporte a la casa y
     los gastos fijos con día —Claude el 4—. Con palabras, como «Pago» y
     «Cierre»: él pidió palabras y no puntos con leyenda (2026-09-22). */
  const planned = new Map<string, CalendarEvent[]>();
  const addPlanned = (event: CalendarEvent) => { if (isWithinRange(event.date, period)) planned.set(event.date, [...(planned.get(event.date) ?? []), event]); };
  events.forEach(addPlanned);
  // Lo ya registrado se ve como movimiento del día; aquí sólo lo que falta.
  plannedInRange(doc, period, today).forEach(addPlanned);

  const grid = gridForRange(period.startDate, period.endDate);
  const inMonthDays = periodDates;
  const strongDays = [...spendByDay.entries()].filter(([, v]) => v >= strong && v > 0);
  const inspectedDay = hover ?? selectedDay;
  const payments = [...due.keys()].some((date) => compareISO(date, today) > 0) || [...planned].some(([date, entries]) => compareISO(date, today) > 0 && entries.some((event) => event.kind !== "cobro"));
  const inspectedTransactions = txs.filter((transaction) => transaction.date === inspectedDay);
  const inspectedSpend = spendByDay.get(inspectedDay) ?? 0;
  const inspectedIncome = incomeByDay.get(inspectedDay) ?? 0;
  const inspectedBalance = inspectedIncome - inspectedSpend;
  const inspectedDue = due.get(inspectedDay) ?? [];
  const inspectedClosing = closing.get(inspectedDay) ?? [];
  const inspectedPlanned = planned.get(inspectedDay) ?? [];
  const inspectedEmpty = inspectedTransactions.length + inspectedDue.length + inspectedClosing.length + inspectedPlanned.length === 0;
  /* Lo que sigue al día elegido: el sitio que sobraba bajo el detalle dice qué viene. */
  const upcoming = [
    ...[...due].flatMap(([date, names]) => names.map((name) => ({ date, label: `Pago de ${name}`, amount: dueAmounts.get(`${date}|${name}`) }))),
    ...[...planned].flatMap(([date, entries]) => entries.map((event) => ({ date, label: event.kind === "casa" ? "Aporte a la casa" : event.label, amount: event.amountMinor ? formatMoney(event.amountMinor, event.currency ?? "PEN") : event.open ? "Por definir" : undefined }))),
    ...[...closing].flatMap(([date, names]) => names.map((name) => ({ date, label: `Cierre de ${name}`, amount: undefined })))
  ].filter((entry) => compareISO(entry.date, inspectedDay) > 0 && compareISO(entry.date, today) >= 0).sort((a, b) => compareISO(a.date, b.date)).slice(0, 5);

  const moveFocus = (iso: string, delta: number | "first" | "last") => {
    const current = inMonthDays.indexOf(iso);
    const targetIndex = delta === "first" ? 0 : delta === "last" ? inMonthDays.length - 1 : current + delta;
    const target = inMonthDays[targetIndex];
    if (!target) return;
    setFocusDay(target);
    setSelectedDay(target);
    queueMicrotask(() => dayRefs.current.get(target)?.focus());
  };

  const onDayKeyDown = (event: KeyboardEvent<HTMLButtonElement>, iso: string) => {
    const moves: Partial<Record<string, number | "first" | "last">> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: "first",
      End: "last"
    };
    const move = moves[event.key];
    if (move == null) return;
    event.preventDefault();
    moveFocus(iso, move);
  };

  const dayAria = (iso: string): string => {
    const parts: string[] = [dayOfMonth(iso).toString()];
    if (spendByDay.get(iso)! < 0) parts.push(`devolución ${m(-spendByDay.get(iso)!)}`);
    if (spendByDay.get(iso)! > 0) parts.push(`gasto ${m(spendByDay.get(iso)!)}${spendByDay.get(iso)! >= strong ? " (fuerte)" : ""}`);
    if (incomeByDay.get(iso)) parts.push(`ingreso ${m(incomeByDay.get(iso)!)}`);
    if (due.get(iso)) parts.push(`pago de ${due.get(iso)!.join(", ")}`);
    if (closing.get(iso)) parts.push(`cierre de facturación de ${closing.get(iso)!.join(", ")}`);
    if (planned.get(iso)) parts.push(planned.get(iso)!.map((event) => event.kind === "casa" ? "aporte a la casa" : event.kind === "cobro" ? `cobro previsto ${event.label}` : event.kind === "junta" ? event.label : `gasto fijo ${event.label}`).join(", "));
    if (iso === today) parts.push("hoy");
    return parts.join(", ");
  };

  return (
    <div className={`ov-calendar ${expanded ? "is-expanded" : ""}`}>
      <div className="ov-cal-weekdays" aria-hidden="true">{WEEKDAYS.map((w, i) => <span key={i} data-short={w[0]}>{w}</span>)}</div>
      <motion.div className="ov-cal-grid" role="grid" aria-label="Días clave del mes" key={monthKey} initial={reduced ? false : { opacity: 0, y: KIT_CALENDAR_GEOMETRY.revealOffset }} animate={{ opacity: 1, y: 0 }} transition={{ duration: MOTION_DURATION.panel, ease: EASE_OUT }}>
        {grid.map((iso) => {
          const inMonth = isWithinRange(iso, period);
          const isFuture = compareISO(iso, today) > 0;
          const spend = spendByDay.get(iso) ?? 0;
          const isStrong = spend >= strong && spend > 0;
          const hasDue = due.has(iso);
          const hasClosing = closing.has(iso);
          // Lo que entró ese día: el ingreso, y la devolución que supera al gasto.
          const entered = (incomeByDay.get(iso) ?? 0) + Math.max(0, -spend);
          /* Una sola marca por día, legible sin leyenda (Gonzalo, 2026-09-22:
             «puntos de colores y una leyenda no se ve bien»): el gasto con su
             signo; si no hubo gasto, el ingreso; y el pago de tarjeta con un
             ícono de tarjeta, que dice lo que es por su forma. */
          const contents = <>
              <span className="ov-cal-day-head">
                <span className="ov-cal-num">{dayOfMonth(iso)}</span>
              </span>
              {inMonth && (spend > 0 || entered > 0) && (
                <span className="ov-cal-values" aria-hidden="true">
                  {spend > 0
                    ? <span className="is-expense">−{cellFigure(spend)}</span>
                    : <span className="is-income">+{cellFigure(entered)}</span>}
                </span>
              )}
              {/* Si el mismo día paga una tarjeta y cierra otra, las dos
                  palabras, una bajo la otra: «2 fechas» no cabía en 36 px y
                  además no decía cuáles. */}
              {inMonth && hasDue && (
                <span className="ov-cal-event is-due" aria-hidden="true" style={{ ["--event-hue" as string]: cardColor.get(due.get(iso)![0]) ?? "var(--color-ink-muted)" } as CSSProperties}>Pago</span>
              )}
              {inMonth && planned.has(iso) && (
                <span className={`ov-cal-event is-planned is-${planned.get(iso)![0].kind}`} aria-hidden="true">{EVENT_WORD[planned.get(iso)![0].kind]}</span>
              )}
              {inMonth && hasClosing && (
                <span className="ov-cal-event is-closing" aria-hidden="true" style={{ ["--event-hue" as string]: cardColor.get(closing.get(iso)![0]) ?? "var(--color-ink-muted)" } as CSSProperties}>Cierre</span>
              )}
            </>;
          if (!inMonth) return <span key={iso} role="gridcell" className="ov-cal-day muted" aria-hidden="true">{contents}</span>;
          return (
            <button
              key={iso}
              ref={(node) => { if (node) dayRefs.current.set(iso, node); else dayRefs.current.delete(iso); }}
              type="button"
              role="gridcell"
              tabIndex={focusDay === iso ? 0 : -1}
              aria-label={dayAria(iso)}
              aria-selected={selectedDay === iso}
              data-tono={spend > 0 ? heatLevel(spend, cuts) : undefined}
              className={`ov-cal-day ${isFuture && (hasDue || (planned.get(iso) ?? []).some((event) => event.kind !== "cobro")) ? "has-payment" : ""} ${iso === today ? "today" : ""} ${isFuture ? "future" : ""} ${spend > 0 ? "has-spend" : ""} ${isStrong ? "strong" : ""} ${hover === iso ? "is-hover" : ""} ${selectedDay === iso ? "selected" : ""}`}
              onFocus={() => { setFocusDay(iso); setSelectedDay(iso); }}
              onClick={() => setSelectedDay(iso)}
              onKeyDown={(event) => onDayKeyDown(event, iso)}
              /* Sólo el ratón «pasa por encima». En el teléfono el toque emulaba
                 un mouseenter que dejaba el día encendido y le ganaba al
                 seleccionado en el inspector. */
              onPointerEnter={(event) => { if (event.pointerType === "mouse") setHover(iso); }}
              onPointerLeave={(event) => { if (event.pointerType === "mouse") setHover(null); }}
            >{contents}</button>
          );
        })}
      </motion.div>
      {cuts && <p className="summary-legend ov-cal-legend">
        <span><i data-tono="1" aria-hidden="true" />Hasta {compactNumber.format(cuts[0])}</span>
        <span><i data-tono="2" aria-hidden="true" />Hasta {compactNumber.format(cuts[1])}</span>
        <span><i data-tono="3" aria-hidden="true" />Más de {compactNumber.format(cuts[1])}</span>
        {payments && <span><i className="is-payment" aria-hidden="true" />Pago previsto</span>}
      </p>}
      <aside className="ov-cal-inspector" aria-label={`Detalle del ${fullDateFmt.format(localNoon(inspectedDay))}`}>
        <header className="ov-cal-inspector-head">
          <h3>{sentenceCase(fullDateFmt.format(localNoon(inspectedDay)))}</h3>
          {inspectedTransactions.length > 0 && <span>{inspectedTransactions.length} {inspectedTransactions.length === 1 ? "movimiento" : "movimientos"}</span>}
        </header>

        {/* Sin movimientos no hay totales que mostrar (2026-12-23): tres rayas
            y dos avisos de «sin movimientos» decían lo mismo cinco veces. */}
        {inspectedTransactions.length > 0 && <dl className="ov-cal-day-totals">
          {inspectedIncome !== 0 && <div><dt>Ingresos</dt><dd className="is-income">{m(inspectedIncome)}</dd></div>}
          {inspectedSpend !== 0 && <div><dt>{inspectedSpend > 0 ? "Gastos" : "Devoluciones"}</dt><dd className={inspectedSpend > 0 ? "is-expense" : "is-income"}>{m(Math.abs(inspectedSpend))}</dd></div>}
          {inspectedIncome !== 0 && inspectedSpend !== 0 && <div data-flow={inspectedBalance > 0 ? "positive" : inspectedBalance < 0 ? "negative" : "neutral"}><dt>Neto del día</dt><dd>{m(inspectedBalance)}</dd></div>}
        </dl>}

        <ul className="ov-cal-ledger" aria-label="Movimientos y pagos del día">
          {inspectedTransactions.slice(0, 4).map((transaction) => {
            const enters = transaction.type === "income" || Boolean(transaction.refund);
            const MovementIcon = enters ? IconInflow : IconOutflow;
            return (
              <li key={transaction.id}>
                <span className={`ov-cal-ledger-icon ${emojiById.get(transaction.categoryId) ? "is-emoji" : ""}`.trim()} data-kind={transaction.type} style={{ "--tono": colorById.get(transaction.categoryId) } as CSSProperties}>{emojiById.get(transaction.categoryId) ? <Glifo emoji={emojiById.get(transaction.categoryId)} /> : <MovementIcon size={15} aria-hidden="true" />}</span>
                <span className="ov-cal-ledger-copy"><strong>{transaction.description}</strong><small>{categoryById.get(transaction.categoryId) ?? (transaction.type === "income" ? "Ingreso" : "Gasto")}</small></span>
                <strong className={`ov-cal-ledger-amount ${enters ? "is-income" : "is-expense"}`}>{enters ? "+" : "−"}{m(transaction.amount)}</strong>
              </li>
            );
          })}
          {inspectedDue.map((cardName) => (
            <li key={`due-${cardName}`}>
              <span className="ov-cal-ledger-icon is-due"><IconCard size={15} aria-hidden="true" /></span>
              <span className="ov-cal-ledger-copy"><strong>Pago de tarjeta</strong><small>{cardName}</small></span>
              <span className="ov-cal-ledger-status">{dueAmounts.get(`${inspectedDay}|${cardName}`) ?? (compareISO(inspectedDay, today) >= 0 ? "Sin monto" : "")}</span>
            </li>
          ))}
          {inspectedPlanned.map((event) => (
            <li key={`plan-${event.kind}-${event.label}`}>
              <span className={`ov-cal-ledger-icon is-${event.kind}`}><IconCalendarGlyph kind={event.kind} /></span>
              <span className="ov-cal-ledger-copy"><strong>{event.kind === "casa" ? "Aporte a la casa" : event.label}</strong><small>{event.kind === "casa" ? "Tu parte del ciclo" : event.kind === "cobro" ? "Cobro previsto" : event.kind === "junta" ? "Junta" : "Gasto fijo"}</small></span>
              <span className="ov-cal-ledger-status">{event.amountMinor ? formatMoney(event.amountMinor, event.currency ?? "PEN") : event.open ? "Por definir" : "Programado"}</span>
            </li>
          ))}
          {inspectedClosing.map((cardName) => (
            <li key={`close-${cardName}`}>
              <span className="ov-cal-ledger-icon is-closing"><IconTransactions size={15} aria-hidden="true" /></span>
              <span className="ov-cal-ledger-copy"><strong>Cierre de facturación</strong><small>{cardName}</small></span>
              
            </li>
          ))}
          {inspectedEmpty && <li className="is-empty">Sin movimientos ni pagos</li>}
          {inspectedTransactions.length > 4 && <li className="is-more">+{inspectedTransactions.length - 4} {inspectedTransactions.length === 5 ? "movimiento" : "movimientos"} más</li>}
        </ul>

        {inspectedSpend > 0 && inspectedSpend >= strong && (
          <p className="ov-cal-note">{dailyAllowance > 0 ? `Supera el promedio diario del presupuesto (${m(dailyAllowance)}).` : "Supera el gasto promedio de tus otros días."}</p>
        )}
        {upcoming.length > 0 && (
          <section className="ov-cal-upcoming" aria-label="Próximas fechas">
            <h4>Próximas fechas</h4>
            <ul>
              {upcoming.map((entry) => (
                <li key={`${entry.date}-${entry.label}`}>
                  <button type="button" onClick={() => { setSelectedDay(entry.date); setFocusDay(entry.date); }}>
                    <time dateTime={entry.date}>{dayMonthLabel(entry.date)}</time><span>{entry.label}</span>{entry.amount && <b>{entry.amount}</b>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {/* La lectura del día para quien no la ve: en pantalla ya está arriba. */}
        <p className="ov-cal-summary sr-only" aria-live="polite">
          {[
            dayMonthLabel(inspectedDay),
            inspectedSpend ? `${inspectedSpend > 0 ? "gasto" : "devolución"} ${m(Math.abs(inspectedSpend))}` : "",
            inspectedIncome ? `ingreso ${m(inspectedIncome)}` : "",
            inspectedPlanned.length ? inspectedPlanned.map((event) => event.kind === "casa" ? "aporte a la casa" : event.label).join(", ") : "",
            inspectedDue.length ? `pago ${inspectedDue.join(", ")}` : "",
            inspectedClosing.length ? `cierre ${inspectedClosing.join(", ")}` : "",
            inspectedEmpty ? "sin movimientos" : ""
          ].filter(Boolean).join(", ")}
        </p>
      </aside>
      <ul className="sr-only">
        {[...due.entries()].map(([iso, names]) => <li key={`d${iso}`}>{dayOfMonth(iso)}: pago de {names.join(", ")}</li>)}
        {[...closing.entries()].map(([iso, names]) => <li key={`c${iso}`}>{dayOfMonth(iso)}: cierre de facturación de {names.join(", ")}</li>)}
        {strongDays.map(([iso, v]) => <li key={`s${iso}`}>{dayOfMonth(iso)}: gasto alto {m(v)}</li>)}
      </ul>
    </div>
  );
}

const IconCalendarGlyph = ({ kind }: { kind: CalendarEvent["kind"] }) => <Glifo emoji={kind === "casa" ? "🏡" : kind === "cobro" ? "💼" : kind === "junta" ? "🤝" : "🧾"} />;

/** Exact professional calendar surface consumed by Inicio and reviewed in the Visual Kit. */
export function FinancialCalendarInstrument({ doc, monthKey, movementCount, events }: { doc: ProfileDocument; monthKey: string; movementCount: number; events?: CalendarEvent[] }) {
  const period = financialMonthToDate(monthKey, doc.preferences.startDayOfMonth ?? 1);
  const activeDays = new Set(displayTransactions(doc).filter((movement) => isWithinRange(movement.date, period)).map((movement) => movement.date)).size;
  return (
    <DomainPanel className="financial-calendar-instrument" aria-label="Calendario financiero del mes">
      <PanelHeading title="Calendario">
        <span className="financial-calendar-count">{movementCount === 0 ? "Sin movimientos" : `${movementCount} movimiento${movementCount === 1 ? "" : "s"} en ${activeDays} día${activeDays === 1 ? "" : "s"}`}</span>
      </PanelHeading>
      <div className="financial-calendar-body">
        <FinancialCalendar doc={doc} monthKey={monthKey} expanded events={events} />
      </div>
    </DomainPanel>
  );
}
