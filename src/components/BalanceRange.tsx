/* El rango del saldo por ciclo: del más bajo al más alto, con el cierre marcado.
 * Reemplaza a cuatro gráficos que contaban por separado el mínimo, la caída y los
 * días por debajo del inicial (propuesta aprobada por Gonzalo, 2026-12-23). */
import { useState } from "react";
import { monthLabelLong, monthLabelShort } from "../data/format";
import { formatMoney } from "../data/money";
import type { MonthlyCashLowPoint } from "../data/selectors";
import { axisLabel, cycleChartScale } from "./CycleChart";
import { useWidth } from "./Readings";
import { useScrub } from "./useScrub";

const LEFT = 40;

export function BalanceRangeChart({ points, currency, currentMonth }: { points: MonthlyCashLowPoint[]; currency: string; /** El ciclo abierto: su último saldo es el de hoy, no un cierre. */ currentMonth?: string }) {
  const [ref, width] = useWidth<HTMLDivElement>(320);
  const [picked, setPicked] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const m = (minor: number) => formatMoney(minor, currency);
  const units = (minor: number) => Math.round(minor / 100).toLocaleString("es-PE");
  const height = width > 560 ? 270 : 240;
  const [top, bottom] = [12, height - 26];
  const scale = cycleChartScale(points.flatMap((point) => [point.minimumMinor, point.maximumMinor]));
  const slot = (width - LEFT) / points.length;
  const x = (index: number) => LEFT + slot * (index + 0.5);
  const y = (minor: number) => bottom - ((minor - scale.bottom) / (scale.top - scale.bottom || 1)) * (bottom - top);
  const active = Math.min(points.length - 1, hovered ?? picked ?? points.length - 1);
  const scrub = useScrub({
    count: points.length, index: active,
    at: (clientX, rect) => Math.floor((clientX - rect.left - LEFT) / slot),
    onPick: setPicked, onHover: setHovered, onClear: () => setPicked(null)
  });
  if (points.length === 0) return null;
  const point = points[active];
  const lowest = points.reduce((least, candidate, index) => candidate.minimumMinor < points[least].minimumMinor ? index : least, 0);
  const last = (candidate: MonthlyCashLowPoint) => candidate.month === currentMonth ? "hoy" : "cierre";
  const bar = Math.max(8, Math.min(18, slot * 0.32));
  /* Junto a su punto si hay lugar; si no, sólo el más bajo de todos y el escogido. */
  const roomy = slot >= 72;
  const topOf = (index: number) => y(points[index].maximumMinor) - bar / 2;
  const bottomOf = (index: number) => y(points[index].minimumMinor) + bar / 2;
  /* La cifra va bajo su punto. Si ahí taparía a un ciclo vecino o a la cifra del más bajo, va encima de su barra. */
  const labelY = (index: number, half: number) => {
    const under = Math.max(y(points[index].minimumMinor) + 20, bottomOf(index) + 16);
    const over = topOf(index) - 8;
    const center = Math.min(width - half, Math.max(LEFT + half, x(index)));
    const near = points.map((_, other) => other).filter((other) => other !== index && Math.abs(x(other) - center) < half + bar / 2 + 4);
    const covers = near.some((other) => bottomOf(other) > under - 14 && topOf(other) < under + 4);
    const overLowest = index !== lowest && Math.abs(x(lowest) - center) < half * 2;
    if (under + 4 > bottom) return over;
    return (covers || overLowest) && over - 12 > 0 ? over : under;
  };
  return (
    <div ref={ref} className="balance-range">
      <p className="chart-readout" aria-hidden="true">
        <span>{monthLabelShort(point.month).replace(/^./, (letter) => letter.toUpperCase())}: inicial {units(point.openingMinor)}, máximo {units(point.maximumMinor)}, {last(point)} {units(point.closingMinor)}</span>
        <b>Mínimo {units(point.minimumMinor)}</b>
      </p>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="is-pickable" role="img" tabIndex={0} {...scrub.props}
        aria-label={points.map((candidate) => `${monthLabelLong(candidate.month)}: de ${m(candidate.minimumMinor)} a ${m(candidate.maximumMinor)}, ${last(candidate)} ${m(candidate.closingMinor)}`).join(". ")}>
        {scale.ticks.map((tick) => <g key={tick}><line className={tick === 0 ? "personal-chart-base" : "personal-chart-grid"} x1={LEFT} x2={width} y1={y(tick)} y2={y(tick)} /><text x={LEFT - 8} y={y(tick) + 4} textAnchor="end">{axisLabel(tick)}</text></g>)}
        {points.map((candidate, index) => {
          const labelled = roomy || index === lowest || index === active;
          const beside = roomy && index < points.length - 1;
          /* Media cifra: con seis dígitos, 22 px dejaban la última fuera del dibujo. */
          const half = Math.max(22, units(candidate.minimumMinor).length * 4);
          return (
            <g key={candidate.month}>
              <rect className={`balance-range-bar ${index === active ? "is-on" : ""}`.trim()} x={x(index) - bar / 2} width={bar} y={y(candidate.maximumMinor) - bar / 2} height={y(candidate.minimumMinor) - y(candidate.maximumMinor) + bar} rx={bar / 2} />
              <line className="balance-range-close" x1={x(index) - bar / 2 - 4} x2={x(index) + bar / 2 + 4} y1={y(candidate.closingMinor)} y2={y(candidate.closingMinor)} />
              <circle className={index === lowest ? "is-lowest" : undefined} cx={x(index)} cy={y(candidate.minimumMinor)} r={Math.min(5, bar / 2)} />
              {labelled && <text className="is-strong cycle-chart-halo" x={beside ? x(index) + bar / 2 + 6 : Math.min(width - half, Math.max(LEFT + half, x(index)))} y={beside ? y(candidate.minimumMinor) + 4 : labelY(index, half)} textAnchor={beside ? "start" : "middle"}>{units(candidate.minimumMinor)}</text>}
              {(slot >= 34 || (points.length - 1 - index) % 2 === 0) && <text className={index === active ? "is-strong" : undefined} x={x(index)} y={height - 6} textAnchor="middle">{monthLabelShort(candidate.month)}</text>}
            </g>
          );
        })}
      </svg>
      <p className="summary-legend">
        <span><i className="is-range" aria-hidden="true" />Rango del saldo</span>
        <span><i className="is-close" aria-hidden="true" />Cierre del ciclo</span>
        <span><i className="is-minimum" aria-hidden="true" />Mínimo</span>
      </p>
    </div>
  );
}
