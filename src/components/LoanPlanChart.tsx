/* Pago del préstamo (Gonzalo, 2026-12-23): cómo baja el saldo hasta la última cuota
   y qué cambia con un pago adicional al mes. Es un cálculo, no una recomendación. */
import { useId, useState, type CSSProperties } from "react";
import { addMonths } from "../data/dates";
import { monthLabelShort } from "../data/format";
import { extraScale, loanPlan } from "../data/loanPlan";
import { formatMoney } from "../data/money";
import { monthlyRateFromAnnual } from "../data/selectors";
import { LoanRoute } from "./LoanRoute";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";

export function LoanPlanChart({ name, currency, balanceMinor, installmentMinor, annualRatePercent, nextDueDate }: {
  name: string; currency: string; balanceMinor: number; installmentMinor: number; annualRatePercent?: number; nextDueDate: string;
}) {
  const uid = useId();
  const scale = extraScale(installmentMinor);
  const [extra, setExtra] = useState(scale.startMinor);
  const rate = annualRatePercent != null && annualRatePercent > 0 ? monthlyRateFromAnnual(annualRatePercent) : 0;
  const base = loanPlan(balanceMinor, rate, installmentMinor);
  const plan = loanPlan(balanceMinor, rate, installmentMinor, extra);
  // Con una sola cuota por pagar no hay camino que dibujar.
  if (!base || !plan || base.months < 2) return null;

  const m = (minor: number) => formatMoney(minor, currency);
  const month = (payments: number) => {
    const key = addMonths(nextDueDate, payments - 1).slice(0, 7);
    return `${monthLabelShort(key)} ${key.slice(0, 4)}`;
  };
  const sooner = base.months - plan.months;
  const saved = base.interestMinor - plan.interestMinor;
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
          <LoanRoute base={base} plan={plan} extra={extra > 0} name={name} m={m} monthOf={(payment) => addMonths(nextDueDate, payment - 1).slice(0, 7)} />
        </div>
      </div>
    </DomainPanel>
  );
}
