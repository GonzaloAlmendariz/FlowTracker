/* Análisis › Deudas: ¿en qué orden pago? (plan 2027, fase 6).
 * Avalancha frente a bola de nieve con lo que puedes destinar al mes, y el
 * simulador de prepago de un préstamo. Todo se calcula en el dispositivo con
 * las tasas que declaraste; una deuda sin TEA no genera intereses aquí. */
import { useId, useMemo, useState } from "react";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { agreementReading, creditCostReading, loanReading } from "../data/selectors";
import { planDebts, prepayment, type DebtInput, type DebtPlanResult, type PrepaymentResult } from "../data/debtStrategy";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { Select } from "./Select";
import type { ReadingContext } from "./Readings";

const monthsLabel = (months: number | null) => months == null ? "el monto no cubre la deuda" : months === 0 ? "sin deuda" : months < 12 ? `${months} ${months === 1 ? "mes" : "meses"}` : `${Math.floor(months / 12)} ${Math.floor(months / 12) === 1 ? "año" : "años"}${months % 12 ? ` y ${months % 12} ${months % 12 === 1 ? "mes" : "meses"}` : ""}`;

/** Lo que cambia con el prepago. Un plazo que no existe no se compara. */
export const prepayText = (name: string, installment: string, pre: PrepaymentResult, m: (minor: number) => string): string => {
  const { withMonths, withoutMonths } = pre;
  if (withMonths == null) return `La cuota de ${installment} no cubre los intereses de ${name}, tampoco con el prepago.`;
  if (withMonths === 0) return `El prepago cancela ${name}${withoutMonths == null || pre.withoutInterestMinor === 0 ? "" : `, con ${m(pre.withoutInterestMinor)} menos de intereses`}.`;
  if (withoutMonths == null) return `Con la misma cuota de ${installment}, ${name} termina en ${monthsLabel(withMonths)}. Sin el prepago, la cuota no cubre los intereses.`;
  const saved = pre.withoutInterestMinor - pre.withInterestMinor;
  return `Con la misma cuota de ${installment}, ${name} termina en ${monthsLabel(withMonths)} en lugar de ${monthsLabel(withoutMonths)}${saved > 0 ? `, con ${m(saved)} menos de intereses` : ""}.`;
};

/** Qué cambia entre los dos órdenes. Un orden que no termina no tiene intereses que restar. */
export const orderText = (avalancha: DebtPlanResult, bola: DebtPlanResult, m: (minor: number) => string): string => {
  if (avalancha.months == null) return "El monto no cubre las cuotas y los intereses de todas las deudas.";
  if (bola.months == null) return "Con ese monto, solo pagar primero la mayor tasa termina con todas las deudas.";
  const saved = bola.totalInterestMinor - avalancha.totalInterestMinor;
  return saved > 0 ? `Pagar primero la mayor tasa cuesta ${m(saved)} menos en intereses. Pagar primero el menor saldo termina antes "${bola.payoffs[0]?.name}".`
    : "Los dos órdenes cuestan lo mismo.";
};

export function DebtPlanner({ ctx }: { ctx: ReadingContext }) {
  const id = useId();
  const m = (minor: number) => formatMoney(minor, ctx.cur);
  const debts = useMemo<(DebtInput & { kind: "card" | "loan"; installmentMinor?: number })[]>(() => {
    const cards = ctx.doc.creditCards.filter((c) => c.deletedAt == null).flatMap((card) => {
      const r = creditCostReading(ctx.doc, card.id, ctx.cur, ctx.today);
      if (!r || r.revolvingMinor <= 0) return [];
      return [{ id: card.id, name: card.name, kind: "card" as const, balanceMinor: r.revolvingMinor, annualRatePercent: r.annualRatePercent, minimumMinor: r.minimumPaymentMinor ?? 0 }];
    });
    const loans = (ctx.doc.loans ?? []).filter((l) => l.deletedAt == null && !l.archived && l.currency === ctx.cur).flatMap((loan) => {
      // Un pago único, los días de pago elegidos o un acuerdo incumplido no se acelera con abonos: se paga entero.
      if (loan.agreement && agreementReading(ctx.doc, loan.id, ctx.today)?.stage.form !== "cuotas") return [];
      if (loan.schedule) return [];
      const r = loanReading(ctx.doc, loan.id, ctx.today);
      if (!r || r.balanceMinor <= 0) return [];
      return [{ id: loan.id, name: loan.name, kind: "loan" as const, balanceMinor: r.balanceMinor, annualRatePercent: loan.annualRatePercent, minimumMinor: loan.installmentMinor, installmentMinor: loan.installmentMinor }];
    });
    return [...cards, ...loans];
  }, [ctx]);

  const minimums = debts.reduce((sum, d) => sum + d.minimumMinor, 0);
  const suggested = Math.max(minimums, Math.ceil((minimums || debts.reduce((s, d) => s + d.balanceMinor, 0) / 12) / 10000) * 10000);
  const [budget, setBudget] = useState("");
  const budgetMinor = parseMoneyToMinor(budget, ctx.cur) ?? suggested;
  const avalancha = useMemo(() => planDebts(debts, budgetMinor, "avalancha"), [debts, budgetMinor]);
  const bola = useMemo(() => planDebts(debts, budgetMinor, "bola-de-nieve"), [debts, budgetMinor]);

  const loans = debts.filter((d) => d.kind === "loan");
  const [loanId, setLoanId] = useState("");
  const [prepay, setPrepay] = useState("");
  const loan = loans.find((l) => l.id === loanId) ?? loans[0];
  const prepayMinor = parseMoneyToMinor(prepay, ctx.cur) ?? 0;
  const pre = loan && prepayMinor > 0 ? prepayment(loan.balanceMinor, loan.annualRatePercent, loan.installmentMinor ?? loan.minimumMinor, prepayMinor) : undefined;

  if (debts.length === 0) return null;
  const unaSola = debts.length === 1;
  const sinTasa = debts.filter((d) => !d.annualRatePercent);

  return (
    <DomainPanel className="debt-planner">
      {/* Con una sola deuda no hay orden que comparar. */}
      <PanelHeading title={unaSola ? "Simulación de pago" : "Orden de pago"} />
      <div className="panel-body debt-planner-body">
        <label className="field debt-planner-budget" htmlFor={`${id}-budget`}>
          <span>Monto mensual para deudas</span>
          <span className="input-affix"><b>{simboloDeMoneda(ctx.cur)}</b><input id={`${id}-budget`} inputMode="decimal" value={budget} placeholder={(suggested / 100).toFixed(2)} onChange={(e) => setBudget(e.target.value)} /></span>
          <small>{minimums > 0 ? `Las cuotas y mínimos suman ${m(minimums)} al mes.` : "Sin mínimos registrados. El monto va a la primera deuda."}</small>
        </label>
        <div className="debt-planner-compare">
          {(unaSola ? [avalancha] : [avalancha, bola]).map((plan) => (
            <section key={plan.order} aria-label={unaSola ? debts[0]!.name : plan.order === "avalancha" ? "Mayor tasa primero" : "Menor saldo primero"}>
              <h3>{unaSola ? debts[0]!.name : plan.order === "avalancha" ? "Mayor tasa primero" : "Menor saldo primero"}</h3>
              {!unaSola && <p className="debt-planner-why">{plan.order === "avalancha" ? "Paga menos intereses en total." : "Reduce antes el número de deudas."}</p>}
              <dl>
                <div><dt>Plazo</dt><dd>{monthsLabel(plan.months)}</dd></div>
                {/* Sin final no hay un total: sumaba los intereses de cincuenta años. */}
                {plan.months != null && <div><dt>Intereses</dt><dd>{m(plan.totalInterestMinor)}</dd></div>}
              </dl>
              {!unaSola && <ol>{plan.payoffs.map((p) => <li key={p.id}><span>{p.name}</span><small>mes {p.month}</small></li>)}</ol>}
            </section>
          ))}
        </div>
        {(!unaSola || avalancha.months == null) && <p className="chart-conclusion">
          {unaSola ? "El monto no cubre la cuota y los intereses." : orderText(avalancha, bola, m)}
        </p>}
        {sinTasa.length > 0 && <p className="chart-note">El cálculo no incluye compras nuevas, comisiones ni seguros. Tampoco intereses de {sinTasa.map((d) => d.name).join(", ")}, sin TEA registrada.</p>}

        {loans.length > 0 && (
          <section className="debt-planner-prepay" aria-label="Simular un prepago">
            <h3>Simular un prepago</h3>
            <div className="debt-planner-prepay-fields">
              {loans.length > 1 && <label className="field"><span>Préstamo</span><Select value={loan?.id ?? ""} onChange={setLoanId} ariaLabel="Préstamo" options={loans.map((l) => ({ value: l.id, label: l.name }))} /></label>}
              <label className="field" htmlFor={`${id}-prepay`}><span>Monto del prepago</span><span className="input-affix"><b>{simboloDeMoneda(ctx.cur)}</b><input id={`${id}-prepay`} inputMode="decimal" value={prepay} placeholder="0.00" onChange={(e) => setPrepay(e.target.value)} /></span></label>
            </div>
            {pre
              ? <p className="pay-cost" role="status">{prepayText(loan.name, m(loan.installmentMinor ?? loan.minimumMinor), pre, m)}</p>
              : <p className="chart-note">Escribe un monto para calcular el plazo y los intereses de {loan?.name ?? "el préstamo"}.</p>}
          </section>
        )}
      </div>
    </DomainPanel>
  );
}
