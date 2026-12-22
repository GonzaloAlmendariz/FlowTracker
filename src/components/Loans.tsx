import { Block, DetailSheet, ProgressRow, type FigureReference } from "./TaskPrimitives";
// Crédito › Préstamos (ADR-0008). Non-card debt: amortizing, not revolving. The
// balance is derived from the opening anchor, accrued interest and the payments
// actually recorded — never stored — and it is subtracted from net worth, which is
// the correction that motivated the ADR.

import { useId, useState } from "react";
import { store } from "../state/useStore";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { compareISO, todayISO } from "../data/dates";
import { dateLabel } from "../state/display";
import { agreementReading, loanDisbursement, loanReading, type OverdueInstallments } from "../data/selectors";
import { accountViews } from "../state/views";
import type { ProfileDocument } from "../data/model";
import { IconAdd, IconDebt, IconDelete } from "../visual-kit/icons";
import { AgreementBreakForm, AgreementDetail, AgreementForm } from "./Agreements";
import { OverdueFields, overdueDraft, readOverdue } from "./OverdueForm";
import { Select } from "./Select";
import { DateField } from "./DateField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { ProgressTrack } from "./ProgressTrack";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { colorVar } from "../visual-kit/categoryVisual";
import { withDate } from "../data/format";

/* La opción de «no entró a ninguna cuenta»: un préstamo antiguo cuyo dinero ya
   está en tus saldos, o uno que pagó algo directamente (un auto, una casa). */
const NO_ACCOUNT = "ninguna";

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

const overdueLabel = (late: OverdueInstallments): string =>
  late.installments > 1 ? `${late.installments} cuotas vencidas desde el ${withDate(dateLabel, late.dueOn)}` : `cuota vencida el ${withDate(dateLabel, late.dueOn)}`;

type LoanOf = NonNullable<ProfileDocument["loans"]>[number];
type LoanReadingOf = NonNullable<ReturnType<typeof loanReading>>;
type LoanScreen = { id: string; step: "detalle" | "pagar" | "editar" | "retirar" | "acuerdo" | "incumplido" | "anular" } | null;

/* Deudas › Préstamos (revamp F5). Sin préstamos, la pantalla era dos fichas
 * con «—» y «0» sobre el mismo aviso de vacío: tres maneras de decir nada.
 * Ahora el vacío se dice una vez. Con préstamos: un bloque por moneda con la
 * deuda y su referencia (la cuota del mes y cuándo toca), y la LISTA, donde
 * cada préstamo abre su pantalla para pagar, editar o retirar. */
export function LoansView({ doc, onNotify }: { doc: ProfileDocument; onNotify?: (message: string, undo?: boolean) => void }) {
  const today = todayISO();
  const loans = (doc.loans ?? []).filter(live);
  const readings = loans.map((loan) => ({ loan, reading: loanReading(doc, loan.id, today)! })).filter((item) => item.reading);
  const [adding, setAdding] = useState(false);
  const [screen, setScreen] = useState<LoanScreen>(null);
  const currencies = [...new Set(loans.map((loan) => loan.currency))];
  const open = readings.find((item) => item.loan.id === screen?.id);
  const close = () => setScreen(null);

  return (
    <div className="domain-view loans-view" id="credit-panel" role="tabpanel" aria-label="Préstamos">
      {currencies.map((currency) => {
        const scoped = readings.filter((item) => item.loan.currency === currency);
        const balance = scoped.reduce((sum, item) => sum + item.reading.balanceMinor, 0);
        const installment = scoped.reduce((sum, item) => sum + (item.reading.balanceMinor > 0 && !item.loan.agreement ? item.reading.installmentMinor : 0), 0);
        const next = scoped.filter((item) => item.reading.balanceMinor > 0 && item.reading.nextDueDate)
          .sort((a, b) => (a.reading.nextDueDate! < b.reading.nextDueDate! ? -1 : 1))[0];
        const late = scoped.flatMap((item) => item.reading.overdue ? [{ loan: item.loan, ...item.reading.overdue }] : []).sort((a, b) => compareISO(a.dueOn, b.dueOn));
        const reference: FigureReference = late.length
          ? { direction: "flat", tone: "bad", text: `vencido ${formatMoney(late.reduce((sum, item) => sum + item.amountMinor, 0), currency)} desde el ${withDate(dateLabel, late[0].dueOn)}` }
          : next
          ? { direction: "flat", tone: "neutral", text: next.loan.agreement ? `próximo pago ${formatMoney(next.reading.nextDueMinor ?? 0, currency)} · toca el ${withDate(dateLabel, next.reading.nextDueDate!)}` : `cuota del mes ${formatMoney(installment, currency)} · toca el ${withDate(dateLabel, next.reading.nextDueDate!)}` }
          : { missing: "todo saldado" };
        return (
          <Block key={currency} label={`Deuda en préstamos · ${currency}`} value={formatMoney(balance, currency)} reference={reference}
            openLabel={late[0] || next ? `Pagar ${(late[0] ?? next).loan.name}` : "Ver préstamos"}
            onOpen={() => late[0] || next ? setScreen({ id: (late[0] ?? next).loan.id, step: "pagar" }) : setScreen({ id: scoped[0].loan.id, step: "detalle" })} />
        );
      })}

      <DomainPanel>
        <PanelHeading title={loans.some((loan) => loan.agreement) ? "Préstamos y acuerdos" : "Tus préstamos"}>
          <div className="panel-actions">
            <button id="new-loan" className="pill-button primary" onClick={() => setAdding(true)} aria-haspopup="dialog">
              <IconAdd size={15} /> Nuevo préstamo
            </button>
          </div>
        </PanelHeading>
        <div className="panel-body">
          {readings.length ? (
            <ul className="task-row-list loan-list">
              {readings.map(({ loan, reading }) => (
                <ProgressRow key={loan.id}
                  glyph={loan.emoji ?? <IconDebt size={16} />}
                  name={loan.name}
                  detail={loan.lenderName}
                  amount={formatMoney(reading.balanceMinor, loan.currency)}
                  percent={reading.progress * 100}
                  barLabel={`${Math.round(reading.progress * 100)}% pagado`}
                  meta={loan.agreement ? agreementMeta(doc, loan, reading, today) : [
                    `cuota ${formatMoney(reading.installmentMinor, loan.currency)}`,
                    ...(reading.overdue ? [<span className="loan-warning">{overdueLabel(reading.overdue)}</span>]
                      : reading.nextDueDate && reading.balanceMinor > 0 ? [`toca el ${withDate(dateLabel, reading.nextDueDate)}`] : []),
                    <span className={reading.monthsRemaining == null ? "loan-warning" : undefined}>{reading.monthsRemaining ? `faltan ${monthsLabel(reading.monthsRemaining)}` : monthsLabel(reading.monthsRemaining)}</span>
                  ]}
                  onOpen={() => setScreen({ id: loan.id, step: "detalle" })} />
              ))}
            </ul>
          ) : (
            <div className="panel-empty">
              <strong>Aún no hay préstamos</strong>
              <span>Registra un préstamo vehicular, hipotecario o personal para que tu patrimonio neto lo descuente.</span>
            </div>
          )}
        </div>
      </DomainPanel>

      <DetailSheet open={adding} title="Nuevo préstamo" onClose={() => setAdding(false)}><LoanForm doc={doc} onDone={() => setAdding(false)} /></DetailSheet>

      <DetailSheet open={Boolean(open)} onClose={close}
        title={!open ? "" : screen?.step === "acuerdo" ? "Nuevo acuerdo" : screen?.step === "incumplido" ? "Acuerdo incumplido" : screen?.step === "pagar" ? `Pagar ${open.loan.name}` : screen?.step === "editar" ? `Editar ${open.loan.name}` : open.loan.name}>
        {open && screen?.step === "pagar" && <LoanPaymentForm doc={doc} loan={open.loan} onDone={close} />}
        {open && screen?.step === "editar" && <LoanForm doc={doc} loan={open.loan} onDone={() => setScreen({ id: open.loan.id, step: "detalle" })} />}
        {open && screen?.step === "acuerdo" && <AgreementForm doc={doc} loan={open.loan} onDone={(message) => { close(); onNotify?.(message, true); }} />}
        {open && screen?.step === "incumplido" && <AgreementBreakForm loan={open.loan} balanceMinor={open.reading.balanceMinor} onDone={(message) => { close(); onNotify?.(message, true); }} />}
        {open?.loan.agreement && (screen?.step === "detalle" || screen?.step === "retirar" || screen?.step === "anular") && (
          <AgreementDetail doc={doc} loan={open.loan} reading={open.reading} confirming={screen.step === "detalle" ? undefined : screen.step}
            onStep={(step) => setScreen({ id: open.loan.id, step })}
            onVoided={() => { close(); onNotify?.("Acuerdo anulado. La deuda volvió a la tarjeta.", true); }}
            onRemoved={close} />
        )}
        {open && !open.loan.agreement && (screen?.step === "detalle" || screen?.step === "retirar") && (
          <LoanDetail doc={doc} loan={open.loan} reading={open.reading} confirming={screen.step === "retirar"}
            onPay={() => setScreen({ id: open.loan.id, step: "pagar" })}
            onEdit={() => setScreen({ id: open.loan.id, step: "editar" })}
            onRemove={() => setScreen({ id: open.loan.id, step: "retirar" })}
            onCancelRemove={() => setScreen({ id: open.loan.id, step: "detalle" })}
            onRemoved={close} />
        )}
      </DetailSheet>
    </div>
  );
}

function agreementMeta(doc: ProfileDocument, loan: LoanOf, reading: LoanReadingOf, today: string) {
  const state = agreementReading(doc, loan.id, today);
  if (!state) return [];
  if (state.completed) return ["pagado", ...(loan.agreement?.certificateOn ? [] : ["falta la constancia"])];
  const late = reading.overdue;
  return [
    ...(state.stage.form === "roto" ? [<span className="loan-warning">acuerdo incumplido</span>]
      : late ? [<span className="loan-warning">{late.installments > 1 ? `${late.installments} pagos vencidos` : "vencido"} desde el {withDate(dateLabel, late.dueOn)}</span>]
      : reading.nextDueDate ? [`${formatMoney(reading.nextDueMinor ?? 0, loan.currency)} el ${withDate(dateLabel, reading.nextDueDate)}`] : []),
    ...(state.stage.form === "cuotas" ? [`${reading.monthsRemaining} ${reading.monthsRemaining === 1 ? "pago pendiente" : "pagos pendientes"}`] : [])
  ];
}

function LoanDetail({ doc, loan, reading, confirming, onPay, onEdit, onRemove, onCancelRemove, onRemoved }: {
  doc: ProfileDocument; loan: LoanOf; reading: LoanReadingOf; confirming: boolean;
  onPay: () => void; onEdit: () => void; onRemove: () => void; onCancelRemove: () => void; onRemoved: () => void;
}) {
  const percent = Math.round(reading.progress * 100);
  const received = loanDisbursement(doc, loan.id);
  const receivedIn = received ? doc.accounts.find((account) => account.id === received.to.id)?.name : undefined;
  return (
    <section className="loan-detail">
      <ProgressTrack label={`Avance de ${loan.name}`} percent={percent} color={colorVar(loan.colorRole)} valueText={`${percent}% pagado`} />
      <dl className="cost-figures">
        <div><dt>Saldo</dt><dd>{formatMoney(reading.balanceMinor, loan.currency)}</dd></div>
        <div><dt>Cuota</dt><dd>{formatMoney(reading.installmentMinor, loan.currency)}</dd></div>
        {reading.overdue && <div><dt>Vencido desde el {withDate(dateLabel, reading.overdue.dueOn)}</dt><dd className="loan-warning">{formatMoney(reading.overdue.amountMinor, loan.currency)}</dd></div>}
        {reading.overdue && <div><dt>Cuotas vencidas</dt><dd className="loan-warning">{reading.overdue.installments}</dd></div>}
        {reading.nextDueDate && <div><dt>Próximo pago</dt><dd>{withDate(dateLabel, reading.nextDueDate)}</dd></div>}
        {/* Cuando no se amortiza, se dice POR QUÉ con los dos números que lo
            explican: el interés de un mes al lado de la cuota. */}
        <div><dt>Falta</dt><dd className={reading.monthsRemaining == null ? "loan-warning" : undefined}>{monthsLabel(reading.monthsRemaining)}</dd></div>
        {reading.monthsRemaining == null && reading.monthlyInterestMinor != null && (
          <div><dt>Interés de un mes</dt><dd className="loan-warning">{formatMoney(reading.monthlyInterestMinor, loan.currency)}</dd></div>
        )}
        {reading.annualRatePercent != null && <div><dt>Tasa</dt><dd>{reading.annualRatePercent}% anual (TEA)</dd></div>}
        <div><dt>Pagado</dt><dd>{formatMoney(reading.paidMinor, loan.currency)}</dd></div>
        {received && loan.openingBalanceMinor > (received.amountToMinor ?? received.amountMinor) && (
          <div><dt>Devuelves de más</dt><dd>{formatMoney(loan.openingBalanceMinor - (received.amountToMinor ?? received.amountMinor), loan.currency)}</dd></div>
        )}
        {received && <div><dt>Lo recibiste en</dt><dd>{receivedIn ?? "Una cuenta retirada"} · {formatMoney(received.amountToMinor ?? received.amountMinor, loan.currency)}</dd></div>}
        {loan.lenderName && <div><dt>Prestamista</dt><dd>{loan.lenderName}</dd></div>}
      </dl>
      {reading.overdue && !confirming && <p className="detail-note">Según tus pagos registrados. Si ya pagaste, registra el pago o corrige el saldo en Editar préstamo.</p>}
      {confirming ? (
        <InlineDeleteConfirmation
          ariaLabel={`Confirmar retiro de ${loan.name}`}
          title="¿Retirar este préstamo?"
          detail={reading.balanceMinor > 0
            ? "Aún tiene saldo: primero registra los pagos, para que la deuda no desaparezca de tu patrimonio."
            : "El préstamo está saldado; su historial de pagos permanece."}
          confirmLabel="Retirar préstamo"
          onCancel={onCancelRemove}
          onConfirm={() => { if (store.removeLoan(loan.id)) onRemoved(); }}
        />
      ) : (
        <div className="detail-actions">
          {reading.balanceMinor > 0 && <button className="button-primary" type="button" onClick={onPay}>Registrar pago</button>}
          <button className="button-secondary" type="button" onClick={onEdit}>Editar préstamo</button>
          <button className="button-secondary is-danger" type="button" onClick={onRemove}><IconDelete size={15} /> Retirar préstamo</button>
        </div>
      )}
    </section>
  );
}

function LoanPaymentForm({ doc, loan, onDone }: { doc: ProfileDocument; loan: NonNullable<ProfileDocument["loans"]>[number]; onDone: () => void }) {
  const formId = useId();
  const accounts = accountViews(doc).filter((account) => account.currency === loan.currency);
  const [fromId, setFromId] = useState(accounts[0]?.id ?? "");
  const due = loan.agreement ? loanReading(doc, loan.id) : null;
  const [amount, setAmount] = useState(((due ? due.overdue?.amountMinor ?? due.nextDueMinor ?? 0 : loan.installmentMinor) / 100).toFixed(2));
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
          <b>{simboloDeMoneda(loan.currency)}</b>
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

export function LoanForm({ doc, loan, onDone }: { doc: ProfileDocument; loan?: LoanOf; onDone: () => void }) {
  const formId = useId();
  /* Dónde entró el dinero. Al crear se elige siempre —sin opción marcada—,
     porque antes el préstamo se guardaba sin preguntarlo y la plata no subía
     a ninguna cuenta. Al editar se ve lo que ya tiene, y un préstamo guardado
     sin cuenta se corrige aquí mismo. */
  const disbursement = loan ? loanDisbursement(doc, loan.id) : undefined;
  const [receivedIn, setReceivedIn] = useState(disbursement?.to.id ?? (loan ? NO_ACCOUNT : ""));
  const [receivedAmount, setReceivedAmount] = useState(disbursement ? ((disbursement.amountToMinor ?? disbursement.amountMinor) / 100).toFixed(2) : "");
  const [name, setName] = useState(loan?.name ?? "");
  const [lender, setLender] = useState(loan?.lenderName ?? "");
  const [currency, setCurrency] = useState(loan?.currency ?? "PEN");
  const [balance, setBalance] = useState(loan ? (loan.openingBalanceMinor / 100).toFixed(2) : "");
  const [installment, setInstallment] = useState(loan ? (loan.installmentMinor / 100).toFixed(2) : "");
  const [dueDay, setDueDay] = useState(String(loan?.dueDay ?? 10));
  const [rate, setRate] = useState(loan?.annualRatePercent != null ? String(loan.annualRatePercent) : "");
  /* El costo se anota de UNA de dos maneras (Gonzalo, 2026-12-13: «a veces no
     tengo el interés, solo el monto que voy a tener que devolver»): con la
     tasa, o con el total a devolver. Nunca las dos, porque el interés se
     sumaría encima de un total que ya lo trae. Un préstamo con tasa abre en
     «La tasa»; uno sin ella, y uno nuevo, en «El total a devolver». */
  const [costBy, setCostBy] = useState<"total" | "rate">(loan?.annualRatePercent != null ? "rate" : "total");
  const [openingAsOf, setOpeningAsOf] = useState(loan?.openingAsOf ?? todayISO());
  const [overdue, setOverdue] = useState(() => overdueDraft(loan?.openingOverdue));
  const [overdueError, setOverdueError] = useState<string>();
  const [errors, setErrors] = useState<{ name?: string; balance?: string; receivedIn?: string; receivedAmount?: string; installment?: string; dueDay?: string; rate?: string }>({});
  /* La cuenta que ya recibió el dinero sigue en la lista aunque se haya
     archivado: el desembolso pasado no tiene por qué moverse. */
  const keptAccount = disbursement && !accountViews(doc).some((account) => account.id === disbursement.to.id)
    ? doc.accounts.find((account) => account.id === disbursement.to.id && account.currency === currency)
    : undefined;
  const currencyAccounts = [
    ...accountViews(doc).filter((account) => account.currency === currency),
    ...(keptAccount ? [{ id: keptAccount.id, name: `${keptAccount.name} (archivada)`, emoji: keptAccount.emoji }] : [])
  ];
  const receivesIntoAccount = receivedIn !== "" && receivedIn !== NO_ACCOUNT;
  /* Lo que se devuelve de más, a la vista mientras se llena: es el costo del
     préstamo cuando no hay tasa que lo diga. */
  const typedBalance = parseMoneyToMinor(balance || "0", currency);
  const typedReceived = receivedAmount.trim() ? parseMoneyToMinor(receivedAmount, currency) : typedBalance;
  const extraMinor = typedBalance != null && typedReceived != null ? typedBalance - typedReceived : null;

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const balanceMinor = parseMoneyToMinor(balance || "0", currency);
    const installmentMinor = parseMoneyToMinor(installment || "0", currency);
    const day = Number(dueDay);
    const ratePercent = costBy === "rate" && rate.trim() ? Number(rate.replace(",", ".")) : undefined;
    const receivedMinor = receivedAmount.trim() ? parseMoneyToMinor(receivedAmount, currency) : balanceMinor;
    const next = {
      name: name.trim() ? undefined : "Escribe un nombre para el préstamo.",
      balance: balanceMinor != null && balanceMinor > 0 ? undefined : costBy === "total" ? "Ingresa el total que vas a devolver." : "Ingresa el saldo pendiente actual.",
      receivedIn: receivedIn === "" ? "Elige la cuenta donde entró el dinero, o «No entró a ninguna cuenta»."
        : receivesIntoAccount && !currencyAccounts.some((account) => account.id === receivedIn) ? `Elige una cuenta en ${currency}.`
        : undefined,
      receivedAmount: !receivesIntoAccount ? undefined
        : receivedMinor == null || receivedMinor <= 0 ? "Ingresa un monto mayor que cero."
        : balanceMinor != null && receivedMinor > balanceMinor && compareISO(disbursement?.date ?? openingAsOf, openingAsOf) >= 0 ? (costBy === "total" ? "Lo que te prestaron no puede ser más de lo que vas a devolver." : "Lo que recibiste no puede ser más de lo que debes.")
        : undefined,
      installment: installmentMinor != null && installmentMinor >= 0 ? undefined : "Ingresa una cuota válida.",
      dueDay: Number.isInteger(day) && day >= 1 && day <= 28 ? undefined : "Usa un día del 1 al 28.",
      rate: ratePercent == null || (Number.isFinite(ratePercent) && ratePercent >= 0) ? undefined : "Ingresa una tasa anual válida."
    };
    if (Object.values(next).some(Boolean)) {
      setErrors(next);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const late = readOverdue(overdue, { [currency]: balanceMinor ?? 0 });
    const lateError = late.error ?? (late.value && compareISO(late.value.dueOn, openingAsOf) > 0 ? "El vencimiento debe ser anterior a la fecha del saldo." : undefined);
    if (lateError) { setOverdueError(lateError); return; }
    const saved = store.upsertLoan({
      openingOverdue: late.value,
      id: loan?.id,
      name: name.trim(),
      lenderName: lender.trim() || undefined,
      currency,
      openingBalanceMinor: balanceMinor ?? 0,
      openingAsOf,
      annualRatePercent: ratePercent,
      installmentMinor: installmentMinor ?? 0,
      dueDay: day
    }, receivesIntoAccount ? { accountId: receivedIn, amountMinor: receivedMinor ?? 0 } : null);
    if (!saved) {
      const message = store.getSnapshot().notice?.message ?? "No se pudo guardar el préstamo.";
      setErrors(receivesIntoAccount ? { receivedIn: message } : { name: message });
      return;
    }
    setName(""); setLender(""); setBalance(""); setInstallment(""); setRate(""); setReceivedIn(""); setReceivedAmount(""); setErrors({}); onDone();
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
      <div className="field">
        <span id={`${formId}-cost-label`}>¿Qué sabes del costo?</span>
        <div className="scope-chips" role="radiogroup" aria-labelledby={`${formId}-cost-label`}>
          {([["total", "El total a devolver"], ["rate", "La tasa"]] as const).map(([key, label]) => (
            <button key={key} type="button" role="radio" aria-checked={costBy === key} className={`scope-chip ${costBy === key ? "is-on" : ""}`.trim()}
              onClick={() => { setCostBy(key); setErrors((c) => ({ ...c, balance: undefined, rate: undefined })); }}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <label className={`field ${errors.balance ? "is-error" : ""}`}>
        <span>{costBy === "total"
          ? (loan ? "Lo que falta devolver a la fecha de abajo" : "Total a devolver")
          : (loan ? "Saldo pendiente a la fecha de abajo" : "Saldo pendiente hoy")}</span>
        <span className="input-affix"><b>{simboloDeMoneda(currency)}</b>
          <input inputMode="decimal" value={balance} onChange={(e) => { setBalance(e.target.value); setErrors((c) => ({ ...c, balance: undefined })); }} placeholder="0.00" aria-label="Saldo pendiente del préstamo" aria-invalid={Boolean(errors.balance)} aria-describedby={errors.balance ? `${formId}-balance-error` : undefined} />
        </span>
        <FieldError id={`${formId}-balance-error`}>{errors.balance}</FieldError>
      </label>
      {costBy === "rate" && (
        <label className={`field ${errors.rate ? "is-error" : ""}`}>
          <span>Tasa anual (TEA) <small>opcional</small></span>
          <span className="input-affix">
            <input inputMode="decimal" value={rate} onChange={(e) => { setRate(e.target.value); setErrors((c) => ({ ...c, rate: undefined })); }} placeholder="14.5" aria-label="Tasa efectiva anual del préstamo" aria-invalid={Boolean(errors.rate)} aria-describedby={errors.rate ? `${formId}-rate-error` : undefined} />
            <b>%</b>
          </span>
          <FieldError id={`${formId}-rate-error`}>{errors.rate}</FieldError>
        </label>
      )}
      <label className={`field ${errors.receivedIn ? "is-error" : ""}`}>
        <span>¿Dónde recibiste el dinero?</span>
        <Select
          value={receivedIn}
          onChange={(value) => { setReceivedIn(value); setErrors((c) => ({ ...c, receivedIn: undefined })); }}
          ariaLabel="Cuenta donde recibiste el dinero del préstamo"
          placeholder="Elige una cuenta"
          invalid={Boolean(errors.receivedIn)}
          describedBy={errors.receivedIn ? `${formId}-received-in-error` : undefined}
          options={[
            ...currencyAccounts.map((account) => ({ value: account.id, label: account.name, emoji: account.emoji })),
            { value: NO_ACCOUNT, label: "No entró a ninguna cuenta" }
          ]}
        />
        <FieldError id={`${formId}-received-in-error`}>{errors.receivedIn}</FieldError>
      </label>
      {receivesIntoAccount && (
        <label className={`field ${errors.receivedAmount ? "is-error" : ""}`}>
          <span>{costBy === "total" ? "Te prestaron" : <>Monto que recibiste <small>si es distinto del saldo</small></>}</span>
          <span className="input-affix"><b>{simboloDeMoneda(currency)}</b>
            <input inputMode="decimal" value={receivedAmount} onChange={(e) => { setReceivedAmount(e.target.value); setErrors((c) => ({ ...c, receivedAmount: undefined })); }} placeholder={balance || "0.00"} aria-label="Monto que recibiste del préstamo" aria-invalid={Boolean(errors.receivedAmount)} aria-describedby={errors.receivedAmount ? `${formId}-received-amount-error` : undefined} />
          </span>
          {extraMinor != null && extraMinor > 0 && <small className="field-hint">{`Devuelves ${formatMoney(extraMinor, currency)} más de lo que te prestaron.`}</small>}
          <FieldError id={`${formId}-received-amount-error`}>{errors.receivedAmount}</FieldError>
        </label>
      )}
      <label className={`field ${errors.installment ? "is-error" : ""}`}>
        <span>Cuota mensual</span>
        <span className="input-affix"><b>{simboloDeMoneda(currency)}</b>
          <input inputMode="decimal" value={installment} onChange={(e) => { setInstallment(e.target.value); setErrors((c) => ({ ...c, installment: undefined })); }} placeholder="0.00" aria-label="Cuota mensual del préstamo" aria-invalid={Boolean(errors.installment)} aria-describedby={errors.installment ? `${formId}-installment-error` : undefined} />
        </span>
        <FieldError id={`${formId}-installment-error`}>{errors.installment}</FieldError>
      </label>
      <label className={`field ${errors.dueDay ? "is-error" : ""}`}>
        <span>Día de pago</span>
        <input inputMode="numeric" value={dueDay} onChange={(e) => { setDueDay(e.target.value); setErrors((c) => ({ ...c, dueDay: undefined })); }} aria-label="Día de pago del préstamo" aria-invalid={Boolean(errors.dueDay)} aria-describedby={errors.dueDay ? `${formId}-dueday-error` : undefined} />
        <FieldError id={`${formId}-dueday-error`}>{errors.dueDay}</FieldError>
      </label>
      <div className="field">
        <span>Saldo medido el</span>
        <DateField value={openingAsOf} onChange={setOpeningAsOf} ariaLabel="Fecha del saldo pendiente" />
      </div>
      <OverdueFields label="Cuotas vencidas" debts={{ [currency]: typedBalance ?? 0 }} draft={overdue} onChange={(draft) => { setOverdue(draft); setOverdueError(undefined); }} error={overdueError} />
      <button className="button-primary" type="submit">{loan ? "Guardar" : "Crear préstamo"}</button>
    </form>
  );
}
