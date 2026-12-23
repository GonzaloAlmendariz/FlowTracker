/* Qué pasa con lo que no pagas del estado, a la vista antes de registrar. Va
 * dentro de `.hoja-efecto`, debajo de su barra, y por eso no lleva caja. */
import { formatMoney } from "../data/money";
import { paymentCost, type CreditCostReading, type MinimumSource } from "../data/selectors";
import { payoffDurationLabel } from "../state/views";
import { IconConfirmed, IconWarning } from "../visual-kit/icons";

export function CardPayCost({ lane, statementMinor, payMinor, reading, minimum, overdueMinor = 0, notYetDueMinor = 0, dueLabel }: {
  lane: string;
  statementMinor: number;
  payMinor: number;
  reading: CreditCostReading | null;
  /** Con un estado ya vencido los intereses corren: pagarlo no los evita. */
  overdueMinor?: number;
  /** Del mismo saldo, lo que todavía no vence, y cuándo. */
  notYetDueMinor?: number;
  dueLabel?: string;
  minimum: { leftMinor: number; source: MinimumSource } | null;
}) {
  if (statementMinor <= 0 || payMinor <= 0) return null;
  const cost = paymentCost(statementMinor, payMinor, reading?.annualRatePercent);
  if (cost.unpaidMinor === 0) {
    return <p className="pay-outcome is-clear" role="status"><IconConfirmed size={16} aria-hidden="true" /><span>{overdueMinor > 0 ? "Cubre lo vencido según tus registros. El banco puede cobrar intereses y mora aparte." : "Cubre el estado del mes: no genera intereses."}</span></p>;
  }
  /* Lo que queda aún no vence: no se le cobra interés ni se dice que lo tenga. */
  if (overdueMinor > 0 && notYetDueMinor > 0 && payMinor >= overdueMinor && dueLabel) {
    return (
      <div className="pay-outcome" role="status">
        <p className="hoja-efecto-fila"><span>Por pagar hasta el {dueLabel}</span><strong>{formatMoney(cost.unpaidMinor, lane)}</strong></p>
        <p className="pay-outcome-note">Cubre lo vencido según tus registros. El banco puede cobrar intereses y mora aparte.</p>
      </div>
    );
  }
  const short = minimum != null && payMinor < minimum.leftMinor;
  const onlyMinimum = minimum != null && payMinor === minimum.leftMinor;
  return (
    <div className="pay-outcome" role="status">
      <p className="hoja-efecto-fila"><span>Pendiente del estado</span><strong>{formatMoney(cost.unpaidMinor, lane)}</strong></p>
      {cost.interestMinor != null
        ? <p className="hoja-efecto-fila is-cost"><span>Interés estimado del próximo mes</span><strong>{formatMoney(cost.interestMinor, lane)}</strong></p>
        : <p className="pay-outcome-note">El saldo pendiente genera intereses. Registra la tasa anual en Configurar línea para calcularlos.</p>}
      {onlyMinimum && reading?.payoff?.amortizes && reading.payoff.months > 1 &&
        <p className="pay-outcome-note">Plazo pagando el mínimo: {payoffDurationLabel(reading.payoff.months)}.</p>}
      {short && <p className="pay-outcome-alert"><IconWarning size={16} aria-hidden="true" /><span>Menor que el pago mínimo{minimum.source === "banco" ? "" : " estimado"} de {formatMoney(minimum.leftMinor, lane)}.</span></p>}
    </div>
  );
}
