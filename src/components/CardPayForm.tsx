/* Pagar una tarjeta: cuánto, desde qué cuenta y qué hace el banco con lo que
 * pasa de lo que se debe. Vivía dentro de la fila de la tarjeta en Domains.tsx;
 * es el mismo formulario, en su archivo. */
import { useId, useMemo, useState, type CSSProperties } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { todayISO } from "../data/dates";
import { withDate } from "../data/format";
import { creditCostReading, installmentOutlook, paymentCost, statementMinimum, previewPrepaidPlans, suggestedPaymentAccount, type PrepaidPlan } from "../data/selectors";
import { dateLabel } from "../state/display";
import { store } from "../state/useStore";
import { accountViews, type CardView } from "../state/views";
import { DateField } from "./DateField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Opcion } from "./HojaTarjeta";
import { Select } from "./Select";
import { categoryOptions, feesCategoryId } from "./CardStatementForm";

/* La moneda se dice sólo cuando no es la de la deuda: ahí cambia lo que sale. */
const accountOptions = (accounts: { id: string; name: string; currency: string }[], lane: string) => accounts.map((a) => ({ value: a.id, label: a.currency === lane ? a.name : `${a.name} · ${a.currency}` }));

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
  /* Lo que falta del mínimo de este estado: el del banco si se anotó; si no,
     estimado, y se dice. Sin un estado por pagar no hay mínimo. */
  const minimum = statementMinimum(doc, card.id, todayISO(), payLane);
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
  const overMinor = Math.max(0, typedMinor - Math.max(0, selectedLane?.debtMinor ?? 0));
  const fromCurrency = allAccounts.find((account) => account.id === fromId)?.currency ?? payLane;
  const crossCurrency = fromCurrency !== payLane;
  const leftMinor = crossCurrency ? parseMoneyToMinor(leftAccount, fromCurrency) : undefined;
  const payOptions: Array<{ key: "month" | "all" | "minimum" | "other"; label: string; minor?: number; hint: string; disabled?: boolean }> = [
    { key: "month", label: "Pagar el mes", minor: selectedLane?.currentMinor ?? 0, hint: (selectedLane?.currentMinor ?? 0) > 0 ? `${card.overdue ? "Venció" : "Vence"} el ${withDate(dateLabel, card.overdueOn ?? card.dueOfCurrent)}` : "Nada por pagar este mes", disabled: (selectedLane?.currentMinor ?? 0) <= 0 },
    { key: "all", label: "Pagar todo", minor: selectedLane?.debtMinor ?? 0, hint: "Deja la tarjeta en cero, cuotas incluidas", disabled: (selectedLane?.debtMinor ?? 0) <= 0 },
    ...(minimum && minimum.leftMinor > 0 && minimum.leftMinor < (selectedLane?.currentMinor ?? 0) ? [{ key: "minimum" as const, label: minimum.source === "banco" ? "Pago mínimo" : "Pago mínimo estimado", minor: minimum.leftMinor, hint: minimum.source === "banco" ? "El que dice tu estado del banco" : "Mira el exacto en tu estado de cuenta" }] : []),
    { key: "other", label: "Otra cantidad", hint: "Una parte de la deuda o más de lo que toca" }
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
  const amountId = `${paymentFormId}-amount`;
  const debtMinor = Math.max(0, selectedLane?.debtMinor ?? 0);
  const setPreset = (option: (typeof payOptions)[number]) => {
    setPayChoice(option.key);
    if (option.minor != null) setAmount((option.minor / 100).toFixed(2));
    else { setAmount(""); window.requestAnimationFrame(() => document.getElementById(amountId)?.focus()); }
    setPaymentErrors((current) => ({ ...current, amount: undefined }));
  };
  return (
    <form className="inline-category-form card-payment-form hoja-tarjeta" onSubmit={pay}>
      {card.currencyLanes.length > 1 && <label className="field"><span>Deuda a pagar</span><Select value={selectedLane?.currency ?? card.currency} onChange={(value) => { setPaymentCurrency(value); onCurrency(value); setFromId(proposedFrom(value)); setAmount(""); setPayChoice("other"); setPaymentErrors({}); }} ariaLabel="Moneda de la deuda a pagar" options={card.currencyLanes.map((lane) => ({ value: lane.currency, label: `${lane.currency === "PEN" ? "Soles" : "Dólares"} · ${lane.debtLabel}` }))} /></label>}

      {/* El monto es lo primero y se escribe ahí mismo; las opciones de abajo
          sólo lo llenan. */}
      <div className={`hoja-monto ${paymentErrors.amount ? "is-error" : ""}`.trim()}>
        <label htmlFor={amountId}>Monto a pagar</label>
        <span className="hoja-monto-cifra">
          <b aria-hidden="true">{simboloDeMoneda(payLane)}</b>
          <input id={amountId} inputMode="decimal" autoComplete="off" value={amount} style={{ "--largo": `${Math.max(4, amount.length)}ch` } as CSSProperties} onChange={(e) => { setAmount(e.target.value); setPayChoice("other"); setPaymentErrors((current) => ({ ...current, amount: undefined })); }} placeholder="0.00" aria-invalid={Boolean(paymentErrors.amount)} aria-describedby={paymentErrors.amount ? `${amountId}-error` : undefined} />
        </span>
        <FieldError id={`${amountId}-error`}>{paymentErrors.amount}</FieldError>
      </div>

      <div className="hoja-opciones" role="radiogroup" aria-label="Qué quieres pagar">
        {payOptions.map((option) => (
          <Opcion key={option.key} className="pay-option" on={payChoice === option.key} disabled={option.disabled} onPick={() => setPreset(option)}
            title={option.label} hint={option.hint} figure={option.minor != null ? formatMoney(option.minor, payLane) : undefined} />
        ))}
      </div>

      {typedMinor > 0 && debtMinor > 0 && (
        <section className="hoja-efecto" aria-label="Qué cambia con este pago" aria-live="polite">
          <div className="hoja-efecto-fila"><span>{overMinor > 0 ? "Pagas de más" : "Después de pagar debes"}</span><strong>{formatMoney(overMinor > 0 ? overMinor : debtMinor - typedMinor, payLane)}</strong></div>
          <div className="hoja-barra" aria-hidden="true"><i style={{ inlineSize: `${Math.min(100, (typedMinor / debtMinor) * 100)}%` }} /></div>
      {costLine && <p className="pay-cost field-wide" role="status">{costLine}</p>}
        </section>
      )}

      {overMinor > 0 && (
        <section className="hoja-bloque">
          <h3 id={`${paymentFormId}-over`}>¿Qué es lo que pagas de más?</h3>
          <div className="hoja-opciones" role="radiogroup" aria-labelledby={`${paymentFormId}-over`}>
            <Opcion on={overAs === ""} onPick={() => setOverAs("")} title="Queda a mi favor" hint="La tarjeta lo descuenta de lo próximo que compres" />
            <Opcion on={overAs !== ""} onPick={() => setOverAs(feesCategoryId(doc))} title="Son intereses o comisiones" hint={`Se registra como gasto en ${categoryOptions(doc).find((option) => option.value === feesCategoryId(doc))?.label ?? "gastos"}`} />
          </div>
        </section>
      )}

      {prepaidPlans.length > 0 && (
        <section className="hoja-bloque">
          <h3 id={`${paymentFormId}-excess`}>¿Qué hace el banco con los {formatMoney(prepaidPlans.reduce((sum, plan) => sum + plan.cutMinor, 0), payLane)} que sobran?</h3>
          <div className="hoja-opciones" role="radiogroup" aria-labelledby={`${paymentFormId}-excess`}>
            <Opcion on={excessTo === "quotas"} onPick={() => setExcessTo("quotas")} title="Quita cuotas del final" hint="Es lo normal si no pides otra cosa. El próximo mes pagas igual" />
            <Opcion on={excessTo === "next"} onPick={() => setExcessTo("next")} title="Baja los próximos meses" hint="Solo si se lo pediste al banco. Terminas cuando ibas a terminar" />
          </div>
          <PlanesTrasElPago doc={doc} plans={prepaidPlans} currency={payLane} remove={excessTo === "quotas"} />
        </section>
      )}

      <div className={`hoja-par ${crossCurrency ? "is-apilado" : ""}`.trim()}>
        <label className={`field ${paymentErrors.from ? "is-error" : ""}`}><span>Desde</span><Select value={fromId} onChange={(value) => { setFromId(value); setPaymentErrors((current) => ({ ...current, from: undefined })); }} ariaLabel="Desde" options={accountOptions(accounts, payLane)} invalid={Boolean(paymentErrors.from)} describedBy={paymentErrors.from ? `${paymentFormId}-from-error` : undefined} /><FieldError id={`${paymentFormId}-from-error`}>{paymentErrors.from}</FieldError></label>
        <div className="field"><span>Fecha del pago</span><DateField value={payDate} onChange={setPayDate} ariaLabel="Fecha del pago" /></div>
      </div>
      {crossCurrency && (
        <label className={`field ${paymentErrors.left ? "is-error" : ""}`}><span>Salió de tu cuenta · {fromCurrency}</span><span className="input-affix"><b>{simboloDeMoneda(fromCurrency)}</b><input inputMode="decimal" value={leftAccount} onChange={(e) => { setLeftAccount(e.target.value); setPaymentErrors((current) => ({ ...current, left: undefined })); }} placeholder="0.00" aria-invalid={Boolean(paymentErrors.left)} aria-describedby={paymentErrors.left ? `${paymentFormId}-left-error` : undefined} /></span>
          {leftMinor != null && leftMinor > 0 && typedMinor > 0 && <small className="field-hint">Tipo de cambio que te cobró el banco: {(fromCurrency === "PEN" ? leftMinor / typedMinor : typedMinor / leftMinor).toFixed(3)}</small>}
          <FieldError id={`${paymentFormId}-left-error`}>{paymentErrors.left}</FieldError></label>
      )}
      <div className="hoja-pie"><button className="button-primary" type="submit">Registrar pago</button></div>
    </form>
  );
}

/* Cada compra en cuotas después del pago: una casilla por cuota. Las que ya
   se facturaron van llenas, las que siguen con su color y las que este pago
   quita quedan en contorno, al final. */
function PlanesTrasElPago({ doc, plans, currency, remove }: { doc: ProfileDocument; plans: PrepaidPlan[]; currency: string; remove: boolean }) {
  const outlook = useMemo(() => installmentOutlook(doc, todayISO().slice(0, 7)).plans, [doc]);
  return (
    <ul className="hoja-cuotas">
      {plans.map((cut) => {
        const plan = outlook.find((candidate) => candidate.movementId === cut.movementId);
        if (!plan) return null;
        const live = plan.count - plan.prepaidCount - plan.refundedCount;
        const removed = remove ? cut.removedCount : 0;
        const left = Math.max(0, live - plan.paidCount - removed);
        const reading = !remove ? `Quedan ${left} ${left === 1 ? "cuota" : "cuotas"}`
          : removed > 0 ? `${removed} ${removed === 1 ? "cuota menos" : "cuotas menos"}, ${left === 0 ? "queda pagada" : left === 1 ? "queda 1" : `quedan ${left}`}`
          : `La última baja ${formatMoney(cut.cutMinor, currency)}`;
        return (
          <li key={cut.movementId}>
            <div><strong>{cut.label}</strong><span>{reading}</span></div>
            <div className="hoja-cuotas-tira" aria-hidden="true">
              {Array.from({ length: live }, (_, i) => <i key={i} className={i < plan.paidCount ? "is-facturada" : i >= live - removed ? "is-quitada" : undefined} />)}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
