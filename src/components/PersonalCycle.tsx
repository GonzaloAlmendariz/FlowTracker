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
import { useId, useMemo, useState } from "react";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { dayMonthLabel } from "../data/format";
import type { CycleMark, CycleMarkKind, PersonalCycleView } from "../data/personalCycle";
import { DetailSheet } from "./TaskPrimitives";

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

export function PersonalCycleTop({ view, onRepartir }: { view: PersonalCycleView; onRepartir?: () => void }) {
  const [simulating, setSimulating] = useState(false);
  const m = (minor: number) => formatMoney(minor, view.currency);
  const total = view.slices.reduce((sum, slice) => sum + slice.amountMinor, 0);

  return (
    <section className="personal-cycle" aria-label="Tu ciclo">
      <div className="house-card personal-available">
        <span className="house-eyebrow">Disponible hasta el {dayMonthLabel(view.untilDate)}</span>
        <div className="personal-available-figure">
          <strong>{m(view.availableMinor)}</strong>
          <span className="house-chip">{m(view.availablePerDayMinor)} por día</span>
        </div>
        {total > 0 && (
          <>
            <span className="personal-stack" role="img" aria-label={`De ${m(view.openingMinor)}: ${view.slices.map((slice) => `${SLICE_LABEL[slice.kind]} ${m(slice.amountMinor)}`).join(", ")}`}>
              {view.slices.map((slice) => <i key={slice.kind} style={{ width: `${pct(slice.amountMinor, total)}%`, background: COLOR[slice.kind] }} />)}
            </span>
            <span className="house-legend">
              {view.slices.map((slice) => <span key={slice.kind}><i style={{ background: COLOR[slice.kind] }} />{SLICE_LABEL[slice.kind]} {m(slice.amountMinor)}</span>)}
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
        <SimulateSpend view={view} />
      </DetailSheet>
    </section>
  );
}

/** El ciclo entero en una línea de saldo: lo ocurrido (verde fuerte) y lo que
 *  viene (verde suave), cada fecha como un punto de su color con su monto, y
 *  la marca de hoy. Sin punteados ni íconos: la leyenda nombra los colores. */
function CycleChart({ view }: { view: PersonalCycleView }) {
  const uid = useId().replace(/:/g, "");
  const m = (minor: number) => formatMoney(minor, view.currency);
  const W = 320, H = 120, PAD = 8;
  const first = view.range.startDate;
  const last = view.range.endDate;
  const span = Math.max(1, (Date.parse(`${last}T12:00:00`) - Date.parse(`${first}T12:00:00`)) / 86_400_000);
  const x = (date: string) => Math.max(0, Math.min(W, ((Date.parse(`${date}T12:00:00`) - Date.parse(`${first}T12:00:00`)) / 86_400_000 / span) * W));
  // El cierre de cada día ya pasado (sin el punto de antes del ciclo) y lo proyectado.
  const past = view.history.slice(1);
  const future = view.points.filter((point) => point.date >= view.today && point.date <= last);
  const series = [...past, ...future];
  if (series.length === 0) return null;
  const values = series.map((point) => point.balanceMinor);
  const top = Math.max(...values, 1);
  const bottom = Math.min(0, ...values);
  const y = (minor: number) => PAD + (H - 2 * PAD) * (1 - (minor - bottom) / (top - bottom || 1));
  let line = "";
  series.forEach((point, index) => {
    const px = x(point.date).toFixed(1), py = y(point.balanceMinor).toFixed(1);
    line += index === 0 ? `M${px},${py}` : ` H${px} V${py}`;
  });
  const endX = x(series.at(-1)!.date);
  line += ` H${Math.max(endX, x(series.at(-1)!.date)).toFixed(1)}`;
  const area = `${line} V${H} H${x(series[0].date).toFixed(1)} Z`;
  const todayX = x(view.today);
  const levelAt = (date: string) => series.filter((point) => point.date <= date).at(-1)?.balanceMinor ?? series[0].balanceMinor;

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
    /* Lo que entra, a la derecha de su punto; lo que sale, debajo (y un
       renglón más abajo si choca con el anterior). Así el sueldo y el primer
       gasto del ciclo no comparten lugar. */
    let ly = net > 0 ? cy + 4 : cy + 16;
    if (net <= 0) {
      for (const prior of placed) if (Math.abs(prior.cx - cx) < 36 && Math.abs(prior.ly - ly) < 13) ly = prior.ly + 13;
      placed.push({ cx, ly });
    }
    return { date, cx, cy, ly, net, color: COLOR[main.kind], done: marks.every((mark) => mark.done) };
  });
  const fromValue = view.openingMinor;
  const toValue = future.at(-1)?.balanceMinor ?? fromValue;
  const kinds = (Object.keys(GLYPH) as CycleMarkKind[]).filter((kind) => view.marks.some((mark) => mark.kind === kind));

  return (
    <div className="house-card personal-projection">
      <div className="house-section-head"><h2>Tu ciclo</h2><span className="house-figure">{m(fromValue)} <small>→ {m(toValue)}</small></span></div>
      <svg viewBox={`-6 -22 ${W + 12} ${H + 44}`} className="personal-chart" role="img"
        aria-label={`Saldo del ciclo del ${dayMonthLabel(first)} al ${dayMonthLabel(last)}. Hoy ${m(fromValue)}; al ${dayMonthLabel(future.at(-1)?.date ?? view.today)}, ${m(toValue)}. ${[...byDate].map(([date, marks]) => `${dayMonthLabel(date)}: ${marks.map((mark) => `${mark.label} ${mark.kind === "income" ? "+" : "−"}${m(mark.amountMinor)}${mark.done ? "" : " (por venir)"}`).join(", ")}`).join(". ")}.`}>
        <defs>
          <linearGradient id={`fill-${uid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--color-data-income)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--color-data-income)" stopOpacity="0" />
          </linearGradient>
          <clipPath id={`past-${uid}`}><rect x={-6} y={-22} width={todayX + 6} height={H + 44} /></clipPath>
          <clipPath id={`ahead-${uid}`}><rect x={todayX} y={-22} width={W - todayX + 6} height={H + 44} /></clipPath>
        </defs>
        <line x1={0} x2={W} y1={H} y2={H} className="personal-chart-base" />
        {bottom < 0 && <line x1={0} x2={W} y1={y(0)} y2={y(0)} className="personal-chart-zero" />}
        <path d={area} fill={`url(#fill-${uid})`} />
        <path d={line} className="personal-chart-line" clipPath={`url(#past-${uid})`} />
        <path d={line} className="personal-chart-line is-ahead" clipPath={`url(#ahead-${uid})`} />
        <line x1={todayX} x2={todayX} y1={-2} y2={H} className="personal-chart-today" />
        <g transform={`translate(${Math.min(Math.max(todayX, 16), W - 16)} -12)`}>
          <rect x={-15} y={-8} width={30} height={16} rx={8} className="personal-chart-today-pill" />
          <text y={4} textAnchor="middle" className="personal-chart-today-label">Hoy</text>
        </g>
        {dots.map((dot) => (
          <g key={dot.date}>
            <circle cx={dot.cx} cy={dot.cy} r={dot.done ? 4.5 : 4} fill={dot.done ? dot.color : "var(--color-surface-paper)"} stroke={dot.color} strokeWidth={2} />
            <text x={dot.net > 0 ? dot.cx + 9 : Math.min(Math.max(dot.cx, 18), W - 18)} y={dot.ly} textAnchor={dot.net > 0 ? "start" : "middle"} className={`personal-chart-drop ${dot.net > 0 ? "is-in" : ""}`.trim()}>
              {dot.net > 0 ? "+" : "−"}{Math.round(Math.abs(dot.net) / 100).toLocaleString("es-PE")}
            </text>
          </g>
        ))}
        <text x={0} y={H + 16} className="personal-chart-axis">{dayMonthLabel(first)}</text>
        <text x={W} y={H + 16} textAnchor="end" className="personal-chart-axis">{dayMonthLabel(last)}</text>
      </svg>
      <span className="house-legend">
        {kinds.map((kind) => <span key={kind}><i className="is-dot" style={{ background: COLOR[kind] }} />{KIND_NAME[kind]}</span>)}
      </span>
    </div>
  );
}

/** Un gasto que todavía no existe, contra lo disponible. No escribe nada. */
function SimulateSpend({ view }: { view: PersonalCycleView }) {
  const id = useId();
  const [raw, setRaw] = useState("");
  const m = (minor: number) => formatMoney(minor, view.currency);
  const amount = parseMoneyToMinor(raw, view.currency) ?? 0;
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
        <span className="input-affix"><b>{view.currency === "USD" ? "$" : "S/"}</b>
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
    </section>
  );
}
