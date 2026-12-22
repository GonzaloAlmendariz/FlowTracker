/* Qué pasa con lo que no pagas del estado, a la vista antes de registrar. Va
 * dentro de `.hoja-efecto`, debajo de su barra, y por eso no lleva caja. */
import { formatMoney } from "../data/money";
import { paymentCost, type CreditCostReading, type MinimumSource } from "../data/selectors";
import { payoffDurationLabel } from "../state/views";
import { IconConfirmed, IconWarning } from "../visual-kit/icons";

export function CardPayCost({ lane, statementMinor, payMinor, reading, minimum }: {
  lane: string;
  statementMinor: number;
  payMinor: number;
  reading: CreditCostReading | null;
  minimum: { leftMinor: number; source: MinimumSource } | null;
}) {
  if (statementMinor <= 0 || payMinor <= 0) return null;
  const cost = paymentCost(statementMinor, payMinor, reading?.annualRatePercent);
  if (cost.unpaidMinor === 0) {
    return <p className="pay-outcome is-clear" role="status"><IconConfirmed size={16} aria-hidden="true" /><span>Cubre el estado del mes: no genera intereses.</span></p>;
  }
  const short = minimum != null && payMinor < minimum.leftMinor;
  const onlyMinimum = minimum != null && payMinor === minimum.leftMinor;
  return (
    <div className="pay-outcome" role="status">
      <p className="hoja-efecto-fila"><span>Queda del estado del mes</span><strong>{formatMoney(cost.unpaidMinor, lane)}</strong></p>
      {cost.interestMinor != null
        ? <p className="hoja-efecto-fila is-cost"><span>Interés aproximado del próximo mes</span><strong>{formatMoney(cost.interestMinor, lane)}</strong></p>
        : <p className="pay-outcome-note">Lo que queda genera intereses. Anota la tasa anual en Configurar línea para ver cuánto.</p>}
      {onlyMinimum && reading?.payoff?.amortizes && reading.payoff.months > 1 &&
        <p className="pay-outcome-note">Si cada mes pagas solo el mínimo, terminas en {payoffDurationLabel(reading.payoff.months)}.</p>}
      {short && <p className="pay-outcome-alert"><IconWarning size={16} aria-hidden="true" /><span>No llega al pago mínimo{minimum.source === "banco" ? "" : " estimado"} de {formatMoney(minimum.leftMinor, lane)}.</span></p>}
    </div>
  );
}
