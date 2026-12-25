/* «Simular un gasto»: un gasto que todavía no existe, leído contra lo que de
 * verdad lo paga (PLA-04, 22 y 29, aprobadas el 2026-12-23).
 *
 *   - Una vez, con débito: contra lo disponible.
 *   - Una vez, con tarjeta: el recorrido hasta la fecha de pago (`CardRoute`), y
 *     cada cuota contra el sueldo que la paga. El gasto puede ser de la casa o a
 *     medias: de tu sueldo sale solo tu parte.
 *   - Cada mes: el saldo de cada ciclo con ese gasto fijo dentro.
 *
 * Son números, no un consejo (ADR-0004), y nada se escribe hasta pasar a
 * registrar el gasto, crear el gasto fijo o crear el ahorro. */
import { useDeferredValue, useEffect, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import type { AfterExpenseResult, PlannedExpense } from "../data/afterExpense";
import { cuotaOptions } from "../data/cuotas";
import { dayMonthLabel } from "../data/format";
import type { DepositChange, HouseExpenseDraft } from "../data/houseCycle";
import type { ProfileDocument } from "../data/model";
import { formatMoney, montoEditable, montoSimulado, simboloDeMoneda, splitMinor } from "../data/money";
import { availableRoute } from "../data/availableRoute";
import { capacityOnDate } from "../data/paymentCapacity";
import type { PersonalCycleView } from "../data/personalCycle";
import { cardCurrencies } from "../data/selectors";
import { financialMonthKeyOf } from "../data/dates";
import { cardCreditOf, cardPaymentsOf, cardRouteOf, coveredByCredit, cyclesBetween, cyclesWithMonthly, cyclesWithPayments, firstDayIn, routeSpan, sharedPayments, type SimulatedCycle, type SimulatedScope } from "../data/simulateSpend";
import { cycleMonthName, type UpcomingCycleRow } from "../data/upcomingCycles";
import { accountViews, cardViews } from "../state/views";
import { categoryColor } from "../visual-kit/categoryVisual";
import { cardTone } from "./CardCarousel";
import { CardRoute, type RouteMonth } from "./CardRoute";
import { AvailableRoute } from "./AvailableRoute";
import { DateField } from "./DateField";
import { DESTINOS, GoalCreateForm } from "./Goals";
import { MarcaCategoria } from "./MarcaCategoria";
import { stageName } from "./PaymentCapacity";
import { SwitchRow } from "./ProductPrimitives";
import { RuleForm } from "./Recurrences";
import { Select } from "./Select";
import { DetailSheet, IssuerBadge, issuerMonogram } from "./TaskPrimitives";
import type { MovementDraft } from "./TransactionDialog";
import { HojaPie } from "./HojaPie";

const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);
const capital = (text: string) => text.replace(/^./, (letter) => letter.toUpperCase());
const COMPRA = DESTINOS.find((destino) => destino.id === "compra");

/** Un grupo del plan, para leer un gasto simulado contra él. */
export interface SimulateGroup { id: string; name: string; emoji?: string; colorRole?: string; amountMinor: number; spentMinor: number; /** Fijos del ciclo que aún no se pagan. */ pendingFixedMinor?: number }

/** Lo que hace falta para mirar los meses que vienen y pasar a registrar. */
export interface SimulateContext {
  /** Los ciclos de Próximos, desde el que está en curso. */
  cycles: UpcomingCycleRow[];
  /** Los mismos ciclos más lejos: doce cuotas pasan de los seis de Próximos. */
  cyclesAhead?: (count: number, expense?: PlannedExpense) => UpcomingCycleRow[];
  /** Lo mismo que se lee al registrar un gasto: cuánto baja lo disponible. */
  preview?: (expense: PlannedExpense) => AfterExpenseResult;
  /** La casa que compartes, para simular un gasto de la casa o a medias. */
  house?: { doc: ProfileDocument; me: string; members: { id: string; name: string }[] };
  /** El depósito a la casa que cambia con ese gasto, como al registrarlo. */
  depositChange?: (expense: HouseExpenseDraft) => DepositChange | undefined;
  /** Tu parte de la casa en el ciclo, para «Crear ahorro». */
  houseShareMinor: number;
  onRegister: (draft: MovementDraft) => void;
}

interface Simulation {
  mode: "once" | "monthly";
  raw: string;
  /** «debito» o el id de una tarjeta. */
  source: string;
  date: string;
  count: number;
  withInterest: boolean;
  scope: SimulatedScope;
  groupId: string;
  /** Cada mes: el ciclo en que empieza. */
  from: string;
}

export function SimulateSpend({ open, onClose, view, doc, groups, context, onNotify }: {
  open: boolean; onClose: () => void; view: PersonalCycleView; doc?: ProfileDocument; groups: SimulateGroup[]; context?: SimulateContext; onNotify?: (message: string) => void;
}) {
  const cycles = context?.cycles ?? [];
  const blank: Simulation = { mode: "once", raw: "", source: "debito", date: view.today, count: 1, withInterest: false, scope: "personal", groupId: "", from: (cycles[1] ?? cycles[0])?.cycle ?? "" };
  const [sim, setSim] = useState<Simulation | null>(null);
  const [step, setStep] = useState<"simular" | "ahorro" | "fijo">("simular");
  const now = sim ?? blank;
  const amount = montoSimulado(now.raw, view.currency);
  const typed = montoEditable(amount / 100);
  const close = () => { setSim(null); setStep("simular"); onClose(); };
  // Al cambiar de paso, el botón tocado ya no está: el foco pasa al título.
  useEffect(() => { if (step !== "simular") document.querySelector<HTMLElement>(".detail-sheet .detail-head h2")?.focus(); }, [step]);
  const startDay = doc?.preferences.startDayOfMonth ?? 1;
  const card = doc?.creditCards.find((candidate) => candidate.id === now.source);

  return (
    <DetailSheet live={step === "simular"} wide={step === "simular" && now.mode === "once"} open={open} onClose={close}
      title={step === "ahorro" ? "Nuevo ahorro" : step === "fijo" ? "Nuevo gasto fijo" : "Simular un gasto"}
      action={step === "simular" ? undefined : <button type="button" className="button-secondary limit-back" onClick={() => setStep("simular")}>Ver simulación</button>}>
      {step === "simular" && <SimulateBody sim={now} onChange={(patch) => setSim({ ...now, ...patch })} amount={amount} view={view} doc={doc} groups={groups} cycles={cycles} startDay={startDay} context={context}
        onRegister={context && ((draft) => { close(); context.onRegister(draft); })}
        onSave={context && doc ? () => setStep("ahorro") : undefined}
        onFixed={() => setStep("fijo")} />}
      {step === "ahorro" && doc && <GoalCreateForm doc={doc} houseShareMinor={context?.houseShareMinor ?? 0} accounts={accountViews(doc)} inicial={COMPRA} initialTarget={typed} onDone={close} />}
      {step === "fijo" && doc && <RuleForm doc={doc} type="expense"
        initial={{ amount: typed, startDate: firstDayIn(now.from, startDay, view.today), ...(card ? { pay: `card:${card.id}:${laneOf(card, view.currency)}` } : {}) }}
        onDone={() => { onNotify?.("Gasto fijo agregado."); close(); }} />}
    </DetailSheet>
  );
}

/** En qué moneda se paga con esa tarjeta: la de la pantalla, si la tiene. */
const laneOf = (card: ProfileDocument["creditCards"][number], currency: string) => (cardCurrencies(card).includes(currency) ? currency : card.currency);

function SimulateBody({ sim, onChange, amount, view, doc, groups, cycles, startDay, context, onRegister, onSave, onFixed }: {
  sim: Simulation; onChange: (patch: Partial<Simulation>) => void; amount: number; view: PersonalCycleView; doc?: ProfileDocument; groups: SimulateGroup[]; cycles: UpcomingCycleRow[]; startDay: number; context?: SimulateContext;
  onRegister?: (draft: MovementDraft) => void; onSave?: () => void; onFixed: () => void;
}) {
  const id = useId();
  const m = (minor: number) => formatMoney(minor, view.currency);
  const monthly = sim.mode === "monthly";
  const cards = doc ? doc.creditCards.filter((candidate) => candidate.deletedAt == null && !candidate.archived) : [];
  const card = cards.find((candidate) => candidate.id === sim.source);
  const nameOf = (cycle: string) => cycleMonthName(cycle, startDay, "long").toLowerCase();
  const usual = view.frequent.length > 0 && !monthly && (
    <div className="personal-simulate-chips" role="group" aria-label="Tus gastos frecuentes">
      {view.frequent.map((item) => (
        <button key={item.label} type="button" className={`house-chip is-pick ${amount === item.amountMinor ? "is-on" : ""}`.trim()}
          onClick={() => onChange({ raw: (item.amountMinor / 100).toFixed(2) })}>{item.label} <b>{m(item.amountMinor)}</b></button>
      ))}
    </div>
  );
  const register = () => {
    if (!onRegister) return;
    if (!card) { onRegister({ type: "expense", amount: montoEditable(amount / 100) }); return; }
    const lane = laneOf(card, view.currency);
    const interest = sim.withInterest && sim.count > 1 ? cuotaOptions(amount, card.annualRatePercent, undefined, [sim.count])[0]?.interestMinor ?? 0 : 0;
    onRegister({
      type: "expense", cardId: card.id, cardCurrency: lane, date: sim.date,
      // Con una tarjeta sólo en dólares, los soles simulados no son el monto.
      ...(lane === view.currency ? { amount: montoEditable(amount / 100) } : {}),
      ...(sim.scope !== "personal" ? { alcance: sim.scope } : {}),
      ...(sim.count > 1 ? { installments: { count: sim.count, ...(interest > 0 && lane === view.currency ? { interest: montoEditable(interest / 100) } : {}) } } : {})
    });
  };

  const route = card != null && !monthly && doc != null;
  const amountField = (
    <label className="field personal-simulate-input">
      <span>Monto</span>
      <span className="input-affix"><b>{simboloDeMoneda(view.currency)}</b>
        <input id={id} autoFocus inputMode="decimal" value={sim.raw} placeholder="0.00" onChange={(event) => onChange({ raw: event.target.value })} />
      </span>
    </label>
  );
  const source = monthly ? (
    <div className="personal-simulate-source">
      {cards.length > 0 && <div className="field"><span>Pagado con</span><Select value={card ? sim.source : "debito"} onChange={(next) => onChange({ source: next })} ariaLabel="Pagado con" options={[{ value: "debito", label: "Débito" }, ...cards.map((candidate) => ({ value: candidate.id, label: candidate.name }))]} /></div>}
      <div className="field"><span>Desde</span><Select value={sim.from} onChange={(from) => onChange({ from })} ariaLabel="Desde" options={cycles.map(({ cycle }) => ({ value: cycle, label: `${capital(nameOf(cycle))} ${cycle.slice(0, 4)}` }))} /></div>
    </div>
  ) : cards.length > 0 && doc && <SourcePicker doc={doc} value={card ? sim.source : "debito"} date={sim.date} onPick={(next) => onChange({ source: next })} />;

  return (
    <section className={`house-detail personal-simulate ${route ? "is-route" : monthly ? "" : "is-route is-debit"}`.trim()}>
      <div className="simulate-start">
        {cycles.length > 0 && (
          <span className="house-seg simulate-mode" role="group" aria-label="Frecuencia del gasto">
            <button type="button" aria-pressed={!monthly} onClick={() => onChange({ mode: "once" })}>Una vez</button>
            <button type="button" aria-pressed={monthly} onClick={() => onChange({ mode: "monthly" })}>Cada mes</button>
          </span>
        )}
        {usual}
        {route
          ? <div className="simulate-pair">{amountField}<div className="field"><span>Fecha de compra</span><DateField value={sim.date} onChange={(next) => onChange({ date: next < view.today ? view.today : next })} ariaLabel="Fecha de compra" /></div></div>
          : amountField}
        {source}
      </div>
      {monthly
        ? <CycleBalances title="Saldo de tu sueldo con este gasto" cycles={cyclesWithMonthly(cycles, amount, sim.from)} nameOf={nameOf} m={m} note={amount > 0 ? `${m(amount * 12)} al año.` : undefined} />
        : route ? <CardAnswer sim={sim} onChange={onChange} amount={amount} view={view} doc={doc} card={card} context={context} startDay={startDay} m={m} />
        : <DebitAnswer amount={amount} view={view} m={m} />}
      {!monthly && <GroupAnswer groups={groups} groupId={sim.groupId} onPick={(groupId) => onChange({ groupId })} amount={amount} m={m} />}
      {(monthly || onRegister) && (
        <HojaPie>
          {monthly
            ? <button type="button" className="button-primary" disabled={amount <= 0} onClick={onFixed}>Crear gasto fijo</button>
            : <>
              {onSave && <button type="button" className="button-secondary" disabled={amount <= 0} onClick={onSave}>Crear ahorro</button>}
              <button type="button" className="button-primary" disabled={amount <= 0} onClick={register}>Registrar gasto</button>
            </>}
        </HojaPie>
      )}
    </section>
  );
}

interface Choice { value: string; name: string; label: ReactNode; detail?: string }

/** Una fila de opciones en la que se elige una: con flechas y con el dedo. */
function Choices({ title, options, value, onPick, className = "" }: { title: string; options: Choice[]; value: string; onPick: (value: string) => void; className?: string }) {
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const by = ["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 0;
    if (!by) return;
    event.preventDefault();
    const next = (index + by + options.length) % options.length;
    onPick(options[next]!.value);
    (event.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
  };
  return (
    <div className={`simulate-choices ${className}`.trim()} role="radiogroup" aria-label={title}>
      {options.map((option, index) => (
        <button key={option.value} type="button" role="radio" aria-checked={option.value === value} tabIndex={option.value === value ? 0 : -1} aria-label={[option.name, option.detail].filter(Boolean).join(", ")}
          onClick={() => onPick(option.value)} onKeyDown={(event) => move(event, index)}><span>{option.label}{option.detail && <small>{option.detail}</small>}</span></button>
      ))}
    </div>
  );
}

/** Débito o una tarjeta, con el día en que se pagaría con cada una. */
function SourcePicker({ doc, value, date, onPick }: { doc: ProfileDocument; value: string; date: string; onPick: (value: string) => void }) {
  const views = useMemo(() => cardViews(doc), [doc]);
  const options: Choice[] = [
    { value: "debito", name: "Débito", label: "Débito", detail: "Pago inmediato" },
    ...doc.creditCards.filter((card) => card.deletedAt == null && !card.archived).map((card) => {
      const look = views.find((candidate) => candidate.id === card.id);
      const due = cardRouteOf(doc, card.id, date)?.dueOn;
      return {
        value: card.id, name: card.name, detail: due ? `Pago ${dayMonthLabel(due)}` : undefined,
        label: <>{look && <IssuerBadge text={look.shortLabel?.trim() || issuerMonogram(look.issuerName, look.name)} color={look.color} on={cardTone(look.colorRole).on} />}<b>{card.name}</b></>
      };
    })
  ];
  return <div className="field simulate-source"><span>Pagado con</span><Choices title="Pagado con" options={options} value={value} onPick={onPick} /></div>;
}

/** Una vez, con débito: contra lo disponible, con los pagos que lo reducen. */
function DebitAnswer({ amount, view, m }: { amount: number; view: PersonalCycleView; m: (minor: number) => string }) {
  const { openingMinor, incomeMinor, steps, endMinor } = availableRoute(view);
  const payments = steps.reduce((sum, step) => sum + step.amountMinor, 0);
  const left = endMinor - amount;
  const over = left < 0;
  const signed = (minor: number) => `${minor < 0 ? "−" : ""}${m(Math.abs(minor))}`;
  return (
    <>
      <AvailableRoute view={view} spendMinor={amount} />
      <div className={`simulate-result ${over ? "is-over" : amount > 0 ? "is-ok" : ""}`.trim()} aria-live="polite">
        <strong>{endMinor < 0 ? `Faltante: ${m(-left)}` : amount === 0 ? `Disponible: ${m(endMinor)}` : over ? `Supera tu disponible por ${m(-left)}` : "Dentro de tu disponible"}</strong>
        <p><span>En tus cuentas hoy</span><b>{signed(openingMinor)}</b></p>
        {incomeMinor > 0 && <p><span>Ingresos por llegar</span><b>{m(incomeMinor)}</b></p>}
        {payments > 0 && <p><span>{view.salaryToConfirm && endMinor >= 0 ? "Pagos vencidos o de hoy" : "Pagos por venir"}</span><b>−{m(payments)}</b></p>}
        {amount > 0 && <p><span>Gasto simulado</span><b>−{m(amount)}</b></p>}
        <p><span>{amount > 0 ? "Saldo después del gasto" : over ? "Faltante" : "Disponible"}</span><b className={over ? "is-neg" : undefined}>{signed(left)}</b></p>
      </div>
    </>
  );
}

/** Los ciclos que se piden: el pago más lejano de doce cuotas entra entero. */
const CICLOS_A_LA_VISTA = 15;

/** Una vez, con tarjeta: cuándo se paga, en qué cuotas y con qué sueldos. */
function CardAnswer({ sim, onChange, amount, view, doc, card, context, startDay, m }: {
  sim: Simulation; onChange: (patch: Partial<Simulation>) => void; amount: number; view: PersonalCycleView; doc: ProfileDocument; card: ProfileDocument["creditCards"][number];
  context?: SimulateContext; startDay: number; m: (minor: number) => string;
}) {
  const house = context?.house;
  const others = house?.members.filter((member) => member.id !== house.me) ?? [];
  const otherName = others.length === 1 ? others[0]!.name : "La casa";
  const scopes: Choice[] = others.length === 0 ? [] : [
    { value: "personal", name: "Personal", label: "Personal" }, { value: "casa", name: "La casa", label: "La casa" },
    ...(others.length === 1 ? [{ value: "medias", name: "A medias", label: "A medias" }] : [])
  ];
  const look = useMemo(() => cardViews(doc).find((candidate) => candidate.id === card.id), [doc, card.id]);
  // No dependen de la compra: se leen una vez, no con cada tecla ni al arrastrar.
  const rows = useMemo(() => context?.cyclesAhead?.(CICLOS_A_LA_VISTA) ?? context?.cycles ?? [], [context?.cyclesAhead, context?.cycles]);
  const span = useMemo(() => routeSpan(doc, card.id, view.today, sim.date), [doc, card.id, view.today, sim.date]);
  const tea = sim.withInterest ? card.annualRatePercent : undefined;
  /* La cuota es la que se registraría: el total repartido sin perder un céntimo. */
  const options = cuotaOptions(Math.max(amount, 1), tea).map((option) => ({ ...option, monthlyMinor: amount > 0 ? splitMinor(option.totalMinor, option.count)[0]! : 0 }));
  const chosen = options.find((option) => option.count === sim.count) ?? options[0]!;
  const interestMinor = amount > 0 ? chosen.interestMinor : 0;
  const parts = useMemo(() => {
    const payments = cardPaymentsOf(doc, card.id, { amountMinor: amount, interestMinor, count: sim.count, date: sim.date, currency: view.currency });
    return sharedPayments(payments, sim.scope, house && { doc: house.doc, me: house.me, members: house.members.map((member) => member.id) });
  }, [doc, card.id, amount, interestMinor, sim.count, sim.date, sim.scope, view.currency, house?.doc, house?.me]);
  const dates = cardRouteOf(doc, card.id, sim.date)!;
  const first = parts[0];
  const credit = useMemo(() => cardCreditOf(doc, card.id, view.currency, view.today), [doc, card.id, view.currency, view.today]);
  const charged = coveredByCredit(parts, credit);
  const covered = Math.min(credit, amount + interestMinor);
  const mineMinor = charged[0]?.mineMinor ?? 0;

  /* Un gasto de la casa se lee como quedaría al registrarlo, con la devolución en tu
     depósito: es lo que el formulario trae marcado. Espera a que se suelte la fecha. */
  const inHouse = sim.scope === "casa";
  const houseAmount = useDeferredValue(amount);
  const houseDate = useDeferredValue(sim.date);
  const houseExpense = useMemo((): PlannedExpense | undefined => (inHouse && houseAmount > 0
    ? { amountMinor: houseAmount, interestMinor, currency: view.currency, date: houseDate, forHousehold: true, source: { kind: "card", id: card.id }, installments: sim.count } : undefined),
  [inHouse, houseAmount, interestMinor, view.currency, houseDate, card.id, sim.count]);
  const deposit = useMemo(() => (houseExpense ? context?.depositChange?.({ amountMinor: houseExpense.amountMinor, date: houseExpense.date, installmentCount: sim.count }) : undefined), [context?.depositChange, houseExpense, sim.count]);
  const houseRows = useMemo(() => (houseExpense ? context?.cyclesAhead?.(CICLOS_A_LA_VISTA, houseExpense) : undefined), [context?.cyclesAhead, houseExpense]);

  const simulated = houseRows ? cyclesBetween(rows, houseRows)
    : cyclesWithPayments(rows, charged.map(({ dueOn, mineMinor: own }) => ({ dueOn, amountMinor: own })), startDay);
  const dueBy = new Map(parts.map((part) => [financialMonthKeyOf(part.dueOn, startDay), part.dueOn]));
  const name = (cycle: string) => cycleMonthName(cycle, startDay, "long").toLowerCase();
  // El ciclo en curso solo sale si el gasto se paga en él.
  const start = simulated[0] && dueBy.has(simulated[0].cycle) ? 0 : 1;
  const last = simulated.reduce((far, cycle, index) => (dueBy.has(cycle.cycle) ? index : far), 0);
  const months: RouteMonth[] = simulated.slice(start, Math.max(start + 6, last + 1)).map((cycle) => ({
    cycle: cycle.cycle, name: name(cycle.cycle), short: capital(cycleMonthName(cycle.cycle, startDay)), beforeMinor: cycle.beforeMinor, mineMinor: cycle.chargeMinor, dueOn: dueBy.get(cycle.cycle)
  }));

  const paid = useMemo(() => (view.capacity
    ? capacityOnDate(doc, view.capacity, sim.date).flatMap((entry) => entry.cards.filter((candidate) => candidate.cardId === card.id).map(() => entry.stage))[0] : undefined),
  [view.capacity, doc, card.id, sim.date]);
  /* La capacidad cuenta también el dinero de tus cuentas. Si el sueldo de un mes
     no cubre su pago, ese mes se dice aquí. */
  const short = simulated.find((cycle) => cycle.chargeMinor > 0 && cycle.afterMinor < 0);

  /* La misma cuenta que «Después de este gasto», con tu parte como la compra.
     Lee el libro como quedaría, así que espera a que se suelte la fecha. */
  const mineTotal = parts.reduce((sum, part) => sum + part.mineMinor, 0);
  const ask = useDeferredValue(mineTotal);
  const askDate = useDeferredValue(sim.date);
  const preview = context?.preview;
  const after = useMemo(() => (houseExpense ? preview?.(houseExpense) : ask > 0
    ? preview?.({ amountMinor: ask, currency: view.currency, date: askDate, source: { kind: "card", id: card.id }, installments: sim.count }) : undefined),
  [preview, houseExpense, ask, askDate, card.id, sim.count, view.currency]);
  // Redondeado donde el renglón o el botón no dan para los céntimos.
  const enSoles = (minor: number) => m(Math.round(minor / 100) * 100).replace(/\.\d{2}$/, "");
  const available = after?.available;
  const limit = !paid || paid.current ? "disponible" : `capacidad de pago de ${stageName(paid)}`;
  /* Sin recortar en cero: un faltante que ya existía es parte de la respuesta. Y
     baja lo que diga esa misma cuenta, que mira también las cuotas siguientes. */
  const total = paid ? (paid.current ? view.marginMinor : paid.marginMinor) : view.availableMinor;
  const left = (paid?.current ? available?.leftMinor : after?.capacity?.leftMinor) ?? total - mineMinor;
  const over = left < 0;
  /* Como lo diría Inicio con la compra registrada: lo disponible no baja de cero, y
     con un gasto de la casa puede subir, porque baja el depósito que restaba. */
  const availableAfter = !available ? view.availableMinor : Math.max(0, inHouse ? available.leftMinor : Math.min(available.availableMinor, available.leftMinor));

  return (
    <>
      <CardRoute today={view.today} dates={dates} {...span} onDate={(date) => onChange({ date })} cardId={card.id} cardName={card.name}
        cardColor={look?.color ?? "var(--data-alert)"} cardOn={look ? cardTone(look.colorRole).on : "var(--on-light)"}
        amountMinor={amount} count={sim.count} scope={sim.scope} withInterest={sim.withInterest} chargeMinor={first?.amountMinor ?? 0} months={months}
        share={sim.scope !== "personal" && first ? { otherName, mineMinor, otherMinor: first.otherMinor } : undefined} m={m} />
      <div className="simulate-options">
        <div className="field">
          <span>Número de cuotas</span>
          <Choices title="Número de cuotas" value={String(sim.count)} onPick={(count) => onChange({ count: Number(count) })} options={options.map((option) => ({
            value: String(option.count), name: option.count === 1 ? "Contado" : `${option.count} cuotas`, label: option.count === 1 ? "Contado" : String(option.count),
            detail: amount > 0 ? enSoles(option.monthlyMinor) : undefined
          }))} />
        </div>
        <SwitchRow checked={sim.withInterest} onChange={(withInterest) => onChange({ withInterest })} label="Con intereses"
          detail={!sim.withInterest ? undefined : card.annualRatePercent != null ? `TEA ${card.annualRatePercent} %, sin seguros ni comisiones` : `${card.name} no tiene TEA registrada. Regístrala en Tarjetas.`} />
        {scopes.length > 0 && <div className="field"><span>Tipo</span><Choices title="Tipo" options={scopes} value={sim.scope} onPick={(scope) => onChange({ scope: scope as SimulatedScope })} /></div>}
      </div>
      <div className={`simulate-result ${amount === 0 ? "" : over ? "is-over" : "is-ok"}`.trim()} aria-live="polite">
        {!paid ? <strong>Sin sueldo previsto para ese pago</strong> : <>
          <span className="simulate-gauge" aria-hidden="true"><i style={{ transform: `scaleX(${total > 0 ? Math.min(1, (total - left) / total) : 1})` }} /></span>
          <strong>{amount === 0 ? capital(limit) : total < 0 ? `Faltante ${paid.current ? "de hoy" : `de ${stageName(paid)}`}: ${m(-left)}` : over ? `Supera tu ${limit} por ${m(-left)}` : `Dentro de tu ${limit}`}</strong>
          <p><span>{paid.current ? "Disponible" : "Capacidad de pago"}</span><span>{amount > 0 && <>{enSoles(total)} → </>}<b className={over ? "is-neg" : undefined}>{m(left)}</b></span></p>
        </>}
        {!paid?.current && <p><span>Disponible hoy</span>{availableAfter === view.availableMinor
          ? <b>{m(view.availableMinor)}{amount > 0 && ", sin cambio"}</b>
          : <span>{enSoles(view.availableMinor)} → <b>{m(availableAfter)}</b></span>}</p>}
        {covered > 0 && <p><span>Pagado con el saldo a favor</span><b>{m(covered)}</b></p>}
        {interestMinor > 0 && <><p><span>Intereses</span><b>{m(interestMinor)}</b></p><p><span>Total de la compra</span><b>{m(amount + interestMinor)}</b></p></>}
        {short && <p><span>Saldo de tu sueldo en {name(short.cycle)}</span><b className="is-neg">{m(short.afterMinor)}</b></p>}
        {laneOf(card, view.currency) !== view.currency && <small>{card.name} cobra en dólares. La simulación está en soles.</small>}
        {deposit && <p><span>Tu depósito{deposit.dueOn ? ` del ${dayMonthLabel(deposit.dueOn)}` : ""}</span><span>{enSoles(deposit.beforeMinor)} → <b>{m(deposit.afterMinor)}</b></span></p>}
        {inHouse && first && <small>La tarjeta cobra {m(first.amountMinor)}.{availableAfter > view.availableMinor && " Disponible hoy sube porque tu depósito a la casa baja."}</small>}
        {!inHouse && first && first.otherMinor > 0 && <small>{`La tarjeta cobra ${m(first.amountMinor)}. Los saldos cuentan la devolución de ${otherName}.`}</small>}
      </div>
    </>
  );
}

/** El saldo previsto de cada ciclo; lo punteado es lo que se lleva el gasto. El
 *  ciclo en curso sólo sale si el gasto se paga en él. */
function CycleBalances({ title, cycles, nameOf, m, note }: { title: string; cycles: SimulatedCycle[]; nameOf: (cycle: string) => string; m: (minor: number) => string; note?: string }) {
  const rows = cycles.filter((cycle, index) => index > 0 || cycle.chargeMinor > 0);
  const full = Math.max(1, ...rows.map((row) => Math.max(row.beforeMinor, 0)));
  return (
    <section className="personal-simulate-groups simulate-cycles" aria-label={title}>
      <span className="house-eyebrow">{title}</span>
      <ul>
        {rows.map((row) => {
          const kept = pct(Math.max(0, row.afterMinor), full);
          return (
            <li key={row.cycle}>
              <span>{capital(nameOf(row.cycle))}</span>
              <span className="simulate-bar" aria-hidden="true">
                {kept > 0 && <i style={{ width: `${kept}%` }} />}
                {row.chargeMinor > 0 && row.beforeMinor > 0 && <u style={{ width: `${pct(row.beforeMinor, full) - kept}%` }} />}
              </span>
              <strong className={row.afterMinor < 0 ? "is-neg" : undefined}>{m(row.afterMinor)}</strong>
            </li>
          );
        })}
      </ul>
      {note && <small className="field-hint">{note}</small>}
    </section>
  );
}

/** Contra el límite de una categoría. Sólo las que tienen uno: sin límite no hay
 *  contra qué medir. Los fijos pendientes ya tienen destino, como en Plan. */
function GroupAnswer({ groups, groupId, onPick, amount, m }: { groups: SimulateGroup[]; groupId: string; onPick: (id: string) => void; amount: number; m: (minor: number) => string }) {
  const planned = groups.filter((group) => group.amountMinor > 0);
  if (planned.length === 0) return null;
  const group = planned.find((candidate) => candidate.id === groupId);
  const pending = group?.pendingFixedMinor ?? 0;
  const taken = group ? group.spentMinor + pending : 0;
  const before = group ? group.amountMinor - taken : 0;
  const left = before - amount;
  const scale = group ? Math.max(group.amountMinor, taken + amount) : 0;
  const color = group ? categoryColor(group) : undefined;
  return (
    <div className="personal-simulate-groups">
      <span className="house-eyebrow">Categoría</span>
      <div className="personal-simulate-chips" role="radiogroup" aria-label="Categoría del gasto">
        {planned.map((candidate) => (
          <button key={candidate.id} type="button" role="radio" aria-checked={candidate.id === groupId}
            className={`house-chip is-pick ${candidate.id === groupId ? "is-on" : ""}`.trim()}
            onClick={() => onPick(candidate.id === groupId ? "" : candidate.id)}><MarcaCategoria color={categoryColor(candidate)} antes />{candidate.name}</button>
        ))}
      </div>
      {group && (
        <div className={`personal-answer ${amount === 0 ? "" : left >= 0 ? "is-ok" : "is-over"}`.trim()} aria-live="polite">
          <span className="house-bar" aria-hidden="true">
            <i style={{ width: `${pct(taken, scale)}%`, background: color }} />
            {amount > 0 && <i className="is-this" style={{ width: `${pct(amount, scale)}%`, background: left >= 0 ? color : "var(--color-data-outflow)" }} />}
          </span>
          <strong>{amount === 0 ? `Saldo de ${group.name}: ${m(before)}` : left >= 0 ? `Dentro del límite de ${group.name}` : `Supera el límite de ${group.name}`}</strong>
          <span>{[
            amount === 0 ? `Límite: ${m(group.amountMinor)}` : left >= 0 ? `Saldo: ${m(left)} de ${m(group.amountMinor)}` : `Exceso: ${m(-left)} sobre ${m(group.amountMinor)}`,
            pending > 0 ? `Gastos fijos pendientes: ${m(pending)}` : ""
          ].filter(Boolean).join(". ")}</span>
        </div>
      )}
    </div>
  );
}
