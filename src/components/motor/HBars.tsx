/* Barras horizontales con su cifra en la punta, para comparar pocas cosas con
   nombre (el uso de la línea de cada tarjeta). La cifra ya está escrita, así
   que no hay globo ni recorrido. */
import { useMotionReduced } from "../Motion";
import { KIT_CHART_GEOMETRY } from "../../visual-kit/foundations";
import { linear } from "./escala";
import { useGeometry } from "./useGeometry";
import { useWidth } from "./useWidth";
import { useAltoDeGrafico } from "./alto";

const FOOT = 30;
const BAR = 24;

export function HBars({ label, rows, ticks, limit, format }: {
  label: string;
  rows: Array<{ name: string; value: number; color: string }>;
  ticks: number[];
  /** Raya de tope, en la escala de los valores. */
  limit?: number;
  format: (value: number) => string;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const alto = useAltoDeGrafico();
  const reduced = useMotionReduced();
  const upper = ticks.at(-1) ?? 1;
  const shape = useGeometry({ labels: rows.map((row) => row.name), series: [rows.map((row) => row.value)], presence: [1], domain: [0, upper], window: [0, 1], reveal: 1 }, reduced);
  /* En el teléfono la tarjeta va sola: con una o dos filas no hace falta el alto de sus vecinas de PC. */
  const height = Math.max(width > 0 && width < 400 ? 132 : alto, rows.length * 46 + (width > 0 && width < 400 ? FOOT : 0));
  const top = KIT_CHART_GEOMETRY.margin.top, bottom = height - FOOT;
  /* Los nombres mandan su propio ancho, hasta dos quintos del gráfico. */
  const longest = Math.max(...rows.map((row) => row.name.length));
  const nameWidth = Math.min(longest * 7 + 10, Math.max(80, width * 0.4));
  const letters = Math.floor((nameWidth - 10) / 7 + 0.01);
  const right = Math.max(nameWidth + 1, width - 16);
  const x = linear(shape.domain, [nameWidth, right]);
  const band = (bottom - top) / rows.length;
  const bar = Math.min(BAR, band * 0.8);
  return (
    <div ref={box} className="plot is-still" role="img" aria-label={label} style={{ height }}>
      {width > 0 && (
        <svg className="plot-surface" width={width} height={height} aria-hidden="true">
          <g className="plot-x-axis">
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={x(tick)} x2={x(tick)} y1={top} y2={bottom} className="plot-grid" />
                <text x={x(tick)} y={bottom + 19} textAnchor="middle" className="plot-tick">{format(tick)}</text>
              </g>
            ))}
          </g>
          {limit != null && <line x1={x(limit)} x2={x(limit)} y1={top} y2={bottom} className="plot-zero is-alert" />}
          {rows.map((row, index) => {
            const cy = top + band * (index + 0.5);
            const end = x((shape.series[0][index] ?? 0) * shape.reveal);
            const r = Math.min(4, Math.max(0, end - nameWidth));
            /* Cerca del borde la cifra va dentro de la barra. */
            const inside = end + 40 > width;
            return (
              <g key={row.name}>
                <text x={nameWidth - 8} y={cy} dy="0.35em" textAnchor="end" className="plot-tick">{row.name.length > letters ? `${row.name.slice(0, letters - 1)}…` : row.name}</text>
                <path className="plot-bar" fill={row.color} d={`M${nameWidth},${cy - bar / 2}H${end - r}Q${end},${cy - bar / 2} ${end},${cy - bar / 2 + r}V${cy + bar / 2 - r}Q${end},${cy + bar / 2} ${end - r},${cy + bar / 2}H${nameWidth}Z`} />
                <text x={inside ? end - 8 : end + 8} y={cy} dy="0.35em" textAnchor={inside ? "end" : "start"} className={`plot-value${inside ? " is-inside" : ""}`}>{format(Math.round(row.value))}</text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
