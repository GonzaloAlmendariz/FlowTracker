/* La tarjeta elegida, en una sola superficie: cuánto debes y en qué partes,
 * cuánto de la línea usas y cómo viene la deuda. Antes eran tres cajas una
 * dentro de otra y la misma deuda salía escrita cuatro veces. */
import type { CSSProperties } from "react";
import type { ProfileDocument } from "../data/model";
import type { CardView, CardCurrencyView } from "../state/views";
import { todayISO } from "../data/dates";
import { dateLong, withDate } from "../data/format";
import { dateLabel } from "../state/display";
import { changeSentence, monthEnds, TrendArea } from "./HomeSummary";
import { formatMoney } from "../data/money";
import { DEBT_PART_COLOR, debtParts, type DebtPart } from "../state/debtParts";
import { ProgressTrack } from "./ProgressTrack";
import { MontoQueCambia } from "./RollingMoney";

const swatch = (color: string) => ({ "--parte": color }) as CSSProperties;

const partNote = (part: DebtPart): string => {
  const date = withDate(dateLabel, part.date);
  if (part.key === "vencido") return `desde el ${date}${part.aside ? ", en negociación" : ""}`;
  if (part.amountMinor <= 0) return part.key === "luego" ? "sin cuotas pendientes" : part.key === "mes" ? "sin pagos" : "sin deuda";
  return part.key === "luego" ? `después del ${date}` : `se paga el ${date}`;
};

function Lane({ card, lane, several }: { card: CardView; lane: CardCurrencyView; several: boolean }) {
  const parts = debtParts(card, lane);
  const filled = parts.filter((part) => part.amountMinor > 0);
  return (
    <section className="credit-currency-lane deuda-carril" aria-labelledby={`${card.id}-${lane.currency}-title`}>
      {/* Con una sola moneda el total ya está en la cara de la tarjeta. */}
      <header className={several ? "credit-currency-head" : "sr-only"}>
        <strong id={`${card.id}-${lane.currency}-title`}>{!several ? "Deuda total" : lane.currency === "PEN" ? "Deuda en soles" : "Deuda en dólares"}</strong>
        <MontoQueCambia text={lane.debtLabel} cifra />
      </header>
      {filled.length > 0 && <div className="deuda-barra" aria-hidden="true">{filled.map((part) => <i key={part.key} style={{ flexGrow: part.amountMinor, background: DEBT_PART_COLOR[part.key] }} />)}</div>}
      {/* Las casillas SUMAN la deuda de arriba, y cada una dice cuándo se
          paga: «este mes» y «el próximo» pueden distar un mes entero. «Más
          adelante» y no «cuotas»: no siempre son cuotas. */}
      <div className="credit-figures" data-partes={parts.length}>
        {parts.map((part) => (
          <div key={part.key} data-parte={part.key} style={swatch(DEBT_PART_COLOR[part.key])}>
            <span>{part.label}</span>
            <MontoQueCambia as="strong" text={formatMoney(part.amountMinor, lane.currency)} />
            <small className={part.key === "vencido" ? "tone-bad-text" : undefined}>{partNote(part)}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

export function CardDebt({ card }: { card: CardView }) {
  return <div className="credit-currency-lanes">{card.currencyLanes.map((lane) => <Lane key={lane.currency} card={card} lane={lane} several={card.currencyLanes.length > 1} />)}</div>;
}

export function CardLine({ card }: { card: CardView }) {
  const over = (card.utilization ?? 0) > 1;
  if (card.limitMinor <= 0) return (
    <section className="deuda-linea" aria-label={`Línea de crédito de ${card.name}`}>
      <header><h3>Línea de crédito</h3><span>Sin registrar</span></header>
    </section>
  );
  return (
    <section className="deuda-linea" aria-label={`Línea de crédito de ${card.name}`}>
      <header>
        <h3>Línea usada{card.utilizationPercent != null && <b>{card.utilizationPercent}%</b>}</h3>
        <span><MontoQueCambia as="strong" text={card.availableLabel} /> {card.estimatedSharedLine ? "disponible estimado" : "disponible"} de {card.limitLabel}</span>
      </header>
      {card.utilizationPercent != null
        ? <ProgressTrack label={`Línea usada de ${card.name}`} percent={card.utilizationPercent} color={over ? "var(--color-data-outflow)" : card.color} valueText={`${card.utilizationPercent}% de la línea compartida utilizado${over ? ", sobre la línea" : ""}`} />
        : <p>Agrega un tipo de cambio en Ajustes para calcular la línea disponible.</p>}
      {card.estimatedSharedLine && card.fxAsOf && <p>Conversión estimada con tu tipo de cambio del {dateLong(card.fxAsOf)}.</p>}
    </section>
  );
}

/* Cómo viene la deuda: la frase arriba y el dibujo debajo. */
export function CardTrend({ doc, card }: { doc: ProfileDocument; card: CardView }) {
  const lanes = card.currencyLanes.filter((lane) => lane.debtTrend.some((value) => value > 0));
  if (lanes.length === 0) return null;
  return (
    <section className="deuda-evolucion" aria-label={`Evolución de la deuda de ${card.name}`}>
      {lanes.map((lane) => {
        const ends = monthEnds(todayISO(), lane.debtTrend.length, doc.preferences.startDayOfMonth ?? 1);
        const points = lane.debtTrend.map((minor, i) => ({ label: ends[i].label, asOf: ends[i].asOf, minor })).filter((point) => point.asOf >= card.openingAsOf);
        const change = changeSentence(points, lane.currency, "Tu deuda", false);
        return (
          <div key={lane.currency}>
            <p>{change.text}</p>
            <TrendArea points={points} tone={change.tone} currency={lane.currency} label={`Deuda en ${lane.currency} de ${card.name} en los últimos 6 meses. ${change.text}`} />
          </div>
        );
      })}
    </section>
  );
}

