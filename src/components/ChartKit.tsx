// Professional chart library on Recharts (composable + responsive). Presentational —
// takes plain numbers so the kit showcases them and the app adopts them. Full-width
// (ResponsiveContainer) so a series can extend across a month / semester / year.
// Token-styled (colors via our CSS vars), accessible (accessibilityLayer + sr-only
// table). Same export names/props as before so callers don't change.

import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { MOTION_DURATION, useMotionReduced } from "./Motion";
import { KIT_CHART_GEOMETRY } from "../visual-kit/foundations";
import {
  ResponsiveContainer, AreaChart as RAreaChart, Area, BarChart as RBarChart, Bar, Cell,
  LineChart as RLineChart, Line, ComposedChart as RComposedChart, PieChart, Pie,
  XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, LabelList
} from "recharts";
import { sharePercentLabel } from "../data/format";

/* Miles del eje, a mano. El compacto de `es-PE` mezcla mayúscula y minúscula
   según la cifra —«1 K», «4 K» pero «10 k», «30 k»— y dos gráficos vecinos
   se leían distinto; además marca los negativos con guion. Aquí: siempre
   «k» pegado a la cifra (corto, cabe en el eje de 44 px: «30k»), «M» para
   millones y signo menos. */
const AXIS_NUMBER = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 1 });
const VALUE_FORMAT = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtAxis = (n: number) => {
  const size = Math.abs(n);
  const body = size >= 1_000_000 ? `${AXIS_NUMBER.format(size / 1_000_000)}M` : size >= 1000 ? `${AXIS_NUMBER.format(size / 1000)}k` : AXIS_NUMBER.format(size);
  return n < 0 ? `−${body}` : body;
};
const fmtValue = (n: number) => VALUE_FORMAT.format(n);
/* Un conteo no tiene céntimos. `fmtValue` lleva dos decimales porque casi
   toda serie es dinero, y así la tabla para lector de pantalla y el globo
   decían «11.00 compras» y «9.00 días con gasto». Una serie sin unidad y sin
   sufijo es un conteo; con «%» o « meses» los decimales sí dicen algo, y por
   eso el sufijo entra en la condición. Un valor no entero conserva sus
   decimales en vez de redondearse a escondidas. */
const COUNT_FORMAT = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 0 });
const fmtSerie = (n: number, unit: string, suffix = "") =>
  unit === "" && suffix === "" && Number.isInteger(n) ? COUNT_FORMAT.format(n) : `${unit ? `${unit} ` : ""}${fmtValue(n)}${suffix}`;
/* Ejes legibles en el teléfono (Gonzalo, 24-sep: «los ejes y las etiquetas no
   se ven bien»). Montserrat a 11 px y peso 400 dejaba trazos de un pelo: 12 px
   y peso 500, en tinta atenuada (≈6:1 sobre el papel). Los números del eje
   van con cifras tabulares por CSS (`.recharts-cartesian-axis-tick-value`). */
const AXIS = { fill: "var(--color-ink-muted)", fontFamily: "var(--font-data)", fontSize: "var(--text-foot)", fontWeight: 500 } as const;
/* En el eje, «abr» y no «abr.»: el punto de la abreviatura, repetido doce
   veces, es ruido. Sólo se quita en rótulos cortos que terminan en punto. */
/* Curvas RECTAS entre puntos (24-sep): con datos mensuales ralos, `monotone`
   inventaba valores entre dos meses —«Total reservado» subía desde mediados de
   agosto cuando los S/ 3,900 se apartaron en septiembre—. */
const axisLabel = (label: string) => /(^|\s)[a-zé]{3,4}\.$/.test(label) ? label.slice(0, -1) : label;
const GRID = "var(--color-line-subtle)";
// Governed ChartKit geometry pins (Harmony Contract 2.2 §4/§7). Recharts numeric
// props cannot consume CSS length tokens reliably, so the kit owns them here once.
const CHART_GEOMETRY = {
  ...KIT_CHART_GEOMETRY,
  animationMs: Math.round(MOTION_DURATION.slow * 1000)
} as const;
const BAR_RADIUS: [number, number, number, number] = [4, 4, 0, 0];
/* Rejilla y marcas según la skill dataviz (24-sep, Gonzalo: los gráficos «aún
   no se ven del todo profesionales»): la rejilla es una línea continua de un
   pelo —punteada se leía como proyección y ensuciaba—, y una barra nunca pasa
   de 24 px: con pocos periodos Recharts llenaba el hueco entero y las
   columnas se veían como bloques. */
const BAR_MAX = 24;
/* Los puntos de las líneas: rellenos del color de la serie, r 4, con anillo de
   2 px del color de la superficie (skill dataviz). Eran huecos de r 2. */
const DONUT_OUTER_RADIUS = CHART_GEOMETRY.donutSize / 2 - CHART_GEOMETRY.donutOuterInset;
const DONUT_INNER_RADIUS = DONUT_OUTER_RADIUS * CHART_GEOMETRY.donutInnerRatio;
const DONUT_TRACK_RADIUS = (DONUT_OUTER_RADIUS + DONUT_INNER_RADIUS) / 2;
const DONUT_TRACK_STROKE = DONUT_OUTER_RADIUS - DONUT_INNER_RADIUS;
const REFERENCE_DASH = "3 4";

/* Escala limpia a los DOS lados del cero. Antes el paso salía sólo del lado
   positivo y el negativo quedaba sin marcas, con el mínimo crudo como borde:
   en «Patrimonio neto» lo que debes bajaba a −20 mil sin una sola cifra. El
   paso sale ahora del lado más largo y se repite hacia abajo. */
function financialAxis(values: number[]): { domain: [number, number]; ticks: number[] } {
  const lowerValue = Math.min(0, ...values);
  const upperValue = Math.max(0, ...values);
  const span = Math.max(upperValue, -lowerValue);
  if (span === 0) return { domain: [0, 1], ticks: [0, 1] };

  const rawStep = span / CHART_GEOMETRY.axisTargetIntervals;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const factor = CHART_GEOMETRY.axisNiceFactors.find((candidate) => candidate >= normalized) ?? 10;
  const step = factor * magnitude;
  const upper = Math.ceil(upperValue / step) * step;
  /* Un negativo menor que medio paso no gana una marca propia: una devolución
     de S/ 30 bajaba el eje a −500 y se comía un quinto del gráfico en «Gasto
     por franja horaria». El borde queda en el valor crudo, sin marca. */
  const smallNegative = lowerValue < 0 && -lowerValue < step / 2;
  const lower = smallNegative ? lowerValue : Math.floor(lowerValue / step) * step;
  const first = smallNegative ? 0 : lower;
  const ticks = Array.from({ length: Math.round((upper - first) / step) + 1 }, (_, index) => Number((first + index * step).toPrecision(12)));
  return { domain: [lower, upper], ticks };
}

function useChartMotion(): boolean {
  return !useMotionReduced();
}

interface TTPayload { name?: string; value?: number; color?: string; stroke?: string; fill?: string; payload?: { fill?: string } }
function ChartTip({ active, payload, label, unit = "S/", suffix = "", absoluteNames = [] }: { active?: boolean; payload?: TTPayload[]; label?: string | number; unit?: string; suffix?: string; absoluteNames?: string[] }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tt">
      {label != null && <strong>{label}</strong>}
      {payload.map((p, i) => (
        <span key={i} className="chart-tt-row">
          <i style={{ background: p.color ?? p.stroke ?? p.payload?.fill ?? "var(--color-accent-primary)" }} />
          {p.name ? `${p.name}: ` : ""}{fmtSerie(absoluteNames.includes(p.name ?? "") ? Math.abs(Number(p.value ?? 0)) : Number(p.value ?? 0), unit, suffix)}
        </span>
      ))}
    </div>
  );
}

function SrTable({ caption, cols, rows }: { caption: string; cols: string[]; rows: Array<(string | number)[]> }) {
  return (
    <div className="sr-only"><table>
      <caption>{caption}</caption>
      <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((cell, j) => j === 0 ? <th key={j}>{cell}</th> : <td key={j}>{cell}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

function Frame({ label, legend, curve, children }: { label: string; legend?: ReactNode; curve?: "smooth" | "step"; children: ReactNode }) {
  const labelId = useId();
  return (
    <figure className="chart" data-chart-curve={curve} aria-labelledby={labelId}>
      {legend && <figcaption className="chart-legendbar">{legend}</figcaption>}
      <div className="chart-canvas">{children}</div>
      <span className="sr-only" id={labelId}>{label}</span>
    </figure>
  );
}

function SeriesLegend({
  aLabel,
  bLabel,
  aClass,
  bClass,
  aVisible,
  bVisible,
  onToggleA,
  onToggleB
}: {
  aLabel: string;
  bLabel: string;
  aClass: string;
  bClass: string;
  aVisible: boolean;
  bVisible: boolean;
  onToggleA: () => void;
  onToggleB: () => void;
}) {
  const toggle = (label: string, visible: boolean, otherVisible: boolean, onToggle: () => void, colorClass: string) => {
    const locked = visible && !otherVisible;
    return (
    <button
      type="button"
      className={`lg chart-legend-toggle ${colorClass}`}
      aria-pressed={visible}
      aria-label={locked ? `Serie ${label} visible. Muestra otra serie antes de ocultarla` : `${visible ? "Ocultar" : "Mostrar"} serie ${label}`}
      disabled={locked}
      onClick={onToggle}
    >
      {label}
    </button>
    );
  };

  return (
    <div className="chart-series-controls" role="group" aria-label="Series visibles">
      {toggle(aLabel, aVisible, bVisible, onToggleA, aClass)}
      {toggle(bLabel, bVisible, aVisible, onToggleB, bClass)}
    </div>
  );
}

function MultiSeriesLegend({ items }: { items: Array<{ label: string; colorClass: string; visible: boolean; onToggle: () => void }> }) {
  const visibleCount = items.filter((item) => item.visible).length;
  return (
    <div className="chart-series-controls" role="group" aria-label="Series visibles">
      {items.map((item) => {
        const locked = item.visible && visibleCount === 1;
        return (
          <button
            type="button"
            key={item.label}
            className={`lg chart-legend-toggle ${item.colorClass}`}
            aria-pressed={item.visible}
            aria-label={locked ? `Serie ${item.label} visible. Muestra otra serie antes de ocultarla` : `${item.visible ? "Ocultar" : "Mostrar"} serie ${item.label}`}
            disabled={locked}
            onClick={item.onToggle}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

function EmptyChart({ message, title = "Sin datos en este periodo." }: { message: string; title?: string }) {
  return <div className="chart-empty chart-empty-compact"><p>{title}</p><span>{message}</span></div>;
}

// ——— Area (single series, gradient fill) ———
/* `values` admite `null`: un punto ausente NO es un cero.
   La convención ya existía en este archivo para las series que pueden no
   tener base —cobertura, desviación, margen— y faltaba en las de nivel. Con
   el libro de prueba de la demo, «Saldo mínimo» dibujaba doce meses de S/ 0.00:
   once anteriores a que existiera ninguna cuenta y uno cuyo mínimo salía de
   los días previos al ancla. Un hueco se lee como hueco. */
function AreaChartFull({ values, labels, color = "var(--color-accent-primary)", label = "Serie", unit = "S/", curve = "smooth", description }: { values: Array<number | null>; labels?: string[]; color?: string; label?: string; unit?: string; curve?: "smooth" | "step"; description?: string }) {
  const data = values.map((v, i) => ({ x: labels?.[i] ?? String(i + 1), value: v }));
  const numeric = values.filter((v): v is number => v != null);
  const gid = `ag-${useId().replaceAll(":", "")}`;
  const animate = useChartMotion();
  /* Una LÍNEA necesita dos puntos. Con uno solo, este gráfico reservaba sus
     220 px, pintaba la rejilla y ningún trazo: un recuadro vacío sin decir por
     qué. Medido en el libro de prueba de la demo, «Saldo mínimo por mes»: sus
     cuentas abren el 20 de setiembre, así que once de los doce meses no
     tienen dato y el único observado no traza nada. Las barras no tienen este
     problema —una sola barra se dibuja— y por eso el guardia vive aquí y no
     en `BarChart`. */
  if (numeric.length < 2) {
    return (
      <Frame label={`${label}. ${numeric.length ? "Un solo punto." : "Sin datos."}`}>
        <EmptyChart message={numeric.length
          ? "Con un solo ciclo mensual registrado todavía no hay línea que dibujar; hará falta el siguiente."
          : "Registra movimientos para construir la serie."} />
      </Frame>
    );
  }
  return (
    <Frame label={description ?? `${label}. Máximo ${unit} ${fmtValue(Math.max(...numeric))}.`} curve={curve}>
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RAreaChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer>
          <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: color, stopOpacity: 0.28 }} />
            <stop offset="100%" style={{ stopColor: color, stopOpacity: 0.02 }} />
          </linearGradient></defs>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={14} />
          {/* Escala compartida: sin ella Recharts partía el máximo en cuartos
              y la deuda se leía 0 · 5.5k · 11k · 16.5k · 22k. */}
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={financialAxis(numeric).domain} ticks={financialAxis(numeric).ticks} allowDataOverflow allowDecimals={false} tickFormatter={(v) => fmtAxis(Number(v))} />
          <Tooltip content={<ChartTip unit={unit} />} cursor={{ stroke: GRID }} />
          <Area type={curve === "step" ? "stepAfter" : "linear"} dataKey="value" name={label} stroke={color} strokeWidth={CHART_GEOMETRY.seriesStroke} fill={`url(#${gid})`} dot={false} activeDot={{ r: CHART_GEOMETRY.activeDotRadius, strokeWidth: CHART_GEOMETRY.activeDotStroke, stroke: "var(--color-surface-paper)" }} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
        </RAreaChart>
      </ResponsiveContainer>
      <SrTable caption={label} cols={["Punto", label]} rows={data.map((d) => [d.x, d.value == null ? "Sin dato" : fmtSerie(d.value, unit)])} />
    </Frame>
  );
}

// ——— Bars (highlightable) ———
/* Con dos puntos o menos una serie no es un gráfico (Gonzalo, 2026-09-26:
 * «Ingresos frente a gastos» por semana era UNA barra en un lienzo de 220 px,
 * y «Habituales y extraordinarios», dos). Se dice como lista: cada periodo con
 * sus cifras y una barra proporcional, en los colores de la serie. Desde el
 * tercer punto vuelve el gráfico, que ahí sí muestra una forma. */
const FEW_POINTS = 2;
type CompactSerie = { label: string; color: string; values: Array<number | null> };
function CompactSeries({ labels, series, unit, stacked = false, caption }: { labels: string[]; series: CompactSerie[]; unit: string; stacked?: boolean; caption: string }) {
  const rows = labels.map((label, index) => ({ label, values: series.map((serie) => serie.values[index] ?? null) }))
    .filter((row) => row.values.some((value) => value != null));
  const top = Math.max(1, ...rows.map((row) => stacked ? row.values.reduce<number>((sum, value) => sum + Math.max(0, value ?? 0), 0) : Math.max(...row.values.map((value) => Math.abs(value ?? 0)))));
  // «%» y «meses» van detrás de la cifra, no delante como la moneda.
  const fmt = (value: number | null) => value == null ? "Sin dato"
    : unit === "%" ? `${fmtValue(value)}%` : unit === "meses" ? `${fmtValue(value)} meses` : fmtSerie(value, unit);
  return (
    <Frame label={`${caption}. ${rows.length} ${rows.length === 1 ? "periodo" : "periodos"}.`}>
      <ol className="compact-series" aria-hidden="true">
        {rows.map((row) => (
          <li key={row.label}>
            <span className="compact-series-label">{axisLabel(row.label)}</span>
            {stacked ? (
              <>
                <span className="compact-series-stack">
                  {row.values.map((value, index) => value != null && value > 0 && <i key={index} style={{ width: `${(value / top) * 100}%`, background: series[index].color }} />)}
                </span>
                <span className="compact-series-values">{row.values.map((value, index) => <span key={index}><i style={{ background: series[index].color }} />{series[index].label} <b>{fmt(value)}</b></span>)}</span>
              </>
            ) : row.values.map((value, index) => (
              <span key={index} className="compact-series-row">
                {series.length > 1 && <span className="compact-series-name"><i style={{ background: series[index].color }} />{series[index].label}</span>}
                <span className="compact-series-bar"><i style={{ width: `${(Math.abs(value ?? 0) / top) * 100}%`, background: series[index].color }} /></span>
                <b>{fmt(value)}</b>
              </span>
            ))}
          </li>
        ))}
      </ol>
      <SrTable caption={caption} cols={["Periodo", ...series.map((serie) => serie.label)]} rows={rows.map((row) => [row.label, ...row.values.map(fmt)])} />
    </Frame>
  );
}
const observedCount = (...lists: Array<Array<number | null>>) => (lists[0] ?? []).filter((_, index) => lists.some((list) => list[index] != null)).length;

export function BarChart({ values, labels, highlight, color = "var(--color-accent-primary)", label = "Barras", unit = "S/", emptyMessage }: { values: Array<number | null>; labels?: string[]; highlight?: number; color?: string; label?: string; unit?: string; emptyMessage?: string }) {
  const data = values.map((v, i) => ({ x: labels?.[i] ?? String(i + 1), value: v }));
  const numeric = values.filter((v): v is number => v != null);
  const axis = financialAxis(numeric);
  const animate = useChartMotion();
  /* Barras TODAS en cero no son un gráfico: ocupan sus 220 px y no pintan
     nada. Medido en el libro de la casa, «Patrón de gasto por hora»: la hora
     es un campo opcional y ninguno de sus gastos la lleva, así que las 24
     franjas valen cero. Es la misma regla que `BarDuo` ya aplica —«doce
     barras en cero NO son una comparación»— y el renglón dice qué falta, que
     es lo único accionable. */
  const todasEnCero = numeric.length > 0 && numeric.every((value) => value === 0);
  if (!numeric.length || todasEnCero) {
    return (
      <Frame label={`${label}. Sin datos.`}>
        <EmptyChart message={emptyMessage ?? (todasEnCero
          ? "Todas las barras valen cero: no hay nada que comparar todavía."
          : "El gráfico aparecerá cuando exista una serie.")} />
      </Frame>
    );
  }
  if (observedCount(values) <= FEW_POINTS) return <CompactSeries labels={data.map((d) => d.x)} series={[{ label, color, values }]} unit={unit} caption={label} />;
  return (
    <Frame label={`${label}. Máximo ${unit} ${fmtValue(Math.max(...numeric))}.`}>
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RBarChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={14} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={axis.domain} ticks={axis.ticks} allowDataOverflow allowDecimals={false} tickFormatter={(v) => fmtAxis(Number(v))} />
          <Tooltip content={<ChartTip unit={unit} />} cursor={{ fill: "color-mix(in srgb, var(--color-ink-primary) 5%, transparent)" }} />
          <Bar maxBarSize={BAR_MAX} dataKey="value" name={label} radius={BAR_RADIUS} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs}>
            {data.map((_, i) => <Cell key={i} fill={highlight === i ? color : `color-mix(in srgb, ${color} 34%, var(--color-surface-deep))`} />)}
          </Bar>
        </RBarChart>
      </ResponsiveContainer>
      <SrTable caption={label} cols={["Barra", label]} rows={data.map((d) => [d.x, d.value == null ? "Sin dato" : fmtSerie(d.value, unit)])} />
    </Frame>
  );
}

/** Una celda de serie: «Sin dato» cuando el punto no existe, y nunca un cero
 *  que el lector tomaría por una medición. */
const celdaDeSerie = (valor: unknown, unit: string): string =>
  valor == null ? "Sin dato" : fmtSerie(Number(valor), unit);

// ——— Grouped bars (actual vs plan / two comparable measures) ———
export function BarDuo({ a, b, labels, aLabel = "Usado", bLabel = "Presupuesto", unit = "S/", aColor = "var(--color-data-outflow)", bColor = "var(--color-data-inicio)", aClass = "lg-used", bClass = "lg-plan", emptyMessage = "Define un presupuesto para construir la comparación." }: { a: Array<number | null>; b: Array<number | null>; labels?: string[]; aLabel?: string; bLabel?: string; unit?: string; aColor?: string; bColor?: string; aClass?: string; bClass?: string; emptyMessage?: string }) {
  /* `null` es un punto que NO EXISTE, y no se dibuja como una barra en cero:
     un mes anterior a que hubiera cuenta no tuvo un saldo mínimo de cero,
     no tuvo saldo. */
  const data = a.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), [aLabel]: value, [bLabel]: b[index] ?? null }));
  const [aVisible, setAVisible] = useState(true);
  const [bVisible, setBVisible] = useState(true);
  const axis = financialAxis([...(aVisible ? a : []), ...(bVisible ? b : [])].filter((value): value is number => value != null));
  const animate = useChartMotion();
  /* Doce barras en cero NO son una comparación.
     Sólo se comprobaba `data.length`, así que una serie entera de ceros
     dibujaba doce columnas vacías bajo un título que promete comparar dos
     cosas. Medido en Análisis › Crédito y metas con el libro de prueba de
     la demo: «Consumos frente a pagos» daba S/ 0.00 en los doce meses
     mientras el gráfico de ARRIBA, en el mismo panel, mostraba la deuda
     subiendo a S/ 3,210.40 en setiembre. Dos gráficos de este mismo archivo
     —desviación del gasto y peso de compromisos— ya filtraban así; el
     primitivo no. */
  const sinNadaQueComparar = !data.length || [...a, ...b].every((value) => !Number.isFinite(value) || value === 0);
  if (sinNadaQueComparar) return <Frame label={`${aLabel} vs ${bLabel}. Sin datos.`}><EmptyChart message={emptyMessage} /></Frame>;
  if (observedCount(a, b) <= FEW_POINTS) return <CompactSeries labels={data.map((row) => row.x)} series={[{ label: aLabel, color: aColor, values: a }, { label: bLabel, color: bColor, values: b }]} unit={unit} caption={`${aLabel} vs ${bLabel}`} />;
  return (
    <Frame label={`${aLabel} vs ${bLabel} por grupo.`} legend={<SeriesLegend aLabel={aLabel} bLabel={bLabel} aClass={`${aClass} is-bar`} bClass={`${bClass} is-bar`} aVisible={aVisible} bVisible={bVisible} onToggleA={() => setAVisible((visible) => !visible)} onToggleB={() => setBVisible((visible) => !visible)} />}>
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RBarChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer barGap={CHART_GEOMETRY.barGap}>
          <CartesianGrid vertical={false} stroke={GRID} />
          {/* Rótulos largos (categorías, metas) inclinados, como en el Pareto: con
              el eje a 12 px «Esenciales» y «Estilo de vida» chocaban, y una
              palabra larga no se puede partir. Los meses, cortos, van rectos. */}
          {data.some((row) => String(row.x).length > 5)
            ? <XAxis dataKey="x" tick={{ ...AXIS }} angle={-35} textAnchor="end" height={58} interval={0} tickLine={false} axisLine={{ stroke: GRID }} tickFormatter={(value) => { const label = axisLabel(String(value)); return label.length > 15 ? `${label.slice(0, 14)}…` : label; }} />
            : <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} interval={0} tickLine={false} axisLine={{ stroke: GRID }} />}
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={axis.domain} ticks={axis.ticks} allowDataOverflow allowDecimals={false} tickFormatter={(value) => fmtAxis(Number(value))} />
          <Tooltip content={<ChartTip unit={unit} />} cursor={{ fill: "color-mix(in srgb, var(--color-ink-primary) 5%, transparent)" }} />
          <Bar maxBarSize={BAR_MAX} dataKey={aLabel} name={aLabel} fill={aColor} radius={BAR_RADIUS} hide={!aVisible} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
          <Bar maxBarSize={BAR_MAX} dataKey={bLabel} name={bLabel} fill={bColor} radius={BAR_RADIUS} hide={!bVisible} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
        </RBarChart>
      </ResponsiveContainer>
      <SrTable caption={`${aLabel} vs ${bLabel}`} cols={["Grupo", aLabel, bLabel]} rows={data.map((row) => [row.x, celdaDeSerie(row[aLabel], unit), celdaDeSerie(row[bLabel], unit)])} />
    </Frame>
  );
}

// ——— Stacked bars (parts of one total, e.g. fixed + flexible expense) ———
export function StackedBarDuo({ a, b, labels, aLabel = "Fijo", bLabel = "Variable", unit = "S/", aColor = "var(--color-data-other)", bColor = "var(--color-data-inicio)", aClass = "lg-fixed", bClass = "lg-flexible" }: { a: number[]; b: number[]; labels?: string[]; aLabel?: string; bLabel?: string; unit?: string; aColor?: string; bColor?: string; aClass?: string; bClass?: string }) {
  const data = a.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), [aLabel]: value, [bLabel]: b[index] ?? 0 }));
  const [aVisible, setAVisible] = useState(true);
  const [bVisible, setBVisible] = useState(true);
  const totals = data.map((row) => (aVisible ? Number(row[aLabel]) : 0) + (bVisible ? Number(row[bLabel]) : 0));
  const axis = financialAxis(totals);
  const animate = useChartMotion();
  if (!data.length) return <Frame label={`${aLabel} y ${bLabel}. Sin datos.`}><EmptyChart message="Registra gastos para comparar su estructura." /></Frame>;
  if (observedCount(a, b) <= FEW_POINTS) return <CompactSeries labels={data.map((row) => row.x)} series={[{ label: aLabel, color: aColor, values: a }, { label: bLabel, color: bColor, values: b }]} unit={unit} caption={`${aLabel} y ${bLabel}`} stacked />;
  return (
    <Frame label={`${aLabel} y ${bLabel} apilados por periodo.`} legend={<SeriesLegend aLabel={aLabel} bLabel={bLabel} aClass={`${aClass} is-bar`} bClass={`${bClass} is-bar`} aVisible={aVisible} bVisible={bVisible} onToggleA={() => setAVisible((visible) => !visible)} onToggleB={() => setBVisible((visible) => !visible)} />}>
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RBarChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={14} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={axis.domain} ticks={axis.ticks} allowDataOverflow allowDecimals={false} tickFormatter={(value) => fmtAxis(Number(value))} />
          <Tooltip content={<ChartTip unit={unit} />} cursor={{ fill: "color-mix(in srgb, var(--color-ink-primary) 5%, transparent)" }} />
          <Bar maxBarSize={BAR_MAX} dataKey={aLabel} name={aLabel} stackId="expense" fill={aColor} hide={!aVisible} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
          <Bar maxBarSize={BAR_MAX} dataKey={bLabel} name={bLabel} stackId="expense" fill={bColor} radius={BAR_RADIUS} hide={!bVisible} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
        </RBarChart>
      </ResponsiveContainer>
      <SrTable caption={`${aLabel} y ${bLabel}`} cols={["Periodo", aLabel, bLabel, "Total"]} rows={data.map((row) => [row.x, `${unit} ${fmtValue(Number(row[aLabel]))}`, `${unit} ${fmtValue(Number(row[bLabel]))}`, `${unit} ${fmtValue(Number(row[aLabel]) + Number(row[bLabel]))}`])} />
    </Frame>
  );
}

// ——— Dual line (income vs expense) ———
export function LineDuo({ a, b, labels, aLabel = "Ingresos", bLabel = "Gastos", unit = "S/" }: { a: number[]; b: number[]; labels?: string[]; aLabel?: string; bLabel?: string; unit?: string }) {
  const data = a.map((v, i) => ({ x: labels?.[i] ?? String(i + 1), [aLabel]: v, [bLabel]: b[i] ?? 0 }));
  const [aVisible, setAVisible] = useState(true);
  const [bVisible, setBVisible] = useState(true);
  const axis = financialAxis([...(aVisible ? a : []), ...(bVisible ? b : [])]);
  const animate = useChartMotion();
  if (!data.length) return <Frame label={`${aLabel} vs ${bLabel}. Sin datos.`}><EmptyChart message="Registra ingresos o gastos para comparar." /></Frame>;
  return (
    <Frame label={`${aLabel} vs ${bLabel} por periodo.`} legend={<SeriesLegend aLabel={aLabel} bLabel={bLabel} aClass="lg-in" bClass="lg-out" aVisible={aVisible} bVisible={bVisible} onToggleA={() => setAVisible((visible) => !visible)} onToggleB={() => setBVisible((visible) => !visible)} />}>
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RLineChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={14} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={axis.domain} ticks={axis.ticks} allowDataOverflow allowDecimals={false} tickFormatter={(v) => fmtAxis(Number(v))} />
          <Tooltip content={<ChartTip unit={unit} />} cursor={{ stroke: GRID }} />
          <Line type="linear" dataKey={aLabel} stroke="var(--color-data-income)" strokeWidth={CHART_GEOMETRY.seriesStroke} dot={false} activeDot={{ r: CHART_GEOMETRY.activeDotRadius }} hide={!aVisible} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
          <Line type="linear" dataKey={bLabel} stroke="var(--color-data-outflow)" strokeWidth={CHART_GEOMETRY.seriesStroke} dot={false} activeDot={{ r: CHART_GEOMETRY.activeDotRadius }} hide={!bVisible} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
        </RLineChart>
      </ResponsiveContainer>
      <SrTable caption={`${aLabel} vs ${bLabel}`} cols={["Periodo", aLabel, bLabel]} rows={data.map((d) => [d.x, `${unit} ${fmtValue(Number(d[aLabel]))}`, `${unit} ${fmtValue(Number(d[bLabel]))}`])} />
    </Frame>
  );
}

// ——— Liquid balance vs cumulative accrual expense ———
// Same currency axis, no dual-axis distortion. The stepped area describes what was
// in liquid accounts at each close; the dashed line describes spending recognized
// so far, including card purchases that may not have left cash yet.
export function BalanceTrajectoryChart({
  balance,
  expense,
  labels,
  balanceLabel = "Saldo en cuentas",
  expenseLabel = "Gasto acumulado",
  unit = "S/",
  description
}: {
  balance: number[];
  expense: number[];
  labels?: string[];
  balanceLabel?: string;
  expenseLabel?: string;
  unit?: string;
  description?: string;
}) {
  const data = balance.map((value, index) => ({
    x: labels?.[index] ?? String(index + 1),
    [balanceLabel]: value,
    [expenseLabel]: expense[index] ?? 0
  }));
  const gid = `bt-${useId().replaceAll(":", "")}`;
  const [balanceVisible, setBalanceVisible] = useState(true);
  const [expenseVisible, setExpenseVisible] = useState(true);
  const axis = financialAxis([
    ...(balanceVisible ? balance : []),
    ...(expenseVisible ? expense : [])
  ]);
  const animate = useChartMotion();
  if (!data.length) return <Frame label={`${balanceLabel} y ${expenseLabel}. Sin datos.`}><EmptyChart message="Registra movimientos para construir el recorrido diario." /></Frame>;

  return (
    <Frame
      label={description ?? `${balanceLabel} y ${expenseLabel} por día.`}
      curve="step"
      legend={<SeriesLegend
        aLabel={balanceLabel}
        bLabel={expenseLabel}
        aClass="lg-balance"
        bClass="lg-spend"
        aVisible={balanceVisible}
        bVisible={expenseVisible}
        onToggleA={() => setBalanceVisible((visible) => !visible)}
        onToggleB={() => setExpenseVisible((visible) => !visible)}
      />}
    >
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RComposedChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer>
          <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: "var(--color-data-inicio)", stopOpacity: 0.26 }} />
            <stop offset="100%" style={{ stopColor: "var(--color-data-inicio)", stopOpacity: 0.02 }} />
          </linearGradient></defs>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={14} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={axis.domain} ticks={axis.ticks} allowDataOverflow allowDecimals={false} tickFormatter={(value) => fmtAxis(Number(value))} />
          <Tooltip content={<ChartTip unit={unit} />} cursor={{ stroke: GRID }} />
          <Area
            type="stepAfter"
            dataKey={balanceLabel}
            name={balanceLabel}
            stroke="var(--color-data-inicio)"
            strokeWidth={CHART_GEOMETRY.seriesStroke}
            fill={`url(#${gid})`}
            dot={false}
            activeDot={{ r: CHART_GEOMETRY.activeDotRadius, strokeWidth: CHART_GEOMETRY.activeDotStroke, stroke: "var(--color-surface-paper)" }}
            hide={!balanceVisible}
            isAnimationActive={animate}
            animationBegin={CHART_GEOMETRY.animationBeginMs}
            animationDuration={CHART_GEOMETRY.animationMs}
          />
          <Line
            type="stepAfter"
            dataKey={expenseLabel}
            name={expenseLabel}
            stroke="var(--color-data-outflow)"
            strokeWidth={CHART_GEOMETRY.seriesStroke}
            /* Continua: es gasto REAL acumulado. Discontinua se leía como
               estimación, que es lo que la raya significa en el resto del kit. */
            dot={false}
            activeDot={{ r: CHART_GEOMETRY.activeDotRadius, strokeWidth: CHART_GEOMETRY.activeDotStroke, stroke: "var(--color-surface-paper)" }}
            hide={!expenseVisible}
            isAnimationActive={animate}
            animationBegin={CHART_GEOMETRY.animationBeginMs}
            animationDuration={CHART_GEOMETRY.animationMs}
          />
        </RComposedChart>
      </ResponsiveContainer>
      <SrTable
        caption={`${balanceLabel} y ${expenseLabel}`}
        cols={["Día", balanceLabel, expenseLabel]}
        rows={data.map((row) => [row.x, `${unit} ${fmtValue(Number(row[balanceLabel]))}`, `${unit} ${fmtValue(Number(row[expenseLabel]))}`])}
      />
    </Frame>
  );
}

// ——— Personal balance sheet through time ———
function NetWorthHistoryChartFull({
  holdings,
  debt,
  netWorth,
  labels,
  unit = "S/",
  shared = false
}: {
  holdings: Array<number | null>;
  debt: Array<number | null>;
  netWorth: Array<number | null>;
  labels?: string[];
  unit?: string;
  shared?: boolean;
}) {
  // Holdings and debt are TWO SIDES OF ONE MONTH, so they share a column: positive
  // above the zero line, negative below. Side-by-side bars put them in different
  // columns and the relation between what you have and what you owe stops reading.
  // In a house these read as accusations —"lo que debes"— which is exactly the
  // vocabulary the product owner asked this app to stay out of: the arrangement is
  // about contributing to the home, not about who owes whom.
  const holdingsLabel = shared ? "La casa tiene" : "Tienes";
  const debtLabel = shared ? "La casa debe" : "Debes";
  const netWorthLabel = "Patrimonio neto";
  /* Un mes SIN balance no es un patrimonio de cero: se pasa como `null` y el
     gráfico deja el hueco. Antes dibujaba once meses planos en cero y luego
     una caída, que se lee como un derrumbe y era el día en que empezó a
     registrar. */
  const data = holdings.map((value, index) => ({
    x: labels?.[index] ?? String(index + 1),
    [holdingsLabel]: value,
    [debtLabel]: debt[index] == null ? null : -(debt[index] as number),
    [netWorthLabel]: netWorth[index] ?? null
  }));
  const [holdingsVisible, setHoldingsVisible] = useState(true);
  const [debtVisible, setDebtVisible] = useState(true);
  const [netWorthVisible, setNetWorthVisible] = useState(true);
  const axis = financialAxis([
    ...(holdingsVisible ? holdings : []),
    ...(debtVisible ? debt.map((value) => (value == null ? null : -value)) : []),
    ...(netWorthVisible ? netWorth : [])
  ].filter((value): value is number => value != null));
  const animate = useChartMotion();
  if (!holdings.some((value) => value != null)) return <Frame label="Patrimonio histórico. Sin datos."><EmptyChart message={shared ? "Registra cuentas para construir el balance de la casa." : "Registra cuentas o tarjetas para construir tu balance personal."} /></Frame>;

  return (
    <Frame
      label={`${holdingsLabel}, ${debtLabel.toLowerCase()} y ${shared ? "lo que queda" : "patrimonio neto"} por mes.`}
      legend={<MultiSeriesLegend items={[
        { label: holdingsLabel, colorClass: "lg-holdings is-bar", visible: holdingsVisible, onToggle: () => setHoldingsVisible((visible) => !visible) },
        { label: debtLabel, colorClass: "lg-debt is-bar", visible: debtVisible, onToggle: () => setDebtVisible((visible) => !visible) },
        { label: netWorthLabel, colorClass: "lg-networth", visible: netWorthVisible, onToggle: () => setNetWorthVisible((visible) => !visible) }
      ]} />}
    >
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RComposedChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer barGap={CHART_GEOMETRY.barGap} stackOffset="sign">
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={14} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={axis.domain} ticks={axis.ticks} allowDataOverflow allowDecimals={false} tickFormatter={(value) => fmtAxis(Number(value))} />
          <ReferenceLine y={0} stroke="var(--color-line-strong)" />
          <Tooltip content={<ChartTip unit={unit} absoluteNames={[debtLabel]} />} cursor={{ fill: "color-mix(in srgb, var(--color-ink-primary) 5%, transparent)" }} />
          <Bar maxBarSize={BAR_MAX} dataKey={holdingsLabel} name={holdingsLabel} stackId="balance" fill="var(--color-data-income)" radius={BAR_RADIUS} hide={!holdingsVisible} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
          <Bar maxBarSize={BAR_MAX} dataKey={debtLabel} name={debtLabel} stackId="balance" fill="var(--color-data-outflow)" radius={[0, 0, 4, 4]} hide={!debtVisible} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
          <Line type="linear" dataKey={netWorthLabel} name={netWorthLabel} stroke="var(--color-data-inicio)" strokeWidth={CHART_GEOMETRY.seriesStroke} dot={false} activeDot={{ r: CHART_GEOMETRY.activeDotRadius }} hide={!netWorthVisible} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
        </RComposedChart>
      </ResponsiveContainer>
      <SrTable caption="Patrimonio histórico" cols={["Mes", holdingsLabel, debtLabel, netWorthLabel]} rows={data.map((row, index) => [row.x, celdaDeSerie(row[holdingsLabel], unit), celdaDeSerie(debt[index], unit), celdaDeSerie(row[netWorthLabel], unit)])} />
    </Frame>
  );
}

// ——— Explicit goal funding through time: contributions, releases, running reserve ———
export function GoalFundingHistoryChart({ contributions, releases, reserved, labels, unit = "S/" }: { contributions: number[]; releases: number[]; reserved: number[]; labels?: string[]; unit?: string }) {
  const contributedLabel = "Aportado / reservado";
  const releasedLabel = "Liberado";
  const reservedLabel = "Total reservado";
  const data = contributions.map((value, index) => ({
    x: labels?.[index] ?? String(index + 1),
    [contributedLabel]: value,
    [releasedLabel]: -(releases[index] ?? 0),
    [reservedLabel]: reserved[index] ?? 0
  }));
  const [contributedVisible, setContributedVisible] = useState(true);
  const [releasedVisible, setReleasedVisible] = useState(true);
  const [reservedVisible, setReservedVisible] = useState(true);
  const axis = financialAxis([
    ...(contributedVisible ? contributions : []),
    ...(releasedVisible ? releases.map((value) => -value) : []),
    ...(reservedVisible ? reserved : [])
  ]);
  const animate = useChartMotion();
  if (!data.length || ![...contributions, ...releases, ...reserved].some((value) => value !== 0)) return <Frame label="Historial de metas. Sin datos."><EmptyChart message="Registra aportes o reservas para construir el historial de metas." /></Frame>;

  return (
    <Frame
      label="Aportes, liberaciones y total reservado en metas por mes."
      legend={<MultiSeriesLegend items={[
        { label: contributedLabel, colorClass: "lg-contributed is-bar", visible: contributedVisible, onToggle: () => setContributedVisible((visible) => !visible) },
        /* Sin nada liberado en el periodo la clave nombraba una serie que no
           dibuja nada: un color en la leyenda sin marca en el gráfico. */
        ...(releases.some((value) => value !== 0) ? [{ label: releasedLabel, colorClass: "lg-released is-bar", visible: releasedVisible, onToggle: () => setReleasedVisible((visible) => !visible) }] : []),
        { label: reservedLabel, colorClass: "lg-reserved", visible: reservedVisible, onToggle: () => setReservedVisible((visible) => !visible) }
      ]} />}
    >
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RComposedChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer barGap={CHART_GEOMETRY.barGap} stackOffset="sign">
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={14} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={axis.domain} ticks={axis.ticks} allowDataOverflow allowDecimals={false} tickFormatter={(value) => fmtAxis(Number(value))} />
          <ReferenceLine y={0} stroke="var(--color-line-strong)" />
          <Tooltip content={<ChartTip unit={unit} absoluteNames={[releasedLabel]} />} cursor={{ fill: "color-mix(in srgb, var(--color-ink-primary) 5%, transparent)" }} />
          <Bar maxBarSize={BAR_MAX} dataKey={contributedLabel} name={contributedLabel} stackId="funding" fill="var(--color-data-income)" radius={BAR_RADIUS} hide={!contributedVisible} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
          <Bar maxBarSize={BAR_MAX} dataKey={releasedLabel} name={releasedLabel} stackId="funding" fill="var(--color-data-outflow)" radius={[0, 0, 4, 4]} hide={!releasedVisible} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
          <Line type="linear" dataKey={reservedLabel} name={reservedLabel} stroke="var(--color-data-inicio)" strokeWidth={CHART_GEOMETRY.seriesStroke} dot={{ r: 4, fill: "var(--color-data-inicio)", stroke: "var(--color-surface-paper)", strokeWidth: 2 }} activeDot={{ r: CHART_GEOMETRY.activeDotRadius }} hide={!reservedVisible} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
        </RComposedChart>
      </ResponsiveContainer>
      <SrTable caption="Historial de fondos en metas" cols={["Mes", contributedLabel, releasedLabel, reservedLabel]} rows={data.map((row, index) => [row.x, `${unit} ${fmtValue(Number(row[contributedLabel]))}`, `${unit} ${fmtValue(releases[index] ?? 0)}`, `${unit} ${fmtValue(Number(row[reservedLabel]))}`])} />
    </Frame>
  );
}

// ——— Spendable balance expressed as months of recent spending ———
function CoverageHistoryChartFull({ values, labels }: { values: Array<number | null>; labels?: string[] }) {
  const data = values.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), value }));
  const numeric = values.filter((value): value is number => value != null);
  const animate = useChartMotion();
  if (!numeric.length) return <Frame label="Cobertura histórica. Sin datos."><EmptyChart message="Se necesitan gastos recientes para calcular la cobertura." /></Frame>;
  return (
    <Frame label="Meses de gasto reciente cubiertos por el saldo líquido.">
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RLineChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={14} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={[0, "auto"]} allowDecimals tickFormatter={(value) => Number(value).toLocaleString("es-PE", { maximumFractionDigits: 1 })} />
          <Tooltip content={<ChartTip unit="" suffix=" meses" />} cursor={{ stroke: GRID }} />
          <Line type="linear" dataKey="value" name="Meses de cobertura" stroke="var(--color-accent-olive)" strokeWidth={CHART_GEOMETRY.seriesStroke} dot={{ r: 4, fill: "var(--color-accent-olive)", stroke: "var(--color-surface-paper)", strokeWidth: 2 }} connectNulls={false} activeDot={{ r: CHART_GEOMETRY.activeDotRadius }} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
        </RLineChart>
      </ResponsiveContainer>
      <SrTable caption="Cobertura histórica" cols={["Mes", "Meses de cobertura"]} rows={data.map((row) => [row.x, row.value == null ? "Sin base" : `${fmtValue(row.value)} meses`])} />
    </Frame>
  );
}

// ——— Deterministic future balance from known dated obligations ———
export function KnownCashForecastChart({ values, labels, unit = "S/" }: { values: number[]; labels?: string[]; unit?: string }) {
  const data = values.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), value }));
  const gid = `fc-${useId().replaceAll(":", "")}`;
  const axis = financialAxis(values);
  const animate = useChartMotion();
  if (!data.length) return <Frame label="Proyección de caja. Sin datos."><EmptyChart message="Registra saldos y compromisos con fecha para construir la proyección." /></Frame>;
  return (
    <Frame label={`Saldo proyectado desde ${unit} ${fmtValue(values[0] ?? 0)} hasta ${unit} ${fmtValue(values.at(-1) ?? 0)}.`} curve="step">
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RAreaChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer>
          <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: "var(--color-accent-olive)", stopOpacity: 0.24 }} />
            <stop offset="100%" style={{ stopColor: "var(--color-accent-olive)", stopOpacity: 0.02 }} />
          </linearGradient></defs>
          <CartesianGrid vertical={false} stroke={GRID} />
          {/* Unas cinco fechas, sean cuantos sean los puntos: con «cada 4» fijo, la
              proyección hasta después del sueldo (40+ puntos) montaba diez
              fechas en 300 px de teléfono. */}
          <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval={data.length > 8 ? Math.ceil(data.length / 5) - 1 : "preserveStartEnd"} minTickGap={24} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={axis.domain} ticks={axis.ticks} allowDataOverflow allowDecimals={false} tickFormatter={(value) => fmtAxis(Number(value))} />
          <ReferenceLine y={0} stroke="var(--color-data-outflow)" strokeDasharray={REFERENCE_DASH} />
          <Tooltip content={<ChartTip unit={unit} />} cursor={{ stroke: GRID }} />
          <Area type="stepAfter" dataKey="value" name="Saldo proyectado" stroke="var(--color-accent-olive)" strokeWidth={CHART_GEOMETRY.seriesStroke} fill={`url(#${gid})`} dot={false} activeDot={{ r: CHART_GEOMETRY.activeDotRadius }} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
        </RAreaChart>
      </ResponsiveContainer>
      <SrTable caption="Saldo proyectado" cols={["Fecha", "Saldo proyectado"]} rows={data.map((row) => [row.x, `${unit} ${fmtValue(row.value)}`])} />
    </Frame>
  );
}

// ——— Shared credit line occupation by card ———
export function DebtUtilizationChart({ values, labels, debtLabels, limitLabels }: { values: Array<number | null>; labels: string[]; debtLabels?: string[]; limitLabels?: string[] }) {
  const data = values.flatMap((value, index) => value == null ? [] : [{ x: labels[index] ?? String(index + 1), value }]);
  const upper = Math.max(100, ...data.map((row) => row.value));
  const tickStep = upper > 100 ? 50 : 25;
  const ticks = Array.from({ length: Math.floor(upper / tickStep) + 1 }, (_, index) => index * tickStep);
  if (ticks.at(-1)! < upper) ticks.push(Math.ceil(upper / tickStep) * tickStep);
  const animate = useChartMotion();
  if (!data.length) return <Frame label="Uso de líneas de crédito. Sin datos."><EmptyChart message="Configura una línea y, si corresponde, el tipo de cambio manual." /></Frame>;
  return (
    <Frame label="Porcentaje ocupado de la línea compartida de cada tarjeta.">
      <ResponsiveContainer width="100%" height={Math.max(CHART_GEOMETRY.height, data.length * 46)}>
        <RBarChart data={data} layout="vertical" margin={{ ...CHART_GEOMETRY.margin, left: 12 }} accessibilityLayer>
          <CartesianGrid horizontal={false} stroke={GRID} />
          <XAxis type="number" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} domain={[0, ticks.at(-1) ?? 100]} ticks={ticks} allowDataOverflow tickFormatter={(value) => `${value}%`} />
          <YAxis type="category" dataKey="x" tick={AXIS} tickLine={false} axisLine={false} width={88} />
          <ReferenceLine x={100} stroke="var(--color-data-outflow)" strokeDasharray={REFERENCE_DASH} />
          <Tooltip content={<ChartTip unit="" suffix="%" />} cursor={{ fill: "color-mix(in srgb, var(--color-ink-primary) 5%, transparent)" }} />
          <Bar maxBarSize={BAR_MAX} dataKey="value" name="Línea ocupada" radius={[0, 4, 4, 0]} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs}>
            {data.map((row) => <Cell key={row.x} fill={row.value > 100 ? "var(--color-data-outflow)" : "var(--color-data-other)"} />)}
            {/* La cifra en la punta de cada barra (skill dataviz: barras →
                valor en el extremo): antes sólo el titular decía el 14 %. */}
            <LabelList dataKey="value" position="right" offset={8} formatter={(value: unknown) => `${Math.round(Number(value))}%`} style={{ fill: "var(--color-ink-primary)", fontFamily: "var(--font-data)", fontSize: "var(--text-foot)", fontWeight: 600 }} />
          </Bar>
        </RBarChart>
      </ResponsiveContainer>
      <SrTable caption="Uso de líneas de crédito" cols={["Tarjeta", "Uso", "Deuda", "Línea"]} rows={data.map((row) => {
        const originalIndex = labels.indexOf(row.x);
        return [row.x, `${fmtValue(row.value)}%`, debtLabels?.[originalIndex] ?? "—", limitLabels?.[originalIndex] ?? "—"];
      })} />
    </Frame>
  );
}

// ——— Signed distance from the person's own observed monthly average ———
export function SpendingDeviationChart({ values, labels, unit = "S/" }: { values: Array<number | null>; labels?: string[]; unit?: string }) {
  const data = values.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), value }));
  const numeric = values.filter((value): value is number => value != null);
  const maxAbs = Math.max(...numeric.map(Math.abs), 0);
  const positiveAxis = financialAxis([maxAbs]);
  const upper = positiveAxis.domain[1];
  const ticks = [...positiveAxis.ticks.slice(1).map((tick) => -tick).reverse(), ...positiveAxis.ticks];
  const animate = useChartMotion();
  const allComparableMonthsMatch = numeric.length > 0 && numeric.every((value) => value === 0);
  /* Con UN solo ciclo completo su desviación frente a su propio promedio es 0
     por definición: el gráfico dibujaba un eje de −1 a 1 vacío y decía «los
     meses comparables coinciden con su promedio» bajo un titular que pedía
     ciclos completos. Se compara desde dos. */
  if (numeric.length < 2) return <Frame label="Desviación del gasto. Sin base comparable."><EmptyChart message="Se necesitan al menos dos ciclos mensuales completos con gastos registrados." /></Frame>;
  /* Varios ciclos y todos en su promedio: es un dato, pero un eje de −1 a 1
     sin barras no lo dice — lo dice una frase. */
  if (allComparableMonthsMatch) return <Frame label="Desviación del gasto. Todos los ciclos en su promedio."><EmptyChart title="Sin desviación que dibujar." message="Cada ciclo completo quedó en su promedio: ninguna barra se aparta del cero." /></Frame>;
  return (
    <Frame label="Diferencia de cada ciclo mensual frente al promedio de los ciclos completos.">
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RBarChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={14} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={[-upper, upper]} ticks={ticks} allowDataOverflow allowDecimals={false} tickFormatter={(value) => fmtAxis(Number(value))} />
          <ReferenceLine y={0} stroke="var(--color-line-strong)" />
          <Tooltip content={<ChartTip unit={unit} />} cursor={{ fill: "color-mix(in srgb, var(--color-ink-primary) 5%, transparent)" }} />
          <Bar maxBarSize={BAR_MAX} dataKey="value" name="Diferencia vs. promedio" radius={BAR_RADIUS} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs}>
            {data.map((row) => <Cell key={row.x} fill={(row.value ?? 0) > 0 ? "var(--color-data-outflow)" : "var(--color-data-income)"} />)}
          </Bar>
        </RBarChart>
      </ResponsiveContainer>
      <SrTable caption="Desviación mensual del gasto" cols={["Mes", "Diferencia frente al promedio"]} rows={data.map((row) => [row.x, row.value == null ? "Sin mes completo" : `${row.value > 0 ? "+" : ""}${unit} ${fmtValue(row.value)}`])} />
    </Frame>
  );
}

// ——— Concentration as a ranked list (Gonzalo, 2026-09-26) ———
/* Era un Pareto: barras grises, una línea acumulada encima y los nombres
   inclinados, cortados («eudas y comis…»). «No me convence cómo está
   planteado». Ahora es lo que la pregunta pide —¿dónde se va la plata?—
   dicho como lista: una franja del 100 % con el color de cada uno, y debajo
   una fila por categoría con su nombre entero, su monto, su parte y una
   barra que se lee de un vistazo. Lo acumulado sigue en la frase de arriba
   y en la tabla para lectores de pantalla. */
export function CategoryConcentrationChart({ shares, cumulative, labels, amountLabels, colors, caption = "Concentración por categoría", itemLabel = "Categoría", description = "Participación del gasto por categoría, de mayor a menor." }: { shares: number[]; cumulative: number[]; labels: string[]; amountLabels?: string[]; colors?: Array<string | undefined>; caption?: string; itemLabel?: string; description?: string; shareLabel?: string; cumulativeLabel?: string }) {
  if (!shares.length) return <Frame label="Concentración por categoría. Sin datos."><EmptyChart message="Registra gastos con categoría para construir la concentración." /></Frame>;
  const top = Math.max(1, ...shares);
  const isOther = (label: string) => /^Otr[oa]s/.test(label);
  const colorAt = (index: number) => isOther(labels[index] ?? "") ? "var(--color-data-other)" : colors?.[index] ?? "var(--color-data-outflow)";
  return (
    <Frame label={description}>
      <div className="concentration">
        <span className="concentration-strip" aria-hidden="true">
          {shares.map((share, index) => <i key={index} style={{ flexGrow: Math.max(share, 0.5), background: colorAt(index) }} />)}
        </span>
        <ol className="concentration-list" aria-hidden="true">
          {shares.map((share, index) => (
            <li key={index} className={isOther(labels[index] ?? "") ? "is-other" : undefined}>
              <span className="concentration-rank">{isOther(labels[index] ?? "") ? "·" : index + 1}</span>
              <span className="concentration-name">{labels[index]}</span>
              <span className="concentration-share">{share > 0 && share < 1 ? "<1" : Math.round(share)}%</span>
              <span className="concentration-bar"><i style={{ width: `${(share / top) * 100}%`, background: colorAt(index) }} /></span>
              {amountLabels?.[index] && <span className="concentration-amount">{amountLabels[index]}</span>}
            </li>
          ))}
        </ol>
      </div>
      <SrTable caption={caption} cols={[itemLabel, "Monto", "Parte", "Parte acumulada"]} rows={shares.map((share, index) => [labels[index] ?? String(index + 1), amountLabels?.[index] ?? "—", `${fmtValue(share)}%`, `${fmtValue(cumulative[index] ?? 0)}%`])} />
    </Frame>
  );
}

// ——— Recorded fixed commitments expressed as a share of recorded income ———
function CommitmentBurdenChartFull({ values, labels, fixedLabels, incomeLabels }: { values: Array<number | null>; labels?: string[]; fixedLabels?: string[]; incomeLabels?: string[] }) {
  const data = values.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), value }));
  const numeric = values.filter((value): value is number => value != null);
  const upper = Math.max(100, Math.ceil(Math.max(...numeric, 0) / 25) * 25);
  const animate = useChartMotion();
  if (!numeric.length) return <Frame label="Gastos fijos frente a ingresos. Sin base comparable."><EmptyChart message="Se necesitan ciclos mensuales completos con ingresos y gastos fijos registrados." /></Frame>;
  return (
    <Frame label="Gasto fijo registrado como porcentaje del ingreso registrado por mes.">
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RLineChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={14} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={[0, upper]} ticks={Array.from({ length: upper / 25 + 1 }, (_, index) => index * 25)} tickFormatter={(value) => `${value}%`} />
          <Tooltip content={<ChartTip unit="" suffix="%" />} cursor={{ stroke: GRID }} />
          <Line type="linear" dataKey="value" name="Compromisos / ingresos" stroke="var(--color-accent-olive)" strokeWidth={CHART_GEOMETRY.seriesStroke} dot={{ r: 4, fill: "var(--color-accent-olive)", stroke: "var(--color-surface-paper)", strokeWidth: 2 }} connectNulls={false} activeDot={{ r: CHART_GEOMETRY.activeDotRadius }} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
        </RLineChart>
      </ResponsiveContainer>
      <SrTable caption="Peso mensual de compromisos fijos" cols={["Mes", "Gasto fijo", "Ingreso", "Peso"]} rows={data.map((row, index) => [row.x, fixedLabels?.[index] ?? "—", incomeLabels?.[index] ?? "—", row.value == null ? "Sin base" : `${fmtValue(row.value)}%`])} />
    </Frame>
  );
}

// ——— Monthly money left after recorded expense ———
function MarginHistoryChartFull({ values, labels, incomeLabels, expenseLabels, unit = "S/" }: { values: Array<number | null>; labels?: string[]; incomeLabels?: string[]; expenseLabels?: string[]; unit?: string }) {
  const data = values.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), value }));
  const numeric = values.filter((value): value is number => value != null);
  const animate = useChartMotion();
  if (!numeric.length) return <Frame label="Margen por ciclo mensual. Sin ciclos comparables."><EmptyChart message="Se necesitan ciclos mensuales completos con ingresos o gastos registrados." /></Frame>;
  /* La escala compartida: un ciclo con −450 bajo un paso de 2 mil bajaba el
     eje a −2k y aplastaba las barras positivas; ahora el borde queda en −450. */
  const axis = financialAxis(numeric);
  return (
    <Frame label="Ingreso registrado menos gasto registrado por mes completo.">
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RBarChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={14} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={axis.domain} ticks={axis.ticks} allowDataOverflow allowDecimals={false} tickFormatter={(value) => fmtAxis(Number(value))} />
          <ReferenceLine y={0} stroke="var(--color-line-strong)" />
          <Tooltip content={<ChartTip unit={unit} />} cursor={{ fill: "color-mix(in srgb, var(--color-ink-primary) 5%, transparent)" }} />
          <Bar maxBarSize={BAR_MAX} dataKey="value" name="Margen disponible" radius={BAR_RADIUS} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs}>
            {data.map((row) => <Cell key={row.x} fill={(row.value ?? 0) < 0 ? "var(--color-data-outflow)" : "var(--color-data-income)"} />)}
          </Bar>
        </RBarChart>
      </ResponsiveContainer>
      <SrTable caption="Margen disponible por mes" cols={["Mes", "Ingreso", "Gasto", "Margen"]} rows={data.map((row, index) => [row.x, incomeLabels?.[index] ?? "—", expenseLabels?.[index] ?? "—", row.value == null ? "Sin mes completo" : `${unit} ${fmtValue(row.value)}`])} />
    </Frame>
  );
}

// ——— Margin as a percentage of recorded income, without prescribing a target ———
function MarginRateChartFull({ values, labels }: { values: Array<number | null>; labels?: string[] }) {
  const data = values.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), value }));
  const numeric = values.filter((value): value is number => value != null);
  const animate = useChartMotion();
  if (!numeric.length) return <Frame label="Porción de ingreso disponible. Sin base."><EmptyChart message="Se necesitan ciclos mensuales completos con ingreso registrado." /></Frame>;
  const lower = Math.min(0, Math.floor(Math.min(...numeric) / 25) * 25);
  const upper = Math.max(100, Math.ceil(Math.max(...numeric) / 25) * 25);
  const ticks = Array.from({ length: (upper - lower) / 25 + 1 }, (_, index) => lower + index * 25);
  return (
    <Frame label="Porcentaje del ingreso registrado que quedó después del gasto registrado.">
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RLineChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={14} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={[lower, upper]} ticks={ticks} tickFormatter={(value) => `${fmtAxis(Number(value))}%`} />
          <ReferenceLine y={0} stroke="var(--color-data-outflow)" strokeDasharray={REFERENCE_DASH} />
          <Tooltip content={<ChartTip unit="" suffix="%" />} cursor={{ stroke: GRID }} />
          <Line type="linear" dataKey="value" name="Ingreso que quedó" stroke="var(--color-accent-olive)" strokeWidth={CHART_GEOMETRY.seriesStroke} dot={{ r: 4, fill: "var(--color-accent-olive)", stroke: "var(--color-surface-paper)", strokeWidth: 2 }} connectNulls={false} activeDot={{ r: CHART_GEOMETRY.activeDotRadius }} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
        </RLineChart>
      </ResponsiveContainer>
      <SrTable caption="Porción mensual de ingreso disponible" cols={["Mes", "Ingreso que quedó"]} rows={data.map((row) => [row.x, row.value == null ? "Sin base" : `${fmtValue(row.value)}%`])} />
    </Frame>
  );
}

// ——— When recorded income has arrived inside the configured financial cycle ———
export function IncomeTimingChart({ values, labels, amountLabels }: { values: number[]; labels?: string[]; amountLabels?: string[] }) {
  const data = values.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), value }));
  const gid = `income-timing-${useId().replaceAll(":", "")}`;
  const animate = useChartMotion();
  if (!values.some((value) => value > 0)) return <Frame label="Momento de ingreso. Sin datos."><EmptyChart message="Se necesitan ingresos en ciclos mensuales completos para construir el perfil." /></Frame>;
  return (
    <Frame label="Parte acumulada del ingreso según el día del ciclo financiero.">
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RAreaChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer>
          <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style={{ stopColor: "var(--color-data-income)", stopOpacity: 0.24 }} /><stop offset="100%" style={{ stopColor: "var(--color-data-income)", stopOpacity: 0.02 }} /></linearGradient></defs>
          <CartesianGrid vertical={false} stroke={GRID} />
          {/* En el eje sólo el número: «Día 1 · Día 6 · … · Día 31» repetía la
              palabra en cada rótulo y el último se salía del borde. La nota ya
              dice que es el día del ciclo, y el globo conserva «Día 7». */}
          <XAxis dataKey="x" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval={4} tickFormatter={(value) => String(value).replace(/^Día /, "")} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(value) => `${value}%`} />
          <Tooltip content={<ChartTip unit="" suffix="%" />} cursor={{ stroke: GRID }} />
          <Area type="stepAfter" dataKey="value" name="Ingreso acumulado" stroke="var(--color-data-income)" strokeWidth={CHART_GEOMETRY.seriesStroke} fill={`url(#${gid})`} dot={false} activeDot={{ r: CHART_GEOMETRY.activeDotRadius }} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
        </RAreaChart>
      </ResponsiveContainer>
      <SrTable caption="Momento del ingreso en el ciclo" cols={["Día del ciclo", "Ingreso del día", "Ingreso acumulado"]} rows={data.map((row, index) => [row.x, amountLabels?.[index] ?? "—", `${fmtValue(row.value)}%`])} />
    </Frame>
  );
}

// ——— Week-of-cycle × weekday pressure map with visible values and exact table ———
export function SpendingPressureHeatmap({ cells, observedMonths }: { cells: Array<{ weekIndex: number; weekdayIndex: number; value: number; amountLabel: string; movementCount: number }>; observedMonths: number }) {
  const weekdays = ["L", "M", "X", "J", "V", "S", "D"];
  const maxValue = Math.max(...cells.map((cell) => Math.max(0, cell.value)), 0);
  if (!observedMonths || !cells.some((cell) => cell.movementCount > 0)) return <Frame label="Presión temporal del gasto. Sin datos."><EmptyChart message="Se necesitan gastos en ciclos completos para construir el mapa." /></Frame>;
  return (
    <Frame label={`Gasto neto por semana del ciclo y día de la semana, agregado sobre ${observedMonths} ciclos completos.`}>
      <div className="spending-pressure-map" role="img" aria-label={`Mapa de gasto de ${observedMonths} ciclos completos. Cada celda muestra el monto neto registrado.`}>
        <span className="pressure-corner" aria-hidden="true" />
        {weekdays.map((day) => <strong className="pressure-weekday" key={day} aria-hidden="true">{day}</strong>)}
        {Array.from({ length: 5 }, (_, weekIndex) => <div className="pressure-row" key={weekIndex}>
          <strong aria-hidden="true">S{weekIndex + 1}</strong>
          {weekdays.map((_, weekdayIndex) => {
            const cell = cells.find((item) => item.weekIndex === weekIndex && item.weekdayIndex === weekdayIndex) ?? { value: 0, amountLabel: "S/ 0.00", movementCount: 0 };
            const intensity = maxValue > 0 ? Math.max(0, cell.value) / maxValue : 0;
            return <span
              key={weekdayIndex}
              data-refund={cell.value < 0 || undefined}
              data-empty={cell.movementCount === 0 || undefined}
              style={{ "--pressure-mix": `${Math.round(8 + intensity * 72)}%` } as CSSProperties}
              title={`${weekdays[weekdayIndex]} · semana ${weekIndex + 1}: ${cell.amountLabel} · ${cell.movementCount} movimientos`}
              aria-hidden="true"
            >{cell.movementCount === 0 ? "" : fmtAxis(cell.value)}</span>;
          })}
        </div>)}
      </div>
      <div className="pressure-legend" aria-hidden="true"><span>Menor</span><i /><i /><i /><i /><span>Mayor gasto</span></div>
      <SrTable caption="Presión temporal del gasto" cols={["Semana del ciclo", "Día", "Monto neto", "Movimientos"]} rows={cells.map((cell) => [`Semana ${cell.weekIndex + 1}`, ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"][cell.weekdayIndex], cell.amountLabel, cell.movementCount])} />
    </Frame>
  );
}

// ——— Known upcoming outflows by date; complements the balance forecast ———
export function UpcomingOutflowChart({ values, labels, unit = "S/" }: { values: number[]; labels?: string[]; unit?: string }) {
  const data = values.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), value }));
  const axis = financialAxis(values);
  const animate = useChartMotion();
  if (!values.some((value) => value > 0)) return <Frame label="Pagos programados. Sin fechas conocidas."><EmptyChart message="No hay pagos de tarjeta ni reglas de gasto conocidas en el horizonte." /></Frame>;
  return (
    <Frame label="Desembolsos conocidos por fecha durante los próximos 30 días.">
      <ResponsiveContainer width="100%" height={CHART_GEOMETRY.height}>
        <RBarChart data={data} margin={CHART_GEOMETRY.margin} accessibilityLayer>
          <CartesianGrid vertical={false} stroke={GRID} />
          {/* Una marca cada 5 días, fija: con 31 días y `preserveStartEnd` el eje
              soltaba rótulos a saltos (30 set, 6 oct, 12 oct… 24 oct) y no se
              sabía qué día era cada barra (Gonzalo, 2026-09-25). Mismo paso que
              «Saldo proyectado» de arriba, cuya lista da la fecha exacta de cada pago. */}
          <XAxis dataKey="x" tickFormatter={axisLabel} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} ticks={data.filter((_, index) => index % 5 === 0).map((row) => row.x)} interval={0} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={CHART_GEOMETRY.axisWidth} domain={axis.domain} ticks={axis.ticks} allowDataOverflow tickFormatter={(value) => fmtAxis(Number(value))} />
          <Tooltip content={<ChartTip unit={unit} />} cursor={{ fill: "color-mix(in srgb, var(--color-ink-primary) 5%, transparent)" }} />
          <Bar maxBarSize={BAR_MAX} dataKey="value" name="Desembolso conocido" fill="var(--color-data-outflow)" radius={BAR_RADIUS} isAnimationActive={animate} animationBegin={CHART_GEOMETRY.animationBeginMs} animationDuration={CHART_GEOMETRY.animationMs} />
        </RBarChart>
      </ResponsiveContainer>
      <SrTable caption="Pagos programados" cols={["Fecha", "Pago programado"]} rows={data.map((row) => [row.x, `${unit} ${fmtValue(row.value)}`])} />
    </Frame>
  );
}

// ——— Donut with legend ———
export function DonutKit({ segments, unit = "S/", label = "Composición" }: { segments: Array<{ label: string; value: number; color: string }>; unit?: string; label?: string }) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  const lead = [...segments].sort((a, b) => b.value - a.value)[0];
  const animate = useChartMotion();
  const [selectedSegment, setSelectedSegment] = useState<string | null>(null);
  const [previewSegment, setPreviewSegment] = useState<string | null>(null);
  if (!segments.length || total <= 0) return <Frame label={`${label}. Sin datos.`}><EmptyChart message="La composición aparecerá cuando registres gastos." /></Frame>;
  const selectedAvailable = selectedSegment && segments.some((segment) => segment.label === selectedSegment) ? selectedSegment : null;
  const activeLabel = previewSegment ?? selectedAvailable;
  const activeSegment = activeLabel ? segments.find((segment) => segment.label === activeLabel) : undefined;
  const activePercent = activeSegment ? sharePercentLabel((activeSegment.value / total) * 100) : null;
  return (
    <Frame label={`${label}. Total ${unit} ${fmtValue(total)}. Principal ${lead?.label} ${sharePercentLabel((lead?.value / total) * 100)}.`}>
      <div className="donut-layout">
        <div className="donut-wrap" style={{ width: CHART_GEOMETRY.donutSize, height: CHART_GEOMETRY.donutSize }}>
          <svg className="donut-track-layer" viewBox={`0 0 ${CHART_GEOMETRY.donutSize} ${CHART_GEOMETRY.donutSize}`} aria-hidden="true">
            <circle cx={CHART_GEOMETRY.donutSize / 2} cy={CHART_GEOMETRY.donutSize / 2} r={DONUT_TRACK_RADIUS} strokeWidth={DONUT_TRACK_STROKE} />
          </svg>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart accessibilityLayer={false}>
              <Pie
                data={segments}
                dataKey="value"
                nameKey="label"
                /* Sin foco propio: la dona no se opera con teclado; su lectura
                   está en la leyenda escrita y en la tabla accesible. */
                rootTabIndex={-1}
                innerRadius={DONUT_INNER_RADIUS}
                outerRadius={DONUT_OUTER_RADIUS}
                paddingAngle={CHART_GEOMETRY.donutPaddingAngle}
                stroke="none"
                isAnimationActive={animate}
                animationBegin={CHART_GEOMETRY.animationBeginMs}
                animationDuration={CHART_GEOMETRY.animationMs}
                onMouseEnter={(_entry, index) => setPreviewSegment(segments[index]?.label ?? null)}
                onMouseLeave={() => setPreviewSegment(null)}
              >
                {segments.map((s, i) => <Cell key={i} className="donut-sector" fill={s.color} opacity={!activeLabel || s.label === activeLabel ? 1 : 0.3} />)}
              </Pie>
              <Tooltip content={<ChartTip unit={unit} />} position={{ x: 0 }} />
            </PieChart>
          </ResponsiveContainer>
          <div className="donut-total" aria-hidden="true">
            <span>{activeSegment?.label ?? "total"}</span>
            {/* El centro de la dona lleva la cifra de cabecera del panel y
                tiene sitio para sus centavos: con el formato compacto de los
                EJES, S/ 6.70 se imprimía «S/ 6.7». Un eje puede abreviar
                porque es una escala; una cifra no. */}
            {/* El hueco de la dona mide ~75 px (donutSize 132 × 0,62, pin de
                geometría de Harmony) y «S/ 2,352.00» a 17 px pedía ~100: se
                cortaba en «/ 2,352.0». La cifra baja de tamaño según su largo
                en vez de salirse. */}
            {(() => {
              const figure = `${unit} ${fmtValue(activeSegment?.value ?? total)}`;
              return <strong data-size={figure.length >= 12 ? "s" : figure.length >= 9 ? "m" : undefined}>{figure}</strong>;
            })()}
            {activePercent != null && <small>{activePercent}</small>}
          </div>
        </div>
        <ol className="chart-legend donut-legend" aria-label={`Inspeccionar ${label.toLocaleLowerCase("es-PE")}`}>
          {segments.map((s) => (
            <li key={s.label}>
              <button
                type="button"
                className="donut-legend-button"
                aria-pressed={selectedAvailable === s.label}
                aria-label={`${selectedAvailable === s.label ? "Quitar destaque de" : "Destacar"} ${s.label}: ${unit} ${fmtValue(s.value)}, ${sharePercentLabel((s.value / total) * 100)}`}
                onClick={() => setSelectedSegment((current) => current === s.label ? null : s.label)}
                onPointerEnter={() => setPreviewSegment(s.label)}
                onPointerLeave={() => setPreviewSegment(null)}
                onFocus={() => setPreviewSegment(s.label)}
                onBlur={() => setPreviewSegment(null)}
              >
                <span className="legend-line" style={{ background: s.color }} aria-hidden="true" />
                <span>{s.label}</span>
                <strong>{unit} {fmtValue(s.value)}</strong>
                <small>{sharePercentLabel((s.value / total) * 100)}</small>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <SrTable caption={label} cols={["Categoría", "Monto", "%"]} rows={segments.map((s) => [s.label, `${unit} ${fmtValue(s.value)}`, sharePercentLabel((s.value / total) * 100)])} />
    </Frame>
  );
}

// ——— Largest purchases of the cycle, named ———
/* «Compras de mayor monto» comparaba dos barras por mes —«9 de cada 10, hasta»
   y «Compra mayor»— y con un solo ciclo quedaban dos columnas iguales sin
   nombre (Gonzalo, 2026-09-25: «no se entiende… que diga qué producto y de qué
   categoría»). Ahora son las compras mismas: barras horizontales ordenadas,
   cada una con su nombre y su categoría, el monto al extremo, y una línea en
   el umbral de «9 de cada 10 compras cuestan esto o menos». */
export interface TopPurchase { id: string; label: string; category: string; emoji?: string; date: string; dateLabel: string; amount: number }
/* Como la concentración (Gonzalo, 2026-09-26: «igual aquí»): una lista,
   no un gráfico con ejes. El nombre entero, su categoría y su fecha, el
   monto a la derecha y una barra proporcional a la compra más alta. La
   marca fina en la barra es el umbral de «9 de cada 10 compras». */
/* `texts` la reusa para «Lo que más se repite» (2026-10-03): la misma lista,
   con otros rótulos para el lector de pantalla. */
export function TopPurchasesChart({ items, threshold, unit = "S/", texts }: { items: TopPurchase[]; threshold?: number; unit?: string;
  texts?: { frame: string; caption: string; cols: [string, string, string, string]; empty: string } }) {
  if (!items.length) return <Frame label={`${texts?.caption ?? "Compras de mayor monto"}. Sin datos.`}><EmptyChart message={texts?.empty ?? "Aún no hay compras registradas en este ciclo."} /></Frame>;
  const top = Math.max(...items.map((item) => item.amount), 1);
  const mark = threshold != null && threshold > 0 && threshold < items[0].amount ? (threshold / top) * 100 : null;
  return (
    <Frame label={texts?.frame ?? "Las compras de mayor monto del ciclo, con su categoría y su fecha."}>
      <ol className="concentration-list top-purchases" aria-hidden="true">
        {items.map((item, index) => (
          <li key={item.id}>
            <span className="concentration-rank">{index + 1}</span>
            <span className="concentration-name">{item.label}</span>
            <span className="concentration-share">{unit} {fmtValue(item.amount)}</span>
            <span className="concentration-bar">
              <i style={{ width: `${(item.amount / top) * 100}%`, background: "var(--color-data-outflow)" }} />
              {mark != null && <b className="concentration-mark" style={{ left: `${mark}%` }} title="9 de cada 10 compras cuestan esto o menos" />}
            </span>
            <span className="concentration-amount">{item.emoji ? `${item.emoji} ` : ""}{item.category} · {item.dateLabel}</span>
          </li>
        ))}
      </ol>
      {mark != null && <p className="concentration-legend"><b aria-hidden="true" /> 9 de cada 10 compras del ciclo cuestan {unit} {fmtValue(threshold!)} o menos</p>}
      <SrTable caption={texts?.caption ?? "Compras de mayor monto"} cols={texts?.cols ?? ["Compra", "Categoría", "Fecha", "Monto"]} rows={items.map((item) => [item.label, item.category, item.dateLabel, `${unit} ${fmtValue(item.amount)}`])} />
    </Frame>
  );
}

/** Con 1–2 puntos, lista; desde el tercero, el área (2026-09-26). */
export function AreaChart(props: Parameters<typeof AreaChartFull>[0]) {
  if (observedCount(props.values) > 0 && observedCount(props.values) <= FEW_POINTS)
    return <CompactSeries labels={props.values.map((_, i) => props.labels?.[i] ?? String(i + 1))} series={[{ label: props.label ?? "Serie", color: props.color ?? "var(--color-accent-primary)", values: props.values }]} unit={props.unit ?? "S/"} caption={props.description ?? props.label ?? "Serie"} />;
  return <AreaChartFull {...props} />;
}

export function MarginHistoryChart(props: Parameters<typeof MarginHistoryChartFull>[0]) {
  if (observedCount(props.values) > 0 && observedCount(props.values) <= FEW_POINTS)
    return <CompactSeries labels={props.values.map((_, i) => props.labels?.[i] ?? String(i + 1))} series={[{ label: "Margen", color: "var(--color-data-inicio)", values: props.values }]} unit={props.unit ?? "S/"} caption="Margen por ciclo" />;
  return <MarginHistoryChartFull {...props} />;
}

export function MarginRateChart(props: Parameters<typeof MarginRateChartFull>[0]) {
  if (observedCount(props.values) > 0 && observedCount(props.values) <= FEW_POINTS)
    return <CompactSeries labels={props.values.map((_, i) => props.labels?.[i] ?? String(i + 1))} series={[{ label: "Margen sobre el ingreso", color: "var(--color-data-inicio)", values: props.values }]} unit="%" caption="Margen sobre el ingreso" />;
  return <MarginRateChartFull {...props} />;
}

export function NetWorthHistoryChart(props: Parameters<typeof NetWorthHistoryChartFull>[0]) {
  if (observedCount(props.netWorth) > 0 && observedCount(props.netWorth) <= FEW_POINTS)
    return <CompactSeries labels={props.netWorth.map((_, i) => props.labels?.[i] ?? String(i + 1))} unit={props.unit ?? "S/"} caption="Patrimonio neto"
      series={[{ label: "Tienes", color: "var(--color-data-income)", values: props.holdings }, { label: "Debes", color: "var(--color-data-outflow)", values: props.debt }, { label: "Neto", color: "var(--color-data-inicio)", values: props.netWorth }]} />;
  return <NetWorthHistoryChartFull {...props} />;
}

export function CoverageHistoryChart(props: Parameters<typeof CoverageHistoryChartFull>[0]) {
  if (observedCount(props.values) > 0 && observedCount(props.values) <= FEW_POINTS)
    return <CompactSeries labels={props.values.map((_, i) => props.labels?.[i] ?? String(i + 1))} series={[{ label: "Meses cubiertos", color: "var(--color-data-inicio)", values: props.values }]} unit="meses" caption="Meses de gasto cubiertos" />;
  return <CoverageHistoryChartFull {...props} />;
}

export function CommitmentBurdenChart(props: Parameters<typeof CommitmentBurdenChartFull>[0]) {
  if (observedCount(props.values) > 0 && observedCount(props.values) <= FEW_POINTS)
    return <CompactSeries labels={props.values.map((_, i) => props.labels?.[i] ?? String(i + 1))} series={[{ label: "Fijos sobre ingresos", color: "var(--color-data-leisure)", values: props.values }]} unit="%" caption="Gastos fijos frente a ingresos" />;
  return <CommitmentBurdenChartFull {...props} />;
}
