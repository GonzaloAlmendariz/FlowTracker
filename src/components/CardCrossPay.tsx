/* Pagar una deuda desde una cuenta en otra moneda: el banco cobra su tipo de
 * cambio y la app no lo supone. Se escribe cuánto salió de la cuenta y, en la
 * misma tarjeta, se lee a cuánto salió cada dólar. */
import { useId } from "react";
import type { ManualFxRate } from "../data/model";
import { simboloDeMoneda } from "../data/money";
import { FieldError } from "./FormFeedback";

/** Cuántos soles costó cada unidad de la otra moneda. */
const unitPrice = (leftMinor: number, paidMinor: number, fromCurrency: string) =>
  fromCurrency === "PEN" ? leftMinor / paidMinor : paidMinor / leftMinor;

export function CardCrossPay({ fromCurrency, debtCurrency, paidMinor, leftMinor, value, usualRate, error, onChange }: {
  fromCurrency: string;
  debtCurrency: string;
  /** Lo que baja de la deuda. */
  paidMinor: number;
  /** Lo que salió de la cuenta. */
  leftMinor: number;
  value: string;
  usualRate?: ManualFxRate;
  error?: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const rate = leftMinor > 0 && paidMinor > 0 ? unitPrice(leftMinor, paidMinor, fromCurrency) : undefined;
  const foreign = fromCurrency === "PEN" ? debtCurrency : fromCurrency;
  const usual = usualRate?.base === "PEN" ? usualRate.rates[foreign] : undefined;
  return (
    <div className={`field field-wide card-cross-pay ${error ? "is-error" : ""}`.trim()}>
      <label htmlFor={`${id}-left`}>Salió de tu cuenta · {fromCurrency}</label>
      <div className="card-cross-box">
        <span className="input-affix"><b>{simboloDeMoneda(fromCurrency)}</b><input id={`${id}-left`} inputMode="decimal" value={value} onChange={(event) => onChange(event.target.value)} onFocus={(event) => event.currentTarget.closest(".card-cross-box")?.scrollIntoView({ block: "nearest" })} placeholder="0.00" aria-invalid={Boolean(error)} aria-describedby={`${error ? `${id}-error ` : ""}${id}-rate`} /></span>
        <div className="card-cross-rate" id={`${id}-rate`} role="status">
          <span>Tipo de cambio que te cobró el banco{usual ? <small>El tuyo en Ajustes es {usual.toFixed(3)}</small> : null}</span>
          <strong className={rate ? undefined : "is-empty"}>{rate ? rate.toFixed(3) : "—"}</strong>
        </div>
      </div>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}
