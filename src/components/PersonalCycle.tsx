/* Inicio del perfil personal: la parte de arriba (Gonzalo, 2026-09-26).
 *
 * Tres piezas, en el mismo lenguaje visual de la casa:
 *   - la línea del ciclo con cada fecha que mueve plata (sueldo, casa,
 *     tarjetas, fijos), hecha o por venir;
 *   - «Disponible hasta …»: lo que se puede gastar sin que el saldo pase por
 *     debajo de cero antes del sueldo, y a dónde va lo que hay hoy;
 *   - el saldo proyectado, con cada caída marcada por su motivo.
 * «Simular un gasto» responde con números, sin juicio: cabe o excede, y cuánto
 * queda por día. Los atajos son sus propios gastos frecuentes. */
import { colorVar } from "../visual-kit/categoryVisual";
import { RollingMoney } from "./RollingMoney";
import { useCallback, useId, useMemo, useState } from "react";
import { formatMoney, montoSimulado, simboloDeMoneda } from "../data/money";
import { dayMonthLabel } from "../data/format";
import type { CycleMark, CycleMarkKind, PersonalCycleView } from "../data/personalCycle";
import { DetailSheet } from "./TaskPrimitives";
import { cuotaOptions } from "../data/cuotas";

const GLYPH: Record<CycleMarkKind, string> = { income: "💼", house: "🏡", card: "💳", fixed: "🧾" };
const COLOR: Record<CycleMarkKind | "free", string> = {
  income: "var(--color-data-income)",
  // El amarillo de la casa, el mismo de Casita: lejos del verde de lo disponible.
  house: "var(--color-data-housing)",
  card: "var(--color-data-outflow)",
  fixed: "var(--color-data-leisure)",
  free: "var(--color-data-income)"
};
const SLICE_LABEL = { house: "Casa", card: "Tarjetas", fixed: "Fijos", free: "Disponible" } as const;
const KIND_NAME: Record<CycleMarkKind, string> = { income: "Sueldo", house: "Casa", card: "Tarjetas", fixed: "Fijos" };

const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);

/** Un grupo del plan, para leer un gasto simulado contra él. */
export interface SimulateGroup { id: string; name: string; emoji?: string; colorRole?: string; amountMinor: number; spentMinor: number }

/** Lo que «Simular un gasto» necesita para responder «¿en cuántas cuotas?». */
export interface CuotaContext {
  cards: { id: string; name: string; teaPercent?: number }[];
  /** Lo libre del ciclo que abre tu sueldo: contra eso se mide una cuota que se repite. */
  freeMonthlyMinor?: number;
}

export function PersonalCycleTop({ view, groups = [], onRepartir, cuotas }: { view: PersonalCycleView; groups?: SimulateGroup[]; onRepartir?: () => void; cuotas?: CuotaContext }) {
  const [simulating, setSimulating] = useState(false);
  const m = (minor: number) => formatMoney(minor, view.currency);
  const total = view.slices.reduce((sum, slice) => sum + slice.amountMinor, 0);
  const comprometido = view.slices.filter((slice) => slice.kind !== "free").reduce((sum, slice) => sum + slice.amountMinor, 0);
  const faltan = view.shortfallMinor ?? 0;

  return (
    <section className="personal-cycle" aria-label="Tu ciclo">
      <div className="house-card personal-available">
        <span className="house-eyebrow">Disponible hasta el {dayMonthLabel(view.untilDate)}</span>
        <div className="personal-available-figure">
          <strong><RollingMoney text={m(view.availableMinor)} /></strong>
          <span className="personal-per-day">{m(view.availablePerDayMinor)} por día</span>
        </div>
        {/* Con lo que vence MÁS GRANDE que lo que hay, la barra salía entera
            de color de alarma y no decía lo único que importa: cuánto falta
            (Gonzalo, 2026-12-12, «Disponible S/ 0.00» con la barra óxido
            llena). Se dice con cifras, y la barra queda para cuando reparte. */}
        {faltan > 0 && (
          <p className="personal-short">
            Antes del {dayMonthLabel(view.untilDate)} vencen <strong>{m(comprometido)}</strong> y con lo que tienes no alcanza: <strong>faltan {m(faltan)}</strong>.
          </p>
        )}
        {total > 0 && faltan === 0 && (
          <>
            <span className="personal-stack" role="img" aria-label={`De ${m(view.openingMinor)}: ${view.slices.map((slice) => `${SLICE_LABEL[slice.kind]} ${m(slice.amountMinor)}`).join(", ")}`}>
              {view.slices.map((slice) => <i key={slice.kind} style={{ width: `${pct(slice.amountMinor, total)}%`, background: COLOR[slice.kind] }} />)}
            </span>
            <span className="house-legend">
              {view.slices.map((slice) => <span key={slice.kind}><i style={{ background: COLOR[slice.kind] }} />{SLICE_LABEL[slice.kind]} <b>{m(slice.amountMinor)}</b></span>)}
            </span>
          </>
        )}
        <div className="house-actions">
          <button type="button" className="button-secondary" onClick={() => setSimulating(true)} aria-haspopup="dialog">Simular un gasto</button>
          {onRepartir && <button type="button" className="button-secondary" onClick={onRepartir}>Repartir</button>}
        </div>
      </div>

      <CycleChart view={view} />

      <DetailSheet open={simulating} title="Simular un gasto" onClose={() => setSimulating(false)}>
        <SimulateSpend view={view} groups={groups} cuotas={cuotas} />
      </DetailSheet>
    </section>
  );
}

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

/** El ciclo entero con ejes: escala a la izquierda, fechas abajo; lo ocurrido
 *  en verde fuerte y lo que viene en suave; cada fecha un punto de su color con
 *  su monto y su nombre; «Hoy» y el saldo final marcados. */
function CycleChart({ view }: { view: PersonalCycleView }) {
  const uid = useId().replace(/:/g, "");
  const m = (minor: number) => formatMoney(minor, view.currency);
  /* El dibujo mide lo que mide su caja: con un viewBox fijo de 320 estirado al
     100 %, los rótulos crecían a ~20 px en escritorio y bajaban a 9 px en el
     teléfono. Ahora una unidad del dibujo es un píxel en cualquier ancho. */
  const [boxWidth, setBoxWidth] = useState(320);
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const read = () => { const next = Math.round(node.clientWidth); if (next > 0) setBoxWidth(next); };
    read();
    if (typeof ResizeObserver === "undefined") return;
    new ResizeObserver(read).observe(node);
  }, []);
  const W = Math.max(260, boxWidth - 6), H = W > 520 ? 220 : 170, L = 32, TOP = 8;
  const first = view.range.startDate;
  const last = view.range.endDate;
  const span = Math.max(1, (Date.parse(`${last}T12:00:00`) - Date.parse(`${first}T12:00:00`)) / 86_400_000);
  const at = (date: string) => (Date.parse(`${date}T12:00:00`) - Date.parse(`${first}T12:00:00`)) / 86_400_000;
  const x = (date: string) => L + Math.max(0, Math.min(1, at(date) / span)) * (W - L);
  const past = view.history.slice(1);
  const future = view.points.filter((point) => point.date >= view.today && point.date <= last);
  const series = [...past, ...future];
  if (series.length === 0) return null;
  const values = series.map((point) => point.balanceMinor);
  const { top, bottom, ticks } = cycleChartScale(values);
  const y = (minor: number) => TOP + (H - TOP) * (1 - (minor - bottom) / (top - bottom || 1));
  let line = "";
  series.forEach((point, index) => {
    const px = x(point.date).toFixed(1), py = y(point.balanceMinor).toFixed(1);
    line += index === 0 ? `M${px},${py}` : ` H${px} V${py}`;
  });
  const lastPoint = series.at(-1)!;
  line += ` H${x(last).toFixed(1)}`;
  const area = `${line} V${H} H${x(series[0].date).toFixed(1)} Z`;
  const todayX = x(view.today);
  const levelAt = (date: string) => series.filter((point) => point.date <= date).at(-1)?.balanceMinor ?? series[0].balanceMinor;
  const kLabel = (value: number) => value === 0 ? "0" : Math.abs(value) >= 100000 ? `${(value / 100000).toLocaleString("es-PE", { maximumFractionDigits: 1 })}k` : `${Math.round(value / 100)}`;
  // Fechas: el inicio, cada semana y el fin.
  const dates: string[] = [];
  for (let offset = 0; offset < span; offset += 7) dates.push(new Date(Date.parse(`${first}T12:00:00`) + offset * 86_400_000).toISOString().slice(0, 10));
  if (span - at(dates.at(-1)!) < 4) dates.pop();
  dates.push(last);

  const byDate = new Map<string, CycleMark[]>();
  for (const mark of view.marks) byDate.set(mark.date, [...(byDate.get(mark.date) ?? []), mark]);
  const placed: { cx: number; ly: number }[] = [];
  const dots = [...byDate].map(([date, marks]) => {
    const income = marks.filter((mark) => mark.kind === "income").reduce((sum, mark) => sum + mark.amountMinor, 0);
    const out = marks.filter((mark) => mark.kind !== "income").reduce((sum, mark) => sum + mark.amountMinor, 0);
    const net = income - out;
    const main = [...marks].sort((a, b) => b.amountMinor - a.amountMinor)[0];
    const cx = x(date);
    const cy = y(levelAt(date));
    /* El monto va arriba a la derecha de su punto: a la derecha de una caída
       la línea sigue a esa altura y arriba queda libre. Si choca con otra
       etiqueta o con otro punto, prueba debajo. */
    const blocked = (candidate: number) => placed.some((prior) => Math.abs(prior.cx - cx) < 46 && Math.abs(prior.ly - candidate) < 14)
      || [...byDate.keys()].some((other) => {
        if (other === date) return false;
        const ox = x(other), oy = y(levelAt(other));
        return ox > cx - 2 && ox < cx + 54 && oy > candidate - 14 && oy < candidate + 14;
      });
    // Sólo el monto (Gonzalo, 2026-09-26): el color del punto ya dice de qué es.
    const options = [cy - 8, cy + 16, cy - 22, cy + 28];
    let ly = options.find((candidate) => !blocked(candidate) && candidate < H - 12 && candidate > -2) ?? options[0];
    if (ly === undefined) ly = cy - 8;
    placed.push({ cx, ly });
    return { date, cx, cy, ly, net, color: COLOR[main.kind], done: marks.every((mark) => mark.done) };
  });
  /* El saldo final baja bajo la línea si una cifra de punto ya ocupa ese
     renglón junto al borde derecho. */
  const endAbove = y(lastPoint.balanceMinor) - 7;
  const endLabelY = dots.some((dot) => dot.cx > W - 90 && Math.abs(dot.ly - endAbove) < 12) ? y(lastPoint.balanceMinor) + 16 : endAbove;
  const fromValue = view.openingMinor;
  const toValue = future.at(-1)?.balanceMinor ?? fromValue;
  const kinds = (Object.keys(GLYPH) as CycleMarkKind[]).filter((kind) => view.marks.some((mark) => mark.kind === kind));

  return (
    <div className="house-card personal-projection">
      <div className="house-section-head"><h2>Tu ciclo</h2><span className="house-figure">{m(fromValue)} <small>→ {m(toValue)}</small></span></div>
      <span className="house-eyebrow personal-chart-caption">Saldo en tus cuentas, día a día</span>
      <div ref={measure} className="personal-chart-box">
      <svg viewBox={`-2 -24 ${W + 6} ${H + 46}`} width={W + 6} height={H + 46} className="personal-chart" role="img"
        aria-label={`Saldo del ciclo del ${dayMonthLabel(first)} al ${dayMonthLabel(last)}. Hoy ${m(fromValue)}; al ${dayMonthLabel(future.at(-1)?.date ?? view.today)}, ${m(toValue)}. ${[...byDate].map(([date, marks]) => `${dayMonthLabel(date)}: ${marks.map((mark) => `${mark.label} ${mark.kind === "income" ? "+" : "−"}${m(mark.amountMinor)}${mark.done ? "" : " (por venir)"}`).join(", ")}`).join(". ")}.`}>
        <defs>
          <linearGradient id={`fill-${uid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--color-data-income)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="var(--color-data-income)" stopOpacity="0" />
          </linearGradient>
          <clipPath id={`past-${uid}`}><rect x={-2} y={-24} width={todayX + 2} height={H + 46} /></clipPath>
          <clipPath id={`ahead-${uid}`}><rect x={todayX} y={-24} width={W - todayX + 6} height={H + 46} /></clipPath>
        </defs>
        {ticks.map((value) => (
          <g key={value}>
            <line x1={L} x2={W} y1={y(value)} y2={y(value)} className={value === 0 ? "personal-chart-base" : "personal-chart-grid"} />
            <text x={L - 6} y={y(value) + 3} textAnchor="end" className="personal-chart-axis">{kLabel(value)}</text>
          </g>
        ))}
        <path d={area} fill={`url(#fill-${uid})`} />
        <path d={line} className="personal-chart-line" clipPath={`url(#past-${uid})`} />
        <path d={line} className="personal-chart-line is-ahead" clipPath={`url(#ahead-${uid})`} />
        <line x1={todayX} x2={todayX} y1={-4} y2={H} className="personal-chart-today" />
        <g transform={`translate(${Math.min(Math.max(todayX, L + 16), W - 16)} -13)`}>
          <rect x={-15} y={-8} width={30} height={16} rx={8} className="personal-chart-today-pill" />
          <text y={4} textAnchor="middle" className="personal-chart-today-label">Hoy</text>
        </g>
        {dots.map((dot) => (
          <g key={dot.date}>
            <circle cx={dot.cx} cy={dot.cy} r={4.5} fill={dot.done ? dot.color : "var(--color-surface-paper)"} stroke={dot.color} strokeWidth={2.2} />
            {/* Cerca del borde derecho la cifra va a la IZQUIERDA del punto:
                a la derecha se salía del gráfico y pisaba el saldo final. */}
            <text x={dot.cx > W - 56 ? dot.cx - 8 : dot.cx + 8} y={dot.ly} textAnchor={dot.cx > W - 56 ? "end" : "start"} className={`personal-chart-drop ${dot.net > 0 ? "is-in" : ""}`.trim()}>
              {dot.net > 0 ? "+" : "−"}{Math.round(Math.abs(dot.net) / 100).toLocaleString("es-PE")}
            </text>
          </g>
        ))}
        <text x={W} y={endLabelY} textAnchor="end" className="personal-chart-end">{Math.round(lastPoint.balanceMinor / 100).toLocaleString("es-PE")}</text>
        {dates.map((date, index) => (
          <g key={date}>
            <line x1={x(date)} x2={x(date)} y1={H} y2={H + 4} className="personal-chart-tick" />
            <text x={x(date)} y={H + 16} textAnchor={index === 0 ? "start" : index === dates.length - 1 ? "end" : "middle"} className="personal-chart-axis">
              {index === 0 || index === dates.length - 1 || new Date(`${date}T12:00:00`).getDate() <= 7 ? dayMonthLabel(date) : new Date(`${date}T12:00:00`).getDate()}
            </text>
          </g>
        ))}
      </svg>
      </div>
      <span className="house-legend">
        {kinds.map((kind) => <span key={kind}><i className="is-dot" style={{ background: COLOR[kind] }} />{KIND_NAME[kind]}</span>)}
        <span><i className="is-dot is-ring" />Por venir</span>
      </span>
    </div>
  );
}

/** Un gasto que todavía no existe, contra lo disponible. No escribe nada. */
function SimulateSpend({ view, groups, cuotas }: { view: PersonalCycleView; groups: SimulateGroup[]; cuotas?: CuotaContext }) {
  const id = useId();
  const [raw, setRaw] = useState("");
  /* Además del disponible, el GRUPO (maqueta v2): «¿cabe en Disfrutar?». Sólo
     los grupos con monto asignado, porque sin monto no hay contra qué medir. */
  const planned = groups.filter((group) => group.amountMinor > 0);
  const [groupId, setGroupId] = useState<string>("");
  const group = planned.find((candidate) => candidate.id === groupId);
  const m = (minor: number) => formatMoney(minor, view.currency);
  const amount = montoSimulado(raw, view.currency);
  const left = view.availableMinor - amount;
  const perDay = useMemo(() => Math.floor(Math.max(0, left) / Math.max(1, view.daysLeft)), [left, view.daysLeft]);
  const fits = left >= 0;
  return (
    <section className="house-detail personal-simulate">
      {view.frequent.length > 0 && (
        <div className="personal-simulate-chips" role="group" aria-label="Tus gastos frecuentes">
          {view.frequent.map((item) => (
            <button key={item.label} type="button" className={`house-chip is-pick ${amount === item.amountMinor ? "is-on" : ""}`.trim()}
              onClick={() => setRaw((item.amountMinor / 100).toFixed(2))}>{item.label} <b>{m(item.amountMinor)}</b></button>
          ))}
        </div>
      )}
      <label className="field personal-simulate-input">
        <span>Monto</span>
        <span className="input-affix"><b>{simboloDeMoneda(view.currency)}</b>
          <input id={id} autoFocus inputMode="decimal" value={raw} placeholder="0.00" onChange={(event) => setRaw(event.target.value)} />
        </span>
      </label>
      <span className="personal-stack is-gauge" role="img" aria-label={`Gasto ${m(amount)} de ${m(view.availableMinor)} disponibles`}>
        <i style={{ width: `${pct(amount, Math.max(view.availableMinor, amount))}%`, background: fits ? "var(--color-ink-primary)" : "var(--color-data-outflow)" }} />
        <i style={{ flex: 1, background: "var(--color-data-income)" }} />
      </span>
      <div className={`personal-answer ${amount === 0 ? "" : fits ? "is-ok" : "is-over"}`.trim()} aria-live="polite">
        <strong>{amount === 0 ? "Escribe un monto" : fits ? "Cabe" : "Excede lo disponible"}</strong>
        <span>{amount === 0 ? `Disponible ${m(view.availableMinor)} · ${m(view.availablePerDayMinor)} por día`
          : fits ? `Quedan ${m(left)} · ${m(view.availablePerDayMinor)} → ${m(perDay)} por día` : `Faltan ${m(-left)}`}</span>
      </div>
      {cuotas && cuotas.cards.length > 0 && amount > 0 && <CuotaCompare amountMinor={amount} context={cuotas} currency={view.currency} />}
      {planned.length > 0 && (
        <div className="personal-simulate-groups">
          <span className="house-eyebrow">¿De qué grupo sale?</span>
          <div className="personal-simulate-chips" role="radiogroup" aria-label="Grupo del gasto">
            {planned.map((candidate) => (
              <button key={candidate.id} type="button" role="radio" aria-checked={candidate.id === groupId}
                className={`house-chip is-pick ${candidate.id === groupId ? "is-on" : ""}`.trim()}
                onClick={() => setGroupId(candidate.id === groupId ? "" : candidate.id)}>{candidate.emoji ? `${candidate.emoji} ` : ""}{candidate.name}</button>
            ))}
          </div>
          {group && (() => {
            const groupLeft = group.amountMinor - group.spentMinor - amount;
            const scale = Math.max(group.amountMinor, group.spentMinor + amount);
            const color = colorVar(group.colorRole as never);
            return (
              <div className={`personal-answer ${amount === 0 ? "" : groupLeft >= 0 ? "is-ok" : "is-over"}`.trim()} aria-live="polite">
                <span className="house-bar" aria-hidden="true">
                  <i style={{ width: `${pct(group.spentMinor, scale)}%`, background: color }} />
                  {amount > 0 && <i className="is-this" style={{ width: `${pct(amount, scale)}%`, background: groupLeft >= 0 ? color : "var(--color-data-outflow)" }} />}
                </span>
                <strong>{amount === 0 ? `${group.name}: quedan ${m(group.amountMinor - group.spentMinor)}` : groupLeft >= 0 ? `Cabe en ${group.name}` : `Te pasas en ${group.name}`}</strong>
                <span>{amount === 0 ? `de ${m(group.amountMinor)} asignados` : groupLeft >= 0 ? `Quedan ${m(groupLeft)} de ${m(group.amountMinor)}` : `Por ${m(-groupLeft)} de ${m(group.amountMinor)}`}</span>
              </div>
            );
          })()}
        </div>
      )}
    </section>
  );
}

/* ¿En cuántas cuotas? (Gonzalo, 2026-12-12). La misma compra en 1, 3, 6 y 12
   cuotas con la TEA de la tarjeta elegida: cuota, intereses y qué parte de lo
   libre de tu ciclo se come cada mes. Números, no consejo (ADR-0004). */
function CuotaCompare({ amountMinor, context, currency }: { amountMinor: number; context: CuotaContext; currency: string }) {
  const [cardId, setCardId] = useState(() => context.cards[0].id);
  /* Gonzalo, 2026-12-12: «yo siempre las pago en cuotas sin intereses». Por
     eso arranca sin intereses; con la TEA de la tarjeta es la otra lectura. */
  const [withInterest, setWithInterest] = useState(false);
  const card = context.cards.find((candidate) => candidate.id === cardId) ?? context.cards[0];
  const m = (minor: number) => formatMoney(minor, currency);
  const tea = withInterest ? card.teaPercent : undefined;
  const options = cuotaOptions(amountMinor, tea, context.freeMonthlyMinor);
  const pctText = (share?: number) => (share == null ? "—" : `${Math.round(share * 100)} %`);
  const showFree = context.freeMonthlyMinor != null && context.freeMonthlyMinor > 0;
  return (
    <div className="personal-simulate-groups cuota-compare">
      <span className="house-eyebrow">¿Y si lo pagas en cuotas?</span>
      <span className="house-seg" role="group" aria-label="Cuotas">
        <button type="button" aria-pressed={!withInterest} onClick={() => setWithInterest(false)}>Sin intereses</button>
        <button type="button" aria-pressed={withInterest} onClick={() => setWithInterest(true)}>Con la TEA</button>
      </span>
      {withInterest && context.cards.length > 1 && (
        <div className="personal-simulate-chips" role="radiogroup" aria-label="Tarjeta">
          {context.cards.map((candidate) => (
            <button key={candidate.id} type="button" role="radio" aria-checked={candidate.id === card.id}
              className={`house-chip is-pick ${candidate.id === card.id ? "is-on" : ""}`.trim()}
              onClick={() => setCardId(candidate.id)}>{candidate.name}</button>
          ))}
        </div>
      )}
      <table className="cuota-table">
        <caption className="sr-only">{`${m(amountMinor)} en cuotas ${withInterest ? `con ${card.name}` : "sin intereses"}`}</caption>
        <thead><tr><th scope="col">Cuotas</th><th scope="col">Al mes</th>{withInterest && <th scope="col">Intereses</th>}{showFree && <th scope="col">De tu libre</th>}</tr></thead>
        <tbody>
          {options.map((option) => (
            <tr key={option.count}>
              <th scope="row">{option.count === 1 ? "Contado" : `${option.count}×`}</th>
              <td>{m(option.monthlyMinor)}</td>
              {withInterest && <td>{option.interestMinor > 0 ? `+${m(option.interestMinor)}` : "—"}</td>}
              {showFree && <td>{pctText(option.shareOfFree)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <small className="field-hint">
        {!withInterest
          ? "Cuotas sin intereses: pagas lo mismo, repartido. Lo que cambia es cuánto de cada mes queda comprometido."
          : card.teaPercent != null
            ? `Con la TEA de ${card.name} (${card.teaPercent} %), sin seguros ni comisiones.`
            : `${card.name} no tiene TEA anotada: anótala en Tarjetas para ver el costo con intereses.`}
        {showFree ? ` «De tu libre» compara la cuota con los ${m(context.freeMonthlyMinor as number)} que te quedan libres en el ciclo de tu sueldo.` : ""}
      </small>
    </div>
  );
}
