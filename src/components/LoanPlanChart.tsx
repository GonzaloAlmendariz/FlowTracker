/* Pago del préstamo (Gonzalo, 2026-12-23): cómo baja el saldo hasta la última cuota
   y qué cambia con un pago adicional al mes. Es un cálculo, no una recomendación. */
import { useId, useState, type CSSProperties } from "react";
import { addMonths } from "../data/dates";
import { monthLabelShort } from "../data/format";
import { extraScale, loanPlan } from "../data/loanPlan";
import { formatMoney } from "../data/money";
import { monthlyRateFromAnnual } from "../data/selectors";
import { ticksFor, tickLabel } from "./chartTicks";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { useWidth } from "./Readings";
import { useScrub } from "./useScrub";

const HEIGHT = 220;
const [LEFT, RIGHT, TOP, BOTTOM] = [40, 12, 16, 26];

export function LoanPlanChart({ name, currency, balanceMinor, installmentMinor, annualRatePercent, nextDueDate }: {
  name: string; currency: string; balanceMinor: number; installmentMinor: number; annualRatePercent?: number; nextDueDate: string;
}) {
  const uid = useId();
  const [ref, width] = useWidth<HTMLDivElement>(320);
  const scale = extraScale(installmentMinor);
  const [extra, setExtra] = useState(scale.startMinor);
  const [picked, setPicked] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);
  const rate = annualRatePercent != null && annualRatePercent > 0 ? monthlyRateFromAnnual(annualRatePercent) : 0;
  const base = loanPlan(balanceMinor, rate, installmentMinor);
  const plan = loanPlan(balanceMinor, rate, installmentMinor, extra);
  const last = base?.months ?? 0;
  const active = Math.min(last, hovered ?? picked);
  const x = (month: number) => LEFT + (month / Math.max(1, last)) * (width - LEFT - RIGHT);
  const scrub = useScrub({
    count: last + 1, index: active,
    at: (clientX, rect) => Math.round(((clientX - rect.left - LEFT) / (width - LEFT - RIGHT)) * last),
    onPick: setPicked, onHover: setHovered, onClear: () => setPicked(0)
  });
  // Con una sola cuota por pagar no hay camino que dibujar.
  if (!base || !plan || base.months < 2) return null;

  const m = (minor: number) => formatMoney(minor, currency);
  const month = (payments: number) => {
    const key = addMonths(nextDueDate, payments - 1).slice(0, 7);
    return `${monthLabelShort(key)} ${key.slice(0, 4)}`;
  };
  const ticks = ticksFor(balanceMinor);
  const y = (minor: number) => TOP + (1 - minor / ticks.at(-1)!) * (HEIGHT - TOP - BOTTOM);
  const line = (balances: number[]) => balances.map((minor, index) => `${index ? "L" : "M"}${x(index).toFixed(1)} ${y(minor).toFixed(1)}`).join("");
  const balanceAt = (balances: number[]) => balances[active] ?? 0;
  const sooner = base.months - plan.months;
  const saved = base.interestMinor - plan.interestMinor;
  const dates = [0, Math.round(last / 2), last].filter((value, index, all) => all.indexOf(value) === index && (index !== 1 || last >= 4));
  const summary = `Última cuota en ${month(plan.months)}${extra > 0 ? `, ${sooner} ${sooner === 1 ? "mes" : "meses"} antes${rate > 0 ? `, con ${m(saved)} menos de interés` : ""}` : ""}.`;
  const filled = (extra / scale.maxMinor) * 100;
  return (
    <DomainPanel className="loan-plan" aria-label={`Simulación de pagos de ${name}`}>
      <PanelHeading title="Simulación de pagos" />
      <div className="panel-body">
        <div className="loan-plan-controls">
          <label className="loan-plan-extra" htmlFor={`${uid}-extra`}><span>Pago adicional al mes</span><output htmlFor={`${uid}-extra`}>{m(extra)}</output></label>
          <input id={`${uid}-extra`} className="loan-plan-slider" type="range" min={0} max={scale.maxMinor} step={scale.stepMinor} value={extra}
            aria-valuetext={m(extra)} style={{ "--parte": `${filled}%` } as CSSProperties} onChange={(event) => setExtra(Number(event.target.value))} />
          <dl className="loan-plan-figures" aria-live="polite">
            <div><dt>Última cuota</dt><dd>{month(plan.months)}</dd></div>
            <div><dt>Meses menos</dt><dd>{sooner}</dd></div>
            {rate > 0 && <div><dt>Interés ahorrado</dt><dd>{m(saved)}</dd></div>}
          </dl>
          <p className="detail-note">{rate > 0 ? "Cálculo con la tasa anual registrada, sin seguros ni comisiones." : "Sin tasa anual registrada: el cálculo no incluye intereses."}</p>
        </div>
        <div className="loan-plan-chart">
          <div ref={ref} className="summary-chart">
            <p className="chart-readout" aria-hidden="true">
              <span>{active === 0 ? "Saldo de hoy" : `${month(active)}${extra > 0 ? `, saldo con la cuota actual ${m(balanceAt(base.balances))}` : ""}`}</span>
              <b>{m(balanceAt(plan.balances))}</b>
            </p>
            <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} role="img" tabIndex={0} className="is-pickable" {...scrub.props} aria-label={`Saldo de ${name}: ${m(balanceMinor)} hoy. ${summary}`}>
              {ticks.map((tick) => <g key={tick}><line className="summary-grid-line" x1={LEFT} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} /><text x={LEFT - 8} y={y(tick) + 4} textAnchor="end">{tickLabel(tick)}</text></g>)}
              <path d={`${line(plan.balances)}L${x(0).toFixed(1)} ${y(0).toFixed(1)}Z`} className="loan-plan-area" />
              {extra > 0 && <path d={line(base.balances)} fill="none" className="summary-reference" />}
              <path d={line(plan.balances)} className="loan-plan-line" />
              <line x1={x(active)} x2={x(active)} y1={TOP} y2={HEIGHT - BOTTOM} className="personal-chart-picked-line" />
              <circle cx={x(plan.months)} cy={y(0)} r={5} className="loan-plan-end" />
              <circle cx={x(active)} cy={y(balanceAt(plan.balances))} r={6} className="chart-pick" />
              {dates.map((value, index) => <text key={value} x={x(value)} y={HEIGHT - 6} textAnchor={index === 0 ? "start" : index === dates.length - 1 ? "end" : "middle"}>{value === 0 ? "Hoy" : month(value)}</text>)}
            </svg>
          </div>
          <p className="summary-legend">
            <span><i className="is-line" style={{ "--tono": "var(--data-serie)" } as CSSProperties} aria-hidden="true" />{extra > 0 ? "Con el pago adicional" : "Cuota actual"}</span>
            {extra > 0 && <span><i className="is-line" style={{ "--tono": "var(--color-chart-reference)" } as CSSProperties} aria-hidden="true" />Cuota actual</span>}
          </p>
        </div>
      </div>
    </DomainPanel>
  );
}
