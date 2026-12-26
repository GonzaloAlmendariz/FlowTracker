/* Acuerdo por una deuda vencida (ADR-0013): registrarlo desde la tarjeta, seguir
 * sus pagos y guardar la constancia. Los montos y las fechas son los del papel
 * que entrega el banco; la app no propone descuentos ni calcula cuotas. */
import { publishAviso } from "../account/session";
import { useId, useState, type FormEvent } from "react";
import type { AgreementDue, AgreementStage, Loan, ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { addMonths, compareISO, dayInMonthOf, dayOfMonth, todayISO } from "../data/dates";
import { dayMonthMaybeYear, withDate } from "../data/format";
import { agreementReading, agreementSources, cardCurrencies, cardDebt, type AgreementDueState, type LoanReading } from "../data/selectors";
import { dateLabel } from "../state/display";
import { motivoDelRechazo, store } from "../state/useStore";
import { IconDelete } from "../visual-kit/icons";
import { AttachmentField } from "./AttachmentField";
import { DateField } from "./DateField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Opcion } from "./HojaTarjeta";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { SwitchRow } from "./ProductPrimitives";
import { Cifra } from "./Cifra";
import { AgreementRoute } from "./DebtPieces";
import { ProgressTrack } from "./ProgressTrack";
import { Select } from "./Select";
import { HojaPie } from "./HojaPie";

const asText = (minor: number) => (minor / 100).toFixed(2);
const noticeOr = (fallback: string) => store.getSnapshot().notice?.message ?? fallback;
const MAX_CUOTAS = 360;
const FILAS = 6;

function MoneyInput({ label, currency, value, onChange, error, optional }: {
  label: string; currency: string; value: string; onChange: (value: string) => void; error?: string; optional?: boolean;
}) {
  const id = useId();
  return (
    <label className={`field ${error ? "is-error" : ""}`.trim()}>
      <span>{label}{optional && <> <small>opcional</small></>}</span>
      <span className="input-affix"><b>{simboloDeMoneda(currency)}</b>
        <input inputMode="decimal" autoComplete="off" placeholder="0.00" value={value} onChange={(event) => onChange(event.target.value)}
          aria-label={label} aria-invalid={Boolean(error)} aria-describedby={error ? id : undefined} />
      </span>
      <FieldError id={id}>{error}</FieldError>
    </label>
  );
}

type Errors = Partial<Record<"owed" | "installment" | "count" | "initial" | "initialOn" | "first" | "amount" | "payBy" | "rate" | "form", string>>;

/** Con `cardId`, un acuerdo nuevo que toma la deuda de esa tarjeta. Con `loan`,
 *  uno que reemplaza al anterior. */
export function AgreementForm({ doc, cardId, loan, onDone }: { doc: ProfileDocument; cardId?: string; loan?: Loan; onDone: (message: string) => void }) {
  const today = todayISO();
  const formId = useId();
  const card = doc.creditCards.find((item) => item.id === cardId);
  const lanes = card ? cardCurrencies(card).filter((lane) => cardDebt(doc, card.id, undefined, lane) > 0) : [];
  const [currency, setCurrency] = useState(loan?.currency ?? lanes[0] ?? "PEN");
  const [also, setAlso] = useState<string[]>([]);
  const others = card ? doc.creditCards.filter((item) => item.id !== card.id && item.deletedAt == null && !item.archived
    && cardCurrencies(item).includes(currency) && cardDebt(doc, item.id, undefined, currency) > 0) : [];
  const debtOf = (lane: string, ids: string[]) => loan
    ? agreementReading(doc, loan.id, today)?.balanceMinor ?? 0
    : [card!.id, ...ids].reduce((sum, id) => sum + Math.max(0, cardDebt(doc, id, undefined, lane)), 0);
  const registeredMinor = debtOf(currency, also);
  const [form, setForm] = useState<"cuotas" | "pago-unico">("cuotas");
  const [owed, setOwed] = useState(() => asText(registeredMinor));
  const [installment, setInstallment] = useState("");
  const [count, setCount] = useState("");
  const [first, setFirst] = useState(() => addMonths(today, 1));
  const [initial, setInitial] = useState("");
  const [initialOn, setInitialOn] = useState(today);
  const [rate, setRate] = useState("");
  const [amount, setAmount] = useState("");
  const [payBy, setPayBy] = useState(() => addMonths(today, 1));
  const [on, setOn] = useState(today);
  const [lender, setLender] = useState(loan?.lenderName ?? card?.issuerName ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const edit = <T,>(set: (value: T) => void, key: keyof Errors) => (value: T) => { set(value); setErrors((current) => ({ ...current, [key]: undefined, form: undefined })); };

  const owedMinor = parseMoneyToMinor(owed, currency) ?? 0;
  const installmentMinor = parseMoneyToMinor(installment, currency) ?? 0;
  const initialMinor = initial.trim() ? parseMoneyToMinor(initial, currency) ?? -1 : 0;
  const amountMinor = parseMoneyToMinor(amount, currency) ?? 0;
  const quotas = /^\d+$/.test(count.trim()) ? Number(count) : 0;
  const ratePercent = rate.trim() ? Number(rate.replace(",", ".")) : undefined;
  const totalMinor = form === "cuotas" ? Math.max(0, initialMinor) + installmentMinor * quotas : amountMinor;
  const differenceMinor = totalMinor - owedMinor;

  const pick = (lane: string, ids: string[]) => { setCurrency(lane); setAlso(ids); setOwed(asText(debtOf(lane, ids))); setErrors({}); };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: Errors = { owed: owedMinor > 0 ? undefined : "Ingresa el saldo que indica el banco." };
    if (form === "cuotas") {
      next.installment = installmentMinor > 0 ? undefined : "Ingresa el monto de la cuota.";
      next.count = quotas >= 1 && quotas <= MAX_CUOTAS ? undefined : `Ingresa de 1 a ${MAX_CUOTAS} cuotas.`;
      next.first = first && compareISO(first, on) >= 0 ? undefined : "Debe ser desde la fecha del acuerdo.";
      next.initial = initialMinor >= 0 ? undefined : "Ingresa un monto válido.";
      next.initialOn = initialMinor <= 0 || (initialOn && compareISO(initialOn, on) >= 0) ? undefined : "Debe ser desde la fecha del acuerdo.";
      next.rate = ratePercent == null || (Number.isFinite(ratePercent) && ratePercent >= 0) ? undefined : "Ingresa una tasa válida.";
    } else {
      next.amount = amountMinor <= 0 ? "Ingresa el monto acordado." : undefined;
      next.payBy = payBy && compareISO(payBy, on) >= 0 ? undefined : "Debe ser desde la fecha del acuerdo.";
    }
    if (Object.values(next).some(Boolean)) { setErrors(next); focusFirstInvalid(event.currentTarget); return; }
    const dues: AgreementDue[] = form === "pago-unico" ? [{ date: payBy, amountMinor }] : [
      ...(initialMinor > 0 ? [{ date: initialOn, amountMinor: initialMinor, initial: true }] : []),
      ...Array.from({ length: quotas }, (_, index) => ({ date: dayInMonthOf(addMonths(dayInMonthOf(first, 1), index), dayOfMonth(first)), amountMinor: installmentMinor }))
    ];
    const stage: Omit<AgreementStage, "id" | "at"> = { on, form, owedMinor, dues, ...(form === "cuotas" && ratePercent != null ? { ratePercent } : {}) };
    const saved = store.recordAgreement({
      loanId: loan?.id,
      name: loan?.name ?? `Acuerdo ${also.length ? lender.trim() || "tarjetas" : card!.name}`,
      lenderName: lender.trim() || undefined,
      currency,
      cardIds: card ? [card.id, ...also] : undefined,
      stage
    });
    if (!saved) { setErrors({ form: noticeOr("No se pudo registrar el acuerdo.") }); return; }
    onDone("Acuerdo registrado en Préstamos.");
  };

  return (
    <form className="inline-category-form hoja-tarjeta acuerdo-form" onSubmit={submit}>
      <div className="hoja-opciones" role="radiogroup" aria-label="Tipo de acuerdo">
        <Opcion on={form === "cuotas"} onPick={() => { setForm("cuotas"); setErrors({}); }} title="En cuotas" hint="Refinanciación con cronograma nuevo" />
        <Opcion on={form === "pago-unico"} onPick={() => { setForm("pago-unico"); setErrors({}); }} title="Pago único" hint="Un solo monto cancela la deuda" />
      </div>
      {lanes.length > 1 && (
        <label className="field"><span>Deuda</span>
          <Select value={currency} onChange={(lane) => pick(lane, [])} ariaLabel="Deuda que entra en el acuerdo"
            options={lanes.map((lane) => ({ value: lane, label: `${lane === "PEN" ? "Soles" : lane === "USD" ? "Dólares" : lane}, ${formatMoney(cardDebt(doc, card!.id, undefined, lane), lane)}` }))} />
        </label>
      )}
      {others.length > 0 && (
        <fieldset className="acuerdo-otras">
          <legend>Otras tarjetas incluidas <small>opcional</small></legend>
          {others.map((item) => (
            <SwitchRow key={item.id} label={item.name} value={formatMoney(cardDebt(doc, item.id, undefined, currency), currency)}
              checked={also.includes(item.id)} onChange={(on) => pick(currency, on ? [...also, item.id] : also.filter((id) => id !== item.id))} />
          ))}
        </fieldset>
      )}
      <div className="acuerdo-saldo">
        <MoneyInput label="Saldo según el banco" currency={currency} value={owed} onChange={edit(setOwed, "owed")} error={errors.owed} />
        {owedMinor !== registeredMinor && <small className="field-hint">Según tus registros: {formatMoney(registeredMinor, currency)}</small>}
      </div>
      {form === "cuotas" ? (
        <>
          <div className="hoja-par">
            <MoneyInput label="Cuota" currency={currency} value={installment} onChange={edit(setInstallment, "installment")} error={errors.installment} />
            <label className={`field ${errors.count ? "is-error" : ""}`.trim()}><span>Número de cuotas</span>
              <input inputMode="numeric" autoComplete="off" value={count} onChange={(event) => edit(setCount, "count")(event.target.value)} placeholder="12" aria-invalid={Boolean(errors.count)} aria-describedby={errors.count ? `${formId}-count` : undefined} />
              <FieldError id={`${formId}-count`}>{errors.count}</FieldError>
            </label>
          </div>
          <div className="hoja-par">
            <div className={`field ${errors.first ? "is-error" : ""}`.trim()}><span>Primera cuota</span><DateField value={first} onChange={edit(setFirst, "first")} ariaLabel="Fecha de la primera cuota" /><FieldError id={`${formId}-first`}>{errors.first}</FieldError></div>
            <label className={`field ${errors.rate ? "is-error" : ""}`.trim()}><span>TEA <small>opcional</small></span>
              <span className="input-affix"><input inputMode="decimal" autoComplete="off" value={rate} onChange={(event) => edit(setRate, "rate")(event.target.value)} placeholder="35" aria-label="Tasa efectiva anual del acuerdo" aria-invalid={Boolean(errors.rate)} aria-describedby={errors.rate ? `${formId}-rate` : undefined} /><b>%</b></span>
              <FieldError id={`${formId}-rate`}>{errors.rate}</FieldError>
            </label>
          </div>
          <div className="hoja-par">
            <MoneyInput label="Cuota inicial" optional currency={currency} value={initial} onChange={edit(setInitial, "initial")} error={errors.initial} />
            {initialMinor > 0 && <div className={`field ${errors.initialOn ? "is-error" : ""}`.trim()}><span>Fecha de la inicial</span><DateField value={initialOn} onChange={edit(setInitialOn, "initialOn")} ariaLabel="Fecha de la cuota inicial" /><FieldError id={`${formId}-initial-on`}>{errors.initialOn}</FieldError></div>}
          </div>
        </>
      ) : (
        <div className="hoja-par">
          <MoneyInput label="Monto acordado" currency={currency} value={amount} onChange={edit(setAmount, "amount")} error={errors.amount} />
          <div className={`field ${errors.payBy ? "is-error" : ""}`.trim()}><span>Fecha límite</span><DateField value={payBy} onChange={edit(setPayBy, "payBy")} ariaLabel="Fecha límite del pago único" /><FieldError id={`${formId}-payby`}>{errors.payBy}</FieldError></div>
        </div>
      )}
      <div className="hoja-par">
        <div className="field"><span>Fecha del acuerdo</span><DateField value={on} onChange={setOn} ariaLabel="Fecha del acuerdo" /></div>
        <label className="field"><span>Acreedor</span><input value={lender} onChange={(event) => setLender(event.target.value)} placeholder="Ej. BCP" autoComplete="off" /></label>
      </div>
      {totalMinor > 0 && (
        <section className="hoja-efecto" aria-label="Resumen del acuerdo" aria-live="polite">
          {quotas <= MAX_CUOTAS && <AgreementRoute fromLabel="Saldo según el banco" owedMinor={owedMinor} m={(minor) => formatMoney(minor, currency)}
            dues={form === "pago-unico" ? [{ amountMinor }] : [...(initialMinor > 0 ? [{ amountMinor: initialMinor }] : []), ...Array.from({ length: installmentMinor > 0 ? quotas : 0 }, () => ({ amountMinor: installmentMinor }))]} />}
          <div className="hoja-efecto-fila"><span>Total a pagar</span><strong>{formatMoney(totalMinor, currency)}</strong></div>
          {differenceMinor !== 0 && owedMinor > 0 && (
            <div className="hoja-efecto-fila"><span>{differenceMinor > 0 ? "Intereses y cargos" : "Descuento del banco"}</span><b>{formatMoney(Math.abs(differenceMinor), currency)}</b></div>
          )}
          {form === "pago-unico" && differenceMinor < 0 && <p className="card-ledger-hint">El descuento se aplica cuando registres el pago completo.</p>}
        </section>
      )}
      {errors.form && <p className="field-message error" role="alert">{errors.form}</p>}
      <HojaPie><button className="button-primary" type="submit">Registrar acuerdo</button></HojaPie>
    </form>
  );
}

/** El acuerdo se rompió: la deuda es la que diga el banco, no una que calcule la app. */
export function AgreementBreakForm({ loan, balanceMinor, onDone }: { loan: Loan; balanceMinor: number; onDone: (message: string) => void }) {
  const [owed, setOwed] = useState(() => asText(balanceMinor));
  const [on, setOn] = useState(todayISO());
  const [error, setError] = useState<string>();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const owedMinor = parseMoneyToMinor(owed, loan.currency) ?? 0;
    if (owedMinor <= 0) { setError("Ingresa el saldo que indica el banco."); focusFirstInvalid(event.currentTarget); return; }
    if (!store.recordAgreement({ loanId: loan.id, name: loan.name, lenderName: loan.lenderName, currency: loan.currency, stage: { on, form: "roto", owedMinor, dues: [{ date: on, amountMinor: owedMinor }] } })) {
      setError(noticeOr("No se guardó el cambio. Inténtalo otra vez."));
      return;
    }
    onDone("Acuerdo marcado como incumplido.");
  };
  return (
    <form className="inline-category-form hoja-tarjeta acuerdo-form" onSubmit={submit}>
      <MoneyInput label="Saldo según el banco" currency={loan.currency} value={owed} onChange={(value) => { setOwed(value); setError(undefined); }} error={error} />
      <div className="field"><span>Fecha del saldo</span><DateField value={on} onChange={(value) => { setOn(value); setError(undefined); }} ariaLabel="Fecha del saldo según el banco" /></div>
      <p className="card-ledger-hint">Reemplaza el cronograma. Los pagos registrados se conservan.</p>
      <HojaPie><button className="button-primary" type="submit">Guardar saldo</button></HojaPie>
    </form>
  );
}

const dueState = (due: AgreementDueState, today: string) =>
  due.pendingMinor === 0 ? "Pagado" : compareISO(due.date, today) < 0 ? "Vencido" : due.pendingMinor < due.amountMinor ? "Pago parcial" : "Pendiente";

function Schedule({ dues, currency, single }: { dues: AgreementDueState[]; currency: string; single: boolean }) {
  const today = todayISO();
  const [all, setAll] = useState(false);
  const titleId = useId();
  const hasInitial = Boolean(dues.find((due) => due.initial));
  const numbered = dues.map((due, index) => ({ due, label: single ? "Pago único" : due.initial ? "Inicial" : `Cuota ${hasInitial ? dues.slice(0, index + 1).filter((item) => !item.initial).length : index + 1}` }));
  // Plegado empieza en lo primero que falta: lo pagado ya no pide nada.
  const start = Math.max(0, Math.min(numbered.findIndex(({ due }) => due.pendingMinor > 0), numbered.length - FILAS));
  const rows = all || numbered.length <= FILAS ? numbered : numbered.slice(start, start + FILAS);
  return (
    <section className="acuerdo-cronograma" aria-labelledby={titleId}>
      <h3 id={titleId}>Cronograma</h3>
      <ul>
        {rows.map(({ due, label }) => {
          const state = dueState(due, today);
          return (
            <li key={label} className={state === "Vencido" ? "is-overdue" : state === "Pagado" ? "is-paid" : undefined}>
              <span><strong>{label}</strong><small>{dayMonthMaybeYear(due.date, today)}</small></span>
              <span><b>{formatMoney(due.amountMinor, currency)}</b><small>{state}{due.pendingMinor > 0 && due.pendingMinor < due.amountMinor ? `, pendiente ${formatMoney(due.pendingMinor, currency)}` : ""}</small></span>
            </li>
          );
        })}
      </ul>
      {numbered.length > FILAS && <button type="button" className="button-secondary" aria-expanded={all} onClick={() => setAll((value) => !value)}>{all ? "Ver menos" : `Ver los ${numbered.length} pagos`}</button>}
    </section>
  );
}

export function AgreementDetail({ doc, loan, reading, confirming, onStep, onVoided, onRemoved }: {
  doc: ProfileDocument; loan: Loan; reading: LoanReading; confirming?: "retirar" | "anular";
  onStep: (step: "detalle" | "pagar" | "acuerdo" | "incumplido" | "anular" | "retirar") => void;
  onVoided: () => void; onRemoved: () => void;
}) {
  const state = agreementReading(doc, loan.id, todayISO());
  if (!state || !loan.agreement) return null;
  const { stage, completed } = state;
  const money = (minor: number) => formatMoney(minor, loan.currency);
  const broken = stage.form === "roto";
  const percent = Math.round(reading.progress * 100);
  const sources = agreementSources(doc, loan.id);
  const interestMinor = stage.form === "cuotas" ? state.agreedMinor - stage.owedMinor : 0;
  const received = loan.agreement.certificateOn;
  return (
    <section className="loan-detail acuerdo-detalle">
      <div className="prestamo-saldo">
        <span>{broken ? "Saldo según el banco" : "Saldo"}</span>
        <strong><Cifra texto={money(reading.balanceMinor)} /></strong>
        {!broken && <ProgressTrack label={`Avance de ${loan.name}`} percent={percent} color="var(--color-data-income)" valueText={`${percent}% pagado`} />}
        <small>{broken ? <span className="loan-warning">Acuerdo incumplido el {withDate(dateLabel, stage.on)}</span> : <b>{percent}% pagado</b>}</small>
      </div>
      {!broken && !completed && (
        <dl className="prestamo-cifras">
          {reading.overdue && <div className="is-overdue"><dt>Vencido</dt><dd>{money(reading.overdue.amountMinor)}</dd><dd className="is-nota">desde el {withDate(dateLabel, reading.overdue.dueOn)}</dd></div>}
          {reading.nextDueDate && <div><dt>Próximo pago</dt><dd>{money(reading.nextDueMinor ?? 0)}</dd><dd className="is-nota">el {withDate(dateLabel, reading.nextDueDate)}</dd></div>}
          <div><dt>{stage.form === "cuotas" ? "Total del acuerdo" : "Monto acordado"}</dt><dd>{money(state.agreedMinor)}</dd><dd className="is-nota">firmado el {withDate(dateLabel, stage.on)}</dd></div>
        </dl>
      )}
      {!confirming && (
        <div className="credit-card-foot has-statement">
          {!completed && <button className="button-secondary" type="button" onClick={() => onStep("acuerdo")}>Nuevo acuerdo</button>}
          {!completed && <button className="button-primary" type="button" onClick={() => onStep("pagar")}>Registrar pago</button>}
          {completed && !received && <button className="button-primary" type="button" onClick={() => store.setAgreementCertificate(loan.id, todayISO())}>Constancia recibida</button>}
          {completed && received && <button className="button-secondary" type="button" onClick={() => store.setAgreementCertificate(loan.id, undefined)}>Marcar constancia pendiente</button>}
        </div>
      )}
      <dl className="cost-figures">
        <div><dt>Pagado</dt><dd>{money(broken ? reading.paidMinor : state.paidMinor)}</dd></div>
        {interestMinor !== 0 && <div><dt>{interestMinor > 0 ? "Intereses y cargos" : "Descuento del banco"}</dt><dd>{money(Math.abs(interestMinor))}</dd></div>}
        {state.discountMinor > 0 && <div><dt>{completed ? "Descuento del banco" : "Descuento al completar el pago"}</dt><dd>{money(state.discountMinor)}</dd></div>}
        {stage.ratePercent != null && <div><dt>TEA</dt><dd>{stage.ratePercent}%</dd></div>}
        {sources.map((source) => <div key={source.id}><dt>Deuda de {doc.creditCards.find((card) => card.id === source.to.id)?.name ?? "una tarjeta"}</dt><dd>{money(source.amountMinor)}</dd></div>)}
        {completed && <div><dt>Fecha del acuerdo</dt><dd>{withDate(dateLabel, stage.on)}</dd></div>}
        {loan.lenderName && <div><dt>Acreedor</dt><dd>{loan.lenderName}</dd></div>}
        {completed && <div><dt>Constancia de no adeudo</dt><dd>{received ? `Recibida el ${withDate(dateLabel, received)}` : "Pendiente"}</dd></div>}
      </dl>
      {completed && !received && <p className="detail-note">Solicítala al acreedor: tiene 7 días hábiles para entregarla.</p>}
      {!completed && !broken && reading.overdue && <p className="detail-note">{stage.form === "pago-unico" ? "Confirma con el acreedor si el monto acordado sigue vigente." : "Según tus pagos registrados."}</p>}
      {!broken && !completed && <AgreementRoute fromLabel="Saldo según el banco" owedMinor={stage.owedMinor} m={money} dues={state.dues.map((due) => ({ amountMinor: due.amountMinor, paid: due.pendingMinor === 0 }))} />}
      {!broken && <Schedule dues={state.dues} currency={loan.currency} single={stage.form === "pago-unico"} />}
      <AttachmentField profileId={doc.profileId} movementId={loan.id} pending={[]} onPendingChange={() => {}} label="Documentos" />
      {confirming === "anular" ? (
        <InlineDeleteConfirmation ariaLabel={`Confirmar anulación de ${loan.name}`} title="¿Anular este acuerdo?" detail="La deuda vuelve a la tarjeta con el saldo anterior al acuerdo."
          confirmLabel="Anular acuerdo" onCancel={() => onStep("detalle")} onConfirm={() => { if (store.voidAgreement(loan.id)) onVoided(); else return motivoDelRechazo("No se pudo anular el acuerdo."); }} />
      ) : confirming === "retirar" ? (
        <InlineDeleteConfirmation ariaLabel={`Confirmar retiro de ${loan.name}`} title="¿Retirar este acuerdo?" detail="Está pagado. Sus pagos se conservan."
          confirmLabel="Retirar acuerdo" onCancel={() => onStep("detalle")} onConfirm={() => { if (store.removeLoan(loan.id)) { onRemoved(); publishAviso({ message: "Acuerdo retirado.", undo: true }); } else return motivoDelRechazo("No se pudo retirar el acuerdo."); }} />
      ) : (
        <div className="detail-actions">
          {!completed && !broken && <button className="button-secondary" type="button" onClick={() => onStep("incumplido")}>Acuerdo incumplido</button>}
          {completed && <button className="button-secondary is-danger" type="button" onClick={() => onStep("retirar")}><IconDelete size={15} /> Retirar acuerdo</button>}
          {!completed && reading.paidMinor === 0 && <button className="button-secondary is-danger" type="button" onClick={() => onStep("anular")}><IconDelete size={15} /> Anular acuerdo</button>}
        </div>
      )}
    </section>
  );
}
