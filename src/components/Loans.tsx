// Crédito › Préstamos (ADR-0008). Non-card debt: amortizing, not revolving. The
// balance is derived from the opening anchor, accrued interest and the payments
// actually recorded — never stored — and it is subtracted from net worth, which is
// the correction that motivated the ADR.

import { useId, useMemo, useState, type CSSProperties } from "react";
import { motivoDelRechazo, store } from "../state/useStore";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { addMonths, compareISO, todayISO } from "../data/dates";
import { dateLabel } from "../state/display";
import { agreementReading, loanDisbursement, loanHasPayments, loanPrepayments, loanReading, loanReadingWithPayment, monthlyRateFromAnnual, splitLoanPayment, type OverdueInstallments } from "../data/selectors";
import { loanPlan } from "../data/loanPlan";
import { accountViews } from "../state/views";
import type { ProfileDocument } from "../data/model";
import { IconAdd, IconDebt, IconDelete } from "../visual-kit/icons";
import { AgreementBreakForm, AgreementDetail, AgreementForm } from "./Agreements";
import { OverdueFields, overdueDraft, readOverdue } from "./OverdueForm";
import { Select } from "./Select";
import { DateField } from "./DateField";
import { RetakeSheet } from "./RetakeSheet";
import { SaldosDelPago } from "./SaldosDelPago";
import { paymentDateFor, savedBalanceFor } from "../state/savedBalance";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { ProgressTrack } from "./ProgressTrack";
import { Cifra } from "./Cifra";
import { MontoQueCambia } from "./RollingMoney";
import { categoryOptions, feesCategoryId } from "./CardStatementForm";
import { Opcion } from "./HojaTarjeta";
import { DetailSheet, ProgressRow } from "./TaskPrimitives";
import { DomainPanel, PanelEmpty, PanelHeading } from "./ProductPrimitives";
import { monthLabelShort, withDate } from "../data/format";
import { Glifo } from "./Glifo";
import { EstadoTag } from "./EstadoTag";
import { LoanPlanChart } from "./LoanPlanChart";
import { HojaPie } from "./HojaPie";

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

/** El mes de la última cuota, contando desde la próxima fecha. */
const lastInstallmentMonth = (nextDueDate: string | undefined, months: number): string | undefined => {
  if (!nextDueDate) return undefined;
  const key = addMonths(nextDueDate, months - 1).slice(0, 7);
  return `${monthLabelShort(key)} de ${key.slice(0, 4)}`;
};

/** Los pagos registrados a un préstamo, del más reciente al más antiguo. */
const loanPayments = (doc: ProfileDocument, loanId: string) => doc.movements
  .filter((m) => m.deletedAt == null && m.kind === "transfer" && m.to.kind === "loan" && m.to.id === loanId)
  .sort((x, y) => compareISO(y.date, x.date));

/* El día y el mes no se separan al partir el renglón. */
const overdueLabel = (late: OverdueInstallments): string => {
  const since = `desde el ${withDate(dateLabel, late.dueOn).replaceAll(" ", "\u00a0")}`;
  return late.installments > 1 ? `${late.installments} cuotas ${since}` : since;
};

type LoanOf = NonNullable<ProfileDocument["loans"]>[number];
type LoanReadingOf = NonNullable<ReturnType<typeof loanReading>>;
type LoanScreen = { id: string; step: "detalle" | "pagar" | "editar" | "retirar" | "acuerdo" | "incumplido" | "anular" | "ajustar" } | null;

const nextPay = (reading: LoanReadingOf): number => Math.min(reading.balanceMinor, reading.nextDueMinor ?? reading.installmentMinor);

/* Deudas › Préstamos. La misma forma que Tarjetas (2026-12-23): arriba cuánto
 * debes y qué toca pagar, con su botón; la lista elige y el detalle se lee en
 * la página. Antes cada préstamo abría una hoja para ver su cuota, y desde ahí
 * otra para pagarla. */
export function LoansView({ doc, payId, onNotify }: { doc: ProfileDocument; /** El préstamo que se pidió pagar desde un aviso. */ payId?: string; onNotify?: (message: string, undo?: boolean) => void }) {
  const today = todayISO();
  const loans = (doc.loans ?? []).filter(live);
  const readings = loans.map((loan) => ({ loan, reading: loanReading(doc, loan.id, today)! })).filter((item) => item.reading);
  const [adding, setAdding] = useState(false);
  const [chosen, setChosen] = useState<string | null>(payId ?? null);
  const [screen, setScreen] = useState<LoanScreen>(payId ? { id: payId, step: "pagar" } : null);
  const currencies = [...new Set(loans.map((loan) => loan.currency))].sort((x, y) => Number(y === "PEN") - Number(x === "PEN"));
  const pending = readings.filter((item) => item.reading.balanceMinor > 0);
  const late = pending.filter((item) => item.reading.overdue).sort((x, y) => compareISO(x.reading.overdue!.dueOn, y.reading.overdue!.dueOn));
  const next = pending.filter((item) => !item.reading.overdue && item.reading.nextDueDate).sort((x, y) => compareISO(x.reading.nextDueDate!, y.reading.nextDueDate!));
  const first = late[0] ?? next[0];
  /* Abre en el préstamo que toca pagar, no en el primero que se registró. */
  const shown = readings.find((item) => item.loan.id === chosen) ?? first ?? readings[0];
  const onSheet = readings.find((item) => item.loan.id === screen?.id);
  const step = screen?.step;
  const inSheet = step === "pagar" || step === "editar" || step === "acuerdo" || step === "incumplido";
  const go = (id: string, to: NonNullable<LoanScreen>["step"]) => { setChosen(id); setScreen({ id, step: to }); };
  const close = () => setScreen(null);
  const select = (id: string) => {
    setChosen(id); setScreen(null);
    if (window.matchMedia?.("(min-width: 1180px)").matches) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.requestAnimationFrame(() => document.getElementById(`loan-${id}`)?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" }));
  };
  const sumBy = (items: typeof readings, pick: (reading: LoanReadingOf) => number) => currencies
    .map((currency) => [currency, items.filter((item) => item.loan.currency === currency).reduce((sum, item) => sum + pick(item.reading), 0)] as const)
    .filter(([, minor]) => minor > 0).map(([currency, minor]) => formatMoney(minor, currency)).join(" · ");
  const [mainCurrency, ...otherCurrencies] = currencies;
  const balanceIn = (currency: string) => formatMoney(readings.filter((item) => item.loan.currency === currency).reduce((sum, item) => sum + item.reading.balanceMinor, 0), currency);

  if (readings.length === 0) {
    return (
      <div className="domain-view loans-view" id="credit-panel" role="tabpanel" aria-label="Préstamos">
        <DomainPanel>
          <PanelHeading title="Tus préstamos" />
          <div className="panel-body">
            <PanelEmpty dibujo="barras" title="Sin préstamos" detail="Vehicular, hipotecario o personal: saldo, cuotas y fechas de pago." actionLabel="Nuevo préstamo" onAction={() => setAdding(true)} />
          </div>
        </DomainPanel>
        <DetailSheet open={adding} title="Nuevo préstamo" onClose={() => setAdding(false)}><LoanForm doc={doc} onDone={() => setAdding(false)} /></DetailSheet>
      </div>
    );
  }

  return (
    <div data-unico={readings.length === 1 ? "true" : undefined} className="domain-view loans-view is-lista-detalle" id="credit-panel" role="tabpanel" aria-label="Préstamos">
      <section className="cards-overview" aria-label="Tus préstamos">
        <div className="house-card cards-due">
          <div className="cards-due-head">
            <span className="house-eyebrow">Deuda en préstamos</span>
            <strong className="task-block-value"><Cifra texto={balanceIn(mainCurrency!)} /></strong>
            {otherCurrencies.map((currency) => <span key={currency} className="vence-otra">+ {balanceIn(currency)}</span>)}
          </div>
          <dl className="vence-estados">
            {late.length > 0 && <div className="is-overdue"><dt>Vencido</dt><dd>{sumBy(late, (reading) => reading.overdue!.amountMinor)}</dd><dd className="is-nota">desde el {withDate(dateLabel, late[0]!.reading.overdue!.dueOn)}</dd></div>}
            {(() => {
              /* La próxima fecha, también la de un préstamo con atraso: el
                 atraso no la cancela. */
              const coming = pending.filter((item) => item.reading.nextDueDate).sort((x, y) => compareISO(x.reading.nextDueDate!, y.reading.nextDueDate!));
              const on = coming[0]?.reading.nextDueDate;
              return on ? <div><dt>Próximo pago</dt><dd>{sumBy(coming.filter((item) => item.reading.nextDueDate === on), nextPay)}</dd><dd className="is-nota">el {withDate(dateLabel, on)}</dd></div>
                : late.length === 0 ? <div><dt>Próximo pago</dt><dd className="is-nota">Todo pagado</dd></div> : null;
            })()}
          </dl>
          {first && <button type="button" className="button-primary cards-due-pay" onClick={() => go(first.loan.id, "pagar")} aria-haspopup="dialog">Pagar {first.loan.name}</button>}
        </div>

        <div className="house-card deuda-lista">
          <header>
            <h2>{loans.some((loan) => loan.agreement) ? "Préstamos y acuerdos" : "Tus préstamos"}</h2>
            <button id="new-loan" type="button" className="pill-button" onClick={() => setAdding(true)} aria-haspopup="dialog"><IconAdd size={15} aria-hidden="true" /> Nuevo préstamo</button>
          </header>
          <ul className="task-row-list loan-list">
            {readings.map(({ loan, reading }) => (
              <ProgressRow key={loan.id}
                glyph={<Glifo emoji={loan.emoji} fallback={<IconDebt size={16} />} />}
                name={loan.name}
                detail={loan.lenderName}
                amount={formatMoney(reading.balanceMinor, loan.currency)}
                percent={reading.progress * 100}
                barLabel={`${Math.round(reading.progress * 100)}% pagado`}
                selected={shown?.loan.id === loan.id}
                meta={loan.agreement ? agreementMeta(doc, loan, reading, today)
                  : reading.balanceMinor <= 0 ? ["pagado"]
                  : reading.overdue ? [<><EstadoTag estado="vencido" /> {overdueLabel(reading.overdue)}</>]
                  : reading.nextDueDate ? [`${formatMoney(nextPay(reading), loan.currency)} el ${withDate(dateLabel, reading.nextDueDate)}`] : []}
                onOpen={() => select(loan.id)} />
            ))}
          </ul>
        </div>
      </section>

      {shown && (
        <DomainPanel className="deuda-detalle" id={`loan-${shown.loan.id}`} aria-label={shown.loan.name}>
          <div className="panel-body">
            {shown.loan.agreement ? (
              <>
                <LoanHead loan={shown.loan} />
                <AgreementDetail doc={doc} loan={shown.loan} reading={shown.reading} confirming={screen?.id === shown.loan.id && (step === "retirar" || step === "anular") ? step : undefined}
                  onStep={(to) => go(shown.loan.id, to)}
                  onVoided={() => { close(); setChosen(null); onNotify?.("Acuerdo anulado. La deuda volvió a la tarjeta.", true); }}
                  onRemoved={() => { close(); setChosen(null); }} />
              </>
            ) : (
              <LoanDetail key={shown.loan.id} doc={doc} loan={shown.loan} reading={shown.reading} confirming={screen?.id === shown.loan.id && step === "retirar"}
                onPay={() => go(shown.loan.id, "pagar")}
                onEdit={() => go(shown.loan.id, "editar")}
                onRetake={() => go(shown.loan.id, "ajustar")}
                onRemove={() => go(shown.loan.id, "retirar")}
                onCancelRemove={close}
                onRemoved={() => { close(); setChosen(null); }} />
            )}
          </div>
        </DomainPanel>
      )}

      {shown && !shown.loan.agreement && shown.reading.nextDueDate && (
        <LoanPlanChart key={`plan-${shown.loan.id}`} name={shown.loan.name} currency={shown.loan.currency} balanceMinor={shown.reading.balanceMinor} installmentMinor={shown.reading.installmentMinor}
          annualRatePercent={shown.reading.annualRatePercent} nextDueDate={shown.reading.nextDueDate} />
      )}

      <DetailSheet open={adding} title="Nuevo préstamo" onClose={() => setAdding(false)}><LoanForm doc={doc} onDone={() => setAdding(false)} /></DetailSheet>

      <RetakeSheet doc={doc} open={Boolean(onSheet) && step === "ajustar"} only={onSheet ? { kind: "loan", id: onSheet.loan.id } : null} onClose={close} onDone={(message) => onNotify?.(message, true)} />

      <DetailSheet open={Boolean(onSheet && inSheet)} onClose={close}
        title={!onSheet ? "" : step === "acuerdo" ? "Nuevo acuerdo" : step === "incumplido" ? "Acuerdo incumplido" : step === "editar" ? `Editar ${onSheet.loan.name}` : `Pagar ${onSheet.loan.name}`}>
        {onSheet && step === "pagar" && <LoanPaymentForm key={onSheet.loan.id} doc={doc} loan={onSheet.loan} reading={onSheet.reading} onDone={(message) => { close(); onNotify?.(message, true); }} />}
        {onSheet && step === "editar" && <LoanForm doc={doc} loan={onSheet.loan} onDone={close} />}
        {onSheet && step === "acuerdo" && <AgreementForm doc={doc} loan={onSheet.loan} onDone={(message) => { close(); onNotify?.(message, true); }} />}
        {onSheet && step === "incumplido" && <AgreementBreakForm loan={onSheet.loan} balanceMinor={onSheet.reading.balanceMinor} onDone={(message) => { close(); onNotify?.(message, true); }} />}
      </DetailSheet>
    </div>
  );
}

function LoanHead({ loan }: { loan: LoanOf }) {
  return (
    <header className="prestamo-cabeza">
      <span className="task-row-glyph" aria-hidden="true"><Glifo emoji={loan.emoji} fallback={<IconDebt size={16} />} /></span>
      <div><h2>{loan.name}</h2>{loan.lenderName && <span>{loan.lenderName}</span>}</div>
    </header>
  );
}

function agreementMeta(doc: ProfileDocument, loan: LoanOf, reading: LoanReadingOf, today: string) {
  const state = agreementReading(doc, loan.id, today);
  if (!state) return [];
  if (state.completed) return ["pagado", ...(loan.agreement?.certificateOn ? [] : ["constancia pendiente"])];
  const late = reading.overdue;
  return [
    ...(state.stage.form === "roto" ? [<span className="loan-warning">acuerdo incumplido</span>]
      : late ? [<><EstadoTag estado="vencido" /> {late.installments > 1 ? `${late.installments} pagos ` : ""}desde el {withDate(dateLabel, late.dueOn)}</>]
      : reading.nextDueDate ? [`${formatMoney(reading.nextDueMinor ?? 0, loan.currency)} el ${withDate(dateLabel, reading.nextDueDate)}`] : []),
    ...(state.stage.form === "cuotas" ? [`${reading.monthsRemaining} ${reading.monthsRemaining === 1 ? "pago pendiente" : "pagos pendientes"}`] : [])
  ];
}

function LoanDetail({ doc, loan, reading, confirming, onPay, onEdit, onRetake, onRemove, onCancelRemove, onRemoved }: {
  doc: ProfileDocument; loan: LoanOf; reading: LoanReadingOf; confirming: boolean;
  onPay: () => void; onEdit: () => void; onRetake: () => void; onRemove: () => void; onCancelRemove: () => void; onRemoved: () => void;
}) {
  const percent = Math.round(reading.progress * 100);
  const received = loanDisbursement(doc, loan.id);
  const receivedMinor = received ? received.amountToMinor ?? received.amountMinor : 0;
  const receivedIn = received ? doc.accounts.find((account) => account.id === received.to.id)?.name : undefined;
  const money = (minor: number) => formatMoney(minor, loan.currency);
  const payments = loanPayments(doc, loan.id);
  /* Los pagos de más de dos cuotas dicen qué hicieron, y el último se corrige. */
  const prepayments = loanPrepayments(doc, loan.id);
  const lastPrepayment = payments.slice(0, 6).find((payment) => prepayments.has(payment.id));
  const [changingType, setChangingType] = useState(false);
  const endsOn = reading.monthsRemaining ? lastInstallmentMonth(reading.nextDueDate, reading.monthsRemaining) : undefined;
  return (
    <section className="loan-detail">
      <LoanHead loan={loan} />
      <div className="prestamo-saldo">
        <span>Saldo</span>
        <strong><MontoQueCambia text={money(reading.balanceMinor)} cifra /></strong>
        <ProgressTrack label={`Avance de ${loan.name}`} percent={percent} color="var(--color-data-income)" valueText={`${percent}% pagado`} />
        <small><b>{percent}% pagado</b>{reading.paidMinor > 0 ? `, ${money(reading.paidMinor)}` : ""}</small>
      </div>
      <dl className="prestamo-cifras">
        {reading.overdue && <div className="is-overdue"><dt>Vencido</dt><dd>{money(reading.overdue.amountMinor)}</dd><dd className="is-nota">{reading.overdue.installments} {reading.overdue.installments === 1 ? "cuota" : "cuotas"} desde el {withDate(dateLabel, reading.overdue.dueOn)}</dd></div>}
        <div><dt>Cuota mensual</dt><dd>{money(reading.installmentMinor)}</dd><dd className="is-nota">{reading.nextDueDate && reading.balanceMinor > 0 ? `próxima el ${withDate(dateLabel, reading.nextDueDate)}` : "sin pagos pendientes"}</dd></div>
        {/* Cuando no se amortiza, se dice POR QUÉ con los dos números que lo
            explican: el interés de un mes al lado de la cuota. */}
        <div className={reading.monthsRemaining == null ? "is-overdue" : undefined}><dt>Plazo restante</dt><dd>{monthsLabel(reading.monthsRemaining)}</dd>
          <dd className="is-nota">{reading.monthsRemaining == null && reading.monthlyInterestMinor != null ? `el interés de un mes es ${money(reading.monthlyInterestMinor)}` : endsOn ? `última cuota en ${endsOn}` : ""}</dd></div>
        {reading.annualRatePercent != null && <div><dt>Tasa anual (TEA)</dt><dd>{reading.annualRatePercent}%</dd></div>}
      </dl>
      {reading.overdue && !confirming && <p className="detail-note">Según tus pagos registrados. Si ya pagaste, registra el pago o corrige el saldo en Ajustar saldo.</p>}
      {confirming ? (
        <InlineDeleteConfirmation
          ariaLabel={`Confirmar retiro de ${loan.name}`}
          title="¿Retirar este préstamo?"
          detail={reading.balanceMinor > 0
            ? "Tiene saldo pendiente. Registra primero los pagos."
            : "El préstamo está pagado. Su historial se conserva."}
          confirmLabel="Retirar préstamo"
          onCancel={onCancelRemove}
          onConfirm={() => { if (store.removeLoan(loan.id)) onRemoved(); else return motivoDelRechazo("No se pudo retirar el préstamo."); }}
        />
      ) : (
        /* Las tres acciones en una fila: con «Retirar» aparte, la lista de al
           lado se estiraba 170 px vacíos (2026-12-23). */
        <div className="prestamo-acciones">
          <button className="button-secondary is-danger" type="button" onClick={onRemove}><IconDelete size={15} aria-hidden="true" /> Retirar préstamo</button>
          <button className="button-secondary" type="button" onClick={onEdit} aria-haspopup="dialog">Editar préstamo</button>
          <button className="button-secondary" type="button" onClick={onRetake} aria-haspopup="dialog">Ajustar saldo</button>
          {reading.balanceMinor > 0 && <button className="button-primary" type="button" onClick={onPay} aria-haspopup="dialog">Registrar pago</button>}
        </div>
      )}
      {received && <dl className="cost-figures">
        <div><dt>Monto recibido</dt><dd>{money(receivedMinor)} en {receivedIn ?? "una cuenta retirada"}</dd></div>
        {loan.openingBalanceMinor > receivedMinor && <div><dt>Costo del préstamo</dt><dd>{money(loan.openingBalanceMinor - receivedMinor)}</dd></div>}
      </dl>}
      {payments.length > 0 && (
        <section className="prestamo-pagos" aria-label={`Últimos pagos de ${loan.name}`}>
          <h3>Últimos pagos</h3>
          <dl className="cost-figures">{payments.slice(0, 6).map((payment) => <div key={payment.id}><dt>{withDate(dateLabel, payment.date)}{prepayments.has(payment.id) && <small>{prepayments.get(payment.id) === "anticipado" ? "Pago anticipado, reduce el capital" : "Adelanto de cuotas"}</small>}</dt><dd>{money(payment.kind === "transfer" ? payment.amountToMinor ?? payment.amountMinor : payment.amountMinor)}</dd></div>)}</dl>
          {lastPrepayment && <button type="button" className="button-secondary" onClick={() => setChangingType(true)} aria-haspopup="dialog">Cambiar tipo de pago</button>}
          <DetailSheet open={changingType} title="Cambiar tipo de pago" onClose={() => setChangingType(false)}>
            {lastPrepayment && <LoanPaymentTypeForm doc={doc} loan={loan} payment={lastPrepayment} current={prepayments.get(lastPrepayment.id)!} onDone={() => setChangingType(false)} />}
          </DetailSheet>
        </section>
      )}
    </section>
  );
}

type LoanPaymentType = "anticipado" | "adelanto";

/** Qué hace con las cuotas un pago de más de dos (DEU-15). */
function LoanPaymentTypes({ doc, loan, amountMinor, date, value, onPick }: { doc: ProfileDocument; loan: LoanOf; amountMinor: number; date: string; value: LoanPaymentType; onPick: (value: LoanPaymentType) => void }) {
  const id = useId();
  const split = splitLoanPayment(doc, loan.id, { amountMinor, date });
  const next = loanReading(doc, loan.id, date)?.nextDueDate;
  const covers = [split.lateMinor > 0 ? "lo vencido" : "", split.periodMinor > 0 && next ? `la cuota del ${withDate(dateLabel, next)}` : split.periodMinor > 0 ? "la cuota del periodo" : ""].filter(Boolean).join(" y ");
  const ahead = Math.floor((amountMinor - split.lateMinor) / loan.installmentMinor);
  const restMinor = amountMinor - split.lateMinor - ahead * loan.installmentMinor;
  return (
    <section className="hoja-bloque">
      <h3 id={id}>Tipo de pago</h3>
      <div className="hoja-opciones" role="radiogroup" aria-labelledby={id}>
        <Opcion on={value === "anticipado"} onPick={() => onPick("anticipado")} title="Pago anticipado" hint={covers ? `Cubre ${covers}, y el resto reduce el capital` : "Reduce el capital"} />
        <Opcion on={value === "adelanto"} onPick={() => onPick("adelanto")} title="Adelanto de cuotas" hint={`Cubre ${split.lateMinor > 0 ? "lo vencido y " : ""}${ahead} cuotas siguientes${restMinor > 0 ? ` y ${formatMoney(restMinor, loan.currency)} de la próxima` : ""}`} />
      </div>
    </section>
  );
}

function LoanPaymentTypeForm({ doc, loan, payment, current, onDone }: { doc: ProfileDocument; loan: LoanOf; payment: ProfileDocument["movements"][number]; current: LoanPaymentType; onDone: () => void }) {
  const [value, setValue] = useState(current);
  const amountMinor = payment.kind === "transfer" ? payment.amountToMinor ?? payment.amountMinor : payment.amountMinor;
  /* Se lee sin este pago: con él, sus cuotas ya figuran cubiertas. */
  const before = useMemo(() => ({ ...doc, movements: doc.movements.filter((m) => m.id !== payment.id) }), [doc, payment.id]);
  return (
    <form className="hoja-tarjeta" onSubmit={(event) => { event.preventDefault(); if (value === current || store.setLoanPaymentType(payment.id, value)) onDone(); }}>
      <div className="hoja-efecto-fila"><span>Pago del {withDate(dateLabel, payment.date)}</span><strong>{formatMoney(amountMinor, loan.currency)}</strong></div>
      <LoanPaymentTypes doc={before} loan={loan} amountMinor={amountMinor} date={payment.date} value={value} onPick={setValue} />
      <HojaPie><button className="button-primary" type="submit">Guardar</button></HojaPie>
    </form>
  );
}

type LoanPayChoice = "late" | "next" | "all" | "other";

/* La misma hoja que pagar una tarjeta: el monto arriba, qué se paga como
 * opción, el saldo que queda y la cuenta. */
export function LoanPaymentForm({ doc, loan, reading, onDone }: { doc: ProfileDocument; loan: LoanOf; reading: LoanReadingOf; onDone: (message: string) => void }) {
  const formId = useId();
  const amountId = `${formId}-amount`;
  const accounts = accountViews(doc).filter((account) => account.currency === loan.currency);
  const payments = loanPayments(doc, loan.id);
  /* La cuenta del último pago a este préstamo; si no hay, la primera. */
  const lastFrom = payments.map((payment) => payment.kind === "transfer" && payment.from.kind === "account" ? payment.from.id : "").find(Boolean);
  const [fromId, setFromId] = useState(accounts.find((account) => account.id === lastFrom)?.id ?? accounts[0]?.id ?? "");
  const options = [
    ...(reading.overdue ? [{ key: "late" as LoanPayChoice, title: "Pagar lo vencido", minor: Math.min(reading.overdue.amountMinor, reading.balanceMinor), hint: `${reading.overdue.installments} ${reading.overdue.installments === 1 ? "cuota" : "cuotas"} desde el ${withDate(dateLabel, reading.overdue.dueOn)}` }] : []),
    ...(nextPay(reading) > 0 ? [{ key: "next" as LoanPayChoice, title: loan.agreement ? "Próximo pago" : "Una cuota", minor: nextPay(reading), hint: reading.overdue && !loan.agreement ? "Cubre la más antigua" : reading.nextDueDate ? `Vence el ${withDate(dateLabel, reading.nextDueDate)}` : undefined }] : []),
    ...(loan.agreement ? [] : [{ key: "all" as LoanPayChoice, title: "Saldo total", minor: reading.balanceMinor, hint: "Cancela el préstamo" }]),
    { key: "other" as LoanPayChoice, title: "Otro monto", minor: undefined, hint: undefined }
  ];
  const [choice, setChoice] = useState<LoanPayChoice>(options[0]!.key);
  const [amount, setAmount] = useState(options[0]!.minor != null ? (options[0]!.minor / 100).toFixed(2) : "");
  const [date, setDate] = useState(() => paymentDateFor(doc, { kind: "loan", id: loan.id }, reading.overdue?.dueOn));
  const [dateError, setDateError] = useState<string>();
  const [inBalance, setInBalance] = useState(false);
  const saved = savedBalanceFor(doc, { kind: "loan", id: loan.id }, fromId, date, inBalance);
  const [error, setError] = useState<string | undefined>(undefined);
  const typedMinor = parseMoneyToMinor(amount, loan.currency) ?? 0;
  /* Más que el saldo no es deuda: o el monto está mal, o el banco cobró
     intereses o comisiones, y entonces son un gasto (DEU-22). */
  const overMinor = saved.debtKept ? 0 : Math.max(0, typedMinor - reading.balanceMinor);
  const [overAs, setOverAs] = useState<"gasto" | "">("");
  const [overError, setOverError] = useState<string>();
  /* De dos cuotas para arriba el banco lo toma como pago anticipado, salvo que
     se le pida adelantar cuotas (DEU-15). */
  const prepays = !saved.debtKept && Boolean(date) && typedMinor > 0 && typedMinor < reading.balanceMinor && splitLoanPayment(doc, loan.id, { amountMinor: typedMinor, date }).kind === "anticipado";
  const [type, setType] = useState<LoanPaymentType>("anticipado");
  const [schedule, setSchedule] = useState<"numero" | "monto">("numero");
  const [newInstallment, setNewInstallment] = useState("");
  const [installmentError, setInstallmentError] = useState<string>();
  /* La última cuota con el pago puesto y sin él: lo que decide cada cronograma. */
  // Lo vencido lo cubre este mismo pago: contarlo como cuotas por venir corría la última.
  const monthsAhead = loanPlan(reading.balanceMinor - (reading.overdue?.amountMinor ?? 0), monthlyRateFromAnnual(reading.annualRatePercent ?? 0), loan.installmentMinor)?.months;
  const endBefore = monthsAhead ? lastInstallmentMonth(reading.nextDueDate, monthsAhead) : undefined;
  const endAfter = useMemo(() => {
    if (!prepays || !fromId) return undefined;
    const after = loanReadingWithPayment(doc, loan.id, { amountMinor: typedMinor, date, accountId: fromId });
    return after?.monthsRemaining ? lastInstallmentMonth(after.nextDueDate, after.monthsRemaining) : undefined;
  }, [prepays, fromId, doc, typedMinor, date, loan.id]);
  const changesInstallment = prepays && type === "anticipado" && schedule === "monto";

  const pick = (option: (typeof options)[number]) => {
    setChoice(option.key); setError(undefined);
    if (option.minor != null) setAmount((option.minor / 100).toFixed(2));
    else { setAmount(""); window.requestAnimationFrame(() => document.getElementById(amountId)?.focus()); }
  };
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!fromId) { setError(`No hay una cuenta en ${loan.currency === "USD" ? "dólares" : "soles"} desde la que pagar.`); return; }
    if (typedMinor <= 0) { setError("Ingresa un monto mayor que cero."); focusFirstInvalid(event.currentTarget); return; }
    if (!date) { setDateError("Elige la fecha del pago."); focusFirstInvalid(event.currentTarget); return; }
    if (overMinor > 0 && !overAs) { setOverError("Elige el destino del exceso."); focusFirstInvalid(event.currentTarget); return; }
    const installmentMinor = changesInstallment ? parseMoneyToMinor(newInstallment, loan.currency) ?? 0 : undefined;
    if (installmentMinor != null && (installmentMinor <= 0 || installmentMinor >= loan.installmentMinor)) {
      setInstallmentError(`Ingresa una cuota menor que ${formatMoney(loan.installmentMinor, loan.currency)}.`); focusFirstInvalid(event.currentTarget); return;
    }
    // A loan payment is an ordinary transfer, the same shape that pays a card.
    const done = store.payLoan({
      kind: "transfer",
      amountMinor: typedMinor - overMinor,
      date,
      note: `Pago ${loan.name}`,
      from: { kind: "account", id: fromId },
      to: { kind: "loan", id: loan.id },
      ...(saved.sameDay && inBalance ? { inBalance: true } : {}),
      ...(prepays && type === "adelanto" ? { excessTo: "next" as const } : {})
    }, { ...(overMinor > 0 ? { over: { amountMinor: overMinor, categoryId: feesCategoryId(doc) } } : {}), ...(installmentMinor != null ? { installmentMinor } : {}) });
    if (!done) { setError(store.getSnapshot().notice?.message ?? "No se pudo registrar el pago."); return; }
    onDone(`Pagaste ${formatMoney(typedMinor, loan.currency)} de ${loan.name}.`);
  };

  return (
    <form className="inline-category-form loan-payment-form hoja-tarjeta" onSubmit={submit}>
      <div className={`hoja-monto ${error ? "is-error" : ""}`.trim()}>
        <label htmlFor={amountId}>Monto a pagar</label>
        <span className="hoja-monto-cifra">
          <b aria-hidden="true">{simboloDeMoneda(loan.currency)}</b>
          <input id={amountId} inputMode="decimal" autoComplete="off" value={amount} style={{ "--largo": `${Math.max(4, amount.length)}ch` } as CSSProperties} placeholder="0.00"
            onChange={(event) => { setAmount(event.target.value); setChoice("other"); setError(undefined); }}
            aria-label={`Monto del pago de ${loan.name}`} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-error` : undefined} />
        </span>
        <FieldError id={`${formId}-error`}>{error}</FieldError>
      </div>
      <div className="hoja-opciones" role="radiogroup" aria-label="Tipo de pago">
        {options.map((option) => <Opcion key={option.key} on={choice === option.key} onPick={() => pick(option)} title={option.title} hint={option.hint} figure={option.minor != null ? formatMoney(option.minor, loan.currency) : undefined} />)}
      </div>
      {typedMinor > 0 && reading.balanceMinor > 0 && !saved.debtKept && (
        <section className="hoja-efecto" aria-label="Saldo con el pago" aria-live="polite">
          <div className="hoja-efecto-fila"><span>{typedMinor > reading.balanceMinor ? "Exceso" : "Saldo después"}</span><strong>{formatMoney(Math.abs(reading.balanceMinor - typedMinor), loan.currency)}</strong></div>
          <div className="hoja-barra" aria-hidden="true"><i style={{ inlineSize: `${Math.min(100, (typedMinor / reading.balanceMinor) * 100)}%` }} /></div>
        </section>
      )}
      {overMinor > 0 && (
        <section className="hoja-bloque">
          <h3 id={`${formId}-over`}>Destino del exceso</h3>
          <div className="hoja-opciones" role="radiogroup" aria-labelledby={`${formId}-over`}>
            <Opcion on={false} onPick={() => pick(options.find((option) => option.key === "all") ?? { key: "other", title: "", minor: reading.balanceMinor, hint: undefined })} title="Corregir al saldo total" figure={formatMoney(reading.balanceMinor, loan.currency)} />
            <Opcion on={overAs === "gasto"} onPick={() => { setOverAs("gasto"); setOverError(undefined); }} title="Intereses o comisiones" hint={`Se registra como gasto en ${categoryOptions(doc).find((option) => option.value === feesCategoryId(doc))?.label ?? "gastos"}`} figure={formatMoney(overMinor, loan.currency)} />
          </div>
          <FieldError id={`${formId}-over-error`}>{overError}</FieldError>
        </section>
      )}
      {prepays && <LoanPaymentTypes doc={doc} loan={loan} amountMinor={typedMinor} date={date} value={type} onPick={setType} />}
      {prepays && type === "anticipado" && (
        <section className="hoja-bloque">
          <h3 id={`${formId}-schedule`}>Cambio en el cronograma</h3>
          <div className="hoja-opciones" role="radiogroup" aria-labelledby={`${formId}-schedule`}>
            <Opcion on={schedule === "numero"} onPick={() => setSchedule("numero")} title="Reducir el número de cuotas" hint={endAfter ? `Última cuota en ${endAfter}` : undefined} />
            <Opcion on={schedule === "monto"} onPick={() => setSchedule("monto")} title="Reducir el monto de la cuota" hint={endBefore ? `Última cuota en ${endBefore}` : undefined} />
          </div>
          {changesInstallment && (
            <label className={`field ${installmentError ? "is-error" : ""}`}><span>Nueva cuota mensual</span>
              <span className="input-affix"><b>{simboloDeMoneda(loan.currency)}</b><input inputMode="decimal" autoComplete="off" value={newInstallment} placeholder="0.00" onChange={(event) => { setNewInstallment(event.target.value); setInstallmentError(undefined); }} aria-invalid={Boolean(installmentError)} aria-describedby={installmentError ? `${formId}-installment-error` : undefined} /></span>
              <small className="field-hint">Figura en el nuevo cronograma del banco.</small>
              <FieldError id={`${formId}-installment-error`}>{installmentError}</FieldError>
            </label>
          )}
        </section>
      )}
      <div className="hoja-par">
        <label className="field"><span>Cuenta de origen</span>
          <Select value={fromId} onChange={(value) => { setFromId(value); setError(undefined); }} ariaLabel={`Cuenta de origen del pago de ${loan.name}`} options={accounts.map((account) => ({ value: account.id, label: account.name }))} />
        </label>
        <div className={`field ${dateError ? "is-error" : ""}`.trim()}><span>Fecha del pago</span><DateField value={date} onChange={(value) => { setDate(value); setDateError(undefined); }} ariaLabel={`Fecha del pago de ${loan.name}`} invalid={Boolean(dateError)} describedBy={dateError ? `${formId}-date-error` : undefined} /><FieldError id={`${formId}-date-error`}>{dateError}</FieldError></div>
      </div>
      <SaldosDelPago saved={saved} inBalance={inBalance} onInBalance={setInBalance} account={accounts.find((account) => account.id === fromId)} leftMinor={typedMinor}
        debt={{ name: `Saldo de ${loan.name}`, minor: reading.balanceMinor, currency: loan.currency }} paidMinor={typedMinor - overMinor} />
      <HojaPie><button className="button-primary" type="submit">Registrar pago</button></HojaPie>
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
  const [dueDay, setDueDay] = useState(loan ? String(loan.dueDay) : "");
  const [rate, setRate] = useState(loan?.annualRatePercent != null ? String(loan.annualRatePercent) : "");
  /* El costo se anota de UNA de dos maneras (Gonzalo, 2026-12-13: «a veces no
     tengo el interés, solo el monto que voy a tener que devolver»): con la
     tasa, o con el total a devolver. Nunca las dos, porque el interés se
     sumaría encima de un total que ya lo trae. Un préstamo con tasa abre en
     «Tasa anual»; uno sin ella, y uno nuevo, en «Total por devolver». */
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
      balance: balanceMinor != null && balanceMinor > 0 ? undefined : costBy === "total" ? "Ingresa el total por devolver." : "Ingresa el saldo pendiente actual.",
      receivedIn: receivedIn === "" ? "Elige la cuenta de destino, o \"Sin cuenta de destino\"."
        : receivesIntoAccount && !currencyAccounts.some((account) => account.id === receivedIn) ? `Elige una cuenta en ${currency}.`
        : undefined,
      receivedAmount: !receivesIntoAccount ? undefined
        : receivedMinor == null || receivedMinor <= 0 ? "Ingresa un monto mayor que cero."
        : balanceMinor != null && receivedMinor > balanceMinor && compareISO(disbursement?.date ?? openingAsOf, openingAsOf) >= 0 ? (costBy === "total" ? "El monto recibido no puede superar el total por devolver." : "El monto recibido no puede superar la deuda.")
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
      {!(loan && loanHasPayments(doc, loan.id)) && <label className="field">
        <span>Moneda</span>
        <Select value={currency} onChange={setCurrency} ariaLabel="Moneda del préstamo" options={[{ value: "PEN", label: "Soles (PEN)" }, { value: "USD", label: "Dólares (USD)" }]} />
      </label>}
      <div className="field">
        <span id={`${formId}-cost-label`}>Dato del costo</span>
        <div className="scope-chips" role="radiogroup" aria-labelledby={`${formId}-cost-label`}>
          {([["total", "Total por devolver"], ["rate", "Tasa anual"]] as const).map(([key, label]) => (
            <button key={key} type="button" role="radio" aria-checked={costBy === key} className={`scope-chip ${costBy === key ? "is-on" : ""}`.trim()}
              onClick={() => { setCostBy(key); setErrors((c) => ({ ...c, balance: undefined, rate: undefined })); }}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <label className={`field ${errors.balance ? "is-error" : ""}`}>
        <span>{costBy === "total"
          ? (loan ? "Saldo inicial" : "Total por devolver")
          : (loan ? "Saldo inicial" : "Saldo pendiente")}</span>
        <span className="input-affix"><b>{simboloDeMoneda(currency)}</b>
          <input inputMode="decimal" value={balance} onChange={(e) => { setBalance(e.target.value); setErrors((c) => ({ ...c, balance: undefined })); }} placeholder="0.00" aria-label={loan ? "Saldo inicial del préstamo" : "Saldo pendiente del préstamo"} aria-invalid={Boolean(errors.balance)} aria-describedby={errors.balance ? `${formId}-balance-error` : undefined} />
        </span>
        {loan && <small className="field-hint">Saldo de hoy: {formatMoney(loanReading(doc, loan.id)?.balanceMinor ?? 0, loan.currency)}</small>}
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
        <span>Cuenta de destino</span>
        <Select
          value={receivedIn}
          onChange={(value) => { setReceivedIn(value); setErrors((c) => ({ ...c, receivedIn: undefined })); }}
          ariaLabel="Cuenta de destino del préstamo"
          placeholder="Elige una cuenta"
          invalid={Boolean(errors.receivedIn)}
          describedBy={errors.receivedIn ? `${formId}-received-in-error` : undefined}
          options={[
            ...currencyAccounts.map((account) => ({ value: account.id, label: account.name, emoji: account.emoji })),
            { value: NO_ACCOUNT, label: "Sin cuenta de destino" }
          ]}
        />
        <FieldError id={`${formId}-received-in-error`}>{errors.receivedIn}</FieldError>
      </label>
      {receivesIntoAccount && (
        <label className={`field ${errors.receivedAmount ? "is-error" : ""}`}>
          <span>{costBy === "total" ? "Monto recibido" : <>Monto que recibiste <small>si es distinto del saldo</small></>}</span>
          <span className="input-affix"><b>{simboloDeMoneda(currency)}</b>
            <input inputMode="decimal" value={receivedAmount} onChange={(e) => { setReceivedAmount(e.target.value); setErrors((c) => ({ ...c, receivedAmount: undefined })); }} placeholder={balance || "0.00"} aria-label="Monto que recibiste del préstamo" aria-invalid={Boolean(errors.receivedAmount)} aria-describedby={errors.receivedAmount ? `${formId}-received-amount-error` : undefined} />
          </span>
          {extraMinor != null && extraMinor > 0 && <small className="field-hint">{`Costo del préstamo: ${formatMoney(extraMinor, currency)}.`}</small>}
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
        <input inputMode="numeric" value={dueDay} placeholder="Día" onChange={(e) => { setDueDay(e.target.value); setErrors((c) => ({ ...c, dueDay: undefined })); }} aria-label="Día de pago del préstamo" aria-invalid={Boolean(errors.dueDay)} aria-describedby={errors.dueDay ? `${formId}-dueday-error` : undefined} />
        <FieldError id={`${formId}-dueday-error`}>{errors.dueDay}</FieldError>
      </label>
      <div className="field">
        <span>{loan ? "Fecha del saldo inicial" : "Fecha del saldo"}</span>
        <DateField value={openingAsOf} onChange={setOpeningAsOf} ariaLabel={loan ? "Fecha del saldo inicial" : "Fecha del saldo pendiente"} />
      </div>
      <OverdueFields label="Cuotas vencidas" debts={{ [currency]: typedBalance ?? 0 }} draft={overdue} onChange={(draft) => { setOverdue(draft); setOverdueError(undefined); }} error={overdueError} />
      <HojaPie><button className="button-primary" type="submit">{loan ? "Guardar" : "Crear préstamo"}</button></HojaPie>
    </form>
  );
}
