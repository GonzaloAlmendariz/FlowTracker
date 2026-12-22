/* Tarjetas › resumen del perfil personal (maqueta aprobada, 2026-09-26).
 *
 * Arriba, lo que toca pagar en el ciclo del sueldo y cuándo: una franja con
 * los días del ciclo y una marca por cada vencimiento. Debajo, una fila por
 * tarjeta: cuánto se paga y cuándo, cuánto de la línea está usada, y lo que
 * vive en ella —los gastos fijos que se le cargan y las cuotas de la casa—.
 * Tocar la fila lleva a su detalle, que sigue más abajo con sus acciones.
 * Reemplaza a «Próximas fechas» y a las seis casillas de cifras: decían lo
 * mismo en tres formas y había que bajar para ver la primera tarjeta. */
import type { ProfileDocument } from "../data/model";
import type { CardView } from "../state/views";
import { formatMoney } from "../data/money";
import { daysBetween, financialMonthKeyOf, financialMonthRange, todayISO } from "../data/dates";
import { dayMonthLabel } from "../data/format";
import { IssuerBadge, issuerMonogram } from "./TaskPrimitives";
import { cardTone } from "./CardCarousel";
import { cardDuesInCycle, dueTotalsByCurrency } from "../state/cardDues";
import { FIGURES } from "../data/figures";
import { Cifra } from "./Cifra";
import { IconAdd } from "../visual-kit/icons";

interface Due { cardId: string; label: string; color: string; date: string; currency: string; amountMinor: number; overdue: boolean }

export function CardsOverview({ doc, cards, today = todayISO(), selectedId, onSelect, onAdd }: { doc: ProfileDocument; cards: CardView[]; today?: string; selectedId?: string; onSelect: (cardId: string) => void; onAdd: () => void }) {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const cycle = financialMonthRange(financialMonthKeyOf(today, startDay), startDay);
  const span = Math.max(1, daysBetween(cycle.startDate, cycle.endDate));
  const badge = (card: CardView) => card.shortLabel ?? issuerMonogram(card.issuerName, card.name);
  /* En la franja dos tarjetas del mismo banco decían las dos «IB»: ahí manda
     el nombre de la TARJETA («SIP», «VC»), salvo que tenga abreviatura. */
  const stripLabel = (card: CardView) => {
    if (card.shortLabel) return card.shortLabel;
    const words = card.name.split(/\s+/).filter((word) => word && !/^tarjeta$/i.test(word));
    const caps = words.find((word) => word.length <= 4 && word === word.toLocaleUpperCase("es-PE") && /[A-ZÁÉÍÓÚÑ]/.test(word));
    return caps ?? words.slice(0, 2).map((word) => word[0].toLocaleUpperCase("es-PE")).join("");
  };

  // Cada vencimiento con monto del ciclo, de cualquier moneda, y los vencidos sin pagar.
  const dues: Due[] = cardDuesInCycle(cards, cycle, today).map((due) => {
    const card = cards.find((candidate) => candidate.id === due.cardId)!;
    return { ...due, label: stripLabel(card), color: card.color };
  });
  const totals = [...dueTotalsByCurrency(dues)];
  const penEntry = totals.find(([currency]) => currency === "PEN")?.[1];
  const pen = penEntry?.totalMinor ?? 0;
  const penOverdue = penEntry?.overdueMinor ?? 0;
  const others = totals.filter(([currency]) => currency !== "PEN");
  const todayAt = Math.min(100, Math.max(0, (daysBetween(cycle.startDate, today) / span) * 100));
  const at = (date: string) => Math.min(100, Math.max(0, (daysBetween(cycle.startDate, date) / span) * 100));
  /* Lo vencido de ciclos anteriores cae todo en el borde de la franja: va junto,
     como «Antes» y con cuántas tarjetas son, y no un número encima de otro. */
  const spot = (date: string) => date < cycle.startDate ? "" : date;
  const byDate = [...dues.reduce((map, due) => map.set(spot(due.date), [...(map.get(spot(due.date)) ?? []), due]), new Map<string, Due[]>())].sort(([a], [b]) => a.localeCompare(b));

  /* La fila ELIGE la tarjeta. En escritorio ancho se ve al lado; en el
     teléfono y la tableta, además, la vista baja hasta ella. */
  const open = (cardId: string) => {
    onSelect(cardId);
    if (window.matchMedia?.("(min-width: 1180px)").matches) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.requestAnimationFrame(() => document.getElementById(`card-${cardId}`)?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" }));
  };

  return (
    <section className="cards-overview" aria-label="Tus tarjetas">
      <div className="house-card cards-due">
        <div className="cards-due-head">
          <span className="house-eyebrow" title={FIGURES.aPagar.definition}>{FIGURES.aPagar.label} hasta el {dayMonthLabel(cycle.endDate)}</span>
          <strong><Cifra texto={formatMoney(pen, "PEN")} /></strong>
          {others.map(([currency, amount]) => <span key={currency} className="house-chip">+ {formatMoney(amount.totalMinor, currency)}</span>)}
          {penOverdue > 0 && <span className="house-chip is-overdue">{penOverdue === pen ? "Vencido" : `${formatMoney(penOverdue, "PEN")} vencido`}</span>}
          {others.filter(([, amount]) => amount.overdueMinor > 0).map(([currency, amount]) => <span key={`${currency}-overdue`} className="house-chip is-overdue">{formatMoney(amount.overdueMinor, currency)} vencido</span>)}
        </div>
        <div className="cards-strip" role="img" aria-label={byDate.length
          ? byDate.map(([date, list]) => `${date ? dayMonthLabel(date) : "Antes de este ciclo"}: ${list.filter((due, i) => list.findIndex((other) => other.cardId === due.cardId) === i).map((due) => `${due.label} ${list.filter((other) => other.cardId === due.cardId).map((other) => formatMoney(other.amountMinor, other.currency)).join(" y ")}${due.overdue ? " (vencido)" : ""}`).join(", ")}`).join(". ")
          : "Nada por pagar en lo que queda del ciclo"}>
          <span className="cards-strip-track" />
          <span className="cards-strip-past" style={{ width: `${todayAt}%` }} />
          <span className="cards-strip-today" style={{ left: `${todayAt}%` }}><b>Hoy</b></span>
          {byDate.map(([date, list]) => (
            <span key={date} className={`cards-strip-due ${list.some((due) => due.overdue) ? "is-overdue" : ""} ${date ? "" : "is-antes"}`.replace(/\s+/g, " ").trim()} style={{ left: `${date ? at(date) : 0}%` }}>
              <b>{date ? Number(date.slice(8)) : "Antes"}</b>
              {/* Una tarjeta en soles y dólares vence el mismo día: un nombre, no dos. */}
              {!date && new Set(list.map((due) => due.cardId)).size > 1
                ? <i className="is-count">{new Set(list.map((due) => due.cardId)).size}</i>
                : list.filter((due, i) => list.findIndex((other) => other.cardId === due.cardId) === i).map((due) => <i key={due.cardId} style={{ background: due.color }}>{due.label}</i>)}
            </span>
          ))}
          {/* Los extremos se callan cuando «Hoy» cae encima de ellos. */}
          {todayAt > 16 && <span className="cards-strip-edge is-start">{dayMonthLabel(cycle.startDate)}</span>}
          {todayAt < 84 && <span className="cards-strip-edge is-end">{dayMonthLabel(cycle.endDate)}</span>}
        </div>
      </div>

      <div className="house-card deuda-lista">
      <header>
        <h2>Tus tarjetas</h2>
        <button id="new-card" type="button" className="pill-button" onClick={onAdd}><IconAdd size={15} aria-hidden="true" /> Nueva tarjeta</button>
      </header>
      <ul className="house-list cards-rows">
        {cards.map((card) => {
          const lanes = card.currencyLanes;
          // Lo próximo que se paga: el estado vigente si tiene saldo; si no, el que viene.
          const current = lanes.filter((lane) => lane.currentMinor > 0);
          const payNow = current.length > 0;
          const shown = (payNow ? current.map((lane) => ({ currency: lane.currency, amount: lane.currentMinor }))
            : lanes.filter((lane) => lane.nextMinor > 0).map((lane) => ({ currency: lane.currency, amount: lane.nextMinor })));
          const when = payNow ? (card.overdue && card.overdueOn ? card.overdueOn : card.dueOfCurrent) : card.dueOfNext;
          const fixed = doc.recurringRules.filter((rule) => rule.deletedAt == null && rule.type === "expense" && rule.cardId === card.id);
          const houseInstallments = card.openingInstallments.filter((plan) => plan.count > 0);
          const used = card.utilizationPercent;
          return (
            <li key={card.id}>
              <button type="button" className={`cards-row ${selectedId === card.id ? "is-selected" : ""}`.trim()} aria-current={selectedId === card.id ? "true" : undefined} onClick={() => open(card.id)} aria-label={`${card.name}: ${shown.length ? shown.map((s) => formatMoney(s.amount, s.currency)).join(" y ") : "nada"} ${shown.length ? `${payNow && card.overdue ? "vencido desde" : "el"} ${dayMonthLabel(when)}` : "por pagar"}. Ver detalle`}>
                <IssuerBadge text={badge(card)} color={card.color} on={cardTone(card.colorRole).on} />
                <span className="cards-row-name"><b>{card.name}</b><small>Cierra {card.closingDay} · Paga {card.dueDay}</small></span>
                <span className="cards-row-figure">
                  {shown.length
                    ? <strong>{shown.map((s) => formatMoney(s.amount, s.currency)).join(" · ")}</strong>
                    : <strong className="is-zero">{formatMoney(0, card.currency)}</strong>}
                  <small className={payNow && card.overdue ? "is-overdue" : payNow && daysBetween(today, when) <= 7 ? "is-soon" : undefined}>{shown.length ? `${payNow && card.overdue ? "venció " : ""}${dayMonthLabel(when)}` : "sin saldo"}</small>
                </span>
                {used != null && (
                  <span className="cards-row-line">
                    <span className="house-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, used)}%`, background: card.color }} /></span>
                    <small>{Math.round(used)}% de la línea</small>
                  </span>
                )}
                {(fixed.length > 0 || houseInstallments.length > 0) && (
                  <span className="cards-row-chips">
                    {fixed.map((rule) => <span key={rule.id} className="house-chip">{rule.label} · {formatMoney(rule.amountMinor, rule.cardCurrency ?? card.currency)}{rule.dueDay ? ` · día ${rule.dueDay}` : ""}</span>)}
                    {houseInstallments.map((plan) => <span key={plan.id} className="house-chip">{plan.label} · {plan.count} {plan.count === 1 ? "cuota" : "cuotas"} de {formatMoney(plan.amountMinor, plan.currency)}{plan.forHousehold ? " · de la casa" : ""}</span>)}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      </div>
    </section>
  );
}
