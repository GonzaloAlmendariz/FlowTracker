/* La línea de una tarjeta: monto, tasa, cómo se calcula el mínimo y su sello.
 * Vivía dentro de la fila de la tarjeta en Domains.tsx; en su archivo la abre
 * también el costo del crédito, que es donde se echa en falta la tasa. */
import { useId, useMemo, useState } from "react";
import type { ProfileDocument } from "../data/model";
import { parseMoneyToMinor, simboloDeMoneda, formatMoney } from "../data/money";
import { creditCostReading } from "../data/selectors";
import { cardTone } from "./CardCarousel";
import { store } from "../state/useStore";
import { payoffDurationLabel, type CardView } from "../state/views";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Opcion } from "./HojaTarjeta";
import { Select } from "./Select";
import { IssuerBadge, issuerMonogram } from "./TaskPrimitives";
import { HojaPie } from "./HojaPie";

type Rule = "36" | "24" | "percent";
const RULES: Array<{ key: Rule; label: string; hint: string }> = [
  { key: "36", label: "Deuda dividida entre 36", hint: "Más las cuotas del mes. Es la más común" },
  { key: "24", label: "Deuda dividida entre 24", hint: "Más las cuotas del mes. Se usa en algunas tarjetas de tienda" },
  { key: "percent", label: "Porcentaje de la deuda", hint: "Sobre la deuda total" }
];
const toNumber = (text: string) => text.trim() === "" ? undefined : Number(text.replace(",", "."));

export function CardLineForm({ doc, card, onSaved }: { doc: ProfileDocument; card: CardView; onSaved: () => void }) {
  const source = doc.creditCards.find((candidate) => candidate.id === card.id);
  const id = useId();
  const [currency, setCurrency] = useState(card.lineCurrency);
  const [amount, setAmount] = useState((card.limitMinor / 100).toFixed(2));
  const [rate, setRate] = useState(source?.annualRatePercent != null ? String(source.annualRatePercent) : "");
  const [rule, setRule] = useState<Rule>(source?.minimumPaymentPercent != null ? "percent" : source?.minimumPaymentDivisor === 24 ? "24" : "36");
  const [percent, setPercent] = useState(source?.minimumPaymentPercent != null ? String(source.minimumPaymentPercent) : "");
  const [shortLabel, setShortLabel] = useState(source?.shortLabel ?? "");
  const [errors, setErrors] = useState<{ amount?: string; rate?: string; percent?: string }>({});
  const clear = (key: keyof typeof errors) => setErrors((current) => ({ ...current, [key]: undefined }));

  const rateValue = toNumber(rate);
  const percentValue = rule === "percent" ? toNumber(percent) : undefined;
  const rateOk = rateValue == null || (Number.isFinite(rateValue) && rateValue >= 0);
  const percentOk = rule !== "percent" || (percentValue != null && Number.isFinite(percentValue) && percentValue > 0 && percentValue <= 100);

  /* La regla se elige viendo lo que da: el mismo cálculo de siempre sobre la
     tarjeta como quedaría, sin guardar nada. */
  const readings = useMemo(() => {
    const read = (option: Rule) => {
      if (!source || !rateOk || (option === "percent" && !percentOk)) return [];
      const draft: ProfileDocument = { ...doc, creditCards: doc.creditCards.map((candidate) => candidate.id === card.id
        ? { ...candidate, annualRatePercent: rateValue, minimumPaymentPercent: option === "percent" ? percentValue : undefined, minimumPaymentDivisor: option === "24" ? 24 : undefined }
        : candidate) };
      return card.currencyLanes.flatMap((lane) => {
        const reading = creditCostReading(draft, card.id, lane.currency);
        return reading?.minimumPaymentMinor ? [{ currency: lane.currency, minimum: formatMoney(reading.minimumPaymentMinor, lane.currency), fromBank: reading.minimumSource === "banco", payoff: reading.payoff }] : [];
      });
    };
    return { "36": read("36"), "24": read("24"), percent: rule === "percent" ? read("percent") : [] };
  }, [doc, source, card.id, card.currencyLanes, rateOk, percentOk, rateValue, percentValue, rule]);
  const chosen = readings[rule];
  /* Con el mínimo del banco anotado las tres reglas darían la misma cifra, y
     con dos monedas no cabe una sola: ahí la cifra va debajo, no en la fila. */
  const figureOf = (option: Rule) => readings[option].length === 1 && !readings[option][0]!.fromBank ? readings[option][0]!.minimum : undefined;
  const inRow = figureOf(rule) != null;

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!source) return;
    const limitMinor = parseMoneyToMinor(amount, currency);
    const next = {
      amount: !limitMinor || limitMinor <= 0 ? "Ingresa un monto mayor que cero." : undefined,
      rate: rateOk ? undefined : "Ingresa una tasa anual válida, por ejemplo 89.9.",
      percent: percentOk ? undefined : "Ingresa un porcentaje entre 0 y 100."
    };
    if (next.amount || next.rate || next.percent) {
      setErrors(next);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    // Vaciar la tasa la borra: no se conserva una vieja a escondidas.
    const saved = store.upsertCard({
      id: source.id,
      name: source.name,
      currency: source.currency,
      creditLineCurrency: currency,
      creditLimitMinor: limitMinor!,
      creditLimitsMinor: undefined,
      annualRatePercent: rateValue,
      minimumPaymentPercent: percentValue,
      minimumPaymentDivisor: rule === "24" ? 24 : undefined,
      shortLabel
    });
    if (!saved) {
      setErrors({ amount: store.getSnapshot().notice?.message ?? "No se pudo guardar la línea." });
      return;
    }
    onSaved();
  };

  return (
    <form className="hoja-tarjeta credit-form" onSubmit={save}>
      <section className="hoja-bloque">
        <h3>Línea de crédito</h3>
        <div className="hoja-par">
          <label className="field"><span>Moneda</span><Select value={currency} onChange={(value) => { setCurrency(value); clear("amount"); }} ariaLabel={`Moneda de la línea compartida de ${card.name}`} options={[{ value: "PEN", label: "Soles" }, { value: "USD", label: "Dólares" }]} /></label>
          <label className={`field ${errors.amount ? "is-error" : ""}`}><span>Monto</span><span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); clear("amount"); }} placeholder="0.00" aria-label={`Monto de la línea en ${currency}`} aria-invalid={Boolean(errors.amount)} aria-describedby={errors.amount ? `${id}-amount` : undefined} /></span></label>
        </div>
        <FieldError id={`${id}-amount`}>{errors.amount}</FieldError>
        {currency !== card.lineCurrency && <p className="credit-form-hint">No cambia la moneda de tus consumos y pagos.</p>}
      </section>

      <section className="hoja-bloque">
        <h3>Intereses</h3>
        <label className={`field ${errors.rate ? "is-error" : ""}`}><span>Tasa anual (TEA) <small>opcional</small></span><span className="input-affix is-suffix"><input inputMode="decimal" value={rate} onChange={(event) => { setRate(event.target.value); clear("rate"); }} placeholder="89.9" aria-label={`Tasa efectiva anual de ${card.name}`} aria-invalid={Boolean(errors.rate)} aria-describedby={errors.rate ? `${id}-rate` : undefined} /><b>%</b></span><FieldError id={`${id}-rate`}>{errors.rate}</FieldError></label>
      </section>

      <section className="hoja-bloque">
        <h3 id={`${id}-rule`}>Cálculo del pago mínimo</h3>
        <div className="hoja-opciones" role="radiogroup" aria-labelledby={`${id}-rule`}>
          {RULES.map((option) => <Opcion key={option.key} on={rule === option.key} onPick={() => { setRule(option.key); clear("percent"); }} title={option.label} hint={option.hint} figure={figureOf(option.key)} />)}
        </div>
        {rule === "percent" && <label className={`field ${errors.percent ? "is-error" : ""}`}><span>Porcentaje</span><span className="input-affix is-suffix"><input inputMode="decimal" value={percent} onChange={(event) => { setPercent(event.target.value); clear("percent"); }} placeholder="5" aria-label={`Pago mínimo de ${card.name} como porcentaje`} aria-invalid={Boolean(errors.percent)} aria-describedby={errors.percent ? `${id}-percent` : undefined} /><b>%</b></span><FieldError id={`${id}-percent`}>{errors.percent}</FieldError></label>}
        <div className="credit-form-preview" aria-live="polite">
          {chosen.filter((lane) => !inRow || lane.payoff).map((lane) => (
            <div key={lane.currency}>
              {!inRow && <p className="hoja-efecto-fila"><span>{lane.fromBank ? "Según tu estado de cuenta de este mes" : `Mínimo en ${lane.currency === "USD" ? "dólares" : "soles"}`}</span><strong>{lane.minimum}</strong></p>}
              {lane.payoff && <p className="hoja-efecto-fila"><span>Pagando solo el mínimo{chosen.length > 1 ? ` en ${lane.currency === "USD" ? "dólares" : "soles"}` : ""}</span><strong>{lane.payoff.amortizes ? payoffDurationLabel(lane.payoff.months) : "La deuda no disminuye"}</strong></p>}
            </div>
          ))}
        </div>
      </section>

      <section className="hoja-bloque">
        <h3>Sello</h3>
        <div className="credit-form-badge">
          <IssuerBadge text={shortLabel.trim() || issuerMonogram(card.issuerName, card.name)} color={card.color} on={cardTone(card.colorRole).on} />
          <label className="field"><span>Abreviatura <small>hasta 3 letras</small></span><input value={shortLabel} maxLength={3} autoCapitalize="characters" onChange={(event) => setShortLabel(event.target.value.toLocaleUpperCase("es-PE"))} placeholder={issuerMonogram(card.issuerName, card.name)} aria-label={`Abreviatura de ${card.name}, hasta tres letras`} /></label>
        </div>
      </section>
      <HojaPie><button className="button-primary" type="submit">Guardar línea</button></HojaPie>
    </form>
  );
}
