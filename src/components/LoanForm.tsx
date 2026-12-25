/* Registrar o editar un préstamo (rehecho el 2026-12-25). Gonzalo, registrando
 * los suyos con otra persona: no se distinguía un pago único de las cuotas, el
 * día llegaba al 28, el dinero subía siempre a una cuenta aunque el préstamo
 * fuera de antes, y a una persona se le paga cuando se puede.
 *
 * El orden es el de la conversación: quién prestó, cuánto se devuelve, si el
 * dinero acaba de entrar, y cómo se paga. */
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { store } from "../state/useStore";
import type { LoanDue, ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda, type Minor } from "../data/money";
import { addDays, addMonths, compareISO, dayInMonthOf, dayOfMonth, daysBetween, todayISO } from "../data/dates";
import { loanPlan } from "../data/loanPlan";
import { checkpointAt, loanDisbursement, loanHasPayments, loanReading, loanSchedule, monthlyRateFromAnnual } from "../data/selectors";
import { monthLabelShort, withDate } from "../data/format";
import { dateLabel } from "../state/display";
import { accountViews } from "../state/views";
import { IconAdd, IconClose } from "../visual-kit/icons";
import { DateField } from "./DateField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { HojaPie } from "./HojaPie";
import { OverdueFields, overdueDraft, readOverdue } from "./OverdueForm";
import { Select } from "./Select";

type LoanOf = NonNullable<ProfileDocument["loans"]>[number];

/* Un préstamo que pagó algo directamente (un auto, una casa). */
const NO_ACCOUNT = "ninguna";

/** El mes de la última cuota, contando desde la próxima fecha. */
export const lastInstallmentMonth = (nextDueDate: string | undefined, months: number): string | undefined => {
  if (!nextDueDate) return undefined;
  const key = addMonths(nextDueDate, months - 1).slice(0, 7);
  return `${monthLabelShort(key)} de ${key.slice(0, 4)}`;
};

function Segmento<T extends string>({ label, value, options, onPick, error, children }: {
  label: string; value: T | ""; options: readonly (readonly [T, string])[]; onPick: (value: T) => void; error?: string; children?: ReactNode;
}) {
  const id = useId();
  return (
    <div className={`field ${error ? "is-error" : ""}`.trim()}>
      <span id={id}>{label}</span>
      <div className="scope-chips" role="radiogroup" aria-labelledby={id} aria-invalid={Boolean(error)} tabIndex={error ? -1 : undefined}>
        {options.map(([key, text]) => (
          <button key={key} type="button" role="radio" aria-checked={value === key} className={`scope-chip ${value === key ? "is-on" : ""}`.trim()} onClick={() => onPick(key)}>{text}</button>
        ))}
      </div>
      {children}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

function Monto({ label, currency, value, onChange, error, placeholder = "0.00", ariaLabel, children }: {
  label: ReactNode; currency: string; value: string; onChange: (value: string) => void; error?: string; placeholder?: string; ariaLabel: string; children?: ReactNode;
}) {
  const id = useId();
  return (
    <label className={`field ${error ? "is-error" : ""}`.trim()}>
      <span>{label}</span>
      <span className="input-affix"><b>{simboloDeMoneda(currency)}</b>
        <input inputMode="decimal" autoComplete="off" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} aria-label={ariaLabel} aria-invalid={Boolean(error)} aria-describedby={error ? id : undefined} />
      </span>
      {children}
      <FieldError id={id}>{error}</FieldError>
    </label>
  );
}

// ---- Días de pago ---------------------------------------------------------------

export interface DueRow { key: number; date: string; amount: string }
let nextKey = 0;
const newRow = (date = "", amount = ""): DueRow => ({ key: nextKey++, date, amount });
export const dueRows = (schedule: readonly LoanDue[] | undefined): DueRow[] =>
  schedule?.length ? [...schedule].sort((a, b) => compareISO(a.date, b.date)).map((due) => newRow(due.date, due.open || due.amountMinor == null ? "" : (due.amountMinor / 100).toFixed(2))) : [newRow()];

/** Lo que va en cada fila sin monto: lo que falta del total, en partes iguales. */
const blankShares = (rows: readonly DueRow[], totalMinor: Minor, currency: string): Map<number, Minor> => {
  const blanks = rows.filter((row) => !row.amount.trim());
  const left = totalMinor - rows.reduce((sum, row) => sum + (parseMoneyToMinor(row.amount || "0", currency) ?? 0), 0);
  if (!blanks.length || left <= 0) return new Map();
  const each = Math.floor(left / blanks.length);
  return new Map(blanks.map((row, index) => [row.key, index === blanks.length - 1 ? left - each * (blanks.length - 1) : each]));
};

/** Qué significa dejar un monto en blanco: una parte igual de lo que falta, o
 *  que todavía no se sabe (Gonzalo, 2026-12-25). */
export type BlankAmounts = "share" | "open";
export const readDueRows = (rows: readonly DueRow[], totalMinor: Minor, currency: string, blanks: BlankAmounts = "share"): { schedule?: LoanDue[]; error?: string } => {
  const shares = blankShares(rows, totalMinor, currency);
  const schedule: LoanDue[] = [];
  for (const row of rows) {
    if (!row.date) return { error: "Elige la fecha de cada pago." };
    if (schedule.some((due) => due.date === row.date)) return { error: `Hay dos pagos el ${withDate(dateLabel, row.date)}` };
    if (blanks === "open" && !row.amount.trim()) { schedule.push({ date: row.date, open: true }); continue; }
    const amountMinor = row.amount.trim() ? parseMoneyToMinor(row.amount, currency) : shares.get(row.key);
    if (!amountMinor || amountMinor <= 0) return { error: row.amount.trim() ? "Ingresa montos mayores que cero." : "Los otros pagos ya suman el total. Quita este día o ingresa su monto." };
    schedule.push({ date: row.date, amountMinor });
  }
  if (schedule.reduce((sum, due) => sum + (due.amountMinor ?? 0), 0) > totalMinor) return { error: `Los pagos suman más que el total: ${formatMoney(totalMinor, currency)}.` };
  return { schedule: schedule.sort((a, b) => compareISO(a.date, b.date)) };
};

export function DueRows({ rows, onChange, blanks, onBlanks, totalMinor, currency, error, titled = true, canEmpty = false }: { /** Quitar todos los días los deja por definir. */ canEmpty?: boolean; blanks: BlankAmounts; onBlanks: (value: BlankAmounts) => void; /** Sin título si ya lo lleva la hoja. */ titled?: boolean; rows: DueRow[]; onChange: (rows: DueRow[]) => void; totalMinor: Minor; currency: string; error?: string }) {
  const id = useId();
  const shares = blanks === "open" ? new Map<number, Minor>() : blankShares(rows, totalMinor, currency);
  const set = (key: number, change: Partial<DueRow>) => onChange(rows.map((row) => row.key === key ? { ...row, ...change } : row));
  /* El siguiente día sigue el ritmo de los dos últimos; con uno solo, un mes después. */
  const add = () => {
    const [previous, last] = [rows.at(-2)?.date, rows.at(-1)?.date];
    const gap = previous && last ? daysBetween(previous, last) : 0;
    onChange([...rows, newRow(!last ? "" : gap > 0 && gap < 28 ? addDays(last, gap) : addMonths(last, 1))]);
  };
  const planned = rows.reduce((sum, row) => sum + (row.amount.trim() ? parseMoneyToMinor(row.amount, currency) ?? 0 : shares.get(row.key) ?? 0), 0);
  return (
    <fieldset className={`dias-de-pago ${error ? "is-error" : ""}`.trim()} aria-describedby={error ? id : undefined}>
      <legend className={titled ? undefined : "sr-only"}>Días de pago</legend>
      <Segmento label="Montos sin indicar" value={blanks} options={[["share", "Partes iguales"], ["open", "Por definir"]]} onPick={onBlanks} />
      <ul>
        {rows.map((row, index) => (
          <li key={row.key}>
            <div className="field"><DateField value={row.date} onChange={(date) => set(row.key, { date })} ariaLabel={`Fecha del pago ${index + 1}`} invalid={Boolean(error) && !row.date} describedBy={error ? id : undefined} /></div>
            <div className="field"><span className="input-affix"><b>{simboloDeMoneda(currency)}</b>
              <input inputMode="decimal" autoComplete="off" value={row.amount} onChange={(event) => set(row.key, { amount: event.target.value })} placeholder={blanks === "open" ? "Por definir" : ((shares.get(row.key) ?? 0) / 100).toFixed(2)} aria-label={`Monto del pago ${index + 1}`} aria-invalid={Boolean(error) && Boolean(row.date)} />
            </span></div>
            <button type="button" className="icon-button" onClick={() => onChange(rows.filter((one) => one.key !== row.key))} disabled={!canEmpty && rows.length === 1} aria-label={`Quitar el pago ${index + 1}`}><IconClose size={16} aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
      <button type="button" className="button-secondary" onClick={add}><IconAdd size={15} aria-hidden="true" /> Agregar día de pago</button>
      {totalMinor > 0 && <p className="dias-de-pago-suma" aria-live="polite"><span>Programado</span><b>{formatMoney(planned, currency)} de {formatMoney(totalMinor, currency)}</b></p>}
      <FieldError id={id}>{error}</FieldError>
    </fieldset>
  );
}

/** Solo los días de pago, desde el detalle del préstamo. */
export function LoanScheduleForm({ doc, loan, onDone }: { doc: ProfileDocument; loan: LoanOf; onDone: () => void }) {
  /* Se programa lo que falta: los días ya pagados están en los pagos, y lo que se
     pagó antes de programar no cubre ninguno de estos. */
  const totalMinor = loanReading(doc, loan.id)?.balanceMinor ?? 0;
  const [rows, setRows] = useState(() => dueRows(loanSchedule(doc, loan).filter((due) => due.open || due.pendingMinor > 0)
    .map((due) => due.open ? { date: due.date, open: true } : { date: due.date, amountMinor: due.pendingMinor })));
  const [blanks, setBlanks] = useState<BlankAmounts>(loan.schedule?.some((due) => due.open) ? "open" : "share");
  const [error, setError] = useState<string>();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const read = readDueRows(rows, totalMinor, loan.currency, blanks);
    if (!read.schedule) { setError(read.error); focusFirstInvalid(event.currentTarget); return; }
    if (store.upsertLoan({ id: loan.id, name: loan.name, currency: loan.currency, schedule: read.schedule, scheduleBaseMinor: totalMinor })) onDone();
    else setError(store.getSnapshot().notice?.message ?? "No se pudieron guardar los días de pago.");
  };
  return (
    <form className="inline-category-form hoja-tarjeta" onSubmit={submit}>
      <DueRows titled={false} canEmpty blanks={blanks} onBlanks={(value) => { setBlanks(value); setError(undefined); }} rows={rows} onChange={(next) => { setRows(next); setError(undefined); }} totalMinor={totalMinor} currency={loan.currency} error={error} />
      <HojaPie><button className="button-primary" type="submit">Guardar</button></HojaPie>
    </form>
  );
}

/** Las cuotas de los próximos meses, cuando el banco ya las informó. En blanco,
 *  la cuota sigue siendo la estimada. */
export function LoanInstallmentsForm({ loan, dates, onDone }: { loan: LoanOf; dates: string[]; onDone: () => void }) {
  const known = (date: string) => loan.installmentsOn?.find((one) => one.month === date.slice(0, 7) && !one.open);
  const [amounts, setAmounts] = useState(() => dates.map((date) => { const one = known(date); return one ? (one.amountMinor / 100).toFixed(2) : ""; }));
  const [error, setError] = useState<{ index: number; text: string }>();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const read = amounts.map((amount) => amount.trim() ? parseMoneyToMinor(amount, loan.currency) ?? 0 : undefined);
    const bad = read.findIndex((minor) => minor != null && minor <= 0);
    if (bad >= 0) { setError({ index: bad, text: "Ingresa un monto mayor que cero." }); focusFirstInvalid(event.currentTarget); return; }
    const shown = new Set(dates.map((date) => date.slice(0, 7)));
    const installmentsOn = [...(loan.installmentsOn ?? []).filter((one) => !shown.has(one.month)),
      ...dates.flatMap((date, index) => read[index] ? [known(date)?.amountMinor === read[index] ? known(date)! : { month: date.slice(0, 7), amountMinor: read[index]! }] : [])].sort((a, b) => a.month.localeCompare(b.month));
    if (store.upsertLoan({ id: loan.id, name: loan.name, currency: loan.currency, installmentsOn })) onDone();
    else setError({ index: 0, text: store.getSnapshot().notice?.message ?? "No se pudieron guardar los montos." });
  };
  return (
    <form className="inline-category-form hoja-tarjeta" onSubmit={submit}>
      <p className="detail-note">Un mes en blanco usa la cuota estimada.</p>
      {dates.map((date, index) => (
        <Monto key={date} label={`Cuota del ${withDate(dateLabel, date).replace(/\.$/, "")}`} ariaLabel={`Cuota del ${withDate(dateLabel, date)}`} currency={loan.currency} value={amounts[index]!} placeholder={(loan.installmentMinor / 100).toFixed(2)}
          onChange={(value) => { setAmounts((current) => current.map((one, at) => at === index ? value : one)); setError(undefined); }} error={error?.index === index ? error.text : undefined} />
      ))}
      <HojaPie><button className="button-primary" type="submit">Guardar</button></HojaPie>
    </form>
  );
}

/** Una deuda en dólares se recibe y se paga desde una cuenta en dólares. Quien
 *  no la registró la crea aquí, sin perder lo que ya llenó. */
export function CuentaQueFalta({ currency, since = todayISO(), onCreated, children }: { currency: string; /** Desde cuándo cuenta: el dinero anterior no entraría. */ since?: string; onCreated: (id: string) => void; children: ReactNode }) {
  const enMoneda = currency === "USD" ? "en dólares" : "en soles";
  const create = () => {
    const id = `acc-${crypto.randomUUID()}`;
    if (store.upsertAccount({ id, name: `Cuenta ${enMoneda}`, currency, openingBalanceMinor: 0, openingAsOf: since })) onCreated(id);
  };
  return (
    <div className="cuenta-que-falta">
      <p>{children}</p>
      <button type="button" className="button-secondary" onClick={create}><IconAdd size={15} aria-hidden="true" /> Crear cuenta {enMoneda}</button>
    </div>
  );
}

// ---- El formulario --------------------------------------------------------------

type Errores = Partial<Record<"name" | "person" | "balance" | "origin" | "receivedIn" | "receivedAmount" | "receivedOn" | "installment" | "dueDay" | "firstDue" | "payOn" | "rows" | "rate", string>>;
const personLoanName = (person: string) => `Préstamo de ${person}`;
const montoEscrito = (minor: number) => (minor / 100).toFixed(2);

export function LoanForm({ doc, loan, onDone }: { doc: ProfileDocument; loan?: LoanOf; onDone: () => void }) {
  const formId = useId();
  const today = todayISO();
  const disbursement = loan ? loanDisbursement(doc, loan.id) : undefined;
  const [kind, setKind] = useState<"bank" | "person">(loan?.lenderKind ?? "bank");
  const byPerson = kind === "person";
  const [lender, setLender] = useState(loan?.lenderName ?? "");
  const [name, setName] = useState(loan && !(loan.lenderKind === "person" && loan.name === personLoanName(loan.lenderName ?? "")) ? loan.name : "");
  const [currency, setCurrency] = useState(loan?.currency ?? "PEN");
  const [balance, setBalance] = useState(loan ? montoEscrito(loan.openingBalanceMinor) : "");
  /* El costo se anota de UNA de dos maneras (Gonzalo, 2026-12-13: «a veces no
     tengo el interés, solo el monto que voy a tener que devolver»): con la
     tasa, o con el total a devolver. Nunca las dos, porque el interés se
     sumaría encima de un total que ya lo trae. */
  const [costBy, setCostBy] = useState<"total" | "rate">(loan?.annualRatePercent != null ? "rate" : "total");
  const withRate = !byPerson && costBy === "rate";
  const [rate, setRate] = useState(loan?.annualRatePercent != null ? String(loan.annualRatePercent) : "");
  /* Si el dinero acaba de entrar o es de antes. Al crear no viene marcado: con
     una cuenta ya elegida, un préstamo antiguo subía un saldo que ya lo incluía
     (Gonzalo, 2026-12-25). Al editar se ve lo que tiene, y pasar a «Recibido
     antes» quita esa suma. */
  const [origin, setOrigin] = useState<"now" | "before" | "">(loan ? (disbursement ? "now" : "before") : "");
  const [receivedIn, setReceivedIn] = useState(disbursement?.to.id ?? "");
  const [receivedAmount, setReceivedAmount] = useState(disbursement ? montoEscrito(disbursement.amountToMinor ?? disbursement.amountMinor) : "");
  const [receivedOn, setReceivedOn] = useState(disbursement?.date ?? loan?.openingAsOf ?? today);
  const [openingAsOf, setOpeningAsOf] = useState(loan?.openingAsOf ?? today);
  /* Casi siempre la fecha del saldo inicial es la de recepción, y se mueven
     juntas. Si ya eran distintas, cada una se corrige por su lado. */
  const datesApart = Boolean(disbursement && loan && disbursement.date !== loan.openingAsOf);
  const anchor = !loan ? (origin === "now" ? receivedOn : today) : origin === "now" && disbursement && !datesApart ? receivedOn : openingAsOf;

  const [payBy, setPayBy] = useState<"single" | "monthly" | "several" | "open" | "">(!loan ? "" : loan.schedule ? (loan.lenderKind === "person" ? (loan.schedule.length ? "several" : "open") : loan.schedule.some((due) => due.amountMinor != null) ? "several" : "single") : loan.installmentMinor > 0 ? "monthly" : "single");
  /* Con una persona se paga como se ahorra: poco a poco y cuando se puede
     (Gonzalo, 2026-12-25). Los días programados son una ayuda opcional. */
  const forma = byPerson ? (payBy === "several" ? "several" : "open") : payBy === "several" || payBy === "open" ? "" : payBy;
  /* Los días de un préstamo ya guardado se cambian en su detalle. */
  const keepsDays = byPerson && loan?.lenderKind === "person";
  const [varies, setVaries] = useState<"fixed" | "variable">(loan?.variable ? "variable" : "fixed");
  const [installment, setInstallment] = useState(loan?.installmentMinor ? montoEscrito(loan.installmentMinor) : "");
  const [dueDay, setDueDay] = useState(loan && !loan.schedule && loan.installmentMinor > 0 ? String(loan.dueDay) : "");
  const [firstDuePicked, setFirstDuePicked] = useState(loan?.firstDueOn ?? "");
  const [payOn, setPayOn] = useState(loan?.schedule?.length === 1 ? loan.schedule[0]!.date : "");
  const [rows, setRows] = useState(() => dueRows(loan?.schedule));
  const [blanks, setBlanks] = useState<BlankAmounts>(loan?.schedule?.some((due) => due.open) ? "open" : "share");
  const [overdue, setOverdue] = useState(() => overdueDraft(loan?.openingOverdue));
  const [overdueError, setOverdueError] = useState<string>();
  const [errors, setErrors] = useState<Errores>({});
  const clear = (...keys: (keyof Errores)[]) => setErrors((current) => ({ ...current, ...Object.fromEntries(keys.map((key) => [key, undefined])) }));

  /* La cuenta que ya recibió el dinero sigue en la lista aunque se haya
     archivado: el desembolso pasado no tiene por qué moverse. */
  const keptAccount = disbursement && !accountViews(doc).some((account) => account.id === disbursement.to.id)
    ? doc.accounts.find((account) => account.id === disbursement.to.id && account.currency === currency)
    : undefined;
  const currencyAccounts = [
    ...accountViews(doc).filter((account) => account.currency === currency),
    ...(keptAccount ? [{ id: keptAccount.id, name: `${keptAccount.name} (archivada)`, emoji: keptAccount.emoji }] : [])
  ];
  const intoAccount = origin === "now" && receivedIn !== "" && receivedIn !== NO_ACCOUNT;
  /* Un saldo guardado después de recibir el dinero ya lo trae: la cuenta no sube.
     Sin saldo guardado manda el inicial, y ahí lo rechaza `upsertLoan`. */
  const receiving = intoAccount ? doc.accounts.find((account) => account.id === receivedIn) : undefined;
  const savedOn = receiving ? checkpointAt(receiving.checkpoints)?.date : undefined;
  const alreadyInBalance = receiving && savedOn && compareISO(receivedOn, savedOn) < 0 ? receiving : undefined;

  const balanceMinor = parseMoneyToMinor(balance || "0", currency);
  const typedReceived = receivedAmount.trim() ? parseMoneyToMinor(receivedAmount, currency) : balanceMinor;
  const extraMinor = balanceMinor != null && typedReceived != null ? balanceMinor - typedReceived : null;

  const day = Number(dueDay);
  const validDay = dueDay.trim() !== "" && Number.isInteger(day) && day >= 1 && day <= 31;
  /* La primera cuota: el próximo día de pago, salvo que se elija otra. */
  const nextOn = (from: string) => { const same = dayInMonthOf(from, day); return compareISO(same, from) >= 0 ? same : dayInMonthOf(addMonths(from, 1), day); };
  const firstDue = !validDay ? "" : firstDuePicked && firstDuePicked === dayInMonthOf(firstDuePicked, day) ? firstDuePicked : loan && !loan.schedule && loan.installmentMinor > 0 ? "" : nextOn(origin === "now" ? addDays(receivedOn, 1) : today);
  const installmentMinor = parseMoneyToMinor(installment || "0", currency);
  const ratePercent = withRate && rate.trim() ? Number(rate.replace(",", ".")) : undefined;
  const plan = !loan && firstDue && balanceMinor && installmentMinor ? loanPlan(balanceMinor, ratePercent && ratePercent > 0 ? monthlyRateFromAnnual(ratePercent) : 0, installmentMinor) : null;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const read = forma === "several" && !keepsDays ? readDueRows(rows, Math.max(balanceMinor ?? 0, 0), currency, blanks) : {};
    const next: Errores = {
      name: byPerson || name.trim() ? undefined : "Escribe un nombre para el préstamo.",
      person: !byPerson || lender.trim() ? undefined : "Escribe el nombre de la persona.",
      balance: balanceMinor != null && balanceMinor > 0 ? undefined : origin === "before" || withRate ? "Ingresa el saldo pendiente." : "Ingresa el total por devolver.",
      origin: origin ? undefined : "Indica si el dinero es reciente o de antes.",
      receivedIn: origin !== "now" ? undefined
        : receivedIn === "" ? currencyAccounts.length === 0 ? "Crea la cuenta. Si el dinero no entra a ninguna, elige \"Recibido antes\"." : "Elige la cuenta de destino, o \"Sin cuenta de destino\"."
        : intoAccount && !currencyAccounts.some((account) => account.id === receivedIn) ? `Elige una cuenta en ${currency === "USD" ? "dólares" : "soles"}.` : undefined,
      receivedOn: origin !== "now" ? undefined : !receivedOn ? "Elige la fecha de recepción." : compareISO(receivedOn, today) > 0 ? "La fecha de recepción no puede ser futura." : undefined,
      receivedAmount: !intoAccount ? undefined
        : typedReceived == null || typedReceived <= 0 ? "Ingresa un monto mayor que cero."
        : balanceMinor != null && typedReceived > balanceMinor && compareISO(receivedOn, anchor) >= 0 ? "El monto recibido no puede superar el total por devolver." : undefined,
      rate: ratePercent == null || (Number.isFinite(ratePercent) && ratePercent >= 0) ? undefined : "Ingresa una tasa anual válida.",
      installment: forma !== "monthly" || (installmentMinor != null && installmentMinor > 0) ? undefined : "Ingresa el monto de la cuota.",
      dueDay: forma !== "monthly" || validDay ? undefined : "Usa un día del 1 al 31.",
      /* Un préstamo guardado sin cuota no tenía fecha, y pedirla trababa
         corregirle el nombre. */
      payOn: forma !== "single" || payOn || (loan && !loan.schedule?.length) ? undefined : "Elige la fecha de pago.",
      rows: read.error,
      ...(forma ? {} : { firstDue: "Elige la forma de pago." })
    };
    if (Object.values(next).some(Boolean)) { setErrors(next); focusFirstInvalid(event.currentTarget); return; }
    const late = forma === "monthly" ? readOverdue(overdue, { [currency]: balanceMinor ?? 0 }) : {};
    const lateError = late.error ?? (late.value && compareISO(late.value.dueOn, anchor) > 0 ? "El vencimiento debe ser anterior a la fecha del saldo." : undefined);
    if (lateError) { setOverdueError(lateError); return; }
    const person = lender.trim();
    const schedule = forma === "single" ? (payOn ? [{ date: payOn }] : []) : keepsDays ? loan!.schedule ?? [] : forma === "open" ? [] : read.schedule;
    const saved = store.upsertLoan({
      id: loan?.id,
      name: name.trim() || personLoanName(person),
      lenderName: person || undefined,
      lenderKind: kind,
      currency,
      openingBalanceMinor: balanceMinor ?? 0,
      openingAsOf: anchor,
      openingOverdue: late.value,
      annualRatePercent: ratePercent,
      installmentMinor: forma === "monthly" ? installmentMinor ?? 0 : 0,
      dueDay: forma === "monthly" ? day : schedule?.[0] ? dayOfMonth(schedule[0].date) : loan?.dueDay ?? 1,
      firstDueOn: forma === "monthly" ? firstDue || undefined : undefined,
      schedule: forma === "monthly" ? undefined : schedule,
      scheduleBaseMinor: keepsDays && loan?.scheduleBaseMinor != null ? Math.max(0, loan.scheduleBaseMinor + (balanceMinor ?? 0) - loan.openingBalanceMinor) : undefined,
      variable: forma === "monthly" && varies === "variable" ? true : undefined,
      // Las cuotas ya conocidas de meses pasados siguen siendo las que se pagaron.
      installmentsOn: forma !== "monthly" ? undefined : varies === "variable" ? loan?.installmentsOn : loan?.installmentsOn?.filter((one) => one.month < today.slice(0, 7))
    }, intoAccount ? { accountId: receivedIn, amountMinor: typedReceived ?? 0, date: receivedOn } : null);
    if (!saved) {
      const message = store.getSnapshot().notice?.message ?? "No se pudo guardar el préstamo.";
      store.clearNotice();
      setErrors(loan && (balanceMinor ?? 0) < loan.openingBalanceMinor && /^El saldo inicial es menor/.test(message) ? { balance: message } : intoAccount ? { receivedIn: message } : byPerson ? { person: message } : { name: message });
      return;
    }
    onDone();
  };

  return (
    <form className="inline-category-form panel-form loan-create-form" onSubmit={submit}>
      <Segmento label="Prestamista" value={kind} options={[["bank", "Banco"], ["person", "Persona"]]} onPick={(value) => { setKind(value); setErrors({}); }} />
      {byPerson ? (
        <>
          <label className={`field ${errors.person ? "is-error" : ""}`}>
            <span>Nombre de la persona</span>
            <input value={lender} onChange={(e) => { setLender(e.target.value); clear("person"); }} placeholder="Ej. Rocco" aria-invalid={Boolean(errors.person)} aria-describedby={errors.person ? `${formId}-person-error` : undefined} />
            <FieldError id={`${formId}-person-error`}>{errors.person}</FieldError>
          </label>
          <label className="field"><span>Motivo <small>opcional</small></span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Arreglo del auto" /></label>
        </>
      ) : (
        <>
          <label className={`field ${errors.name ? "is-error" : ""}`}>
            <span>Nombre</span>
            <input value={name} onChange={(e) => { setName(e.target.value); clear("name"); }} placeholder="Ej. Préstamo vehicular" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? `${formId}-name-error` : undefined} />
            <FieldError id={`${formId}-name-error`}>{errors.name}</FieldError>
          </label>
          <label className="field"><span>Banco <small>opcional</small></span><input value={lender} onChange={(e) => setLender(e.target.value)} placeholder="Ej. BCP" /></label>
        </>
      )}
      {!(loan && loanHasPayments(doc, loan.id)) && <Segmento label="Moneda" value={currency} options={[["PEN", "Soles"], ["USD", "Dólares"]]} onPick={(value) => { setCurrency(value); setReceivedIn(""); clear("receivedIn"); }} />}

      <Segmento label="Dinero del préstamo" value={origin} options={[["now", "Recién recibido"], ["before", "Recibido antes"]]} onPick={(value) => { setOrigin(value); clear("origin", "receivedIn", "receivedAmount", "receivedOn"); }} error={errors.origin}>
        {origin === "now" && <small className="field-hint">Se suma al saldo de la cuenta de destino.</small>}
        {origin === "before" && <small className="field-hint">{disbursement ? `Se quitan ${formatMoney(disbursement.amountToMinor ?? disbursement.amountMinor, loan!.currency)} de ${doc.accounts.find((account) => account.id === disbursement.to.id)?.name ?? "la cuenta"}, donde figuraba como recibido.` : "Ya está en tus saldos. Ninguna cuenta cambia."}</small>}
      </Segmento>
      {origin === "now" && (
        <>
          <label className={`field ${errors.receivedIn ? "is-error" : ""}`}>
            <span>Cuenta de destino</span>
            {currencyAccounts.length > 0 && <Select value={receivedIn} onChange={(value) => { setReceivedIn(value); clear("receivedIn"); }} ariaLabel="Cuenta de destino del préstamo" placeholder="Elige una cuenta"
              invalid={Boolean(errors.receivedIn)} describedBy={errors.receivedIn ? `${formId}-received-in-error` : undefined}
              options={[...currencyAccounts.map((account) => ({ value: account.id, label: account.name, emoji: account.emoji })), { value: NO_ACCOUNT, label: "Sin cuenta de destino" }]} />}
            <FieldError id={`${formId}-received-in-error`}>{errors.receivedIn}</FieldError>
          </label>
          {currencyAccounts.length === 0 && <CuentaQueFalta currency={currency} since={receivedOn || today} onCreated={(id) => { setReceivedIn(id); clear("receivedIn"); }}>{currency === "USD" ? "El dinero en dólares entra a una cuenta en dólares." : "El dinero en soles entra a una cuenta en soles."}</CuentaQueFalta>}
          <div className={`field ${errors.receivedOn ? "is-error" : ""}`}>
            <span>Fecha de recepción</span>
            <DateField value={receivedOn} onChange={(value) => { setReceivedOn(value); clear("receivedOn"); }} ariaLabel="Fecha en que se recibió el dinero" invalid={Boolean(errors.receivedOn)} describedBy={errors.receivedOn ? `${formId}-received-on-error` : undefined} />
            {alreadyInBalance && <small className="field-hint">El saldo de {alreadyInBalance.name} guardado el {withDate(dateLabel, savedOn!)} ya incluye este dinero y no cambia.</small>}
            <FieldError id={`${formId}-received-on-error`}>{errors.receivedOn}</FieldError>
          </div>
        </>
      )}
      {!byPerson && <Segmento label="Dato del costo" value={costBy} options={[["total", "Total por devolver"], ["rate", "Tasa anual"]]} onPick={(value) => { setCostBy(value); clear("balance", "rate"); }} />}
      <Monto label={loan ? "Saldo inicial" : origin === "before" || withRate ? "Saldo pendiente" : "Total por devolver"} currency={currency} value={balance} onChange={(value) => { setBalance(value); clear("balance", "rows"); }} error={errors.balance} ariaLabel={loan ? "Saldo inicial del préstamo" : "Saldo pendiente del préstamo"}>
        {loan && <small className="field-hint">Saldo de hoy: {formatMoney(loanReading(doc, loan.id)?.balanceMinor ?? 0, loan.currency)}</small>}
      </Monto>
      {withRate && (
        <label className={`field ${errors.rate ? "is-error" : ""}`}>
          <span>Tasa anual (TEA) <small>opcional</small></span>
          <span className="input-affix">
            <input inputMode="decimal" value={rate} onChange={(e) => { setRate(e.target.value); clear("rate"); }} placeholder="14.5" aria-label="Tasa efectiva anual del préstamo" aria-invalid={Boolean(errors.rate)} aria-describedby={errors.rate ? `${formId}-rate-error` : undefined} />
            <b>%</b>
          </span>
          <FieldError id={`${formId}-rate-error`}>{errors.rate}</FieldError>
        </label>
      )}

      {intoAccount && (
          <Monto label={<>Monto recibido <small>opcional</small></>} currency={currency} value={receivedAmount} onChange={(value) => { setReceivedAmount(value); clear("receivedAmount"); }} error={errors.receivedAmount} placeholder={balance || "0.00"} ariaLabel="Monto recibido del préstamo">
            {extraMinor != null && extraMinor > 0 && <small className="field-hint">{`Costo del préstamo: ${formatMoney(extraMinor, currency)}.`}</small>}
          </Monto>
        )}
      {loan && (origin === "before" || datesApart || !disbursement) && (
        <div className="field"><span>Fecha del saldo inicial</span><DateField value={openingAsOf} onChange={setOpeningAsOf} ariaLabel="Fecha del saldo inicial" /></div>
      )}

      {keepsDays ? null : byPerson ? (
        <Segmento<"open" | "several"> label="Días de pago" value={forma === "several" ? "several" : "open"} options={[["open", "Por definir"], ["several", "Programados"]]} onPick={(value) => { setPayBy(value); clear("rows"); }}>
          {forma === "open" && <small className="field-hint">Registra pagos de cualquier monto. El saldo baja con cada uno.</small>}
        </Segmento>
      ) : <Segmento<"single" | "monthly"> label="Forma de pago" value={forma === "single" || forma === "monthly" ? forma : ""} options={[["single", "Un solo pago"], ["monthly", "Cuotas mensuales"]]} onPick={(value) => { setPayBy(value); clear("firstDue", "installment", "dueDay", "payOn"); }} error={errors.firstDue} />}
      {forma === "single" && (
        <div className={`field ${errors.payOn ? "is-error" : ""}`}>
          <span>Fecha de pago</span>
          <DateField value={payOn} onChange={(value) => { setPayOn(value); clear("payOn"); }} ariaLabel="Fecha de pago del préstamo" invalid={Boolean(errors.payOn)} describedBy={errors.payOn ? `${formId}-pay-on-error` : undefined} />
          <FieldError id={`${formId}-pay-on-error`}>{errors.payOn}</FieldError>
        </div>
      )}
      {forma === "several" && !keepsDays && <DueRows titled={false} blanks={blanks} onBlanks={(value) => { setBlanks(value); clear("rows"); }} rows={rows} onChange={(value) => { setRows(value); clear("rows"); }} totalMinor={balanceMinor ?? 0} currency={currency} error={errors.rows} />}
      {forma === "monthly" && (
        <>
          <Segmento label="Monto de la cuota" value={varies} options={[["fixed", "Fijo"], ["variable", "Variable"]]} onPick={setVaries}>
            {varies === "variable" && <small className="field-hint">La cuota de cada mes se corrige al registrar su pago.</small>}
          </Segmento>
          <Monto label={varies === "variable" ? "Cuota estimada" : "Cuota mensual"} currency={currency} value={installment} onChange={(value) => { setInstallment(value); clear("installment"); }} error={errors.installment} ariaLabel="Cuota mensual del préstamo">
            {plan && <small className="field-hint">{plan.months === 1 ? "1 cuota" : `${plan.months} cuotas`}, la última en {lastInstallmentMonth(firstDue, plan.months)}{varies === "variable" ? ", según la estimación" : ""}.</small>}
          </Monto>
          <div className="hoja-par">
            <label className={`field ${errors.dueDay ? "is-error" : ""}`}>
              <span>Día de pago</span>
              <input inputMode="numeric" value={dueDay} placeholder="Del 1 al 31" onChange={(e) => { setDueDay(e.target.value); clear("dueDay"); }} aria-label="Día de pago del préstamo" aria-invalid={Boolean(errors.dueDay)} aria-describedby={errors.dueDay ? `${formId}-dueday-error` : undefined} />
              <FieldError id={`${formId}-dueday-error`}>{errors.dueDay}</FieldError>
            </label>
            {(firstDue || !loan) && <div className="field"><span>Primera cuota</span>
              <DateField value={firstDue} onChange={(value) => { setFirstDuePicked(value); if (!validDay || dayInMonthOf(value, day) !== value) setDueDay(String(dayOfMonth(value))); clear("dueDay"); }} ariaLabel="Fecha de la primera cuota" />
            </div>}
          </div>
          {validDay && day > 28 && <small className="field-hint">En los meses más cortos se paga el último día.</small>}
          {(loan || origin === "before") && <OverdueFields label="Cuotas vencidas" debts={{ [currency]: balanceMinor ?? 0 }} draft={overdue} onChange={(draft) => { setOverdue(draft); setOverdueError(undefined); }} error={overdueError} />}
        </>
      )}
      <HojaPie><button className="button-primary" type="submit">{loan ? "Guardar" : "Crear préstamo"}</button></HojaPie>
    </form>
  );
}
