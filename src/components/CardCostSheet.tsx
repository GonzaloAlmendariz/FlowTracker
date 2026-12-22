/* Lo que cuesta no pagar una tarjeta completa (Deudas › Cuotas › Costo de tu
 * crédito). Primero la respuesta —cuánto demora y cuánto interés deja pagar
 * sólo el mínimo—, después de qué se compone ese mínimo y al final los datos
 * de los que sale todo. */
import { formatMoney } from "../data/money";
import { GUIDANCE_DISCLAIMER } from "../lib/guidance";
import type { CreditCostView } from "../state/views";
import { Cifra } from "./Cifra";
import { PartesBar } from "./PartesBar";

export function CardCostSheet({ cost, onAddRate }: { cost: CreditCostView; onAddRate: () => void }) {
  const estimated = cost.minimumSource !== "banco";
  const interestMinor = cost.payoffInterestMinor ?? 0;
  return (
    <section className="cost-detail credit-cost">
      {cost.payoffLabel && (cost.amortizes ? (
        <div className="credit-cost-block">
          <p className="credit-cost-lead">Si pagas solo el mínimo, terminas en</p>
          <p className="credit-cost-hero">{cost.payoffLabel}</p>
          <PartesBar label="Lo que pagarías en total" partes={[
            { key: "capital", label: "Lo que debes", minor: cost.revolvingMinor, amountLabel: cost.revolvingLabel },
            { key: "interes", label: "Intereses", minor: interestMinor, amountLabel: formatMoney(interestMinor, cost.currency) }
          ]} />
          <p className="credit-cost-total"><span>Pagarías en total</span><strong>{formatMoney(cost.revolvingMinor + interestMinor, cost.currency)}</strong></p>
        </div>
      ) : (
        <div className="credit-cost-block">
          <p className="credit-cost-lead">Si pagas solo el mínimo</p>
          <p className="credit-cost-hero is-bad">La deuda no baja</p>
          <p className="credit-cost-note">Ese pago no alcanza a cubrir el interés de cada mes.</p>
        </div>
      ))}

      {!cost.rateStated && (
        <div className="credit-cost-block">
          <p className="credit-cost-ask">Falta la tasa anual</p>
          <p className="credit-cost-note">Con ella verás cuánto interés pagas y cuánto demoras si pagas solo el mínimo. Está en tu estado de cuenta, como TEA.</p>
          <button type="button" className="button-primary" onClick={onAddRate}>Anotar tasa anual</button>
        </div>
      )}

      {cost.minimumLabel && (
        <div className="credit-cost-block">
          <p className="credit-cost-lead">{estimated ? "Pago mínimo estimado" : "Pago mínimo"}</p>
          <p className="credit-cost-figure"><Cifra texto={cost.minimumLabel} /></p>
          {cost.minimumParts.length > 1 && <PartesBar label="De qué se compone el pago mínimo" partes={cost.minimumParts} />}
          <p className="credit-cost-note">{estimated ? "El exacto está en tu estado de cuenta." : "El que anotaste de tu estado de cuenta."}</p>
        </div>
      )}

      <dl className="cost-figures">
        <div><dt>Deuda hasta tu próximo estado de cuenta</dt><dd>{cost.revolvingLabel}</dd></div>
        {cost.rateStated && <div><dt>Tasa</dt><dd>{cost.rateLabel}</dd></div>}
        {cost.rateStated && <div><dt>Interés de un mes si no la pagas</dt><dd>{cost.monthlyInterestLabel}</dd></div>}
      </dl>
      <p className="credit-cost-disclaimer" role="note">{GUIDANCE_DISCLAIMER}</p>
    </section>
  );
}
