/* Aportes y gastos de la casa (Gonzalo, 2026-12-23): dos escalones y, entre ellos,
   el saldo de la cuenta común. Donde el gasto supera a los aportes, el tramo se raya. */
import { useId, useState, type ReactNode } from "react";
import { dayMonthLabel, sinPuntoFinal } from "../data/format";
import type { HouseFlow, HouseFlowEvent } from "../data/houseFlow";
import { ticksFor, tickLabel } from "./chartTicks";
import { useWidth } from "./Readings";
import { useScrub } from "./useScrub";

const whole = (minor: number) => Math.round(minor / 100).toLocaleString("es-PE");
const [LEFT, TOP, BOTTOM] = [40, 22, 26];

export function HouseFlowChart({ flow, targetMinor, money, eventLabel, selector, children }: {
  flow: HouseFlow;
  /** El presupuesto del ciclo; su raya sólo aparece sin cuenta común. */
  targetMinor: number;
  money: (minor: number) => string;
  eventLabel: (event: HouseFlowEvent) => string;
  selector?: ReactNode;
  children?: ReactNode;
}) {
  const uid = useId().replace(/:/g, "");
  const [ref, width] = useWidth<HTMLDivElement>(320);
  const [picked, setPicked] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const { days, todayIndex } = flow;
  const last = days.length - 1;
  const active = Math.max(0, Math.min(last, hovered ?? picked ?? todayIndex));
  const funded = days[todayIndex].fundedMinor !== undefined;
  const right = 82;
  const height = width > 460 ? 250 : 220;
  const base = height - BOTTOM;
  const x = (index: number) => LEFT + (index / Math.max(1, last)) * (width - LEFT - right);
  const scrub = useScrub({
    count: last + 1, index: active,
    at: (clientX, rect) => Math.round(((clientX - rect.left - LEFT) / (width - LEFT - right)) * last),
    onPick: setPicked, onHover: setHovered, onClear: () => setPicked(null)
  });
  const spent = days.map((day) => day.spentMinor);
  const put = days.map((day) => day.fundedMinor ?? 0);
  const lowest = Math.min(0, ...put, ...spent);
  const ticks = ticksFor(Math.max(1, ...put, ...spent, funded ? 0 : targetMinor));
  const y = (minor: number) => TOP + (1 - (minor - lowest) / (ticks.at(-1)! - lowest)) * (base - TOP);
  const step = (values: number[], from: number, to: number) => values.slice(from, to + 1).map((minor, offset) => offset ? `H${x(from + offset).toFixed(1)}V${y(minor).toFixed(1)}` : `M${x(from).toFixed(1)} ${y(minor).toFixed(1)}`).join("");
  /* Entre un día y el siguiente vale lo del primero: el escalón sube en su fecha. */
  const gap = days.slice(0, -1).map((day, index) => ({ index, short: spent[index] > put[index], ahead: day.ahead || index === todayIndex, top: Math.min(y(put[index]), y(spent[index])), size: Math.abs(y(put[index]) - y(spent[index])) })).filter((piece) => piece.size > 0.5);
  const day = days[active];
  const closed = !flow.open;
  const ahead = last > todayIndex;
  const notes = day.events.map((event) => `${eventLabel(event)} ${event.kind === "deposito" || event.amountMinor < 0 ? "+" : "−"}${whole(Math.abs(event.amountMinor))}`);
  const reading = funded && !day.ahead ? `Saldo ${money(put[active] - spent[active])}` : `${day.ahead ? "Gasto previsto" : "Gasto"} ${money(spent[active])}`;
  const names = [
    ...(funded ? [{ id: "aportes", label: "Aportes", minor: put[last] }] : []),
    { id: "gastos", label: "Gastos", minor: spent[last] }
  ].map((end) => ({ ...end, y: y(end.minor) })).sort((a, b) => a.y - b.y);
  if (names.length === 2 && names[1].y - names[0].y < 34) {
    const middle = Math.min(base - 24, Math.max(TOP + 14, (names[0].y + names[1].y) / 2));
    names[0].y = middle - 17;
    names[1].y = middle + 17;
  }
  const dates = [0, Math.round(last / 2), last].filter((index) => closed || Math.abs(x(index) - x(todayIndex)) > 52);
  const summary = [
    `Gastos: ${money(flow.spentMinor)} al ${sinPuntoFinal(dayMonthLabel(days[todayIndex].date))}`,
    funded ? `Aportes${flow.openingMinor ? " y saldo inicial" : ""}: ${money(put[todayIndex])}` : `Presupuesto: ${money(targetMinor)}`,
    funded ? `Saldo de la cuenta común: ${money(put[todayIndex] - spent[todayIndex])}` : "",
    flow.projectedMinor > flow.spentMinor ? `Gasto previsto al cierre: ${money(flow.projectedMinor)}` : ""
  ].filter(Boolean).join(". ");
  return (
    <section className="house-card house-spend-chart house-flow" aria-label={funded ? "Aportes y gastos de la casa" : "Gasto de la casa, día a día"}>
      <div className="house-section-head"><h2>{funded ? "Aportes y gastos" : "Gasto acumulado"}</h2>{flow.projectedMinor > flow.spentMinor && <span className="house-figure"><small>Gasto previsto</small> {money(flow.projectedMinor)}</span>}</div>
      {selector}
      <div ref={ref} className="summary-chart">
        <p className="chart-readout" aria-hidden="true">
          <span>{active === todayIndex && !closed ? "Hoy, " : ""}{dayMonthLabel(day.date)}{notes.length ? `: ${notes.join(", ")}` : ""}</span>
          <b>{reading}</b>
        </p>
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" tabIndex={0} className="is-pickable" {...scrub.props} aria-label={`${summary}.`}>
          <defs><pattern id={`hf-${uid}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" className="house-flow-stripe" /></pattern></defs>
          {ticks.map((tick) => <g key={tick}><line className="summary-grid-line" x1={LEFT} x2={width - right} y1={y(tick)} y2={y(tick)} /><text x={LEFT - 8} y={y(tick) + 4} textAnchor="end">{tickLabel(tick)}</text></g>)}
          {funded && gap.map((piece) => <rect key={piece.index} x={x(piece.index)} y={piece.top} width={x(piece.index + 1) - x(piece.index)} shapeRendering="crispEdges" height={piece.size} className={`house-flow-gap ${piece.ahead ? "is-ahead" : ""}`.trim()} fill={piece.short ? `url(#hf-${uid})` : undefined} data-short={piece.short || undefined} />)}
          {!funded && targetMinor > 0 && <line x1={LEFT} x2={width - right} y1={y(targetMinor)} y2={y(targetMinor)} className="house-spend-target" />}
          {funded && <path d={step(put, 0, todayIndex)} className="house-flow-line is-put" />}
          {funded && ahead && <path d={step(put, todayIndex, last)} className="house-flow-line is-put is-ahead" />}
          <path d={step(spent, 0, todayIndex)} className="house-flow-line" />
          {ahead && <path d={step(spent, todayIndex, last)} className="house-flow-line is-ahead" />}
          <line x1={x(active)} x2={x(active)} y1={TOP} y2={base} className="personal-chart-picked-line" />
          {funded && <circle cx={x(active)} cy={y(put[active])} r={5} className="chart-pick" />}
          <circle cx={x(active)} cy={y(spent[active])} r={5} className="chart-pick" />
          {names.map((end) => <text key={end.id} className="is-strong" x={width - right + 10} y={end.y - 1}>{end.label}<tspan className="is-plain" x={width - right + 10} dy={15}>{whole(end.minor)}</tspan></text>)}
          {dates.map((index) => <text key={index} x={x(index)} y={height - 6} textAnchor={index === 0 ? "start" : index === last ? "end" : "middle"}>{dayMonthLabel(days[index].date)}</text>)}
          {!closed && <text className="is-strong" x={Math.max(LEFT + 12, x(todayIndex))} y={height - 6} textAnchor="middle">Hoy</text>}
        </svg>
      </div>
      <span className="house-legend">
        {funded && <span><i className="is-stroke" data-line="put" />{flow.openingMinor ? "Saldo inicial y aportes" : "Aportes"}</span>}
        <span><i className="is-stroke" />Gastos</span>
        {funded && <span><i className="is-gap" />Saldo de la cuenta</span>}
        {funded && gap.some((piece) => piece.short) && <span><i className="is-short" />Gasto sobre los aportes</span>}
        {ahead && <span><i className="is-stroke is-ahead" />Previsto</span>}
        {!funded && <span><i className="is-dash" />Presupuesto</span>}
      </span>
      {children}
    </section>
  );
}
