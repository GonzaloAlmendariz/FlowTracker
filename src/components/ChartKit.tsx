// Los gráficos de la app, dibujados con el motor propio (`motor/Plot`). Son de
// presentación: reciben números y ponen el rótulo, la leyenda, los colores y la
// tabla para el lector de pantalla. Los nombres y props no cambian al cambiar
// el motor, así que quien los usa no se entera.

import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { useMotionReduced } from "./Motion";
import { financialAxis, type Domain } from "./motor/escala";
import { HBars } from "./motor/HBars";
import { Plot, type PlotProps, type PlotSerie, type PlotTipRow } from "./motor/Plot";
import { sharePercentLabel } from "../data/format";
import { Glifo } from "./Glifo";
import { MarcaCategoria } from "./MarcaCategoria";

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
   sufijo es un conteo; con « meses» los decimales sí dicen algo, y por eso el
   sufijo entra en la condición. El porcentaje va entero, como en el resto de la app. Un valor no entero conserva sus
   decimales en vez de redondearse a escondidas. */
const COUNT_FORMAT = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 0 });
const fmtSerie = (n: number, unit: string, suffix = "") =>
  suffix === "%" ? `${n < 0 ? "−" : ""}${Math.round(Math.abs(n))}%` : unit === "" && suffix === "" && Number.isInteger(n) ? COUNT_FORMAT.format(n) : `${n < 0 ? "−" : ""}${unit ? `${unit} ` : ""}${fmtValue(Math.abs(n))}${suffix}`;
/* En el eje caben «22» y «S4»; el globo los nombra completos. */
const tipLabel = (label: string) => label.replace(/^(\d{1,2})$/, "Día $1").replace(/^S(\d)$/, "Semana $1");
/* Curvas RECTAS entre puntos (24-sep): con datos mensuales ralos, `monotone`
   inventaba valores entre dos meses —«Total reservado» subía desde mediados de
   agosto cuando los S/ 3,900 se apartaron en septiembre—. */

interface TTPayload { name?: string; value?: number; color?: string; stroke?: string; fill?: string; payload?: { fill?: string } }
export function ChartTip({ active, payload, label, unit = "S/", suffix = "", absoluteNames = [] }: { active?: boolean; payload?: TTPayload[]; label?: string | number; unit?: string; suffix?: string; absoluteNames?: string[] }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tt">
      {label != null && <strong>{label}</strong>}
      {payload.map((p, i) => (
        <span key={i} className="chart-tt-row">
          <i style={{ background: p.color ?? p.stroke ?? p.payload?.fill ?? "var(--color-accent-primary)" }} />
          {/* El monto no se parte: en el teléfono «S/» quedaba en una línea y
              «28,630.90» en la otra. Se corta, si hace falta, antes del monto. */}
          <span>{p.name ? `${p.name}: ` : ""}<b className="chart-tt-value">{fmtSerie(absoluteNames.includes(p.name ?? "") ? Math.abs(Number(p.value ?? 0)) : Number(p.value ?? 0), unit, suffix)}</b></span>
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
    <div className="chart-series-controls" role="group" aria-label="Series del gráfico">
      {toggle(aLabel, aVisible, bVisible, onToggleA, aClass)}
      {toggle(bLabel, bVisible, aVisible, onToggleB, bClass)}
    </div>
  );
}

function MultiSeriesLegend({ items }: { items: Array<{ label: string; colorClass: string; visible: boolean; onToggle: () => void }> }) {
  const visibleCount = items.filter((item) => item.visible).length;
  return (
    <div className="chart-series-controls" role="group" aria-label="Series del gráfico">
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

/** Un `Plot` con las cifras de la app: eje compacto, meses sin punto y el
 *  mismo globo en todos los gráficos. */
type TraceProps = Pick<PlotProps, "label" | "labels" | "ticks" | "xTicks" | "zero" | "formatX"> & {
  domain: Domain; series: PlotSerie[]; formatY?: PlotProps["formatY"]; unit: string; suffix?: string;
  /** Serie que se dibuja bajo cero pero se nombra en positivo («Debes»). */
  absolute?: string;
};
function Trace({ unit, suffix = "", absolute, formatY = fmtAxis, formatX, ...plot }: TraceProps) {
  const absoluteNames = absolute ? [absolute] : [];
  const exact = (row: PlotTipRow) => fmtSerie(row.name === absolute ? Math.abs(row.value) : row.value, unit, suffix);
  return (
    <Plot {...plot} formatY={formatY} formatX={formatX}
      tip={(label, rows) => <ChartTip active label={tipLabel(label)} payload={rows} unit={unit} suffix={suffix} absoluteNames={absoluteNames} />}
      tipText={(label, rows) => `${label}. ${rows.length ? rows.map((row) => `${row.name}: ${exact(row)}`).join(", ") : "Sin dato"}`} />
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
function AreaChartFull({ values, labels, color = "var(--color-data-inicio)", label = "Serie", unit = "S/", curve = "smooth", description }: { values: Array<number | null>; labels?: string[]; color?: string; label?: string; unit?: string; curve?: "smooth" | "step"; description?: string }) {
  const data = values.map((v, i) => ({ x: labels?.[i] ?? String(i + 1), value: v }));
  const numeric = values.filter((v): v is number => v != null);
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
          ? "Hay un solo ciclo registrado. La línea aparece desde el segundo."
          : "Registra movimientos para ver el gráfico."} />
      </Frame>
    );
  }
  return (
    <Frame label={description ?? `${label}. Máximo ${unit} ${fmtValue(Math.max(...numeric))}.`} curve={curve}>
      <Trace label={label} labels={data.map((row) => row.x)} unit={unit} {...financialAxis(numeric)} series={[{ name: label, values, kind: "area", color: color, curve: curve === "step" ? "step" : "linear" }]} />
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
    : unit === "%" ? `${value < 0 ? "−" : ""}${Math.round(Math.abs(value))}%` : unit === "meses" ? `${fmtValue(value)} meses` : fmtSerie(value, unit);
  return (
    <Frame label={`${caption}. ${rows.length} ${rows.length === 1 ? "periodo" : "periodos"}.`}>
      <ol className="compact-series" aria-hidden="true">
        {rows.map((row) => (
          <li key={row.label}>
            <span className="compact-series-label">{row.label}</span>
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

export function BarChart({ values, labels, highlight, color = "var(--color-data-inicio)", label = "Barras", unit = "S/", emptyMessage }: { values: Array<number | null>; labels?: string[]; highlight?: number; color?: string; label?: string; unit?: string; emptyMessage?: string }) {
  const data = values.map((v, i) => ({ x: labels?.[i] ?? String(i + 1), value: v }));
  const numeric = values.filter((v): v is number => v != null);
  const axis = financialAxis(numeric);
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
          ? "Sin montos en el periodo."
          : "Sin datos en este periodo.")} />
      </Frame>
    );
  }
  if (observedCount(values) <= FEW_POINTS) return <CompactSeries labels={data.map((d) => d.x)} series={[{ label, color, values }]} unit={unit} caption={label} />;
  return (
    <Frame label={`${label}. Máximo ${unit} ${fmtValue(Math.max(...numeric))}.`}>
      <Trace label={label} labels={data.map((row) => row.x)} unit={unit} domain={axis.domain} ticks={axis.ticks}
        series={[{ name: label, values, kind: "bar", color: (index) => highlight === index ? color : `color-mix(in srgb, ${color} 34%, var(--color-surface-deep))` }]} />
      <SrTable caption={label} cols={["Barra", label]} rows={data.map((d) => [d.x, d.value == null ? "Sin dato" : fmtSerie(d.value, unit)])} />
    </Frame>
  );
}

/** Una celda de serie: «Sin dato» cuando el punto no existe, y nunca un cero
 *  que el lector tomaría por una medición. */
const celdaDeSerie = (valor: unknown, unit: string): string =>
  valor == null ? "Sin dato" : fmtSerie(Number(valor), unit);

// ——— Grouped bars (actual vs plan / two comparable measures) ———
export function BarDuo({ a, b, labels, aLabel = "Usado", bLabel = "Presupuesto", unit = "S/", aColor = "var(--color-data-outflow)", bColor = "var(--color-data-inicio)", aClass = "lg-used", bClass = "lg-plan", emptyMessage = "Define un presupuesto para ver la comparación." }: { a: Array<number | null>; b: Array<number | null>; labels?: string[]; aLabel?: string; bLabel?: string; unit?: string; aColor?: string; bColor?: string; aClass?: string; bClass?: string; emptyMessage?: string }) {
  /* `null` es un punto que NO EXISTE, y no se dibuja como una barra en cero:
     un mes anterior a que hubiera cuenta no tuvo un saldo mínimo de cero,
     no tuvo saldo. */
  const data = a.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), [aLabel]: value, [bLabel]: b[index] ?? null }));
  const [aVisible, setAVisible] = useState(true);
  const [bVisible, setBVisible] = useState(true);
  const axis = financialAxis([...(aVisible ? a : []), ...(bVisible ? b : [])].filter((value): value is number => value != null));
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
  if (sinNadaQueComparar) return <Frame label={`${aLabel} frente a ${bLabel}. Sin datos.`}><EmptyChart message={emptyMessage} /></Frame>;
  if (observedCount(a, b) <= FEW_POINTS) return <CompactSeries labels={data.map((row) => row.x)} series={[{ label: aLabel, color: aColor, values: a }, { label: bLabel, color: bColor, values: b }]} unit={unit} caption={`${aLabel} frente a ${bLabel}`} />;
  return (
    <Frame label={`${aLabel} frente a ${bLabel} por categoría.`} legend={<SeriesLegend aLabel={aLabel} bLabel={bLabel} aClass={`${aClass} is-bar`} bClass={`${bClass} is-bar`} aVisible={aVisible} bVisible={bVisible} onToggleA={() => setAVisible((visible) => !visible)} onToggleB={() => setBVisible((visible) => !visible)} />}>
      {/* Rótulos largos (categorías, metas) inclinados: con el eje a 12 px
          «Esenciales» y «Estilo de vida» chocaban, y una palabra larga no se
          puede partir. Los meses, cortos, van rectos. */}
      <Trace label={`${aLabel} y ${bLabel}`} labels={data.map((row) => row.x)} unit={unit} domain={axis.domain} ticks={axis.ticks}
        xTicks={data.some((row) => String(row.x).length > 5) ? "slanted" : "fit"}
        series={[
          { name: aLabel, values: a, kind: "bar", color: aColor, hidden: !aVisible },
          { name: bLabel, values: b, kind: "bar", color: bColor, hidden: !bVisible }
        ]} />
      <SrTable caption={`${aLabel} frente a ${bLabel}`} cols={["Categoría", aLabel, bLabel]} rows={data.map((row) => [row.x, celdaDeSerie(row[aLabel], unit), celdaDeSerie(row[bLabel], unit)])} />
    </Frame>
  );
}

// ——— Stacked bars (parts of one total, e.g. fixed + flexible expense) ———
export function StackedBarDuo({ a, b, labels, aLabel = "Fijo", bLabel = "Variable", unit = "S/", aColor = "var(--color-data-leisure)", bColor = "var(--color-data-inicio)", aClass = "lg-fixed", bClass = "lg-flexible" }: { a: number[]; b: number[]; labels?: string[]; aLabel?: string; bLabel?: string; unit?: string; aColor?: string; bColor?: string; aClass?: string; bClass?: string }) {
  const data = a.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), [aLabel]: value, [bLabel]: b[index] ?? 0 }));
  const [aVisible, setAVisible] = useState(true);
  const [bVisible, setBVisible] = useState(true);
  const totals = data.map((row) => (aVisible ? Number(row[aLabel]) : 0) + (bVisible ? Number(row[bLabel]) : 0));
  const axis = financialAxis(totals);
  if (!data.length) return <Frame label={`${aLabel} y ${bLabel}. Sin datos.`}><EmptyChart message="Registra gastos para comparar su estructura." /></Frame>;
  if (observedCount(a, b) <= FEW_POINTS) return <CompactSeries labels={data.map((row) => row.x)} series={[{ label: aLabel, color: aColor, values: a }, { label: bLabel, color: bColor, values: b }]} unit={unit} caption={`${aLabel} y ${bLabel}`} stacked />;
  return (
    <Frame label={`${aLabel} y ${bLabel} apilados por periodo.`} legend={<SeriesLegend aLabel={aLabel} bLabel={bLabel} aClass={`${aClass} is-bar`} bClass={`${bClass} is-bar`} aVisible={aVisible} bVisible={bVisible} onToggleA={() => setAVisible((visible) => !visible)} onToggleB={() => setBVisible((visible) => !visible)} />}>
      <Trace label={`${aLabel} y ${bLabel}`} labels={data.map((row) => row.x)} unit={unit} domain={axis.domain} ticks={axis.ticks}
        series={[
          { name: aLabel, values: a, kind: "bar", stack: "total", color: aColor, hidden: !aVisible },
          { name: bLabel, values: b, kind: "bar", stack: "total", color: bColor, hidden: !bVisible }
        ]} />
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
  if (!data.length) return <Frame label={`${aLabel} frente a ${bLabel}. Sin datos.`}><EmptyChart message="Registra ingresos o gastos para comparar." /></Frame>;
  return (
    <Frame label={`${aLabel} frente a ${bLabel} por periodo.`} legend={<SeriesLegend aLabel={aLabel} bLabel={bLabel} aClass="lg-in" bClass="lg-out" aVisible={aVisible} bVisible={bVisible} onToggleA={() => setAVisible((visible) => !visible)} onToggleB={() => setBVisible((visible) => !visible)} />}>
      <Trace label={`${aLabel} y ${bLabel}`} labels={data.map((row) => row.x)} unit={unit} domain={axis.domain} ticks={axis.ticks}
        series={[
          { name: aLabel, values: a, kind: "line", color: "var(--color-data-income)", hidden: !aVisible },
          { name: bLabel, values: b, kind: "line", color: "var(--color-data-outflow)", hidden: !bVisible }
        ]} />
      <SrTable caption={`${aLabel} frente a ${bLabel}`} cols={["Periodo", aLabel, bLabel]} rows={data.map((d) => [d.x, `${unit} ${fmtValue(Number(d[aLabel]))}`, `${unit} ${fmtValue(Number(d[bLabel]))}`])} />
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
  const [balanceVisible, setBalanceVisible] = useState(true);
  const [expenseVisible, setExpenseVisible] = useState(true);
  const axis = financialAxis([
    ...(balanceVisible ? balance : []),
    ...(expenseVisible ? expense : [])
  ]);
  if (!data.length) return <Frame label={`${balanceLabel} y ${expenseLabel}. Sin datos.`}><EmptyChart message="Registra movimientos para ver el saldo por día." /></Frame>;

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
      <Trace label={`${balanceLabel} y ${expenseLabel}`} labels={data.map((row) => row.x)} unit={unit} domain={axis.domain} ticks={axis.ticks}
        series={[
          { name: balanceLabel, values: balance, kind: "area", curve: "step", color: "var(--color-data-inicio)", hidden: !balanceVisible },
          /* Continua: es gasto REAL acumulado. Discontinua se leía como
             estimación, que es lo que la raya significa en el resto del kit. */
          { name: expenseLabel, values: expense, kind: "line", curve: "step", color: "var(--color-data-outflow)", hidden: !expenseVisible }
        ]} />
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
  const holdingsLabel = shared ? "La casa dispone" : "Dispones";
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
  if (!holdings.some((value) => value != null)) return <Frame label="Patrimonio histórico. Sin datos."><EmptyChart message={shared ? "Registra cuentas para ver el patrimonio de la casa." : "Registra cuentas o tarjetas para ver tu patrimonio."} /></Frame>;

  return (
    <Frame
      label={`${holdingsLabel}, ${debtLabel.toLowerCase()} y ${shared ? "saldo de la casa" : "patrimonio neto"} por mes.`}
      legend={<MultiSeriesLegend items={[
        { label: holdingsLabel, colorClass: "lg-holdings is-bar", visible: holdingsVisible, onToggle: () => setHoldingsVisible((visible) => !visible) },
        { label: debtLabel, colorClass: "lg-debt is-bar", visible: debtVisible, onToggle: () => setDebtVisible((visible) => !visible) },
        { label: netWorthLabel, colorClass: "lg-networth", visible: netWorthVisible, onToggle: () => setNetWorthVisible((visible) => !visible) }
      ]} />}
    >
      <Trace label="Patrimonio por mes" labels={data.map((row) => row.x)} unit={unit} absolute={debtLabel} domain={axis.domain} ticks={axis.ticks} zero="firm"
        series={[
          { name: holdingsLabel, values: holdings, kind: "bar", stack: "balance", color: "var(--color-data-income)", hidden: !holdingsVisible },
          { name: debtLabel, values: debt.map((value) => value == null ? null : -value), kind: "bar", stack: "balance", color: "var(--color-data-outflow)", hidden: !debtVisible },
          { name: netWorthLabel, values: netWorth, kind: "line", color: "var(--color-data-inicio)", hidden: !netWorthVisible }
        ]} />
      <SrTable caption="Patrimonio histórico" cols={["Mes", holdingsLabel, debtLabel, netWorthLabel]} rows={data.map((row, index) => [row.x, celdaDeSerie(row[holdingsLabel], unit), celdaDeSerie(debt[index], unit), celdaDeSerie(row[netWorthLabel], unit)])} />
    </Frame>
  );
}

// ——— Explicit goal funding through time: contributions, releases, running reserve ———
export function GoalFundingHistoryChart({ contributions, releases, reserved, labels, unit = "S/" }: { contributions: number[]; releases: number[]; reserved: number[]; labels?: string[]; unit?: string }) {
  const contributedLabel = "Aportado";
  const releasedLabel = "Retirado";
  const reservedLabel = "Total apartado";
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
  if (!data.length || ![...contributions, ...releases, ...reserved].some((value) => value !== 0)) return <Frame label="Historial de ahorro. Sin datos."><EmptyChart message="Registra aportes o reservas para ver el historial de ahorro." /></Frame>;

  return (
    <Frame
      label="Aportes, liberaciones y total apartado por mes."
      legend={<MultiSeriesLegend items={[
        { label: contributedLabel, colorClass: "lg-contributed is-bar", visible: contributedVisible, onToggle: () => setContributedVisible((visible) => !visible) },
        /* Sin nada liberado en el periodo la clave nombraba una serie que no
           dibuja nada: un color en la leyenda sin marca en el gráfico. */
        ...(releases.some((value) => value !== 0) ? [{ label: releasedLabel, colorClass: "lg-released is-bar", visible: releasedVisible, onToggle: () => setReleasedVisible((visible) => !visible) }] : []),
        { label: reservedLabel, colorClass: "lg-reserved", visible: reservedVisible, onToggle: () => setReservedVisible((visible) => !visible) }
      ]} />}
    >
      <Trace label="Historial de ahorro" labels={data.map((row) => row.x)} unit={unit} absolute={releasedLabel} domain={axis.domain} ticks={axis.ticks} zero="firm"
        series={[
          { name: contributedLabel, values: contributions, kind: "bar", stack: "funding", color: "var(--color-data-income)", hidden: !contributedVisible },
          { name: releasedLabel, values: releases.map((value) => -value), kind: "bar", stack: "funding", color: "var(--color-data-outflow)", hidden: !releasedVisible },
          { name: reservedLabel, values: reserved, kind: "line", color: "var(--color-data-inicio)", dots: true, hidden: !reservedVisible }
        ]} />
      <SrTable caption="Historial de dinero apartado" cols={["Mes", contributedLabel, releasedLabel, reservedLabel]} rows={data.map((row, index) => [row.x, `${unit} ${fmtValue(Number(row[contributedLabel]))}`, `${unit} ${fmtValue(releases[index] ?? 0)}`, `${unit} ${fmtValue(Number(row[reservedLabel]))}`])} />
    </Frame>
  );
}

// ——— Spendable balance expressed as months of recent spending ———
function CoverageHistoryChartFull({ values, labels }: { values: Array<number | null>; labels?: string[] }) {
  const data = values.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), value }));
  const numeric = values.filter((value): value is number => value != null);
  if (!numeric.length) return <Frame label="Cobertura histórica. Sin datos."><EmptyChart message="Se necesitan gastos recientes para calcular la cobertura." /></Frame>;
  return (
    <Frame label="Meses de gasto reciente cubiertos por el saldo líquido.">
      <Trace label="Meses de cobertura" labels={data.map((row) => row.x)} unit="" suffix=" meses" {...financialAxis(numeric)}
        formatY={(value) => value.toLocaleString("es-PE", { maximumFractionDigits: 2 })}
        series={[{ name: "Meses de cobertura", values, kind: "line", color: "var(--color-data-inicio)", dots: true }]} />
      <SrTable caption="Cobertura histórica" cols={["Mes", "Meses de cobertura"]} rows={data.map((row) => [row.x, row.value == null ? "Sin base" : `${fmtValue(row.value)} meses`])} />
    </Frame>
  );
}

// ——— Deterministic future balance from known dated obligations ———
export function KnownCashForecastChart({ values, labels, unit = "S/" }: { values: number[]; labels?: string[]; unit?: string }) {
  const data = values.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), value }));
  const axis = financialAxis(values);
  if (!data.length) return <Frame label="Proyección de caja. Sin datos."><EmptyChart message="Registra saldos y compromisos con fecha para ver la proyección." /></Frame>;
  return (
    <Frame label={`Saldo proyectado desde ${unit} ${fmtValue(values[0] ?? 0)} hasta ${unit} ${fmtValue(values.at(-1) ?? 0)}.`} curve="step">
      {/* Unas cinco fechas, sean cuantos sean los puntos: con «cada 4» fijo, la
          proyección hasta después del sueldo (40+ puntos) montaba diez
          fechas en 300 px de teléfono. */}
      <Trace label="Saldo proyectado" labels={data.map((row) => row.x)} unit={unit} domain={axis.domain} ticks={axis.ticks} zero="alert"
        xTicks={data.length > 8 ? { every: Math.ceil(data.length / 5) } : "fit"}
        series={[{ name: "Saldo proyectado", values, kind: "area", color: "var(--color-data-inicio)", curve: "step" }]} />
      <SrTable caption="Saldo proyectado" cols={["Fecha", "Saldo proyectado"]} rows={data.map((row) => [row.x, `${unit} ${fmtValue(row.value)}`])} />
    </Frame>
  );
}

// ——— Shared credit line occupation by card ———
export function DebtUtilizationChart({ values, labels, debtLabels, limitLabels }: { values: Array<number | null>; labels: string[]; debtLabels?: string[]; limitLabels?: string[] }) {
  const data = values.flatMap((value, index) => value == null ? [] : [{ x: labels[index] ?? String(index + 1), value: Math.max(0, value), index }]);
  const upper = Math.max(100, ...data.map((row) => row.value));
  const tickStep = upper > 100 ? 50 : 25;
  const ticks = Array.from({ length: Math.floor(upper / tickStep) + 1 }, (_, index) => index * tickStep);
  if (ticks.at(-1)! < upper) ticks.push(Math.ceil(upper / tickStep) * tickStep);
  if (!data.length) return <Frame label="Uso de líneas de crédito. Sin datos."><EmptyChart message="Configura una línea y, si corresponde, el tipo de cambio manual." /></Frame>;
  return (
    <Frame label="Porcentaje ocupado de la línea compartida de cada tarjeta.">
      <HBars label={data.map((row) => `${row.x}: ${Math.round(row.value)}%`).join(". ")} ticks={ticks} limit={100} format={(value) => `${value}%`}
        rows={data.map((row) => ({ name: row.x, value: row.value, color: row.value > 100 ? "var(--color-data-outflow)" : "var(--color-data-income)" }))} />
      <SrTable caption="Uso de líneas de crédito" cols={["Tarjeta", "Uso", "Deuda", "Línea"]} rows={data.map((row) => {
        return [row.x, `${fmtValue(row.value)}%`, debtLabels?.[row.index] ?? "—", limitLabels?.[row.index] ?? "—"];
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
  const allComparableMonthsMatch = numeric.length > 0 && numeric.every((value) => value === 0);
  /* Con UN solo ciclo completo su desviación frente a su propio promedio es 0
     por definición: el gráfico dibujaba un eje de −1 a 1 vacío y decía «los
     meses comparables coinciden con su promedio» bajo un titular que pedía
     ciclos completos. Se compara desde dos. */
  if (numeric.length < 2) return <Frame label="Desviación del gasto. Sin base comparable."><EmptyChart message="Se necesitan al menos dos ciclos mensuales completos con gastos registrados." /></Frame>;
  /* Varios ciclos y todos en su promedio: es un dato, pero un eje de −1 a 1
     sin barras no lo dice — lo dice una frase. */
  if (allComparableMonthsMatch) return <Frame label="Desviación del gasto. Todos los ciclos en su promedio."><EmptyChart title="Sin desviación" message="Todos los ciclos completos son iguales al promedio." /></Frame>;
  return (
    <Frame label="Diferencia de cada periodo frente al promedio.">
      <Trace label="Diferencia frente al promedio" labels={data.map((row) => row.x)} unit={unit} domain={[-upper, upper]} ticks={ticks} zero="firm"
        series={[{ name: "Diferencia frente al promedio", values, kind: "bar", color: (index) => (values[index] ?? 0) > 0 ? "var(--color-data-outflow)" : "var(--color-data-income)" }]} />
      <SrTable caption="Desviación del gasto" cols={["Periodo", "Diferencia frente al promedio"]} rows={data.map((row) => [row.x, row.value == null ? "Sin periodo completo" : `${row.value > 0 ? "+" : ""}${unit} ${fmtValue(row.value)}`])} />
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
export function CategoryConcentrationChart({ shares, cumulative, labels, restAt, amountLabels, colors, glyphs, caption = "Concentración por subcategoría", itemLabel = "Subcategoría", description = "Participación del gasto por subcategoría, de mayor a menor." }: { shares: number[]; cumulative: number[]; labels: string[]; restAt?: number; amountLabels?: string[]; colors?: Array<string | undefined>; glyphs?: Array<string | undefined>; caption?: string; itemLabel?: string; description?: string; shareLabel?: string; cumulativeLabel?: string }) {
  if (!shares.length) return <Frame label="Concentración por subcategoría. Sin datos."><EmptyChart message="Registra gastos con subcategoría para ver la concentración." /></Frame>;
  const top = Math.max(1, ...shares);
  /* La fila que junta el resto la dice quien arma la lista: por el nombre, la
     subcategoría «Otros» de una persona perdía su número y su color. */
  const isOther = (index: number) => index === restAt;
  const colorAt = (index: number) => isOther(index) ? "var(--color-data-other)" : colors?.[index] ?? "var(--color-data-outflow)";
  return (
    <Frame label={description}>
      <div className="concentration">
        <span className="concentration-strip" aria-hidden="true">
          {shares.map((share, index) => <i key={index} style={{ flexGrow: Math.max(share, 0.5), background: colorAt(index) }} />)}
        </span>
        <ol className="concentration-list is-inline" aria-hidden="true">
          {shares.map((share, index) => (
            <li key={index} className={isOther(index) ? "is-other" : undefined}>
              <span className={glyphs ? "concentration-rank is-glyph" : "concentration-rank"} style={glyphs ? { "--tono": colorAt(index) } as CSSProperties : undefined}>
                {glyphs ? <Glifo emoji={glyphs[index]} fallback={<MarcaCategoria color={colorAt(index)} />} /> : isOther(index) ? "" : index + 1}
              </span>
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
  if (!numeric.length) return <Frame label="Gastos fijos frente a ingresos. Sin base comparable."><EmptyChart message="Se necesitan ciclos mensuales completos con ingresos y gastos fijos registrados." /></Frame>;
  return (
    <Frame label="Gasto fijo registrado como porcentaje del ingreso registrado por mes.">
      <Trace label="Gastos fijos frente a ingresos" labels={data.map((row) => row.x)} unit="" suffix="%" domain={[0, upper]} ticks={Array.from({ length: upper / 25 + 1 }, (_, index) => index * 25)}
        formatY={(value) => `${value}%`} series={[{ name: "Gastos fijos sobre ingresos", values, kind: "line", color: "var(--color-data-inicio)", dots: true }]} />
      <SrTable caption="Proporción mensual de gastos fijos" cols={["Mes", "Gasto fijo", "Ingreso", "Proporción"]} rows={data.map((row, index) => [row.x, fixedLabels?.[index] ?? "—", incomeLabels?.[index] ?? "—", row.value == null ? "Sin base" : `${fmtValue(row.value)}%`])} />
    </Frame>
  );
}

// ——— Monthly money left after recorded expense ———
function MarginHistoryChartFull({ values, labels, incomeLabels, expenseLabels, unit = "S/" }: { values: Array<number | null>; labels?: string[]; incomeLabels?: string[]; expenseLabels?: string[]; unit?: string }) {
  const data = values.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), value }));
  const numeric = values.filter((value): value is number => value != null);
  if (!numeric.length) return <Frame label="Margen por ciclo mensual. Sin ciclos comparables."><EmptyChart message="Se necesitan ciclos mensuales completos con ingresos o gastos registrados." /></Frame>;
  /* La escala compartida: un ciclo con −450 bajo un paso de 2 mil bajaba el
     eje a −2k y aplastaba las barras positivas; ahora el borde queda en −450. */
  const axis = financialAxis(numeric);
  return (
    <Frame label="Ingreso registrado menos gasto registrado por mes completo.">
      <Trace label="Margen disponible" labels={data.map((row) => row.x)} unit={unit} domain={axis.domain} ticks={axis.ticks} zero="firm"
        series={[{ name: "Margen disponible", values, kind: "bar", color: (index) => (values[index] ?? 0) < 0 ? "var(--color-data-outflow)" : "var(--color-data-income)" }]} />
      <SrTable caption="Margen disponible por mes" cols={["Mes", "Ingreso", "Gasto", "Margen"]} rows={data.map((row, index) => [row.x, incomeLabels?.[index] ?? "—", expenseLabels?.[index] ?? "—", row.value == null ? "Sin mes completo" : `${unit} ${fmtValue(row.value)}`])} />
    </Frame>
  );
}

// ——— Margin as a percentage of recorded income, without prescribing a target ———
function MarginRateChartFull({ values, labels }: { values: Array<number | null>; labels?: string[] }) {
  const data = values.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), value }));
  const numeric = values.filter((value): value is number => value != null);
  if (!numeric.length) return <Frame label="Porción de ingreso disponible. Sin base."><EmptyChart message="Se necesitan ciclos mensuales completos con ingreso registrado." /></Frame>;
  const lower = Math.min(0, Math.floor(Math.min(...numeric) / 25) * 25);
  const upper = Math.max(100, Math.ceil(Math.max(...numeric) / 25) * 25);
  const ticks = Array.from({ length: (upper - lower) / 25 + 1 }, (_, index) => lower + index * 25);
  return (
    <Frame label="Porcentaje del ingreso registrado disponible después del gasto registrado.">
      <Trace label="Ingreso sin gastar" labels={data.map((row) => row.x)} unit="" suffix="%" domain={[lower, upper]} ticks={ticks} zero="alert"
        formatY={(value) => `${fmtAxis(value)}%`} series={[{ name: "Ingreso sin gastar", values, kind: "line", color: "var(--color-data-inicio)", dots: true }]} />
      <SrTable caption="Porción mensual de ingreso disponible" cols={["Mes", "Ingreso sin gastar"]} rows={data.map((row) => [row.x, row.value == null ? "Sin base" : `${fmtValue(row.value)}%`])} />
    </Frame>
  );
}

// ——— When recorded income has arrived inside the configured financial cycle ———
export function IncomeTimingChart({ values, labels, amountLabels }: { values: number[]; labels?: string[]; amountLabels?: string[] }) {
  const data = values.map((value, index) => ({ x: labels?.[index] ?? String(index + 1), value }));
  if (!values.some((value) => value > 0)) return <Frame label="Momento de ingreso. Sin datos."><EmptyChart message="Se necesitan ingresos en ciclos mensuales completos para construir el perfil." /></Frame>;
  return (
    <Frame label="Parte acumulada del ingreso según el día del ciclo financiero.">
      {/* En el eje sólo el número: «Día 1 · Día 6 · … · Día 31» repetía la
          palabra en cada rótulo y el último se salía del borde. La nota ya
          dice que es el día del ciclo, y el globo conserva «Día 7». */}
      <Trace label="Ingreso acumulado" labels={data.map((row) => row.x)} unit="" suffix="%" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]}
        formatX={(value) => value.replace(/^Día /, "")} xTicks={{ every: 5 }} formatY={(value) => `${value}%`}
        series={[{ name: "Ingreso acumulado", values, kind: "area", color: "var(--color-data-income)", curve: "step" }]} />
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
              title={`${weekdays[weekdayIndex]} · semana ${weekIndex + 1}: ${cell.amountLabel} · ${cell.movementCount} ${cell.movementCount === 1 ? "movimiento" : "movimientos"}`}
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
  if (!values.some((value) => value > 0)) return <Frame label="Pagos programados. Sin fechas conocidas."><EmptyChart message="No hay pagos de tarjeta ni reglas de gasto conocidas en el horizonte." /></Frame>;
  return (
    <Frame label="Desembolsos conocidos por fecha durante los próximos 30 días.">
      {/* Una marca cada 5 días, fija: con 31 días el eje soltaba rótulos a
          saltos (30 set, 6 oct, 12 oct… 24 oct) y no se sabía qué día era cada
          barra (Gonzalo, 2026-09-25). */}
      <Trace label="Pagos programados" labels={data.map((row) => row.x)} unit={unit} domain={axis.domain} ticks={axis.ticks} xTicks={{ every: 5 }}
        series={[{ name: "Desembolso conocido", values, kind: "bar", color: "var(--color-data-outflow)" }]} />
      <SrTable caption="Pagos programados" cols={["Fecha", "Pago programado"]} rows={data.map((row) => [row.x, `${unit} ${fmtValue(row.value)}`])} />
    </Frame>
  );
}

// ——— Donut with legend ———
export function DonutKit({ segments, unit = "S/", label = "Composición" }: { segments: Array<{ label: string; value: number; color: string }>; unit?: string; label?: string }) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  const lead = [...segments].sort((a, b) => b.value - a.value)[0];
  const animate = !useMotionReduced();
  const [selectedSegment, setSelectedSegment] = useState<string | null>(null);
  const [previewSegment, setPreviewSegment] = useState<string | null>(null);
  if (!segments.length || total <= 0) return <Frame label={`${label}. Sin datos.`}><EmptyChart message="La composición aparecerá cuando registres gastos." /></Frame>;
  const selectedAvailable = selectedSegment && segments.some((segment) => segment.label === selectedSegment) ? selectedSegment : null;
  const activeLabel = previewSegment ?? selectedAvailable;
  const activeSegment = activeLabel ? segments.find((segment) => segment.label === activeLabel) : undefined;
  const activePercent = activeSegment ? sharePercentLabel((activeSegment.value / total) * 100) : null;
  return (
    <Frame label={`${label}. Total ${unit} ${fmtValue(total)}. Principal ${lead?.label} ${sharePercentLabel((lead?.value / total) * 100)}.`}>
      {/* Barra apilada al 100 % en vez de dona (Gonzalo, 2026-12-12: «el pie
          no es el mejor gráfico»). Los largos se comparan mejor que los
          ángulos, y la barra se lee de izquierda a derecha en el mismo orden
          que la leyenda de abajo. */}
      <div className="donut-layout share-layout">
        <div className="share-head" aria-hidden="true">
          <span>{activeSegment?.label ?? "Total"}</span>
          <strong>{unit} {fmtValue(activeSegment?.value ?? total)}</strong>
          {activePercent != null && <small>{activePercent}</small>}
        </div>
        <div className={`share-bar${animate ? " is-animated" : ""}`} aria-hidden="true">
          {segments.map((s) => (
            <span key={s.label} className="donut-sector share-bar-seg" title={`${s.label}: ${unit} ${fmtValue(s.value)} · ${sharePercentLabel((s.value / total) * 100)}`}
              style={{ flexGrow: s.value, background: s.color, opacity: !activeLabel || s.label === activeLabel ? 1 : 0.3 }}
              onPointerEnter={() => setPreviewSegment(s.label)} onPointerLeave={() => setPreviewSegment(null)}
              onClick={() => setSelectedSegment((current) => current === s.label ? null : s.label)} />
          ))}
        </div>
        <ol className="chart-legend donut-legend" aria-label={`Inspeccionar ${label.toLocaleLowerCase("es-PE")}`}>
          {segments.map((s) => (
            <li key={s.label}>
              <button
                type="button"
                className="donut-legend-button"
                aria-pressed={selectedAvailable === s.label}
                aria-label={`${selectedAvailable === s.label ? "Quitar selección de" : "Destacar"} ${s.label}: ${unit} ${fmtValue(s.value)}, ${sharePercentLabel((s.value / total) * 100)}`}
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
      <SrTable caption={label} cols={["Subcategoría", "Monto", "%"]} rows={segments.map((s) => [s.label, `${unit} ${fmtValue(s.value)}`, sharePercentLabel((s.value / total) * 100)])} />
    </Frame>
  );
}

// ——— Largest purchases of the cycle, named ———
/* «Compras de mayor monto» comparaba dos barras por mes —«9 de cada 10, hasta»
   y «Compra mayor»— y con un solo ciclo quedaban dos columnas iguales sin
   nombre (Gonzalo, 2026-09-25: «no se entiende… que diga qué producto y de qué
   categoría»). Ahora son las compras mismas: barras horizontales ordenadas,
   cada una con su nombre y su categoría, el monto al extremo, y una línea en
   el umbral de «9 de cada 10 compras son de este monto o menos». */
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
    <Frame label={texts?.frame ?? "Las compras de mayor monto del ciclo, con su subcategoría y su fecha."}>
      <ol className="concentration-list top-purchases" aria-hidden="true">
        {items.map((item, index) => (
          <li key={item.id}>
            <span className="concentration-rank">{index + 1}</span>
            <span className="concentration-name">{item.label}</span>
            <span className="concentration-share">{unit} {fmtValue(item.amount)}</span>
            <span className="concentration-bar">
              <i style={{ width: `${(item.amount / top) * 100}%`, background: "var(--color-data-outflow)" }} />
              {mark != null && <b className="concentration-mark" style={{ left: `${mark}%` }} title="9 de cada 10 compras son de este monto o menos" />}
            </span>
            <span className="concentration-amount"><Glifo emoji={item.emoji} antes />{item.category}, {item.dateLabel}</span>
          </li>
        ))}
      </ol>
      {mark != null && <p className="concentration-legend"><b aria-hidden="true" /> 9 de cada 10 compras del ciclo cuestan {unit} {fmtValue(threshold!)} o menos</p>}
      <SrTable caption={texts?.caption ?? "Compras de mayor monto"} cols={texts?.cols ?? ["Compra", "Subcategoría", "Fecha", "Monto"]} rows={items.map((item) => [item.label, item.category, item.dateLabel, `${unit} ${fmtValue(item.amount)}`])} />
    </Frame>
  );
}

/** Con 1–2 puntos, lista; desde el tercero, el área (2026-09-26). */
export function AreaChart(props: Parameters<typeof AreaChartFull>[0]) {
  if (observedCount(props.values) > 0 && observedCount(props.values) <= FEW_POINTS)
    return <CompactSeries labels={props.values.map((_, i) => props.labels?.[i] ?? String(i + 1))} series={[{ label: props.label ?? "Serie", color: props.color ?? "var(--color-data-inicio)", values: props.values }]} unit={props.unit ?? "S/"} caption={props.description ?? props.label ?? "Serie"} />;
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
      series={[{ label: "Dispones", color: "var(--color-data-income)", values: props.holdings }, { label: "Debes", color: "var(--color-data-outflow)", values: props.debt }, { label: "Neto", color: "var(--color-data-inicio)", values: props.netWorth }]} />;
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
