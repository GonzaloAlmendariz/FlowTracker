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
import { dayMonthLabel, sinPuntoFinal } from "../data/format";
import { IssuerBadge, issuerMonogram } from "./TaskPrimitives";
import { cardTone } from "./CardCarousel";
import { cardDuesInCycle, dueTotalsByCurrency } from "../state/cardDues";
import { notYetDueMinor } from "../state/debtParts";
import { FIGURES } from "../data/figures";
import { Cifra } from "./Cifra";
import { DueLine } from "./DueLine";
import { IconAdd } from "../visual-kit/icons";
import { EstadoTag } from "./EstadoTag";
import { Medidor } from "./Medidor";
import { primeraLetra } from "../lib/letras";

interface Due { cardId: string; label: string; color: string; ink: string; date: string; currency: string; amountMinor: number; overdue: boolean; aside?: boolean }

export function CardsOverview({ doc, cards, today = todayISO(), selectedId, onSelect, onAdd, onPay }: { doc: ProfileDocument; cards: CardView[]; today?: string; selectedId?: string; onSelect: (cardId: string) => void; onAdd: () => void; /** Abre la hoja de pagar esa tarjeta. */ onPay?: (cardId: string) => void }) {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const cycle = financialMonthRange(financialMonthKeyOf(today, startDay), startDay);
  const issuer = (card: CardView) => issuerMonogram(card.issuerName, card.name);
  /* La misma miniatura en la línea y en la lista. Dos tarjetas del mismo banco
     dirían las dos «IB»: ahí manda el nombre de la TARJETA («SIP», «VC»). */
  const badge = (card: CardView) => {
    if (card.shortLabel) return card.shortLabel;
    if (!cards.some((other) => other.id !== card.id && issuer(other) === issuer(card))) return issuer(card);
    const words = card.name.split(/\s+/).filter((word) => word && !/^tarjeta$/i.test(word));
    const caps = words.find((word) => word.length <= 4 && word === word.toLocaleUpperCase("es-PE") && /[A-ZÁÉÍÓÚÑ]/.test(word));
    return caps ?? words.slice(0, 2).map((word) => primeraLetra(word).toLocaleUpperCase("es-PE")).join("");
  };

  // Cada vencimiento con monto del ciclo, de cualquier moneda, y los vencidos sin pagar.
  const all: Due[] = cardDuesInCycle(cards, cycle, today).map((due) => {
    const card = cards.find((candidate) => candidate.id === due.cardId)!;
    return { ...due, label: badge(card), color: card.color, ink: cardTone(card.colorRole).on };
  });
  /* Lo vencido en negociación se ve, pero no es lo que toca pagar (ADR-0016). */
  const dues = all.filter((due) => !due.aside);
  const aside = all.filter((due) => due.aside);
  const totals = [...dueTotalsByCurrency(dues)];
  const penEntry = totals.find(([currency]) => currency === "PEN")?.[1];
  const pen = penEntry?.totalMinor ?? 0;
  const others = totals.filter(([currency]) => currency !== "PEN");
  /* Vencido y por vencer, cada uno con sus montos y a cuántas tarjetas toca. */
  const states = [{ late: true, name: "Vencido" }, { late: false, name: "Por vencer" }].flatMap(({ late, name }) => {
    const own = dues.filter((due) => due.overdue === late).sort((a, b) => a.date.localeCompare(b.date));
    if (!own.length) return [];
    const count = new Set(own.map((due) => due.cardId)).size;
    const cardsNote = `${count} ${count === 1 ? "tarjeta" : "tarjetas"}`;
    const only = own.length === dues.length;
    return [{
      late, name,
      // En el mismo orden que el total de arriba: soles primero.
      amounts: [...dueTotalsByCurrency(own)].sort(([a], [b]) => Number(b === "PEN") - Number(a === "PEN")).map(([currency, amount]) => formatMoney(amount.totalMinor, currency)),
      note: only ? `${cardsNote}, ${late ? "desde el" : count === 1 ? "el" : "a partir del"} ${dayMonthLabel(own[0].date)}` : cardsNote
    }];
  });
  if (aside.length) states.push({ late: true, name: "En negociación", amounts: [...dueTotalsByCurrency(aside)].map(([currency, amount]) => formatMoney(amount.totalMinor, currency)), note: `vencido desde el ${sinPuntoFinal(dayMonthLabel(aside.map((due) => due.date).sort()[0]!))}` });
  const first = [...dues].sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.date.localeCompare(b.date))[0];
  const spoken = dues.length
    ? [...dues].sort((a, b) => a.date.localeCompare(b.date)).map((due) => `${dayMonthLabel(due.date)}: ${cards.find((card) => card.id === due.cardId)?.name ?? due.label} ${formatMoney(due.amountMinor, due.currency)}${due.overdue ? " (vencido)" : ""}`).join(". ")
    : "Sin pagos pendientes en este ciclo";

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
          {others.map(([currency, amount]) => <span key={currency} className="vence-otra">+ {formatMoney(amount.totalMinor, currency)}</span>)}
        </div>
        {states.length > 0 && (
          <dl className="vence-estados">
            {states.map((state) => (
              <div key={state.name} className={state.late ? "is-overdue" : undefined}>
                <dt>{state.name}</dt>
                {/* Con un solo estado su monto ES el total de arriba: no se repite. */}
                {(states.length > 1 || aside.length > 0) && state.amounts.map((amount) => <dd key={amount}>{amount}</dd>)}
                <dd className="is-nota">{state.note}</dd>
              </div>
            ))}
          </dl>
        )}
        <DueLine dues={dues} cycle={cycle} today={today} label={spoken} />
        {/* En el teléfono y la tableta el detalle, con su «Pagar tarjeta», queda
            más abajo: aquí se paga lo primero que toca sin bajar. */}
        {first && onPay && <button type="button" className="button-primary cards-due-pay" onClick={() => onPay(first.cardId)} aria-haspopup="dialog">Pagar {cards.find((card) => card.id === first.cardId)?.name}</button>}
      </div>

      <div className="house-card deuda-lista">
      <header>
        <h2>Tus tarjetas</h2>
        <button id="new-card" type="button" className="pill-button" onClick={onAdd}><IconAdd size={15} aria-hidden="true" /> Nueva tarjeta</button>
      </header>
      <ul className="house-list cards-rows">
        {cards.map((card) => {
          const lanes = card.currencyLanes;
          /* Lo próximo que se paga: primero lo vencido, con su propia fecha; si
             no, el estado vigente; y si tampoco, el que viene. */
          const late = lanes.filter((lane) => lane.overdueMinor > 0 && lane.currentMinor > 0);
          const due = lanes.filter((lane) => notYetDueMinor(lane) > 0);
          const isLate = late.length > 0;
          const shown = isLate ? late.map((lane) => ({ currency: lane.currency, amount: Math.min(lane.overdueMinor, lane.currentMinor) }))
            : due.length ? due.map((lane) => ({ currency: lane.currency, amount: notYetDueMinor(lane) }))
            : lanes.filter((lane) => lane.nextMinor > 0).map((lane) => ({ currency: lane.currency, amount: lane.nextMinor }));
          const when = isLate ? card.overdueOn ?? card.dueOfCurrent : due.length ? card.dueOfCurrent : card.dueOfNext;
          const list = (items: { currency: string; amount: number }[]) => items.map((s) => formatMoney(s.amount, s.currency)).join(" · ");
          const after = isLate && due.length ? `${list(due.map((lane) => ({ currency: lane.currency, amount: notYetDueMinor(lane) })))} el ${dayMonthLabel(card.dueOfCurrent)}` : undefined;
          const fixed = doc.recurringRules.filter((rule) => rule.deletedAt == null && rule.type === "expense" && rule.cardId === card.id);
          const houseInstallments = card.openingInstallments.filter((plan) => plan.count > 0);
          const used = card.utilizationPercent;
          return (
            <li key={card.id}>
              <button type="button" className={`cards-row ${selectedId === card.id ? "is-selected" : ""}`.trim()} aria-current={selectedId === card.id ? "true" : undefined} onClick={() => open(card.id)} aria-label={`${card.name}: ${shown.length ? shown.map((s) => formatMoney(s.amount, s.currency)).join(" y ") : "nada"} ${shown.length ? `${isLate ? "vencido desde el" : "el"} ${sinPuntoFinal(after ? `${dayMonthLabel(when)} y ${after}` : dayMonthLabel(when))}` : "por pagar"}. Ver detalle`}>
                <IssuerBadge text={badge(card)} color={card.color} on={cardTone(card.colorRole).on} />
                <span className="cards-row-name"><b>{card.name}</b><small>Cierre: {card.closingDay}. Pago: {card.dueDay}</small></span>
                <span className="cards-row-figure">
                  {shown.length
                    ? <strong>{list(shown)}</strong>
                    : <strong className="is-zero">{formatMoney(0, card.currency)}</strong>}
                  <small>{shown.length > 0 && (isLate ? <EstadoTag estado="vencido" /> : due.length > 0 && daysBetween(today, when) <= 7 ? <EstadoTag estado="por-vencer" /> : null)}<span>{shown.length ? isLate ? `desde el ${card.negotiating ? `${sinPuntoFinal(dayMonthLabel(when))}, en negociación` : dayMonthLabel(when)}` : `se paga el ${dayMonthLabel(when)}` : "sin saldo"}</span></small>
                  {after && <small>{after}</small>}
                </span>
                {used != null && (
                  <span className="cards-row-line">
                    <Medidor spent={used} total={100} color={card.color} />
                    <small>{Math.round(used)}% de la línea</small>
                  </span>
                )}
                {(fixed.length > 0 || houseInstallments.length > 0) && (
                  <span className="cards-row-chips">
                    {fixed.map((rule) => <span key={rule.id} className="house-chip">{rule.label}, {formatMoney(rule.amountMinor, rule.cardCurrency ?? card.currency)}{rule.dueDay ? ` cada día\u00a0${rule.dueDay}` : " al mes"}</span>)}
                    {houseInstallments.map((plan) => <span key={plan.id} className="house-chip">{plan.label}: {plan.count} {plan.count === 1 ? "cuota" : "cuotas"} de {formatMoney(plan.amountMinor, plan.currency)}{plan.forHousehold ? ", de la casa" : ""}</span>)}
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
