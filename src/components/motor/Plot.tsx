/* El motor de los gráficos de FlowTracker: SVG propio y Motion, sin
   biblioteca. Un `Plot` recibe periodos y series y resuelve la escala, los
   ejes, el recorrido con el dedo, el ratón o las flechas, y la transición
   cuando cambian los datos. El color, el rótulo y la tabla los pone quien
   llama (ChartKit). */

import { useId, type CSSProperties, type ReactNode } from "react";
import { useMotionReduced } from "../Motion";
import { KIT_CHART_GEOMETRY } from "../../visual-kit/foundations";
import { areaPath, barPath, everyTicks, withoutOverlap, fittingTicks, linePath, linear, segments, type Curve, type Domain, type Point } from "./escala";
import { useGeometry } from "./useGeometry";
import { useScrub } from "./useScrub";
import { useWidth } from "./useWidth";
import { useAltoDeGrafico } from "./alto";

export interface PlotSerie {
  name: string;
  values: Array<number | null>;
  kind: "line" | "area" | "bar";
  color: string | ((index: number) => string);
  curve?: Curve;
  /** Punto en cada dato, no sólo en el elegido. */
  dots?: boolean;
  /** Las barras con el mismo nombre de pila comparten columna. */
  stack?: string;
  hidden?: boolean;
}

export interface PlotTipRow { name: string; value: number; color: string }

export interface PlotProps {
  label: string;
  labels: string[];
  series: PlotSerie[];
  domain: Domain;
  ticks: number[];
  formatY: (value: number) => string;
  formatX?: (label: string) => string;
  /** Lo que cabe (por defecto), uno de cada N, o todos inclinados. */
  xTicks?: "fit" | "slanted" | { every: number };
  /** Raya en cero: firme para separar lados, de alerta para «sin dinero». */
  zero?: "firm" | "alert";
  tip: (label: string, rows: PlotTipRow[]) => ReactNode;
  /** El mismo punto en una frase, para el lector de pantalla. */
  tipText: (label: string, rows: PlotTipRow[]) => string;
}

const G = KIT_CHART_GEOMETRY;
const BAR_MAX = 24;
const BAR_RADIUS = 4;
const FIT_HEIGHT = 30;
const SLANTED_HEIGHT = 58;
/** Ancho de un rótulo a 12 px; basta para saber si dos se tocan. */
const labelWidth = (text: string) => text.length * 6.6;
/** Ancho de una cifra del eje: el punto ocupa la mitad y el «%», una y media. */
const tickWidth = (text: string) => [...text].reduce((sum, letter) => sum + (letter === "." || letter === "," ? 4 : letter === "%" ? 12.5 : 8), 0);

export function Plot({ label, labels, series, domain, ticks, formatY, formatX = (text) => text, xTicks = "fit", zero, tip, tipText }: PlotProps) {
  const [box, width] = useWidth<HTMLDivElement>();
  const alto = useAltoDeGrafico();
  const uid = useId().replaceAll(":", "");
  const reduced = useMotionReduced();
  const bars = series.filter((serie) => serie.kind === "bar");
  const hasBars = bars.length > 0;
  const count = labels.length;
  const target = {
    labels,
    series: series.map((serie) => serie.values),
    presence: series.map((serie) => serie.hidden ? 0 : 1),
    domain,
    window: (hasBars ? [-0.5, count - 0.5] : count > 1 ? [0, count - 1] : [-0.5, 0.5]) as Domain,
    reveal: 1
  };
  const shape = useGeometry(target, reduced);

  /* «100%» o «−1.5k» no caben en el eje de siempre: el dibujo empieza donde termina la cifra más larga. */
  const left = Math.max(G.axisWidth + G.margin.left, Math.ceil(Math.max(0, ...ticks.map((tick) => tickWidth(formatY(tick))))) + 8);
  const right = Math.max(left + 1, width - G.margin.right);
  const top = G.margin.top;
  const bottom = alto - (xTicks === "slanted" ? SLANTED_HEIGHT : FIT_HEIGHT);
  const x = linear(shape.window, [left, right]);
  const y = linear(shape.domain, [bottom, top]);
  const spacing = (right - left) / Math.max(shape.window[1] - shape.window[0], 0.01);
  const base = Math.max(top, Math.min(bottom, y(0)));

  const { index: picked, handlers } = useScrub(box, count, (px) =>
    Math.max(0, Math.min(count - 1, Math.round(shape.window[0] + ((px - left) / (right - left)) * (shape.window[1] - shape.window[0])))));

  const text = labels.map((item) => formatX(item));
  const every = xTicks === "fit" ? fittingTicks(text.map(labelWidth), (right - left) / Math.max(target.window[1] - target.window[0], 0.01))
    : xTicks === "slanted" ? everyTicks(count, 1) : everyTicks(count, xTicks.every);
  /* El rótulo del borde se corre hacia adentro para no salirse, y ahí podía
     quedar encima de su vecino: se calla el vecino. */
  const shown = xTicks === "slanted" ? every : withoutOverlap(every, text.map(labelWidth), x, width);

  const colorOf = (serie: PlotSerie, index: number) => typeof serie.color === "function" ? serie.color(index) : serie.color;
  const rowsAt = (index: number): PlotTipRow[] => series.flatMap((serie) => {
    const value = serie.values[index];
    return serie.hidden || value == null ? [] : [{ name: serie.name, value, color: colorOf(serie, index) }];
  });
  const rows = picked == null ? [] : rowsAt(picked);
  const pickedX = picked == null ? 0 : x(picked);

  /* Columnas: cada pila (o serie suelta) ocupa un carril; al ocultarse una
     serie su carril se cierra y las otras toman el centro. */
  const lanes = [...new Set(bars.map((serie) => serie.stack ?? serie.name))];
  const laneOf = (serie: PlotSerie) => lanes.indexOf(serie.stack ?? serie.name);
  const laneSize = lanes.map((_, lane) => Math.max(0, ...series.map((serie, i) => serie.kind === "bar" && laneOf(serie) === lane ? shape.presence[i] : 0)));
  const laneTotal = Math.max(1, laneSize.reduce((sum, size) => sum + size, 0));
  const barWidth = Math.max(1, Math.min(BAR_MAX, (spacing * 0.8 - G.barGap * (laneTotal - 1)) / laneTotal));
  const laneStart = (lane: number) => {
    const before = laneSize.slice(0, lane).reduce((sum, size) => sum + size, 0);
    const all = laneSize.reduce((sum, size) => sum + size, 0);
    return (before - all / 2) * (barWidth + G.barGap) + G.barGap / 2;
  };

  const column = (index: number) => {
    const sums = new Map<string, number>();
    const pieces = series.flatMap((serie, i) => {
      const value = shape.series[i][index];
      if (serie.kind !== "bar" || !value || shape.presence[i] === 0) return [];
      const lane = laneOf(serie);
      const side = `${lane}${value < 0 ? "-" : "+"}`;
      const from = sums.get(side) ?? 0;
      const to = from + value * shape.presence[i] * shape.reveal;
      sums.set(side, to);
      const size = serie.stack ? barWidth : barWidth * shape.presence[i];
      return [{ serie, side, from, to, x: x(index) + laneStart(lane), size }];
    });
    return pieces.map((piece, i) => {
      const outer = !pieces.slice(i + 1).some((next) => next.side === piece.side);
      return <path key={piece.serie.name} className="plot-bar" d={barPath(piece.x, piece.size, y(piece.from), y(piece.to), outer ? BAR_RADIUS : 0)} fill={colorOf(piece.serie, index)} />;
    });
  };

  const trace = (serie: PlotSerie, i: number) => {
    const color = colorOf(serie, 0);
    const curve = serie.curve ?? "linear";
    const points: Array<Point | null> = shape.series[i].map((value, index) => value == null ? null : { x: x(index), y: y(value) });
    return (
      <g key={serie.name} opacity={shape.presence[i]}>
        {segments(points).map((run, part) => run.length === 1
          // Un dato entre dos huecos no traza línea: se ve como punto.
          ? <circle key={part} cx={run[0].x} cy={run[0].y} r={G.activeDotRadius} fill={color} className="plot-dot" />
          : <g key={part}>
            {serie.kind === "area" && <path d={areaPath(run, base, curve)} fill={`url(#${uid}-${i})`} />}
            {/* Sobre columnas de color, un borde del tono de la tarjeta separa la línea. */}
            {hasBars && <path className="plot-line plot-line-halo" d={linePath(run, curve)} strokeWidth={G.seriesStroke + 3} />}
            <path className="plot-line" d={linePath(run, curve)} stroke={color} strokeWidth={G.seriesStroke} />
            {serie.dots && run.map((point) => <circle key={point.x} cx={point.x} cy={point.y} r={G.activeDotRadius} fill={color} className="plot-dot" />)}
          </g>)}
      </g>
    );
  };

  const tipLeft = pickedX > (left + right) / 2;
  return (
    <div
      ref={box}
      className="plot"
      style={{ height: alto }}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="horizontal"
      aria-valuemin={1}
      aria-valuemax={count}
      aria-valuenow={(picked ?? count - 1) + 1}
      aria-valuetext={tipText(labels[picked ?? count - 1], rowsAt(picked ?? count - 1))}
      {...handlers}
    >
      {width > 0 && (
        <svg className="plot-surface" width={width} height={alto} aria-hidden="true">
          <defs>
            {series.map((serie, i) => serie.kind === "area" && (
              <linearGradient key={serie.name} id={`${uid}-${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" style={{ stopColor: colorOf(serie, 0), stopOpacity: 0.16 }} />
                <stop offset="100%" style={{ stopColor: colorOf(serie, 0), stopOpacity: 0.01 }} />
              </linearGradient>
            ))}
            {/* El recorte deja pasar el grosor de la línea y el anillo del punto. */}
            <clipPath id={`${uid}-view`}><rect x={left - 7} y={-2} width={(right - left + 14) * (hasBars ? 1 : shape.reveal)} height={bottom + 9} /></clipPath>
          </defs>

          <g className="plot-y-axis">
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} className="plot-grid" />
                <text x={left - 8} y={y(tick)} dy="0.35em" textAnchor="end" className="plot-tick">{formatY(tick)}</text>
              </g>
            ))}
          </g>
          {picked != null && hasBars && <rect x={pickedX - spacing / 2} y={top} width={spacing} height={bottom - top} className="plot-band" />}

          <g clipPath={`url(#${uid}-view)`}>
            {hasBars && labels.map((_, index) => <g key={index}>{column(index)}</g>)}
            {zero && <line x1={left} x2={right} y1={base} y2={base} className={`plot-zero is-${zero}`} />}
            {picked != null && !hasBars && <line x1={pickedX} x2={pickedX} y1={top} y2={bottom} className="plot-cursor" />}
            {series.map((serie, i) => serie.kind !== "bar" && shape.presence[i] > 0 && trace(serie, i))}
            {picked != null && series.map((serie) => serie.kind !== "bar" && !serie.hidden && serie.values[picked] != null && (
              <circle key={serie.name} cx={pickedX} cy={y(serie.values[picked]!)} r={G.activeDotRadius + 1} fill={colorOf(serie, picked)} className="plot-dot" />
            ))}
          </g>

          <g className="plot-x-axis">
            {shown.map((index) => {
              const cx = x(index);
              if (cx < left - 1 || cx > right + 1) return null;
              if (xTicks === "slanted") {
                const name = text[index].length > 15 ? `${text[index].slice(0, 14)}…` : text[index];
                return <text key={labels[index] + index} transform={`translate(${cx} ${bottom + 12}) rotate(-35)`} textAnchor="end" className="plot-tick">{name}</text>;
              }
              const half = labelWidth(text[index]) / 2;
              return <text key={labels[index] + index} x={Math.min(Math.max(cx, half), width - half)} y={bottom + 19} textAnchor="middle" className="plot-tick">{text[index]}</text>;
            })}
          </g>
        </svg>
      )}
      {picked != null && rows.length > 0 && (
        <div className={`plot-tip${tipLeft ? " is-left" : ""}`} style={{ "--plot-tip-aparte": `${(tipLeft ? width - pickedX : pickedX) + 12}px` } as CSSProperties}>
          {tip(labels[picked], rows)}
        </div>
      )}
    </div>
  );
}
