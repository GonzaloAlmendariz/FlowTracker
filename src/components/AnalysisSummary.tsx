/* Análisis › Resumen (Gonzalo, 2026-12-23): «analítica real». Cada tarjeta trae
   una conclusión calculada de sus registros (`data/analytics.ts`).

   Con un solo ciclo ninguna tarjeta queda vacía: se compara por semanas y por
   compras. Con varios, las mismas tarjetas pasan a leer ciclos completos y ganan
   el promedio, el rango y las tendencias. */
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { analysisSummary, type AnalysisSummary, type ChangeRow, type TrendReading, type UnusualSpend } from "../data/analytics";
import { addDays, daysBetween } from "../data/dates";
import { dateLong, dayMonthLabel, monthLabelShort } from "../data/format";
import { formatMoney } from "../data/money";
import { displayTransactions, type DisplayTx } from "../state/display";
import { IconOpen } from "../visual-kit/icons";
import { categoryShades } from "../visual-kit/categoryVisual";
import { countNote, signed } from "./CategoryInsight";
import { Cifra } from "./Cifra";
import { Glifo } from "./Glifo";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { useScrub } from "./useScrub";
import { CategorySheet, monthName, periodoDe, useWidth, type ReadingContext } from "./Readings";
import { Vacio } from "./Vacio";

const FIXED = "fixed";
const REST = "rest";
const NOW_COLOR = "var(--data-serie, var(--color-data-inicio))";
const REFERENCE_COLOR = "var(--color-chart-reference)";

interface View {
  ctx: ReadingContext;
  data: AnalysisSummary;
  m: (minor: number) => string;
  name: (id: string) => string;
  color: (id: string) => string;
  emoji: (id: string) => string;
  openCategory?: (id: string) => ((() => void) | undefined);
  openMovement?: (id: string) => ((() => void) | undefined);
}

const whole = (minor: number) => Math.round(minor / 100).toLocaleString("es-PE");
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const percentOf = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
const list = (names: string[]) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`;

function Card({ title, period, figure, figureNote, conclusion, wide = false, children }: { title: string; period?: string; figure?: string; figureNote?: string; conclusion?: string; wide?: boolean; children: ReactNode }) {
  return (
    <DomainPanel className={`summary-card ${wide ? "is-wide" : ""}`.trim()}>
      <PanelHeading title={title} />
      <div className="panel-body">
        {period && <p className="reading-periodo">{period}</p>}
        {figure && <p className="summary-figure"><strong><Cifra texto={figure} /></strong>{figureNote && <span>{figureNote}</span>}</p>}
        {conclusion && <p className="chart-conclusion">{conclusion}</p>}
        {children}
      </div>
    </DomainPanel>
  );
}

const Legend = ({ items }: { items: { label: string; color: string; shape?: "line" | "soft" | "dashed" }[] }) => (
  <p className="summary-legend">{items.map((item) => <span key={item.label}><i className={item.shape ? `is-${item.shape}` : undefined} style={{ "--tono": item.color } as CSSProperties} aria-hidden="true" />{item.label}</span>)}</p>
);

/** Marcas redondas para un eje que llega hasta `top`. */
const ticksFor = (top: number): number[] => {
  const rough = Math.max(1, top) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((unit) => unit * power).find((candidate) => candidate >= rough) ?? power * 10;
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, index) => index * step);
};
const tickLabel = (minor: number) => {
  const units = minor / 100;
  return units >= 1000 ? `${(units / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 })}k` : units.toLocaleString("es-PE", { maximumFractionDigits: 0 });
};

// ---- proyección --------------------------------------------------------------------

function ProjectionChart({ data, m }: Pick<View, "data" | "m">) {
  const [ref, width] = useWidth<HTMLDivElement>(320);
  const [picked, setPicked] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const { projection, curve, referenceCurve, daysInCycle, daysElapsed, range, average } = data;
  const wide = width > 460;
  const height = wide ? 260 : 220;
  const open = projection && projection.path.length > 1;
  /* A la derecha, cada línea con su nombre y su cierre, en vez de buscarla abajo. */
  const [left, right, topPad, bottom] = [40, open || referenceCurve ? 88 : 12, 14, 24];
  const today = daysElapsed - 1;
  const last = daysInCycle - 1;
  const path = open ? projection.path : [];
  const ticks = ticksFor(Math.max(1, ...curve, ...(referenceCurve ?? []), projection?.highMinor ?? 0));
  const x = (day: number) => left + (day / Math.max(1, last)) * (width - left - right);
  const y = (minor: number) => topPad + (1 - Math.max(0, minor) / ticks.at(-1)!) * (height - topPad - bottom);
  const point = (day: number, minor: number) => `${x(day).toFixed(1)} ${y(minor).toFixed(1)}`;
  /* El gasto variable sube en línea; un pago fijo, de golpe en su fecha. */
  const stepped = (key: "projectedMinor" | "lowMinor" | "highMinor") => path.map((entry, index) => {
    const jump = entry.fixed.reduce((sum, fixed) => sum + fixed.amountMinor, 0);
    return jump ? `L${point(today + index, entry[key] - jump)}L${point(today + index, entry[key])}` : `${index ? "L" : "M"}${point(today + index, entry[key])}`;
  });
  const lineOf = (values: readonly number[]) => values.map((value, day) => `${day ? "L" : "M"}${point(day, value)}`).join("");
  const spent = curve.at(-1) ?? 0;
  const active = Math.max(0, Math.min(open ? last : today, hovered ?? picked ?? today));
  const valueAt = (day: number) => day <= today ? curve[day] ?? spent : path[day - today]?.projectedMinor ?? spent;
  const scrub = useScrub({
    count: (open ? last : today) + 1, index: active,
    at: (clientX, rect) => Math.round(((clientX - rect.left - left) / (width - left - right)) * last),
    onPick: setPicked, onHover: setHovered, onClear: () => setPicked(null)
  });
  if (daysElapsed === 0) return null;
  const upcoming = active > today ? path[active - today]?.fixed ?? [] : [];
  const gap = referenceCurve ? valueAt(active) - referenceCurve[Math.min(active, referenceCurve.length - 1)] : null;
  const usual = average?.cycles === 1 ? `el gasto de ${monthName(data.reference.at(-1)!)}` : "el promedio";
  const note = [
    upcoming.length > 0 ? `: ${upcoming.map((fixed) => `${fixed.label} ${whole(fixed.amountMinor)}`).join(", ")}` : active > today ? ", previsto" : "",
    gap !== null ? `, ${gap === 0 ? `igual que ${usual}` : `${m(Math.abs(gap))} ${gap > 0 ? "sobre" : "bajo"} ${usual}`}` : ""
  ].join("");
  const ends = [
    ...(open ? [{ label: "Proyección", minor: projection.projectedMinor }] : []),
    ...(referenceCurve ? [{ label: average!.cycles === 1 ? monthLabelShort(data.reference.at(-1)!).replace(/^./, (c) => c.toUpperCase()) : "Promedio", minor: referenceCurve.at(-1)! }] : [])
  ].map((end) => ({ ...end, y: y(end.minor) })).sort((a, b) => a.y - b.y);
  if (ends.length === 2 && ends[1].y - ends[0].y < 34) {
    const middle = Math.min(height - bottom - 24, Math.max(topPad + 22, (ends[0].y + ends[1].y) / 2));
    ends[0].y = middle - 17;
    ends[1].y = middle + 17;
  }
  const dates = [0, Math.round(last / 2), last].filter((day) => !open || Math.abs(x(day) - x(today)) > 56);
  return (
    <div ref={ref} className="summary-chart">
      <p className="chart-readout" aria-hidden="true">
        <span>{active === today && open ? "Hoy, " : ""}{dayMonthLabel(addDays(range.startDate, active))}{note}</span>
        <b>{m(valueAt(active))}</b>
      </p>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" tabIndex={0} className="is-pickable" {...scrub.props}
        aria-label={`Gasto acumulado: ${m(spent)} al ${dayMonthLabel(data.until)}${open ? `; ${m(projection.projectedMinor)} proyectado al cierre` : ""}.${path.flatMap((entry) => entry.fixed.map((fixed) => ` ${dayMonthLabel(entry.date)}: ${fixed.label} ${m(fixed.amountMinor)}.`)).join("")}`}>
        {ticks.map((tick) => <g key={tick}><line className="summary-grid-line" x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} /><text x={left - 8} y={y(tick) + 4} textAnchor="end">{tickLabel(tick)}</text></g>)}
        {open && <path d={`${stepped("highMinor").join("")}${[...path].reverse().map((entry, index) => {
          const day = last - index;
          const jump = entry.fixed.reduce((sum, fixed) => sum + fixed.amountMinor, 0);
          return `L${point(day, entry.lowMinor)}${jump ? `L${point(day, entry.lowMinor - jump)}` : ""}`;
        }).join("")}Z`} fill={NOW_COLOR} opacity={0.2} />}
        {referenceCurve && <path d={lineOf(referenceCurve)} fill="none" className="summary-reference" />}
        <path d={lineOf(curve)} fill="none" stroke={NOW_COLOR} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
        {open && <path d={stepped("projectedMinor").join("")} fill="none" stroke={NOW_COLOR} strokeWidth={2.5} strokeDasharray="2 5" strokeLinecap="round" />}
        <line x1={x(active)} x2={x(active)} y1={topPad} y2={height - bottom} className="personal-chart-picked-line" />
        <circle cx={x(active)} cy={y(valueAt(active))} r={6} className="chart-pick" />
        {ends.map((end) => <text key={end.label} className="is-strong" x={width - right + 10} y={end.y - 1}>{end.label}<tspan className="is-plain" x={width - right + 10} dy={15}>{whole(end.minor)}</tspan></text>)}
        {dates.map((day) => <text key={day} x={x(day)} y={height - 6} textAnchor={day === 0 ? "start" : day === last ? "end" : "middle"}>{dayMonthLabel(addDays(range.startDate, day))}</text>)}
        {open && <text className="is-strong" x={Math.max(left + 20, x(today))} y={height - 6} textAnchor="middle">{dayMonthLabel(data.until)}</text>}
      </svg>
    </div>
  );
}

function ProjectionCard({ ctx, data, m }: View) {
  const { projection, average, lastYear, daysElapsed, daysInCycle, moment } = data;
  const closed = moment === "past" || daysElapsed >= daysInCycle;
  const amount = projection?.projectedMinor ?? data.spentMinor;
  const income = data.balances.at(-1)?.incomeMinor ?? 0;
  const against = average && average.amountMinor > 0 ? amount - average.amountMinor : 0;
  const usual = average?.cycles === 1 ? `en ${monthName(data.reference.at(-1)!)}` : `tu promedio de ${average?.cycles} ciclos`;
  const conclusion = average
    ? percentOf(Math.abs(against), average.amountMinor) < 2 ? `Similar al gasto ${average.cycles === 1 ? "de" : "de"} ${average.cycles === 1 ? monthName(data.reference.at(-1)!) : usual}.`
      : `${m(Math.abs(against))} ${against > 0 ? "más" : "menos"} que ${usual}, ${against > 0 ? "un alza" : "una baja"} de ${percentOf(Math.abs(against), average.amountMinor)}%.`
    : income > 0 && !ctx.shared ? `Equivale al ${percentOf(amount, income)}% de tus ingresos del ciclo.`
      : daysElapsed > 0 ? `${m(Math.round(data.spentMinor / daysElapsed))} por día en promedio.` : undefined;
  const yearly = lastYear ? ` En ${monthName(lastYear.key)}: ${m(lastYear.amountMinor)}.` : "";
  const parts = projection && !closed ? [
    { label: "Gastado", minor: projection.spentMinor, color: NOW_COLOR },
    { label: "Fijos pendientes", minor: projection.fixedPendingMinor, color: "var(--color-data-leisure)" },
    { label: "Variable estimado", minor: projection.variableRestMinor, color: "var(--color-data-transport)" }
  ] : [
    { label: "Fijos", minor: data.fixedMinor, color: "var(--color-data-leisure)" },
    { label: "Variables", minor: data.spentMinor - data.fixedMinor, color: "var(--color-data-transport)" }
  ];
  const whole100 = Math.max(1, parts.reduce((sum, part) => sum + Math.max(0, part.minor), 0));
  return (
    <Card title={closed || !projection ? "Gasto del ciclo" : "Proyección de gasto al cierre"}
      period={closed ? periodoDe(ctx.monthKey, ctx.monthKey) : `Ciclo de ${monthName(ctx.monthKey)}, ${plural(daysInCycle - daysElapsed, "día restante", "días restantes")}`}
      figure={m(amount)} figureNote={projection && !closed && projection.highMinor > projection.lowMinor ? `rango de ${whole(projection.lowMinor)} a ${whole(projection.highMinor)}` : undefined}
      conclusion={conclusion ? conclusion + yearly : undefined}>
      <ProjectionChart data={data} m={m} />
      <Legend items={[
        { label: monthName(ctx.monthKey).replace(/^./, (c) => c.toUpperCase()), color: NOW_COLOR, shape: "line" },
        ...(data.referenceCurve ? [{ label: average!.cycles === 1 ? monthName(data.reference.at(-1)!).replace(/^./, (c) => c.toUpperCase()) : `Promedio de ${average!.cycles} ciclos`, color: REFERENCE_COLOR, shape: "line" as const }] : []),
        ...(projection && !closed ? [{ label: "Rango proyectado", color: NOW_COLOR, shape: "soft" as const }] : [])
      ]} />
      <div className="summary-parts">
        <span className="summary-parts-bar" aria-hidden="true">{parts.map((part) => part.minor > 0 && <i key={part.label} style={{ width: `${(part.minor / whole100) * 100}%`, background: part.color }} />)}</span>
        <dl>{parts.map((part) => <div key={part.label}><dt><i style={{ background: part.color }} aria-hidden="true" />{part.label}</dt><dd>{m(part.minor)}</dd></div>)}</dl>
      </div>
    </Card>
  );
}

// ---- ahorro ------------------------------------------------------------------------

function BalanceCard({ data, m }: View) {
  const now = data.balances.at(-1);
  if (!now) return null;
  const before = data.balances.slice(0, -1).filter((row) => row.percent != null);
  const usual = before.length ? Math.round(before.reduce((sum, row) => sum + row.percent!, 0) / before.length) : null;
  if (now.percent == null) return <SpendMixCard now={now} data={data} m={m} />;
  const several = data.balances.filter((row) => row.percent != null).length > 1;
  const fixed = data.fixedMinor + (data.projection?.fixedPendingMinor ?? 0);
  const saved = { label: now.savedMinor < 0 ? "Déficit" : "Ahorro", minor: Math.abs(now.savedMinor), from: Math.max(0, Math.min(now.incomeMinor, now.expenseMinor)), color: now.savedMinor < 0 ? "var(--color-data-outflow)" : "var(--color-data-transport)" };
  const received = { label: now.usualIncome ? "Ingreso promedio" : now.projected ? "Ingresos previstos" : "Ingresos", minor: now.incomeMinor, from: 0, color: "var(--color-data-income)" };
  /* Con un solo ciclo no hay columnas que comparar: cada barra empieza donde
     termina la anterior, y se ve cómo el ingreso se reparte hasta el ahorro. */
  const rows = several
    ? [received, { label: now.projected ? "Gasto proyectado" : "Gasto", minor: now.expenseMinor, from: 0, color: NOW_COLOR }, { ...saved, from: 0 }]
    : [received, { label: "Gastos fijos", minor: fixed, from: 0, color: "var(--color-data-leisure)" }, { label: now.projected ? "Gastos variables proyectados" : "Gastos variables", minor: Math.max(0, now.expenseMinor - fixed), from: fixed, color: NOW_COLOR }, saved];
  const most = Math.max(1, ...rows.map((row) => row.from + row.minor));
  const shown = data.balances.filter((row) => row.percent != null).slice(-12);
  const top = Math.max(10, ...shown.map((row) => Math.max(0, row.percent!)));
  const lowest = !now.usualIncome && before.length >= 3 && before.every((row) => row.percent! > now.percent!);
  const highest = !now.usualIncome && before.length >= 3 && before.every((row) => row.percent! < now.percent!);
  const conclusion = now.usualIncome ? "Calculado con tu ingreso promedio, porque aún no registras ingresos en este ciclo."
    : usual == null ? now.savedMinor < 0 ? "El gasto supera los ingresos del ciclo." : `Los gastos fijos equivalen al ${percentOf(fixed, now.incomeMinor)}% del ingreso, y los variables al ${percentOf(now.expenseMinor - fixed, now.incomeMinor)}%.`
      : `${lowest ? `El nivel más bajo de ${before.length + 1} ciclos. ` : highest ? `El nivel más alto de ${before.length + 1} ciclos. ` : ""}${before.length === 1 ? `En ${monthName(before[0].key)}` : "Promedio anterior"}: ${usual}%.`;
  return (
    <Card title="Ahorro del ciclo" period={shown.length > 1 ? `Porcentaje del ingreso. ${periodoDe(shown[0].key, now.key)}` : periodoDe(now.key, now.key)}
      figure={m(now.savedMinor)} figureNote={now.percent == null ? undefined : `${now.projected ? "proyectado, " : ""}${now.percent}% del ingreso`} conclusion={conclusion}>
      {shown.length > 1 && <>
        <ol className={`summary-columns ${shown.length > 7 ? "is-dense" : ""}`.trim()}>
          {shown.map((row) => (
            <li key={row.key} aria-label={`${monthName(row.key)}: ${row.percent}%`}>
              <b aria-hidden="true" className={row.percent! < 0 ? "is-over" : undefined}>{row.percent! < 0 ? `−${-row.percent!}` : row.percent}%</b>
              <i aria-hidden="true" className={row.projected ? "is-open" : undefined} style={{ "--alto": Math.max(0.02, row.percent! / top) } as CSSProperties} />
              <small aria-hidden="true">{monthLabelShort(row.key)}</small>
            </li>
          ))}
        </ol>
        {now.projected && <Legend items={[{ label: "Ciclo cerrado", color: "var(--color-data-income)" }, { label: "Proyección", color: "var(--color-data-income)", shape: "soft" }]} />}
      </>}
      <ul className={`summary-bars ${shown.length > 1 ? "" : "is-tall"}`.trim()}>
        {rows.map((row) => <li key={row.label}><span>{row.label}</span><b>{m(row.minor)}</b><i aria-hidden="true"><i style={{ marginLeft: `${(row.from / most) * 100}%`, width: `${(row.minor / most) * 100}%`, background: row.color }} /></i></li>)}
      </ul>
    </Card>
  );
}

/** Sin ingresos no hay ahorro que medir: se muestra qué parte del gasto es fija. */
function SpendMixCard({ now, data, m }: Pick<View, "data" | "m"> & { now: AnalysisSummary["balances"][number] }) {
  const { projection } = data;
  const fixed = data.fixedMinor + (projection?.fixedPendingMinor ?? 0);
  const rows = [
    { label: "Fijos registrados", minor: data.fixedMinor, color: "var(--color-data-leisure)" },
    { label: "Fijos pendientes", minor: projection?.fixedPendingMinor ?? 0, color: "var(--color-data-leisure)" },
    { label: "Variables registrados", minor: data.spentMinor - data.fixedMinor, color: "var(--color-data-transport)" },
    { label: "Variables estimados", minor: projection?.variableRestMinor ?? 0, color: "var(--color-data-transport)" }
  ].filter((_, index) => now.projected || index % 2 === 0);
  const most = Math.max(1, ...rows.map((row) => row.minor));
  return (
    <Card title="Gastos fijos y variables" period={periodoDe(now.key, now.key)} figure={`${percentOf(fixed, now.expenseMinor)}%`} figureNote="del gasto es fijo" conclusion="Registra tus ingresos para calcular el ahorro del ciclo.">
      <ul className="summary-bars is-tall">
        {rows.map((row) => <li key={row.label}><span>{row.label}</span><b>{m(row.minor)}</b><i aria-hidden="true"><i style={{ width: `${(row.minor / most) * 100}%`, background: row.color }} /></i></li>)}
      </ul>
    </Card>
  );
}

// ---- causas ------------------------------------------------------------------------

const fixedNote = (row: ChangeRow): string => {
  const label = row.fixed?.label ?? "un cobro fijo";
  switch (row.fixed?.what) {
    case "rise": return `Alza de ${label}`;
    case "drop": return `Baja de ${label}`;
    case "earlier": return `${label}, pagado antes que el ciclo anterior`;
    case "new": return `${label}, cobro nuevo`;
    case "missing": return `${label}, sin registrar a esta fecha`;
    default: return "Sin cambios de monto";
  }
};

function ChangeCard({ ctx, data, m, name, color, emoji, openCategory }: View) {
  const { change } = data;
  if (!change) return <CompositionCard data={data} m={m} name={name} color={color} emoji={emoji} openCategory={openCategory} ctx={ctx} />;
  const rises = change.rows.filter((row) => row.deltaMinor > 0 && row.id !== REST).slice(0, 2);
  const drops = change.rows.filter((row) => row.deltaMinor < 0 && row.id !== REST).slice(0, 2);
  const total = (rows: ChangeRow[]) => m(Math.abs(rows.reduce((sum, row) => sum + row.deltaMinor, 0)));
  const names = (rows: ChangeRow[]) => list(rows.map((row) => name(row.id)));
  const conclusion = [
    rises.length ? `${names(rises)} ${rises.length > 1 ? "suman" : "aumenta"} ${total(rises)}${rises.length > 1 ? " de alza" : ""}.` : "",
    drops.length ? `${names(drops)} ${drops.length > 1 ? "bajan" : "baja"} ${total(drops)}.` : ""
  ].filter(Boolean).join(" ");
  const most = Math.max(1, ...change.rows.map((row) => Math.abs(row.deltaMinor)));
  const byCycle = change.basis === "cycle";
  const previous = byCycle ? monthName(change.previousKey!) : "";
  const percent = percentOf(Math.abs(change.deltaMinor), change.beforeMinor);
  return (
    <Card title="Causas del cambio"
      period={byCycle ? `${monthName(ctx.monthKey).replace(/^./, (c) => c.toUpperCase())} frente a ${previous}${data.daysElapsed < data.daysInCycle ? `, ambos al día ${data.daysElapsed} del ciclo` : ""}` : "Gasto variable, últimos 7 días frente a los 7 anteriores"}
      figure={signed(change.deltaMinor, ctx.cur)} figureNote={change.beforeMinor > 0 && change.deltaMinor !== 0 ? `${change.deltaMinor > 0 ? "un alza" : "una baja"} de ${percent}%` : undefined} conclusion={conclusion}>
      <ul className="summary-change">
        {change.rows.map((row) => {
          const open = openCategory?.(row.id);
          const inside = <>
            <span className="summary-change-name"><b>{name(row.id)}</b><small>{row.id === FIXED ? fixedNote(row) : countNote(row)}</small></span>
            <span className="summary-change-bar" aria-hidden="true"><i className={row.deltaMinor < 0 ? "is-down" : undefined} style={{ width: `${(Math.abs(row.deltaMinor) / most) * 50}%`, background: color(row.id) }} /></span>
            <b className="summary-change-amount">{signed(row.deltaMinor, ctx.cur)}</b>
          </>;
          return <li key={row.id}>{open ? <button type="button" onClick={open} aria-haspopup="dialog">{inside}<IconOpen size={14} aria-hidden="true" /></button> : <div>{inside}</div>}</li>;
        })}
      </ul>
    </Card>
  );
}

/** Los primeros días todavía no hay dos semanas que comparar: qué compone el gasto. */
function CompositionCard({ ctx, data, m, name, color, openCategory }: View) {
  const rows = [...data.composition, ...(data.fixedMinor > 0 ? [{ id: FIXED, minor: data.fixedMinor }] : [])].sort((a, b) => b.minor - a.minor).slice(0, 6);
  if (rows.length === 0) return null;
  return (
    <Card title="Composición del gasto" period={periodoDe(ctx.monthKey, ctx.monthKey)} figure={m(data.spentMinor)} conclusion={`Mayor componente: ${name(rows[0].id)}, ${percentOf(rows[0].minor, data.spentMinor)}% del gasto.`}>
      <ul className="summary-bars is-tall">
        {rows.map((row) => {
          const open = openCategory?.(row.id);
          const inside = <><span>{name(row.id)}</span><b>{m(row.minor)}</b><i aria-hidden="true"><i style={{ width: `${(row.minor / rows[0].minor) * 100}%`, background: color(row.id) }} /></i></>;
          return <li key={row.id}>{open ? <button type="button" onClick={open} aria-haspopup="dialog">{inside}</button> : inside}</li>;
        })}
      </ul>
    </Card>
  );
}

// ---- fuera de lo habitual ------------------------------------------------------------

const unusualNote = (row: UnusualSpend, m: View["m"], category: string): string => {
  if (row.kind === "repeat") return `${row.times} cobros de ${m(row.usualMinor)} el mismo día`;
  if (row.kind === "rise") return `Alza de ${m(row.amountMinor - row.usualMinor)} frente al cobro del ${dayMonthLabel(row.previousDate!)}`;
  const times = row.amountMinor / Math.max(1, row.usualMinor);
  return `${times.toLocaleString("es-PE", { maximumFractionDigits: 1 })} veces tu compra habitual en ${category}, de ${m(row.usualMinor)}`;
};

const FINDINGS = 4;

function UnusualCard({ ctx, data, m, name, color, openMovement }: View) {
  const { unusual, largest } = data;
  /* Contra lo comprado y no contra el gasto neto: una devolución lo achica, y las
     compras podían «ser» más del 100 % del gasto variable. */
  const flexible = Math.max(1, data.purchasesMinor);
  const found = unusual.map((row) => ({ id: row.id, title: row.note ?? name(row.categoryId), detail: `${dayMonthLabel(row.date)}: ${unusualNote(row, m, name(row.categoryId))}`, minor: row.amountMinor, usual: row.usualMinor, color: color(row.categoryId) }));
  // El espacio que dejan los hallazgos lo ocupan las compras mayores que siguen.
  const big = largest.filter((row) => !unusual.some((other) => other.id === row.id || (other.kind === "repeat" && other.date === row.date && other.note === row.note))).slice(0, FINDINGS - found.length)
    .map((row) => ({ id: row.id, title: row.note ?? name(row.categoryId), detail: `${dayMonthLabel(row.date)}: ${name(row.categoryId)}, ${percentOf(row.amountMinor, flexible)}% de las compras`, minor: row.amountMinor, usual: 0, color: color(row.categoryId) }));
  if (found.length + big.length === 0) return null;
  const most = Math.max(...[...found, ...big].map((row) => row.minor));
  const rowsOf = (rows: typeof found) => (
    <ul className="summary-unusual">
      {rows.map((row) => {
        const open = openMovement?.(row.id);
        const inside = <>
          <span className="summary-unusual-head"><b>{row.title}</b><b>{m(row.minor)}</b></span>
          <span className="summary-unusual-bars" aria-hidden="true"><i style={{ width: `${(row.minor / most) * 100}%`, background: row.color }} />{row.usual > 0 && <i className="is-usual" style={{ width: `${(row.usual / most) * 100}%` }} />}</span>
          <small>{row.detail}</small>
        </>;
        return <li key={row.id}>{open ? <button type="button" onClick={open} aria-haspopup="dialog">{inside}</button> : <div>{inside}</div>}</li>;
      })}
    </ul>
  );
  return (
    <Card title={found.length ? "Gastos fuera de lo habitual" : "Compras de mayor monto"} period={periodoDe(ctx.monthKey, ctx.monthKey)}
      conclusion={found.length ? undefined : `Suman ${m(big.reduce((sum, row) => sum + row.minor, 0))}, el ${percentOf(big.reduce((sum, row) => sum + row.minor, 0), flexible)}% de las compras del ciclo.`}>
      {found.length > 0 && rowsOf(found)}
      {found.length > 0 && <Legend items={[{ label: "Este gasto", color: found[0].color }, { label: "Monto habitual", color: "var(--color-ink-subtle)", shape: "soft" }]} />}
      {found.length > 0 && big.length > 0 && <h3 className="summary-subtitle">Compras de mayor monto</h3>}
      {big.length > 0 && rowsOf(big)}
    </Card>
  );
}

// ---- evolución y tendencias -----------------------------------------------------------

const bucketLabel = (data: AnalysisSummary, index: number): string => {
  const bucket = data.buckets[index];
  return data.trendBasis === "cycle" ? monthLabelShort(bucket.key) : dayMonthLabel(data.trendBasis === "week" ? bucket.startDate : bucket.key);
};

const TOTAL = "total";
/* El morado de los fijos en «Tu ciclo» y en Plan: aquí van sobre lo variable, que es el azul del ciclo. */
const FIXED_COLOR = "var(--color-data-leisure)";

/* Un solo dato por vez (propuesta aprobada, 2026-12-23): «Total» separa sólo lo
   fijo de lo variable, y cada categoría se ve sola, con su propia escala. Con
   seis colores apilados, en un teléfono las partes chicas eran una raya. */
function EvolutionCard({ data, m, name, color: colorOf, emoji }: View) {
  const color = (id: string) => id === FIXED ? FIXED_COLOR : colorOf(id);
  const [ref, width] = useWidth<HTMLDivElement>(320);
  const [chosen, setChosen] = useState(TOTAL);
  const chips = useRef<HTMLDivElement>(null);
  const { buckets, series, trendBasis, fixedByBucket, projection } = data;
  const byCycle = trendBasis === "cycle";
  const withFixed = byCycle && fixedByBucket.some((value) => value > 0);
  const variableByBucket = buckets.map((_, index) => series.reduce((sum, row) => sum + row.values[index], 0));
  const totals = variableByBucket.map((value, index) => value + (withFixed ? fixedByBucket[index] : 0));
  if (buckets.length < 2 || !totals.some((value) => value > 0)) return null;
  const options = [TOTAL, ...(withFixed ? [FIXED] : []), ...series.map((row) => row.id)];
  // Al cambiar de ciclo, la categoría escogida puede no tener gasto.
  const id = options.includes(chosen) ? chosen : TOTAL;
  const one = series.find((row) => row.id === id);
  const values = id === TOTAL ? totals : id === FIXED ? fixedByBucket : one!.values;
  const open = byCycle && Boolean(buckets.at(-1)?.open);
  const expected = !open || !projection ? undefined
    : id === TOTAL ? projection.projectedMinor
    : id === FIXED ? values.at(-1)! + projection.fixedPendingMinor
    : one!.projectedMinor;
  const last = values.length - 1;
  const projected = expected !== undefined && expected > values[last] ? expected : undefined;
  const heights = values.map((value, index) => index === last && projected ? projected : value);

  const closed = values.filter((_, index) => !buckets[index].open);
  const average = Math.round(closed.reduce((a, b) => a + b, 0) / Math.max(1, closed.length));
  const closedTotal = totals.reduce((sum, value, index) => buckets[index].open ? sum : sum + value, 0);
  const share = id === TOTAL || closedTotal <= 0 ? null : percentOf(closed.reduce((a, b) => a + b, 0), closedTotal);
  const peak = values.indexOf(Math.max(...closed, 0));
  const unit = byCycle ? "ciclo" : trendBasis === "week" ? "semana" : "día";
  const when = peak < 0 ? "" : byCycle ? `en ${monthName(buckets[peak].key)}` : trendBasis === "week" ? `en la semana del ${dayMonthLabel(buckets[peak].startDate)}` : `el ${dayMonthLabel(buckets[peak].key)}`;
  const subject = id === TOTAL ? withFixed ? "Gasto total" : "Gasto variable" : name(id);
  const conclusion = closed.length === 0 || average === 0 ? `${subject}: sin gasto en los ciclos cerrados.`
    : `${subject}: promedio de ${m(average)} por ${unit}${share === null ? "" : `, el ${share}% del gasto`}. El mayor, ${m(values[peak])} ${when}.`;

  const ticks = ticksFor(Math.max(...heights, 1));
  const [left, right, topPad, bottom, height] = [40, 4, 24, 28, width > 700 ? 300 : 260];
  const y = (minor: number) => topPad + (1 - minor / ticks.at(-1)!) * (height - topPad - bottom);
  const slot = (width - left - right) / buckets.length;
  const bar = Math.min(84, slot * 0.74);
  const every = Math.ceil((byCycle ? 34 : 52) / slot);
  /* Con columnas angostas la cifra se abrevia («2.4k») y, si ni así cabe, se
     escribe sólo la del mayor y la del ciclo en curso. */
  const short = (minor: number) => slot >= 46 || minor < 100000 ? whole(minor) : `${(minor / 100000).toLocaleString("es-PE", { maximumFractionDigits: 1 })}k`;
  const figures = slot >= 30 ? null : new Set([values.indexOf(Math.max(...values)), last]);
  const pick = (option: string) => {
    setChosen(option);
    const track = chips.current;
    const button = track?.querySelector<HTMLElement>(`[data-option="${CSS.escape(option)}"]`);
    if (track && button) track.scrollTo({ left: button.offsetLeft - track.offsetLeft - (track.clientWidth - button.offsetWidth) / 2, behavior: "smooth" });
  };
  const tone = id === TOTAL ? NOW_COLOR : color(id);
  const legend = [
    ...(id === TOTAL && withFixed ? [{ label: name(FIXED), color: color(FIXED) }, { label: "Gastos variables", color: NOW_COLOR }] : []),
    ...(projected ? [{ label: "Proyección al cierre", color: "var(--color-ink-muted)", shape: "dashed" as const }] : [])
  ];
  return (
    <Card wide title={byCycle ? "Evolución del gasto" : `Gasto variable por ${unit}`} period={byCycle ? periodoDe(buckets[0].key, buckets.at(-1)!.key) : `Del ${dayMonthLabel(buckets[0].startDate)} al ${dayMonthLabel(buckets.at(-1)!.endDate)}`} conclusion={conclusion}>
      {options.length > 2 && (
        <div ref={chips} className="evolution-picks" role="group" aria-label="Gasto que se muestra">
          {options.map((option) => (
            <button key={option} type="button" data-option={option} aria-pressed={option === id} onClick={() => pick(option)}>
              {option !== TOTAL && <><i style={{ background: color(option) }} aria-hidden="true" /><span aria-hidden="true"><Glifo emoji={option === FIXED ? "🧾" : emoji(option)} /></span></>}
              {option === TOTAL ? "Total" : name(option)}
            </button>
          ))}
        </div>
      )}
      <div ref={ref} className="summary-chart evolution-chart">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${subject}: ${buckets.map((_, index) => `${bucketLabel(data, index)} ${whole(values[index])}`).join(", ")}${projected ? `; proyección al cierre ${whole(projected)}` : ""}`}>
          {ticks.map((tick) => <g key={tick}><line className="summary-grid-line" x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} /><text x={left - 8} y={y(tick) + 4} textAnchor="end">{tickLabel(tick)}</text></g>)}
          {buckets.map((bucket, index) => {
            const x = left + slot * index + (slot - bar) / 2;
            const value = values[index];
            const fixed = id === TOTAL && withFixed ? fixedByBucket[index] : 0;
            const shown = heights[index];
            return (
              <g key={bucket.key}>
                {fixed > 0 && <rect x={x} y={y(fixed)} width={bar} height={Math.max(1, y(0) - y(fixed))} rx={5} fill={color(FIXED)} />}
                {value > fixed && <rect x={x} y={y(value)} width={bar} height={Math.max(1, y(fixed) - y(value) - (fixed > 0 ? 2 : 0))} rx={5} fill={tone} />}
                {index === last && projected && <rect className="evolution-projected" x={x + 1} y={y(projected)} width={bar - 2} height={Math.max(2, y(value) - y(projected) - 2)} rx={5} />}
                {shown > 0 && (!figures || figures.has(index)) && <text className="is-strong is-halo" x={x + bar / 2} y={y(shown) - 7} textAnchor="middle">{short(shown)}</text>}
                {(last - index) % every === 0 && <text x={x + bar / 2} y={height - 7} textAnchor="middle">{bucketLabel(data, index)}</text>}
              </g>
            );
          })}
        </svg>
      </div>
      {legend.length > 0 && <Legend items={legend} />}
    </Card>
  );
}

const trendText = (reading: TrendReading, byCycle: boolean): string => {
  const last = byCycle ? "Último ciclo" : "Última semana";
  switch (reading.kind) {
    case "up": return `${reading.run} alzas seguidas`;
    case "down": return `${reading.run} bajas seguidas`;
    case "above": return `${last}: ${reading.percent}% sobre su promedio`;
    case "below": return `${last}: ${reading.percent}% bajo su promedio`;
    case "stable": return "Estable";
    default: return "Sin tendencia definida";
  }
};

function TrendLine({ data, values, tone, label }: { data: AnalysisSummary; values: number[]; tone: string; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>(280);
  const height = 112;
  const top = Math.max(1, ...values) * 1.12;
  const x = (index: number) => 24 + (index / Math.max(1, values.length - 1)) * (width - 48);
  const y = (value: number) => 20 + (1 - value / top) * (height - 44);
  const open = data.buckets.at(-1)?.open;
  const closed = open ? values.slice(0, -1) : values;
  const line = closed.map((value, index) => `${index ? "L" : "M"}${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join("");
  const labelled = [...new Set([0, closed.length - 1, values.length - 1])].filter((index, position, all) => position === 0 || x(index) - x(all[position - 1]) > 34);
  return (
    <div ref={ref} className="summary-chart">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label}: ${values.map((value, index) => `${bucketLabel(data, index)} ${whole(value)}`).join(", ")}`}>
        <path d={`${line}L${x(closed.length - 1)} ${height - 24}L${x(0)} ${height - 24}Z`} fill={tone} opacity={0.14} />
        <line className="summary-grid-line" x1={8} x2={width - 8} y1={height - 24} y2={height - 24} />
        <path d={line} fill="none" stroke={tone} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        {values.map((value, index) => <circle key={index} cx={x(index)} cy={y(value)} r={index === closed.length - 1 || index === values.length - 1 ? 4.5 : 2.5} fill={index < closed.length ? tone : "var(--color-surface-paper)"} stroke={tone} strokeWidth={2} />)}
        {labelled.map((index) => <g key={index}><text className="is-strong" x={x(index)} y={y(values[index]) - 9} textAnchor="middle">{whole(values[index])}</text><text x={x(index)} y={height - 7} textAnchor="middle">{bucketLabel(data, index)}</text></g>)}
      </svg>
    </div>
  );
}

function TrendsCard({ data, name, color, openCategory }: View) {
  const byCycle = data.trendBasis === "cycle";
  if (data.trendBasis === "day" || data.buckets.length < 2 || data.series.length === 0) return null;
  const shown = data.series.slice(0, byCycle ? 6 : 3);
  const moving = shown.filter((row) => row.reading.kind === "up" || row.reading.kind === "down").map((row) => `${name(row.id)} (${trendText(row.reading, byCycle)})`);
  return (
    <Card wide title="Tendencias por categoría" period={byCycle ? "Gasto variable por ciclo" : "Gasto variable por semana"} conclusion={moving.length ? `Cambio sostenido en ${list(moving)}.` : "Sin alzas ni bajas sostenidas."}>
      <ul className="summary-trends">
        {shown.map((row) => {
          const open = openCategory?.(row.id);
          const inside = <><span className="summary-trend-name"><b>{name(row.id)}</b><small>{trendText(row.reading, byCycle)}</small></span><TrendLine data={data} values={row.values} tone={color(row.id)} label={name(row.id)} /></>;
          return <li key={row.id}>{open ? <button type="button" onClick={open} aria-haspopup="dialog">{inside}</button> : inside}</li>;
        })}
      </ul>
      {data.buckets.at(-1)?.open && <p className="summary-legend"><span><i className="is-dot" aria-hidden="true" />Ciclo cerrado</span><span><i className="is-dot is-hollow" aria-hidden="true" />Ciclo en curso</span></p>}
    </Card>
  );
}

// ---- la vista ----------------------------------------------------------------------------

/** Con qué se calculó, y desde cuándo habrá ciclos que comparar. */
const basisNote = (data: AnalysisSummary): string => {
  const { reference, range, recordedSince, daysInCycle } = data;
  if (reference.length) return `Referencia: ${plural(reference.length, "ciclo cerrado", "ciclos cerrados")} con registros completos${reference.length > 1 ? `, ${periodoDe(reference[0], reference.at(-1))!.replace(/^De/, "de")}` : ` (${monthName(reference[0])})`}.`;
  if (data.moment === "past" || !recordedSince) return "Sin ciclos anteriores con registros completos.";
  const onTime = daysBetween(range.startDate, recordedSince) <= 5;
  const next = addDays(range.endDate, 1 + (onTime ? 0 : daysInCycle));
  return `Calculado con los registros desde el ${dateLong(recordedSince)}. La comparación entre ciclos inicia el ${dateLong(next)}.`;
};

export function AnalysisSummaryView({ ctx, onEdit, onNotify }: { ctx: ReadingContext; onEdit?: (transaction: DisplayTx) => void; onNotify?: (message: string) => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const data = useMemo(() => analysisSummary(ctx.doc, ctx.monthKey, ctx.cur, ctx.today), [ctx.doc, ctx.monthKey, ctx.cur, ctx.today]);
  const known = useMemo(() => new Set(ctx.book.categories.filter((category) => category.deletedAt == null).map((category) => category.id)), [ctx.book]);
  // Del libro guardado: lo que se abre para editar lleva su moneda original.
  const movements = useMemo(() => new Map(displayTransactions(ctx.book).map((transaction) => [transaction.id, transaction])), [ctx.book]);
  const names = useMemo(() => new Map(ctx.categories.map((category) => [category.id, category.name])), [ctx.categories]);
  const emojis = useMemo(() => new Map(ctx.categories.flatMap((category) => category.emoji ? [[category.id, category.emoji] as const] : [])), [ctx.categories]);
  const colors = useMemo(() => {
    const ids = [...new Set([...data.series.map((row) => row.id), ...(data.change?.rows ?? []).map((row) => row.id), ...data.unusual.map((row) => row.categoryId), ...data.largest.map((row) => row.categoryId)])].filter((id) => id !== FIXED && id !== REST);
    const stored = new Map(ctx.doc.categories.map((category) => [category.id, category]));
    return categoryShades(ids.map((id) => ({ emoji: stored.get(id)?.emoji, colorRole: stored.get(id)?.colorRole, id })));
  }, [data, ctx.doc]);
  const view: View = {
    ctx, data,
    m: (minor) => formatMoney(minor, ctx.cur),
    name: (id) => id === FIXED ? "Gastos fijos" : id === REST ? "Otras categorías" : names.get(id) ?? "Sin categoría",
    color: (id) => id === FIXED ? "var(--color-data-inicio)" : id === REST ? "var(--color-data-other)" : colors.get(id) ?? "var(--color-data-other)",
    emoji: (id) => emojis.get(id) ?? "🏷️",
    openCategory: (id) => known.has(id) ? () => setOpenId(id) : undefined,
    openMovement: (id) => { const movement = movements.get(id); return movement && onEdit ? () => onEdit(movement) : undefined; }
  };
  if (data.moment === "future" || (data.spentMinor === 0 && data.reference.length === 0 && data.buckets.length === 0)) {
    return <div className="analysis-summary"><section className="house-card is-wide"><Vacio dibujo="barras" title={data.moment === "future" ? "Este ciclo aún no empieza" : "Sin análisis"} detail={data.moment === "future" ? undefined : "La proyección, los cambios y las tendencias salen de tus gastos registrados."} /></section></div>;
  }
  return (
    <div className="analysis-summary">
      {ctx.estimate && <p className="readings-estimate">{ctx.estimate}</p>}
      <ProjectionCard {...view} />
      {!ctx.shared && <BalanceCard {...view} />}
      <ChangeCard {...view} />
      <UnusualCard {...view} />
      <EvolutionCard {...view} />
      <TrendsCard {...view} />
      <p className="summary-basis">{basisNote(data)}</p>
      <CategorySheet ctx={ctx} openId={openId} onClose={() => setOpenId(null)} onEdit={onEdit} onNotify={onNotify} />
    </div>
  );
}

