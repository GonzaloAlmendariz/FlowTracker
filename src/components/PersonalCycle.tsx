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

/** El ciclo entero en una línea de saldo: lo ocurrido (sólido) y lo que viene
 *  (más claro), cada fecha con su motivo y su monto, y la marca de hoy. */
function CycleChart({ view }: { view: PersonalCycleView }) {
  const m = (minor: number) => formatMoney(minor, view.currency);
  const W = 320, H = 116;
  const first = view.range.startDate;
  const last = view.range.endDate;
  const span = Math.max(1, (Date.parse(`${last}T12:00:00`) - Date.parse(`${first}T12:00:00`)) / 86_400_000);
  const x = (date: string) => Math.max(0, Math.min(W, ((Date.parse(`${date}T12:00:00`) - Date.parse(`${first}T12:00:00`)) / 86_400_000 / span) * W));
  const future = view.points.filter((point) => point.date >= view.today && point.date <= last);
  const values = [...view.history, ...future].map((point) => point.balanceMinor);
  const top = Math.max(...values, 1) * 1.08;
  const bottom = Math.min(0, ...values);
  const y = (minor: number) => H - ((minor - bottom) / (top - bottom || 1)) * H;
  const step = (points: { date: string; balanceMinor: number }[], from?: { date: string; balanceMinor: number }) => {
    let d = "";
    const all = from ? [from, ...points] : points;
    all.forEach((point, index) => {
      const px = x(point.date).toFixed(1), py = y(point.balanceMinor).toFixed(1);
      d += index === 0 ? `M${px},${py}` : ` H${px} V${py}`;
    });
    return d;
  };
  const past = step(view.history);
  const lastPast = view.history.at(-1);
  const ahead = future.length ? step(future, lastPast ? { date: view.today, balanceMinor: lastPast.balanceMinor } : undefined) : "";
  const endX = x(future.at(-1)?.date ?? view.today);
  const todayX = x(view.today);
  const byDate = new Map<string, CycleMark[]>();
  for (const mark of view.marks) byDate.set(mark.date, [...(byDate.get(mark.date) ?? []), mark]);
  const levelAt = (date: string) => [...view.history, ...future].filter((point) => point.date <= date).at(-1)?.balanceMinor ?? 0;
  const fromValue = view.openingMinor;
  const toValue = future.at(-1)?.balanceMinor ?? fromValue;
  return (
    <div className="house-card personal-projection">
      <div className="house-section-head"><h2>Tu ciclo</h2><span className="house-figure">{m(fromValue)} <small>→ {m(toValue)}</small></span></div>
      <svg viewBox={`-10 -30 ${W + 20} ${H + 86}`} className="personal-chart" role="img"
        aria-label={`Saldo del ciclo del ${dayMonthLabel(first)} al ${dayMonthLabel(last)}. Hoy ${m(fromValue)}; al ${dayMonthLabel(future.at(-1)?.date ?? view.today)}, ${m(toValue)}. ${[...byDate].map(([date, marks]) => `${dayMonthLabel(date)}: ${marks.map((mark) => `${mark.label} ${mark.kind === "income" ? "+" : "−"}${m(mark.amountMinor)}${mark.done ? "" : " (por venir)"}`).join(", ")}`).join(". ")}.`}>
        <rect x={todayX} y={0} width={Math.max(0, endX - todayX)} height={H} className="personal-chart-ahead" />
        {bottom < 0 && <line x1="0" x2={W} y1={y(0)} y2={y(0)} className="personal-chart-zero" />}
        {past && <path d={`${past} V${H} H0 Z`} className="personal-chart-area" />}
        {past && <path d={past} className="personal-chart-line" />}
        {ahead && <path d={`${ahead} V${H} H${todayX} Z`} className="personal-chart-area is-ahead" />}
        {ahead && <path d={ahead} className="personal-chart-line is-ahead" />}
        <line x1={todayX} x2={todayX} y1={-6} y2={H} className="personal-chart-today" />
        <text x={todayX} y={-12} textAnchor="middle" className="personal-chart-today-label">HOY</text>
        {(() => {
          /* Etiquetas que caerían una encima de otra (el sueldo y el tío al
             empezar el ciclo) se apilan hacia abajo en vez de montarse. */
          const placed: { cx: number; ly: number }[] = [];
          return [...byDate].map(([date, marks]) => {
          const cx = x(date);
          let ly = Math.min(H + 30, y(levelAt(date)) + 18);
          for (const prior of placed) if (Math.abs(prior.cx - cx) < 34 && Math.abs(prior.ly - ly) < 14) ly = prior.ly + 14;
          placed.push({ cx, ly });
          const income = marks.filter((mark) => mark.kind === "income").reduce((sum, mark) => sum + mark.amountMinor, 0);
          const out = marks.filter((mark) => mark.kind !== "income").reduce((sum, mark) => sum + mark.amountMinor, 0);
          const done = marks.every((mark) => mark.done);
          const net = income - out;
          const near = Math.abs(cx - todayX) < 14;
          return (
            <g key={date} className={done ? "is-done" : undefined}>
              {!near && <line x1={cx} x2={cx} y1={0} y2={H} className="personal-chart-grid" />}
              <text x={cx} y={near ? H + 16 : -12} textAnchor="middle" className="personal-chart-glyph">{[...new Set(marks.map((mark) => GLYPH[mark.kind]))].join("")}</text>
              <text x={cx < 30 ? Math.max(cx, todayX) + 6 : cx} y={ly} textAnchor={cx < 30 ? "start" : "middle"} className={`personal-chart-drop ${net > 0 ? "is-in" : ""}`.trim()}>{net > 0 ? "+" : "−"}{Math.round(Math.abs(net) / 100).toLocaleString("es-PE")}</text>
            </g>
          );
          });
        })()}
        <text x={0} y={H + 46} className="personal-chart-axis">{dayMonthLabel(first)}</text>
        <text x={W} y={H + 46} textAnchor="end" className="personal-chart-axis">{dayMonthLabel(last)}</text>
      </svg>
      <span className="house-legend">
        {(Object.keys(GLYPH) as CycleMarkKind[]).filter((kind) => view.marks.some((mark) => mark.kind === kind)).map((kind) => (
          <span key={kind}>{GLYPH[kind]} {KIND_NAME[kind]}</span>
        ))}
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
