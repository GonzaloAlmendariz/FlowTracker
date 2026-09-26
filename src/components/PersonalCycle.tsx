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
import { useId, useMemo, useState, type CSSProperties } from "react";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { dayMonthLabel } from "../data/format";
import type { CycleMark, CycleMarkKind, PersonalCycleView } from "../data/personalCycle";
import { CycleTimeline, type TimelineEvent } from "./HouseCycle";
import { DetailSheet } from "./TaskPrimitives";

const GLYPH: Record<CycleMarkKind, string> = { income: "💼", house: "🏡", card: "💳", fixed: "🧾" };
const COLOR: Record<CycleMarkKind | "free", string> = {
  income: "var(--color-data-income)",
  house: "var(--color-data-housing-fill)",
  card: "var(--color-data-outflow)",
  fixed: "var(--color-data-leisure)",
  free: "var(--color-data-income)"
};
const SLICE_LABEL = { house: "Casa", card: "Tarjetas", fixed: "Fijos", free: "Disponible" } as const;

const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);

export function PersonalCycleTop({ view, onRepartir }: { view: PersonalCycleView; onRepartir?: () => void }) {
  const [simulating, setSimulating] = useState(false);
  const m = (minor: number) => formatMoney(minor, view.currency);
  const total = view.slices.reduce((sum, slice) => sum + slice.amountMinor, 0);
  const events: TimelineEvent[] = view.marks.map((mark) => ({
    key: mark.key,
    date: mark.date,
    label: `${mark.label} ${mark.kind === "income" ? "+" : "−"}${m(mark.amountMinor)}`,
    glyph: GLYPH[mark.kind],
    done: mark.done,
    tone: "person",
    style: { "--person": COLOR[mark.kind] } as CSSProperties
  }));

  return (
    <section className="personal-cycle" aria-label="Tu ciclo">
      <div className="house-card house-card-timeline">
        <CycleTimeline startDate={view.range.startDate} endDate={view.range.endDate} today={view.today} days={view.days} events={events}
          label={`Ciclo del ${dayMonthLabel(view.range.startDate)} al ${dayMonthLabel(view.range.endDate)}`} />
      </div>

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

      {view.points.length > 1 && <ProjectedBalance view={view} />}

      <DetailSheet open={simulating} title="Simular un gasto" onClose={() => setSimulating(false)}>
        <SimulateSpend view={view} />
      </DetailSheet>
    </section>
  );
}

/** El saldo de hoy al día anterior al sueldo, con cada caída marcada. */
function ProjectedBalance({ view }: { view: PersonalCycleView }) {
  const m = (minor: number) => formatMoney(minor, view.currency);
  const W = 320, H = 120;
  const first = view.points[0].date;
  const last = view.points.at(-1)!.date;
  const span = Math.max(1, (Date.parse(`${last}T12:00:00`) - Date.parse(`${first}T12:00:00`)) / 86_400_000);
  const x = (date: string) => ((Date.parse(`${date}T12:00:00`) - Date.parse(`${first}T12:00:00`)) / 86_400_000 / span) * W;
  const values = view.points.map((point) => point.balanceMinor);
  const top = Math.max(...values, 1);
  const bottom = Math.min(0, ...values);
  const y = (minor: number) => H - ((minor - bottom) / (top - bottom || 1)) * H;
  let path = "";
  view.points.forEach((point, index) => {
    const px = x(point.date).toFixed(1);
    const py = y(point.balanceMinor).toFixed(1);
    path += index === 0 ? `M${px},${py}` : ` H${px} V${py}`;
  });
  const area = `${path} V${H} H0 Z`;
  const drops = view.marks.filter((mark) => !mark.done && mark.kind !== "income" && mark.date >= first && mark.date <= last);
  const byDate = new Map<string, CycleMark[]>();
  for (const drop of drops) byDate.set(drop.date, [...(byDate.get(drop.date) ?? []), drop]);
  const firstValue = values[0];
  const lastValue = values.at(-1)!;
  return (
    <div className="house-card personal-projection">
      <div className="house-section-head"><h2>Saldo proyectado</h2><span className="house-figure">{m(firstValue)} <small>→ {m(lastValue)}</small></span></div>
      <svg viewBox={`-8 -26 ${W + 16} ${H + 46}`} className="personal-chart" role="img"
        aria-label={`Saldo proyectado de ${m(firstValue)} a ${m(lastValue)}. ${[...byDate].map(([date, marks]) => `${dayMonthLabel(date)}: ${marks.map((mark) => `${mark.label} −${m(mark.amountMinor)}`).join(", ")}`).join(". ")}.`}>
        {bottom < 0 && <line x1="0" x2={W} y1={y(0)} y2={y(0)} className="personal-chart-zero" />}
        <path d={area} className="personal-chart-area" />
        <path d={path} className="personal-chart-line" />
        {[...byDate].map(([date, marks]) => {
          const cx = x(date);
          const total = marks.reduce((sum, mark) => sum + mark.amountMinor, 0);
          return (
            <g key={date}>
              <line x1={cx} x2={cx} y1={0} y2={H} className="personal-chart-grid" />
              <text x={cx} y={-8} textAnchor="middle" className="personal-chart-glyph">{[...new Set(marks.map((mark) => GLYPH[mark.kind]))].join("")}</text>
              {/* Bajo su escalón: el nivel que queda tras la caída. */}
              <text x={cx} y={Math.min(H + 16, y(view.points.filter((point) => point.date <= date).at(-1)?.balanceMinor ?? 0) + 18)} textAnchor="middle" className="personal-chart-drop">−{Math.round(total / 100).toLocaleString("es-PE")}</text>
            </g>
          );
        })}
        <circle cx={0} cy={y(firstValue)} r="4" className="personal-chart-now" />
        <text x={0} y={H + 32} className="personal-chart-axis">{dayMonthLabel(first)}</text>
        <text x={W} y={H + 32} textAnchor="end" className="personal-chart-axis">{dayMonthLabel(last)}</text>
      </svg>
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
