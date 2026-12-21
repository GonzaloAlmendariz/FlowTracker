/* Pagar una tarjeta: cuánto, desde qué cuenta y qué hace el banco con lo que
 * pasa de lo que se debe. Vivía dentro de la fila de la tarjeta en Domains.tsx;
 * es el mismo formulario, en su archivo. */
import { useId, useMemo, useState } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { todayISO } from "../data/dates";
import { withDate } from "../data/format";
import { bankMinimumLeft, cardLastClose, creditCostReading, paymentCost, previewPrepaidPlans, suggestedPaymentAccount } from "../data/selectors";
import { dateLabel } from "../state/display";
import { store } from "../state/useStore";
import { accountViews, type CardView } from "../state/views";
import { DateField } from "./DateField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Select } from "./Select";
import { categoryOptions, feesCategoryId } from "./CardStatementForm";

const accountOptions = (accounts: { id: string; name: string; currency: string }[]) => accounts.map((a) => ({ value: a.id, label: `${a.name} · ${a.currency}` }));

export function CardPayForm({ doc, card, initialCurrency, onCurrency, onPaid }: {
  doc: ProfileDocument;
  card: CardView;
  initialCurrency: string;
  onCurrency: (currency: string) => void;
  onPaid: (message: string) => void;
}) {
  const allAccounts = accountViews(doc);
  const [paymentCurrency, setPaymentCurrency] = useState(initialCurrency);
  const selectedLane = card.currencyLanes.find((lane) => lane.currency === paymentCurrency) ?? card.currencyLanes[0];
  /* Primero las cuentas en la moneda de la deuda; después las demás: el banco
     deja pagar dólares con soles y cobra su tipo de cambio. */
  const accounts = [
    ...allAccounts.filter((account) => account.currency === selectedLane?.currency),
    ...allAccounts.filter((account) => account.currency !== selectedLane?.currency)
  ];
  const firstChoice = (selectedLane?.currentMinor ?? 0) > 0 ? "month" : "all";
  const [payChoice, setPayChoice] = useState<"month" | "all" | "minimum" | "other">(firstChoice);
  const [amount, setAmount] = useState(() => (((firstChoice === "month" ? selectedLane?.currentMinor : selectedLane?.debtMinor) ?? 0) / 100).toFixed(2));
  /* Cuenta y fecha del pago: la cuenta la propone `suggestedPaymentAccount`
     (la del último pago a esta tarjeta), y la fecha se puede mover hacia atrás
     porque el pago se registra a veces días después de hecho (2026-10-03). */
  const proposedFrom = (currency: string) => {
    const usable = allAccounts.filter((account) => account.currency === currency);
    const suggested = suggestedPaymentAccount(doc, card.id, currency);
    return usable.some((account) => account.id === suggested) ? suggested! : usable[0]?.id ?? allAccounts[0]?.id ?? "";
  };
  const [fromId, setFromId] = useState(() => proposedFrom(selectedLane?.currency ?? card.currency));
  const [payDate, setPayDate] = useState(todayISO());
  /* Con otra moneda no se supone un tipo de cambio: se escribe cuánto salió. */
  const [leftAccount, setLeftAccount] = useState("");
  /* Pagar más de lo que se debe: saldo a favor, o intereses que faltaba anotar. */
  const [overAs, setOverAs] = useState("");
  const [excessTo, setExcessTo] = useState<"quotas" | "next">("quotas");
  const paymentFormId = useId();
  const [paymentErrors, setPaymentErrors] = useState<{ from?: string; amount?: string; left?: string }>({});
  const payLane = selectedLane?.currency ?? card.currency;
  const costReading = creditCostReading(doc, card.id, payLane);
  /* El mínimo que dice el banco, si se anotó, menos lo ya pagado desde el
     cierre. Si no, el que se estima con el porcentaje de la tarjeta. */
  const bankMinimum = (selectedLane?.currentMinor ?? 0) > 0 ? bankMinimumLeft(doc, card.id, cardLastClose(card, todayISO()), todayISO(), payLane) : undefined;
  const minimumMinor = bankMinimum ?? costReading?.minimumPaymentMinor;
  /* Fase 6: lo que cuesta pagar menos que el estado, a la vista antes de pagar. */
  const statementMinor = selectedLane?.currentMinor ?? 0;
  const typedMinor = parseMoneyToMinor(amount, payLane) ?? 0;
  const cost = statementMinor > 0 && typedMinor > 0 ? paymentCost(statementMinor, typedMinor, costReading?.annualRatePercent) : undefined;
  const costLine = !cost ? undefined
    : cost.unpaidMinor === 0 ? "Cubre el estado del mes: no genera intereses."
    : cost.interestMinor != null
      ? `Quedan ${formatMoney(cost.unpaidMinor, payLane)} del estado; a la TEA de ${costReading?.annualRatePercent} % generarían unos ${formatMoney(cost.interestMinor, payLane)} de intereses el próximo mes (aproximado).`
      : `Quedan ${formatMoney(cost.unpaidMinor, payLane)} del estado, que generan intereses. Declara la TEA en Configurar línea para ver cuánto.`;
  /* Lo que pasa de lo que se debe hoy: con más de dos cuotas de exceso el banco
     quita cuotas del final, salvo que se le pida otra cosa. Se dice antes de
     registrar, porque cambia cuánto se paga el próximo mes. */
  const prepaidPlans = useMemo(
    () => typedMinor > 0 && typedMinor < (selectedLane?.debtMinor ?? 0) ? previewPrepaidPlans(doc, card.id, payLane, typedMinor, payDate || todayISO()) : [],
    [doc, card.id, payLane, typedMinor, payDate, selectedLane?.debtMinor]
  );
  const prepaidLine = prepaidPlans.map((plan) => plan.removedCount > 0
    ? `quita ${plan.removedCount} ${plan.removedCount === 1 ? "cuota" : "cuotas"} del final de ${plan.label}`
    : `baja ${formatMoney(plan.cutMinor, payLane)} de la última cuota de ${plan.label}`).join(" y ");
  const overMinor = Math.max(0, typedMinor - Math.max(0, selectedLane?.debtMinor ?? 0));
  const fromCurrency = allAccounts.find((account) => account.id === fromId)?.currency ?? payLane;
  const crossCurrency = fromCurrency !== payLane;
  const leftMinor = crossCurrency ? parseMoneyToMinor(leftAccount, fromCurrency) : undefined;
  const payOptions: Array<{ key: "month" | "all" | "minimum" | "other"; label: string; minor?: number; hint: string; disabled?: boolean }> = [
    { key: "month", label: "Pagar el mes", minor: selectedLane?.currentMinor ?? 0, hint: (selectedLane?.currentMinor ?? 0) > 0 ? `Estado cerrado · ${card.overdue ? "venció" : "vence"} el ${withDate(dateLabel, card.overdueOn ?? card.dueOfCurrent)}` : "Nada por pagar este mes", disabled: (selectedLane?.currentMinor ?? 0) <= 0 },
    { key: "all", label: "Pagar todo", minor: selectedLane?.debtMinor ?? 0, hint: "Deja la tarjeta en cero, cuotas incluidas", disabled: (selectedLane?.debtMinor ?? 0) <= 0 },
    ...(minimumMinor != null && minimumMinor > 0 ? [{ key: "minimum" as const, label: "Pago mínimo", minor: Math.min(minimumMinor, selectedLane?.debtMinor ?? minimumMinor), hint: bankMinimum != null ? "El que dice tu estado del banco" : "Estimado. Lo que queda genera intereses" }] : []),
    { key: "other", label: "Otra cantidad", hint: "Una parte de la deuda, el monto que tú decidas" }
  ];
  const pay = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, selectedLane?.currency ?? card.currency);
    const nextErrors = {
      from: fromId ? undefined : "Elige la cuenta desde la que pagarás.",
      amount: !minor || minor <= 0 ? "Ingresa un monto mayor que cero." : undefined,
      left: crossCurrency && !(leftMinor != null && leftMinor > 0) ? `Escribe cuánto salió de tu cuenta en ${fromCurrency === "USD" ? "dólares" : "soles"}.` : undefined
    };
    if (nextErrors.from || nextErrors.amount || nextErrors.left) {
      setPaymentErrors(nextErrors);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const validMinor = minor ?? 0;
    const saved = store.payCard({ kind: "transfer", amountMinor: crossCurrency ? leftMinor! : validMinor, ...(crossCurrency ? { amountToMinor: validMinor } : {}), date: payDate || todayISO(), from: { kind: "account", id: fromId }, to: { kind: "card", id: card.id, currency: selectedLane?.currency ?? card.currency }, ...(prepaidPlans.length > 0 && excessTo === "next" ? { excessTo } : {}) }, overMinor > 0 && overAs ? { amountMinor: overMinor, categoryId: overAs } : undefined);
    if (!saved) {
      setPaymentErrors({ amount: store.getSnapshot().notice?.message ?? "No se pudo registrar el pago." });
      return;
    }
    /* P2 de microinteracciones: el pago se VE. La hoja se cierra, la deuda
       rueda hacia abajo y la barra de la línea se encoge en su sitio; el aviso
       dice qué pasó y deja deshacerlo. */
    onPaid(`Pagaste ${formatMoney(validMinor, payLane)} de ${card.name}.`);
  };
  return (
    <form className="inline-category-form card-payment-form" onSubmit={pay}>
      {card.currencyLanes.length > 1 && <label className="field"><span>Deuda a pagar</span><Select value={selectedLane?.currency ?? card.currency} onChange={(value) => { setPaymentCurrency(value); onCurrency(value); setFromId(proposedFrom(value)); setAmount(""); setPayChoice("other"); setPaymentErrors({}); }} ariaLabel="Moneda de la deuda a pagar" options={card.currencyLanes.map((lane) => ({ value: lane.currency, label: `${lane.currency === "PEN" ? "Soles" : "Dólares"} · ${lane.debtLabel}` }))} /></label>}
      <div className="pay-options field-wide" role="radiogroup" aria-label="Qué quieres pagar">
        {payOptions.map((option) => (
          <button key={option.key} type="button" role="radio" aria-checked={payChoice === option.key} disabled={option.disabled}
            className={`pay-option${payChoice === option.key ? " is-on" : ""}`}
            onClick={() => {
              setPayChoice(option.key);
              if (option.minor != null) setAmount((option.minor / 100).toFixed(2));
              else { setAmount(""); window.requestAnimationFrame(() => document.getElementById(`${paymentFormId}-amount`)?.focus()); }
              setPaymentErrors((current) => ({ ...current, amount: undefined }));
            }}>
            <strong>{option.label}</strong>
            <span>{option.minor != null ? formatMoney(option.minor, selectedLane?.currency ?? card.currency) : "Tú eliges el monto"}</span>
            <small>{option.hint}</small>
          </button>
        ))}
      </div>
      <label className={`field ${paymentErrors.from ? "is-error" : ""}`}><span>Desde</span><Select value={fromId} onChange={(value) => { setFromId(value); setPaymentErrors((current) => ({ ...current, from: undefined })); }} ariaLabel="Desde" options={accountOptions(accounts)} invalid={Boolean(paymentErrors.from)} describedBy={paymentErrors.from ? `${paymentFormId}-from-error` : undefined} /><FieldError id={`${paymentFormId}-from-error`}>{paymentErrors.from}</FieldError></label>
      <div className="field"><span>Fecha del pago</span><DateField value={payDate} onChange={setPayDate} ariaLabel="Fecha del pago" /></div>
      <label className={`field ${paymentErrors.amount ? "is-error" : ""}`}><span>Monto · {selectedLane?.currency}</span><span className="input-affix"><b>{simboloDeMoneda(selectedLane?.currency ?? "PEN")}</b><input id={`${paymentFormId}-amount`} inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setPayChoice("other"); setPaymentErrors((current) => ({ ...current, amount: undefined })); }} placeholder="0.00" aria-invalid={Boolean(paymentErrors.amount)} aria-describedby={paymentErrors.amount ? `${paymentFormId}-amount-error` : undefined} /></span><FieldError id={`${paymentFormId}-amount-error`}>{paymentErrors.amount}</FieldError></label>
      {crossCurrency && (
        <label className={`field ${paymentErrors.left ? "is-error" : ""}`}><span>Salió de tu cuenta · {fromCurrency}</span><span className="input-affix"><b>{simboloDeMoneda(fromCurrency)}</b><input inputMode="decimal" value={leftAccount} onChange={(e) => { setLeftAccount(e.target.value); setPaymentErrors((current) => ({ ...current, left: undefined })); }} placeholder="0.00" aria-invalid={Boolean(paymentErrors.left)} aria-describedby={paymentErrors.left ? `${paymentFormId}-left-error` : undefined} /></span>
          {leftMinor != null && leftMinor > 0 && typedMinor > 0 && <small className="field-hint">Tipo de cambio que te cobró el banco: {(fromCurrency === "PEN" ? leftMinor / typedMinor : typedMinor / leftMinor).toFixed(3)}</small>}
          <FieldError id={`${paymentFormId}-left-error`}>{paymentErrors.left}</FieldError></label>
      )}
      {costLine && <p className="pay-cost field-wide" role="status">{costLine}</p>}
      {overMinor > 0 && (
        <div className="field field-wide">
          <span>Pagas {formatMoney(overMinor, payLane)} más de lo que debes en la app</span>
          <Select value={overAs} onChange={setOverAs} ariaLabel="Qué es lo que pagas de más" options={[
            { value: "", label: "Queda a mi favor en la tarjeta" },
            { value: feesCategoryId(doc), label: `Son intereses o comisiones, registrar en ${categoryOptions(doc).find((option) => option.value === feesCategoryId(doc))?.label ?? "gastos"}` }
          ]} />
        </div>
      )}
      {prepaidPlans.length > 0 && (
        <div className="field field-wide">
          <span>Lo que pagas de más</span>
          <Select value={excessTo} onChange={(value) => setExcessTo(value as "quotas" | "next")} ariaLabel="Qué hace el banco con lo que pagas de más" options={[
            { value: "quotas", label: "Quita cuotas del final" },
            { value: "next", label: "Queda a favor de los próximos meses" }
          ]} />
          <p className="card-ledger-hint" role="status">{excessTo === "quotas"
            ? `Este pago ${prepaidLine}. El próximo mes la cuota sigue igual. Es lo que hacen los bancos si no les pides otra cosa.`
            : "Elígelo solo si se lo pediste al banco. Los próximos meses pagarás menos y las cuotas terminan cuando iban a terminar."}</p>
        </div>
      )}
      <button className="button-primary" type="submit">Registrar pago</button>
    </form>
  );
}
