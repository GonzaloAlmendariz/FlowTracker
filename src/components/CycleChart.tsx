/* «Tu ciclo»: el saldo día a día, lo ocurrido y lo que viene.
 *
 * Los montos van en su propio carril, debajo de las fechas y unidos a su punto:
 * sobre la línea se tapaban entre sí (propuesta de gráficos, aprobada por Gonzalo
 * el 2026-12-23). La línea marca el saldo más bajo que falta, y al cambiar entre
 * «Este ciclo» y «Próximos 30 días» se desliza en vez de saltar. */
import { animate } from "motion/react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { addDays, daysBetween } from "../data/dates";
import { dateLong, dayMonthLabel, sinPuntoFinal } from "../data/format";
import { formatMoney } from "../data/money";
import type { ProfileDocument } from "../data/model";
import { UPCOMING_DAYS, cycleDayDetail, type CycleMark, type CycleMarkKind, type PersonalCycleView } from "../data/personalCycle";
import { EASE_PRODUCTIVE, MOTION_DURATION, useMotionReduced } from "./Motion";
import { useScrub } from "./useScrub";

export const MARK_COLOR: Record<CycleMarkKind, string> = {
  income: "var(--color-data-income)",
  // El azul de la casa, el mismo de Casita: lejos del verde de lo disponible.
  house: "var(--color-data-housing)",
  card: "var(--color-data-outflow)",
  fixed: "var(--color-data-leisure)"
};
const KIND_NAME: Record<CycleMarkKind, string> = { income: "Ingresos", house: "Casa", card: "Tarjetas", fixed: "Gastos fijos" };

const niceStep = (max: number) => {
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  return [1, 2, 2.5, 5, 10].map((f) => f * pow).find((step) => step >= raw) ?? raw;
};

/** La escala vertical del ciclo: el paso sale del RANGO que se dibuja (del
 *  saldo más bajo al más alto, con el cero dentro), no sólo del máximo. Con
 *  todo el ciclo en negativo el máximo era 0 y el paso caía a S/ 1: más de mil
 *  rayas y rótulos apilados a la izquierda (iPhone de la pareja, 2026-12-12). */
export function cycleChartScale(values: number[]): { step: number; top: number; bottom: number; ticks: number[] } {
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const step = niceStep(Math.max(high - low, 100) / 100) * 100;
  // Todo en negativo: el techo es el cero. Todo en cero: un paso de aire.
  const top = high > 0 ? Math.ceil(high / step) * step : low < 0 ? 0 : step;
  const bottom = Math.floor(low / step) * step;
  const ticks: number[] = [];
  for (let value = bottom; value <= top + 1; value += step) ticks.push(value);
  return { step, top, bottom, ticks };
}

export const axisLabel = (minor: number) => (minor === 0 ? "0" : Math.abs(minor) >= 100_000_000 ? `${(minor / 100_000_000).toLocaleString("es-PE", { maximumFractionDigits: 1 })}M` : Math.abs(minor) >= 100000 ? `${(minor / 100000).toLocaleString("es-PE", { maximumFractionDigits: 1 })}k` : `${Math.round(minor / 100)}`).replace("-", "−");

const LANE = 18;
const LANES = 3;

export interface LaneItem { x: number; width: number; weight: number }

/** En qué renglón del carril va cada monto; `null` si no entra en ninguno. Los
 *  más grandes escogen primero, así que lo que se calla es lo más chico. */
export const laneRows = (items: readonly LaneItem[], rows = LANES): (number | null)[] => {
  const taken: { from: number; to: number }[][] = Array.from({ length: rows }, () => []);
  const placed = items.map((): number | null => null);
  [...items.keys()].sort((a, b) => items[b].weight - items[a].weight).forEach((index) => {
    const { x, width } = items[index];
    const [from, to] = [x - width / 2 - 3, x + width / 2 + 3];
    const row = taken.findIndex((list) => list.every((other) => to <= other.from || from >= other.to));
    if (row < 0) return;
    taken[row].push({ from, to });
    placed[index] = row;
  });
  return placed;
};

/** Lleva una lista de números a su meta en un solo movimiento. */
const useGlide = (target: number[]): number[] => {
  const reduced = useMotionReduced();
  const now = useRef(target);
  const [values, setValues] = useState(target);
  const key = target.join();
  useEffect(() => {
    const from = now.current;
    const set = (next: number[]) => { now.current = next; setValues(next); };
    if (reduced || from.join() === key) { set(target); return; }
    const run = animate(0, 1, { duration: MOTION_DURATION.slow, ease: EASE_PRODUCTIVE, onUpdate: (part) => set(target.map((value, index) => from[index] + (value - from[index]) * part)) });
    return () => run.stop();
    // `key` ya resume `target`.
  }, [key, reduced]);
  return values;
};

const units = (minor: number) => Math.round(Math.abs(minor) / 100).toLocaleString("es-PE");
const signedUnits = (minor: number) => `${minor < 0 ? "−" : "+"}${units(minor)}`;
const netOf = (mark: CycleMark) => (mark.kind === "income" ? mark.amountMinor : -mark.amountMinor);

export function CycleChart({ view: cycle, doc }: { view: PersonalCycleView; doc?: ProfileDocument }) {
  /* Al final del ciclo hay poco por ver: pasada la mitad, el gráfico abre en
     los próximos días (Gonzalo, 2026-12-23). La elección manda sobre eso. */
  const [chosen, setChosen] = useState<"cycle" | "upcoming" | null>(null);
  const daysToClose = daysBetween(cycle.today, cycle.range.endDate);
  const mode = chosen ?? (daysToClose < cycle.days / 2 ? "upcoming" : "cycle");
  const view = mode === "upcoming" ? { ...cycle, ...cycle.upcoming } : cycle;
  const [picked, setPicked] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const choose = (next: "cycle" | "upcoming") => { setChosen(next); setPicked(null); };
  const uid = useId().replace(/:/g, "");
  const m = (minor: number) => formatMoney(minor, view.currency);
  /* El dibujo mide lo que mide su caja: una unidad es un píxel en cualquier ancho. */
  const [boxWidth, setBoxWidth] = useState(320);
  /* Al lado de «Mayores gastos» la hoja 36 le pide otro alto, para llenar la fila. */
  const [askedHeight, setAskedHeight] = useState(0);
  const observer = useRef<ResizeObserver | null>(null);
  const measure = useCallback((node: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!node) return;
    const read = () => { const next = Math.round(node.clientWidth); if (next > 0) setBoxWidth(next); setAskedHeight(Number.parseInt(getComputedStyle(node).getPropertyValue("--ciclo-alto"), 10) || 0); };
    read();
    if (typeof ResizeObserver === "undefined") return;
    observer.current = new ResizeObserver(read);
    observer.current.observe(node);
  }, []);

  const W = Math.max(260, boxWidth - 6), L = 34, TOP = 8;
  const { startDate: first, endDate: last } = view.range;
  const origin = cycle.range.startDate;
  const span = Math.max(1, daysBetween(first, last));
  /* Los dos tramos en una sola línea, para que uno se deslice hacia el otro; en
     las fechas del tramo elegido mandan sus propios saldos. */
  const pointsOf = (window: { history: PersonalCycleView["history"]; forecast: PersonalCycleView["forecast"] }) => [...window.history.slice(1), ...window.forecast.filter((point) => point.date >= view.today)];
  const own = pointsOf(view).filter((point) => point.date <= last);
  const everything = [...new Map([...pointsOf(mode === "upcoming" ? cycle : cycle.upcoming), ...own].map((point) => [point.date, point.balanceMinor])).entries()].sort(([a], [b]) => a.localeCompare(b));
  const { top, bottom, ticks } = cycleChartScale(own.map((point) => point.balanceMinor));
  const [from, to, high, low] = useGlide([daysBetween(origin, first), daysBetween(origin, last), top, bottom]);

  const xAt = (offset: number) => L + ((offset - from) / Math.max(1, to - from)) * (W - L);
  const x = (date: string) => xAt(daysBetween(origin, date));
  /** Dónde queda cuando termina de deslizarse: con eso se reparte el carril. */
  const settledX = (date: string) => L + (daysBetween(first, date) / span) * (W - L);
  const byDate = new Map<string, CycleMark[]>();
  for (const mark of view.marks) if (mark.date >= first && mark.date <= last) byDate.set(mark.date, [...(byDate.get(mark.date) ?? []), mark]);
  const marked = [...byDate].map(([date, marks]) => {
    const net = marks.reduce((sum, mark) => sum + netOf(mark), 0);
    const text = signedUnits(net);
    const width = text.length * 7 + 2;
    return { date, marks, net, text, width, labelX: Math.max(width / 2, Math.min(W - width / 2, settledX(date))), color: MARK_COLOR[[...marks].sort((a, b) => b.amountMinor - a.amountMinor)[0].kind], done: marks.every((mark) => mark.done) };
  }).sort((a, b) => a.date.localeCompare(b.date));
  const rows = laneRows(marked.map((entry) => ({ x: entry.labelX, width: entry.width, weight: Math.abs(entry.net) })));
  const laneCount = Math.max(0, ...rows.map((row) => (row ?? -1) + 1));
  const laneHeight = laneCount * LANE + (laneCount ? 6 : 0);
  const H = askedHeight ? Math.max(170, askedHeight - laneHeight) : W > 520 ? 230 : 190;
  const height = H + 24 + laneHeight;
  const y = (minor: number) => TOP + (H - TOP) * (1 - (minor - low) / (high - low || 1));

  const totalDays = span;
  const dateAt = (offset: number) => addDays(first, offset);
  const offsetOf = (date: string) => daysBetween(first, date);
  const active = hovered ?? picked ?? view.today;
  const pickedOffset = offsetOf(picked ?? view.today);
  const choosing = picked ?? hovered;
  const scrub = useScrub({
    count: totalDays + 1, index: pickedOffset,
    /* Al tocar, una fecha marcada cerca atrae; al arrastrar no, porque se
       saltaría los días de al lado. */
    at: (clientX, rect, snap) => {
      const px = ((clientX - rect.left) / rect.width) * (W + 6) - 2;
      const near = snap && marked.filter((entry) => Math.abs(settledX(entry.date) - px) <= 10).sort((a, b) => Math.abs(settledX(a.date) - px) - Math.abs(settledX(b.date) - px))[0];
      return near ? offsetOf(near.date) : Math.round(((px - L) / (W - L)) * span);
    },
    onPick: (offset) => setPicked(dateAt(offset)),
    onHover: (offset) => setHovered(offset === null ? null : dateAt(offset)),
    onClear: () => setPicked(null)
  });
  if (own.length === 0) return null;

  const levelAt = (date: string) => everything.filter(([day]) => day <= date).at(-1)?.[1] ?? everything[0][1];
  const line = everything.map(([date, balance], index) => index === 0 ? `M${x(date).toFixed(1)},${y(balance).toFixed(1)}` : ` H${x(date).toFixed(1)} V${y(balance).toFixed(1)}`).join("") + ` H${x(last > everything.at(-1)![0] ? last : everything.at(-1)![0]).toFixed(1)}`;
  const area = `${line} V${y(low)} H${x(everything[0][0]).toFixed(1)} Z`;
  const todayX = x(view.today);
  const step = (delta: number) => { setHovered(null); setPicked(dateAt(Math.max(0, Math.min(totalDays, pickedOffset + delta)))); };
  const dates: string[] = [];
  for (let offset = 0; offset < span; offset += 7) dates.push(dateAt(offset));
  if (settledX(last) - settledX(dates.at(-1)!) < 64) dates.pop();
  /* «28 ene.» y «4 feb.» llevan los dos el mes y no caben a siete días. */
  if (dates.length > 1 && Number(dates[1]!.slice(8)) <= 7 && settledX(dates[1]!) - settledX(dates[0]!) < 72) dates.splice(1, 1);
  dates.push(last);

  /* El saldo después de los pagos que vienen: el menor del tramo. Si el menor es el de hoy, no hay
     pagos que lo bajen y el rótulo no va; tampoco con un saldo que no cambia. */
  const ahead = own.filter((point) => point.date >= view.today);
  const lowest = ahead.reduce<(typeof ahead)[number] | undefined>((least, point) => !least || point.balanceMinor < least.balanceMinor ? point : least, undefined);
  const showLowest = lowest && lowest.date > view.today && ahead.some((point) => point.balanceMinor > lowest.balanceMinor);
  const lowestX = showLowest ? x(lowest.date) : 0;
  const lowestY = showLowest ? y(lowest.balanceMinor) : 0;
  const lowestEnd = lowestX > W - 120;
  const lowestLeft = lowestEnd ? lowestX - 108 : lowestX + 8;
  const lowestNear = H - lowestY > 59 ? lowestY + 18 : lowestY - 39;
  /* El punto de hoy se dibuja encima: si cae sobre el rótulo, el rótulo sube. */
  const todayY = y(levelAt(view.today));
  const underToday = todayX > lowestLeft - 6 && todayX < lowestLeft + 106 && todayY > lowestNear - 19 && todayY < lowestNear + 41;
  const lowestTextY = underToday ? todayY - 45 : lowestNear;

  const detail = picked && doc ? cycleDayDetail(doc, view, picked) : null;
  const activeMarks = byDate.get(active) ?? [];
  const activeBalance = active === picked && detail ? detail.balanceMinor : levelAt(active);
  const activeNote = activeMarks.length > 0 ? activeMarks.map((mark) => `${mark.label} ${signedUnits(netOf(mark))}`).join(", ") : active > view.today ? "sin pagos previstos" : "";
  const toValue = ahead.at(-1)?.balanceMinor ?? view.openingMinor;
  const kinds = (Object.keys(KIND_NAME) as CycleMarkKind[]).filter((kind) => view.marks.some((mark) => mark.kind === kind));

  return (
    <div className="house-card personal-projection">
      <div className="house-section-head"><h2>Tu ciclo</h2><span className="house-figure">{m(view.openingMinor)} <small>→ {m(toValue)}</small></span></div>
      <span className="house-seg personal-chart-range" role="group" aria-label="Días del gráfico">
        <button type="button" aria-pressed={mode === "cycle"} onClick={() => choose("cycle")}>Este ciclo</button>
        <button type="button" aria-pressed={mode === "upcoming"} onClick={() => choose("upcoming")}>Próximos {UPCOMING_DAYS} días</button>
      </span>
      {/* Arriba del dibujo, donde el dedo no lo tapa, y siempre de un renglón. */}
      <p className="chart-readout" aria-hidden="true">
        <span>{active === view.today ? `Hoy, ${dayMonthLabel(active)}` : dayMonthLabel(active)}{activeNote && `: ${activeNote}`}</span>
        <b>{m(activeBalance)}</b>
      </p>
      <div ref={measure} className="personal-chart-box">
        <svg viewBox={`-2 -16 ${W + 6} ${height + 16}`} width={W + 6} height={height + 16} className={`personal-chart cycle-chart ${doc ? "is-pickable" : ""}`.trim()} role="img"
          tabIndex={doc ? 0 : undefined} {...(doc ? scrub.props : {})}
          aria-label={`Saldo en tus cuentas del ${dayMonthLabel(first)} al ${sinPuntoFinal(dayMonthLabel(last))}. Hoy ${m(view.openingMinor)}; al ${dayMonthLabel(ahead.at(-1)?.date ?? view.today)}, ${m(toValue)}.${showLowest ? ` Saldo después de tus pagos: ${m(lowest.balanceMinor)}, el ${sinPuntoFinal(dayMonthLabel(lowest.date))}.` : ""} ${marked.map(({ date, marks }) => `${dayMonthLabel(date)}: ${marks.map((mark) => `${mark.label} ${mark.kind === "income" ? "+" : "−"}${m(mark.amountMinor)}${mark.done ? "" : " (previsto)"}`).join(", ")}`).join(". ")}.${doc ? " Toca un día, desliza el dedo o usa las flechas para ver su detalle." : ""}`}>
          <defs>
            <linearGradient id={`fill-${uid}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--data-serie)" stopOpacity="0.24" />
              <stop offset="100%" stopColor="var(--data-serie)" stopOpacity="0.04" />
            </linearGradient>
            <clipPath id={`past-${uid}`}><rect x={L} y={-16} width={Math.max(0, Math.min(W, todayX) - L)} height={H + 20} /></clipPath>
            <clipPath id={`ahead-${uid}`}><rect x={Math.max(L, todayX)} y={-16} width={Math.max(0, W - Math.max(L, todayX))} height={H + 20} /></clipPath>
          </defs>
          <rect x={Math.max(L, todayX)} y={TOP} width={Math.max(0, W - Math.max(L, todayX))} height={H - TOP} className="cycle-chart-future" />
          {ticks.map((value) => (
            <g key={value}>
              <line x1={L} x2={W} y1={y(value)} y2={y(value)} className={value === 0 ? "personal-chart-base" : "personal-chart-grid"} />
              <text x={L - 7} y={y(value) + 4} textAnchor="end" className="personal-chart-axis">{axisLabel(value)}</text>
            </g>
          ))}
          <path d={area} fill={`url(#fill-${uid})`} clipPath={`url(#past-${uid})`} />
          <path d={line} className="cycle-chart-line" clipPath={`url(#past-${uid})`} />
          <path d={line} className="cycle-chart-line is-ahead" clipPath={`url(#ahead-${uid})`} />
          {marked.map((entry, index) => rows[index] !== null && (
            <line key={entry.date} x1={x(entry.date)} x2={x(entry.date)} y1={y(levelAt(entry.date))} y2={H + 24 + rows[index]! * LANE + 6} stroke={entry.color} className="cycle-chart-leader" />
          ))}
          {active !== view.today && <text x={Math.min(Math.max(todayX, L + 12), W - 12)} y={-4} textAnchor="middle" className="cycle-chart-strong">Hoy</text>}
          <line x1={todayX} x2={todayX} y1={TOP} y2={H} className="personal-chart-today" />
          <line x1={x(active)} x2={x(active)} y1={TOP} y2={H} className="personal-chart-picked-line" />
          {marked.map((entry) => <circle key={entry.date} cx={x(entry.date)} cy={y(levelAt(entry.date))} r={4.5} fill={entry.done ? entry.color : "var(--paper-solid, var(--color-surface-paper))"} stroke={entry.color} strokeWidth={2} />)}
          {showLowest && (
            <g className="cycle-chart-lowest">
              {/* El fondo tapa la línea de «Hoy» y las guías que cruzaban las letras. */}
              <rect x={lowestLeft} y={lowestTextY - 13} width={100} height={48} rx={6} />
              <circle cx={lowestX} cy={lowestY} r={7.5} />
              <text x={lowestEnd ? lowestX - 12 : lowestX + 12} y={lowestTextY} textAnchor={lowestEnd ? "end" : "start"}>Saldo después<tspan x={lowestEnd ? lowestX - 12 : lowestX + 12} dy={15}>de tus pagos</tspan><tspan x={lowestEnd ? lowestX - 12 : lowestX + 12} dy={15}>{m(lowest.balanceMinor)}</tspan></text>
            </g>
          )}
          <circle cx={x(active)} cy={y(levelAt(active))} r={6} className="chart-pick" />
          {dates.map((date, index) => (
            <text key={date} x={settledX(date) + (index === 0 ? 4 : 0)} y={H + 16} textAnchor={index === 0 ? "start" : index === dates.length - 1 ? "end" : "middle"} className="personal-chart-axis cycle-chart-halo">
              {index === 0 || index === dates.length - 1 || Number(date.slice(8)) <= 7 ? dayMonthLabel(date) : Number(date.slice(8))}
            </text>
          ))}
          {marked.map((entry, index) => rows[index] !== null && (
            <text key={entry.date} x={Math.max(entry.width / 2, Math.min(W - entry.width / 2, x(entry.date)))} y={H + 24 + rows[index]! * LANE + 17} textAnchor="middle" className={`cycle-chart-amount cycle-chart-halo ${entry.date === choosing ? "is-on" : ""}`.trim()}>{entry.text}</text>
          ))}
        </svg>
      </div>
      <span className="house-legend">
        {kinds.map((kind) => <span key={kind}><i className="is-dot" style={{ background: MARK_COLOR[kind] }} />{KIND_NAME[kind]}</span>)}
        <span><i className="is-dot is-ring" />Previsto</span>
      </span>
      {doc && (
        <div className="cycle-day" aria-live={scrub.dragging ? "off" : "polite"}>
          {/* Las flechas están desde el principio: antes sólo aparecían después
              de tocar el gráfico. */}
          <div className="cycle-day-head">
            <button type="button" className="cycle-day-step" onClick={() => step(-1)} disabled={pickedOffset <= 0} aria-label="Día anterior"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
            <strong>{!detail || detail.date === view.today ? "Hoy" : dateLong(detail.date).replace(/ de \d{4}$/, "")}{!detail && <small className="cycle-day-hint">Selecciona un día</small>}</strong>
            <button type="button" className="cycle-day-step" onClick={() => step(1)} disabled={pickedOffset >= totalDays} aria-label="Día siguiente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>
          </div>
          {detail && (
            <>
              {detail.rows.length === 0
                ? <p className="cycle-day-empty">{detail.future ? "Sin pagos programados." : "Sin movimientos este día."}</p>
                : (
                  <ul className="cycle-day-rows">
                    {detail.rows.map((row) => (
                      <li key={row.id} className={row.pending ? "is-pending" : undefined}>
                        <span><span className="cycle-day-label">{row.label}</span>{(row.detail || row.pending) && <small>{row.pending ? "Previsto" : row.detail}</small>}</span>
                        <b className={row.sign > 0 ? "is-in" : row.sign < 0 ? "is-out" : undefined}>{row.sign > 0 ? "+" : row.sign < 0 ? "−" : ""}{m(row.amountMinor)}</b>
                      </li>
                    ))}
                  </ul>
                )}
              <p className="cycle-day-balance">{detail.future || detail.date === view.today ? "Saldo estimado" : "Saldo al cierre"} <b>{m(detail.balanceMinor)}</b></p>
              <button type="button" className="button-secondary cycle-day-close" onClick={() => setPicked(null)}>Cerrar</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
