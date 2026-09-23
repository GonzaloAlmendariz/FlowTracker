import { DetailSheet } from "./TaskPrimitives";
// Crédito › Préstamos (ADR-0008). Non-card debt: amortizing, not revolving. The
// balance is derived from the opening anchor, accrued interest and the payments
// actually recorded — never stored — and it is subtracted from net worth, which is
// the correction that motivated the ADR.

import { useId, useState } from "react";
import { store } from "../state/useStore";
import { formatMoney, parseMoneyToMinor, NO_FIGURE } from "../data/money";
import { todayISO } from "../data/dates";
import { dateLabel } from "../state/display";
import { loanReading } from "../data/selectors";
import { accountViews } from "../state/views";
import type { ProfileDocument } from "../data/model";
import { IconAdd, IconDelete } from "../visual-kit/icons";
import { KpiTile } from "./KpiTile";
import { Select } from "./Select";
import { DateField } from "./DateField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { ProgressTrack } from "./ProgressTrack";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { colorVar } from "../visual-kit/categoryVisual";
import { namesOfCounted, withDate } from "../data/format";

const live = <T extends { deletedAt?: number; archived?: boolean }>(r: T) => r.deletedAt == null && !r.archived;

const monthsLabel = (months: number | null): string => {
  if (months == null) return "No se amortiza";
  if (months === 0) return "Saldado";
  if (months < 12) return `${months} ${months === 1 ? "mes" : "meses"}`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const yearPart = `${years} ${years === 1 ? "año" : "años"}`;
  return rest === 0 ? yearPart : `${yearPart} y ${rest} ${rest === 1 ? "mes" : "meses"}`;
};

export function LoansView({ doc }: { doc: ProfileDocument }) {
  const today = todayISO();
  const loans = (doc.loans ?? []).filter(live);
  const readings = loans.map((loan) => ({ loan, reading: loanReading(doc, loan.id, today)! })).filter((item) => item.reading);
  const [adding, setAdding] = useState(false);

  const currencies = [...new Set(loans.map((loan) => loan.currency))];

  return (
    <div className="domain-view" id="credit-panel" role="tabpanel" aria-label="Préstamos de Crédito">
      <div className="domain-kpis">
        {currencies.length ? currencies.map((currency) => {
          const scoped = readings.filter((item) => item.loan.currency === currency);
          const balance = scoped.reduce((sum, item) => sum + item.reading.balanceMinor, 0);
          const installment = scoped.reduce((sum, item) => sum + (item.reading.balanceMinor > 0 ? item.reading.installmentMinor : 0), 0);
          return [
            <KpiTile key={`bal-${currency}`} label={`Deuda en préstamos · ${currency}`} value={formatMoney(balance, currency)} detail="Resta de tu patrimonio neto" />,
            <KpiTile key={`ins-${currency}`} label={`Cuotas del mes · ${currency}`} value={formatMoney(installment, currency)} detail="Suma de las cuotas pactadas" />
          ];
        }).flat() : <KpiTile label="Deuda en préstamos" value={NO_FIGURE} detail="Sin préstamos registrados" />}
        <KpiTile label="Préstamos" value={String(loans.length)} detail={namesOfCounted(loans.map((loan) => loan.name), "Todavía no registras ningún préstamo")} />
      </div>

      <DomainPanel>
        <PanelHeading title="Tus préstamos">
          <div className="panel-actions">
            <button id="new-loan" className={`pill-button ${adding ? "" : "primary"}`} onClick={() => setAdding(true)}>
              {<><IconAdd size={15} /> Nuevo préstamo</>}
            </button>
          </div>
        </PanelHeading>
        <DetailSheet open={adding} title="Nuevo préstamo" onClose={() => setAdding(false)}><LoanForm onDone={() => setAdding(false)} /></DetailSheet>
        <div className="panel-body">
          {readings.length ? (
            <div className="loan-list">
              {readings.map(({ loan, reading }) => <LoanRow key={loan.id} doc={doc} loan={loan} reading={reading} />)}
            </div>
          ) : (
            <div className="panel-empty">
              <strong>Aún no hay préstamos</strong>
              <span>Registra un préstamo vehicular, hipotecario o personal para que tu patrimonio neto lo descuente.</span>
            </div>
          )}
        </div>
      </DomainPanel>
    </div>
  );
}

function LoanRow({ doc, loan, reading }: { doc: ProfileDocument; loan: NonNullable<ProfileDocument["loans"]>[number]; reading: NonNullable<ReturnType<typeof loanReading>> }) {
  const [paying, setPaying] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const percent = Math.round(reading.progress * 100);

  return (
    <article className="loan-row">
      <header>
        <div>
          <strong>{loan.emoji ? `${loan.emoji} ` : ""}{loan.name}</strong>
          {loan.lenderName && <small>{loan.lenderName}</small>}
        </div>
        <span className="loan-balance">{formatMoney(reading.balanceMinor, loan.currency)}</span>
      </header>
      <ProgressTrack
        label={`Avance de ${loan.name}`}
        percent={percent}
        color={colorVar(loan.colorRole)}
        valueText={`${percent}% pagado`}
      />
      <dl className="loan-figures">
        <div><dt>Cuota</dt><dd>{formatMoney(reading.installmentMinor, loan.currency)}</dd></div>
        {reading.nextDueDate && <div><dt>Próximo pago</dt><dd>{withDate(dateLabel, reading.nextDueDate)}</dd></div>}
        {/* Cuando no se amortiza, se dice POR QUÉ con los dos números que lo
            explican. «No se amortiza» a secas deja al lector sin saber si
            está lejos o cerca de que sí baje; con el interés del mes al lado
            de la cuota, la distancia se ve. */}
        <div><dt>Falta</dt><dd className={reading.monthsRemaining == null ? "loan-warning" : undefined}>
          {monthsLabel(reading.monthsRemaining)}
          {reading.monthsRemaining == null && reading.monthlyInterestMinor != null && (
            <small>el interés de un mes es {formatMoney(reading.monthlyInterestMinor, loan.currency)} y la cuota {formatMoney(reading.installmentMinor, loan.currency)}</small>
          )}
        </dd></div>
        {reading.annualRatePercent != null && <div><dt>Tasa</dt><dd>{reading.annualRatePercent}% TEA</dd></div>}
        <div><dt>Pagado</dt><dd>{formatMoney(reading.paidMinor, loan.currency)}</dd></div>
      </dl>
      <footer className="loan-actions">
        <button className="button-secondary" onClick={() => setPaying(true)} aria-haspopup="dialog">{"Registrar pago"}</button>
        <button id={`remove-loan-${loan.id}`} className="row-action" onClick={() => setConfirming(true)} aria-label={`Retirar ${loan.name}`}><IconDelete size={15} /></button>
      </footer>
      <DetailSheet open={paying} title={`Pagar ${loan.name}`} onClose={() => setPaying(false)}><LoanPaymentForm doc={doc} loan={loan} onDone={() => setPaying(false)} /></DetailSheet>
      {confirming && (
        <InlineDeleteConfirmation
          ariaLabel={`Confirmar retiro de ${loan.name}`}
          title="¿Retirar este préstamo?"
          detail={reading.balanceMinor > 0
            ? "Aún tiene saldo: primero registra los pagos, para que la deuda no desaparezca de tu patrimonio."
            : "El préstamo está saldado; su historial de pagos permanece."}
          confirmLabel="Retirar préstamo"
          onCancel={() => { setConfirming(false); window.requestAnimationFrame(() => document.getElementById(`remove-loan-${loan.id}`)?.focus()); }}
          onConfirm={() => {
            const removed = store.removeLoan(loan.id);
            if (removed) setConfirming(false);
            window.requestAnimationFrame(() => document.getElementById(removed ? "new-loan" : `remove-loan-${loan.id}`)?.focus());
          }}
        />
      )}
    </article>
  );
}

function LoanPaymentForm({ doc, loan, onDone }: { doc: ProfileDocument; loan: NonNullable<ProfileDocument["loans"]>[number]; onDone: () => void }) {
  const formId = useId();
  const accounts = accountViews(doc).filter((account) => account.currency === loan.currency);
  const [fromId, setFromId] = useState(accounts[0]?.id ?? "");
  const [amount, setAmount] = useState((loan.installmentMinor / 100).toFixed(2));
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState<string | undefined>(undefined);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amountMinor = parseMoneyToMinor(amount, loan.currency);
    if (!fromId) { setError("Elige la cuenta de origen."); focusFirstInvalid(event.currentTarget); return; }
    if (amountMinor == null || amountMinor <= 0) { setError("Ingresa un monto mayor que cero."); focusFirstInvalid(event.currentTarget); return; }
    // A loan payment is an ordinary transfer, the same shape that pays a card.
    const saved = store.addMovement({
      kind: "transfer",
      amountMinor,
      date,
      note: `Pago ${loan.name}`,
      from: { kind: "account", id: fromId },
      to: { kind: "loan", id: loan.id }
    });
    if (!saved) { setError(store.getSnapshot().notice?.message ?? "No se pudo registrar el pago."); return; }
    setError(undefined);
    onDone();
  };

  return (
    <form className="inline-category-form panel-form loan-payment-form" onSubmit={submit}>
      <label className="field">
        <span>Desde</span>
        <Select
          value={fromId}
          onChange={(value) => { setFromId(value); setError(undefined); }}
          ariaLabel={`Cuenta de origen del pago de ${loan.name}`}
          options={accounts.map((account) => ({ value: account.id, label: `${account.name} · ${account.currency}`, emoji: account.emoji }))}
        />
      </label>
      <label className={`field ${error ? "is-error" : ""}`}>
        <span>Monto</span>
        <span className="input-affix">
          <b>{loan.currency === "USD" ? "$" : "S/"}</b>
          <input
            inputMode="decimal"
            value={amount}
            onChange={(event) => { setAmount(event.target.value); setError(undefined); }}
            aria-label={`Monto del pago de ${loan.name}`}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${formId}-error` : undefined}
          />
        </span>
        <FieldError id={`${formId}-error`}>{error}</FieldError>
      </label>
      <div className="field">
        <span>Fecha</span>
        <DateField value={date} onChange={setDate} ariaLabel={`Fecha del pago de ${loan.name}`} />
      </div>
      <button className="button-primary" type="submit">Registrar pago</button>
    </form>
  );
}

function LoanForm({ onDone }: { onDone: () => void }) {
  const formId = useId();
  const [name, setName] = useState("");
  const [lender, setLender] = useState("");
  const [currency, setCurrency] = useState("PEN");
  const [balance, setBalance] = useState("");
  const [installment, setInstallment] = useState("");
  const [dueDay, setDueDay] = useState("10");
  const [rate, setRate] = useState("");
  const [openingAsOf, setOpeningAsOf] = useState(todayISO());
  const [errors, setErrors] = useState<{ name?: string; balance?: string; installment?: string; dueDay?: string; rate?: string }>({});

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const balanceMinor = parseMoneyToMinor(balance || "0", currency);
    const installmentMinor = parseMoneyToMinor(installment || "0", currency);
    const day = Number(dueDay);
    const ratePercent = rate.trim() ? Number(rate.replace(",", ".")) : undefined;
    const next = {
      name: name.trim() ? undefined : "Escribe un nombre para el préstamo.",
      balance: balanceMinor != null && balanceMinor > 0 ? undefined : "Ingresa el saldo pendiente actual.",
      installment: installmentMinor != null && installmentMinor >= 0 ? undefined : "Ingresa una cuota válida.",
      dueDay: Number.isInteger(day) && day >= 1 && day <= 28 ? undefined : "Usa un día del 1 al 28.",
      rate: ratePercent == null || (Number.isFinite(ratePercent) && ratePercent >= 0) ? undefined : "Ingresa una TEA válida."
    };
    if (Object.values(next).some(Boolean)) {
      setErrors(next);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const saved = store.upsertLoan({
      name: name.trim(),
      lenderName: lender.trim() || undefined,
      currency,
      openingBalanceMinor: balanceMinor ?? 0,
      openingAsOf,
      annualRatePercent: ratePercent,
      installmentMinor: installmentMinor ?? 0,
      dueDay: day
    });
    if (!saved) {
      setErrors({ name: store.getSnapshot().notice?.message ?? "No se pudo guardar el préstamo." });
      return;
    }
    setName(""); setLender(""); setBalance(""); setInstallment(""); setRate(""); setErrors({}); onDone();
  };

  return (
    <form className="inline-category-form panel-form loan-create-form" onSubmit={submit}>
      <label className={`field ${errors.name ? "is-error" : ""}`}>
        <span>Nombre</span>
        <input autoFocus value={name} onChange={(e) => { setName(e.target.value); setErrors((c) => ({ ...c, name: undefined })); }} placeholder="Ej. Préstamo vehicular" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? `${formId}-name-error` : undefined} />
        <FieldError id={`${formId}-name-error`}>{errors.name}</FieldError>
      </label>
      <label className="field"><span>Prestamista <small>opcional</small></span><input value={lender} onChange={(e) => setLender(e.target.value)} placeholder="Ej. BCP" /></label>
      <label className="field">
        <span>Moneda</span>
        <Select value={currency} onChange={setCurrency} ariaLabel="Moneda del préstamo" options={[{ value: "PEN", label: "Soles (PEN)" }, { value: "USD", label: "Dólares (USD)" }]} />
      </label>
      <label className={`field ${errors.balance ? "is-error" : ""}`}>
        <span>Saldo pendiente hoy</span>
        <span className="input-affix"><b>{currency === "USD" ? "$" : "S/"}</b>
          <input inputMode="decimal" value={balance} onChange={(e) => { setBalance(e.target.value); setErrors((c) => ({ ...c, balance: undefined })); }} placeholder="0.00" aria-label="Saldo pendiente del préstamo" aria-invalid={Boolean(errors.balance)} aria-describedby={errors.balance ? `${formId}-balance-error` : undefined} />
        </span>
        <FieldError id={`${formId}-balance-error`}>{errors.balance}</FieldError>
      </label>
      <label className={`field ${errors.installment ? "is-error" : ""}`}>
        <span>Cuota mensual</span>
        <span className="input-affix"><b>{currency === "USD" ? "$" : "S/"}</b>
          <input inputMode="decimal" value={installment} onChange={(e) => { setInstallment(e.target.value); setErrors((c) => ({ ...c, installment: undefined })); }} placeholder="0.00" aria-label="Cuota mensual del préstamo" aria-invalid={Boolean(errors.installment)} aria-describedby={errors.installment ? `${formId}-installment-error` : undefined} />
        </span>
        <FieldError id={`${formId}-installment-error`}>{errors.installment}</FieldError>
      </label>
      <label className={`field ${errors.dueDay ? "is-error" : ""}`}>
        <span>Día de pago</span>
        <input inputMode="numeric" value={dueDay} onChange={(e) => { setDueDay(e.target.value); setErrors((c) => ({ ...c, dueDay: undefined })); }} aria-label="Día de pago del préstamo" aria-invalid={Boolean(errors.dueDay)} aria-describedby={errors.dueDay ? `${formId}-dueday-error` : undefined} />
        <FieldError id={`${formId}-dueday-error`}>{errors.dueDay}</FieldError>
      </label>
      <label className={`field ${errors.rate ? "is-error" : ""}`}>
        <span>TEA <small>opcional</small></span>
        <span className="input-affix">
          <input inputMode="decimal" value={rate} onChange={(e) => { setRate(e.target.value); setErrors((c) => ({ ...c, rate: undefined })); }} placeholder="14.5" aria-label="Tasa efectiva anual del préstamo" aria-invalid={Boolean(errors.rate)} aria-describedby={errors.rate ? `${formId}-rate-error` : undefined} />
          <b>%</b>
        </span>
        <FieldError id={`${formId}-rate-error`}>{errors.rate}</FieldError>
      </label>
      <div className="field">
        <span>Saldo medido el</span>
        <DateField value={openingAsOf} onChange={setOpeningAsOf} ariaLabel="Fecha del saldo pendiente" />
      </div>
      <button className="button-primary" type="submit">Crear préstamo</button>
    </form>
  );
}
