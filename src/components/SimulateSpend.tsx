/* «Simular un gasto»: un gasto que todavía no existe, leído contra lo que de
 * verdad lo paga (PLA-04, 22 y 29, aprobadas el 2026-12-23).
 *
 *   - Una vez, con débito: contra lo disponible.
 *   - Una vez, con tarjeta: contra la capacidad de pago del mes en que se paga,
 *     en las cuotas que se elijan, y mes a mes en los saldos de Próximos.
 *   - Cada mes: el saldo de cada ciclo con ese gasto fijo dentro.
 *
 * Son números, no un consejo (ADR-0004), y nada se escribe hasta pasar a
 * registrar el gasto, crear el gasto fijo o crear el ahorro. */
import { useEffect, useId, useMemo, useState } from "react";
import { cuotaOptions } from "../data/cuotas";
import { dayMonthLabel, dayMonthMaybeYear } from "../data/format";
import type { ProfileDocument } from "../data/model";
import { formatMoney, montoEditable, montoSimulado, simboloDeMoneda, splitMinor } from "../data/money";
import { capacityOnDate } from "../data/paymentCapacity";
import type { PersonalCycleView } from "../data/personalCycle";
import { cardCurrencies } from "../data/selectors";
import { cardPaymentsOf, cyclesWithMonthly, cyclesWithPayments, firstDayIn, type SimulatedCycle } from "../data/simulateSpend";
import { cycleMonthName, type UpcomingCycleRow } from "../data/upcomingCycles";
import { accountViews } from "../state/views";
import { categoryColor } from "../visual-kit/categoryVisual";
import { DateField } from "./DateField";
import { DESTINOS, GoalCreateForm } from "./Goals";
import { MarcaCategoria } from "./MarcaCategoria";
import { stageName } from "./PaymentCapacity";
import { RuleForm } from "./Recurrences";
import { Select } from "./Select";
import { DetailSheet } from "./TaskPrimitives";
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
  groupId: string;
  /** Cada mes: el ciclo en que empieza. */
  from: string;
}

export function SimulateSpend({ open, onClose, view, doc, groups, context, onNotify }: {
  open: boolean; onClose: () => void; view: PersonalCycleView; doc?: ProfileDocument; groups: SimulateGroup[]; context?: SimulateContext; onNotify?: (message: string) => void;
}) {
  const cycles = context?.cycles ?? [];
  const blank: Simulation = { mode: "once", raw: "", source: "debito", date: view.today, count: 1, withInterest: false, groupId: "", from: (cycles[1] ?? cycles[0])?.cycle ?? "" };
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
    <DetailSheet live={step === "simular"} open={open} onClose={close}
      title={step === "ahorro" ? "Nuevo ahorro" : step === "fijo" ? "Nuevo gasto fijo" : "Simular un gasto"}
      action={step === "simular" ? undefined : <button type="button" className="button-secondary limit-back" onClick={() => setStep("simular")}>Ver simulación</button>}>
      {step === "simular" && <SimulateBody sim={now} onChange={(patch) => setSim({ ...now, ...patch })} amount={amount} view={view} doc={doc} groups={groups} cycles={cycles} startDay={startDay}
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

function SimulateBody({ sim, onChange, amount, view, doc, groups, cycles, startDay, onRegister, onSave, onFixed }: {
  sim: Simulation; onChange: (patch: Partial<Simulation>) => void; amount: number; view: PersonalCycleView; doc?: ProfileDocument; groups: SimulateGroup[]; cycles: UpcomingCycleRow[]; startDay: number;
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
      ...(sim.count > 1 ? { installments: { count: sim.count, ...(interest > 0 && lane === view.currency ? { interest: montoEditable(interest / 100) } : {}) } } : {})
    });
  };

  return (
    <section className="house-detail personal-simulate">
      {cycles.length > 0 && (
        <span className="house-seg simulate-mode" role="group" aria-label="Frecuencia del gasto">
          <button type="button" aria-pressed={!monthly} onClick={() => onChange({ mode: "once" })}>Una vez</button>
          <button type="button" aria-pressed={monthly} onClick={() => onChange({ mode: "monthly" })}>Cada mes</button>
        </span>
      )}
      {usual}
      <label className="field personal-simulate-input">
        <span>Monto</span>
        <span className="input-affix"><b>{simboloDeMoneda(view.currency)}</b>
          <input id={id} autoFocus inputMode="decimal" value={sim.raw} placeholder="0.00" onChange={(event) => onChange({ raw: event.target.value })} />
        </span>
      </label>
      {(cards.length > 0 || monthly) && (
        <div className="personal-simulate-source">
          {cards.length > 0 && <div className="field"><span>Pagado con</span><Select value={card ? sim.source : "debito"} onChange={(source) => onChange({ source })} ariaLabel="Pagado con" options={[{ value: "debito", label: "Débito" }, ...cards.map((candidate) => ({ value: candidate.id, label: candidate.name }))]} /></div>}
          {monthly
            ? <div className="field"><span>Desde</span><Select value={sim.from} onChange={(from) => onChange({ from })} ariaLabel="Desde" options={cycles.map(({ cycle }) => ({ value: cycle, label: `${capital(nameOf(cycle))} ${cycle.slice(0, 4)}` }))} /></div>
            : card && <div className="field"><span>Fecha de compra</span><DateField value={sim.date} onChange={(next) => onChange({ date: next < view.today ? view.today : next })} ariaLabel="Fecha de compra" /></div>}
        </div>
      )}
      {monthly
        ? <CycleBalances title="Saldo de tu sueldo con este gasto" cycles={cyclesWithMonthly(cycles, amount, sim.from)} nameOf={nameOf} m={m} note={amount > 0 ? `${m(amount * 12)} al año.` : undefined} />
        : <OnceAnswer sim={sim} onChange={onChange} amount={amount} view={view} doc={doc} card={card} cycles={cycles} startDay={startDay} nameOf={nameOf} m={m} />}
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

/** Una vez: la respuesta y, con tarjeta, sus cuotas y los meses que las pagan. */
function OnceAnswer({ sim, onChange, amount, view, doc, card, cycles, startDay, nameOf, m }: {
  sim: Simulation; onChange: (patch: Partial<Simulation>) => void; amount: number; view: PersonalCycleView; doc?: ProfileDocument; card?: ProfileDocument["creditCards"][number];
  cycles: UpcomingCycleRow[]; startDay: number; nameOf: (cycle: string) => string; m: (minor: number) => string;
}) {
  const cardId = card?.id;
  const paid = useMemo(() => (!cardId || !view.capacity || !doc ? undefined
    : capacityOnDate(doc, view.capacity, sim.date).flatMap((entry) => entry.cards.filter((candidate) => candidate.cardId === cardId).map((candidate) => ({ ...candidate, stage: entry.stage })))[0]),
  [cardId, view.capacity, doc, sim.date]);
  const tea = sim.withInterest ? card?.annualRatePercent : undefined;
  /* La cuota es la que quedaría registrada: el total repartido sin perder un céntimo. */
  const options = card ? cuotaOptions(amount, tea).map((option) => ({ ...option, monthlyMinor: splitMinor(option.totalMinor, option.count)[0] })) : [];
  const chosen = options.find((option) => option.count === sim.count);
  const payments = useMemo(() => (doc && cardId && amount > 0
    ? cardPaymentsOf(doc, cardId, { amountMinor: amount, interestMinor: chosen?.interestMinor, count: sim.count, date: sim.date, currency: view.currency }) : []),
  [doc, cardId, amount, chosen?.interestMinor, sim.count, sim.date, view.currency]);
  const quotas = sim.count > 1 && chosen != null;
  const pays = quotas ? chosen.monthlyMinor : amount;
  const name = !paid || paid.stage.current ? "disponible" : `capacidad de pago de ${stageName(paid.stage)}`;
  const total = paid ? paid.stage.amountMinor : view.availableMinor;
  const left = total - pays;
  const fits = left >= 0;
  const dueOn = payments[0]?.dueOn ?? paid?.dueOn;
  const due = dueOn ? `Pago: ${dayMonthLabel(dueOn)}` : "";
  /* Con tarjeta y sin un sueldo previsto que la pague no hay contra qué medir:
     compararla con el dinero de hoy daba una respuesta de otro mes. */
  const unknown = card != null && !paid;

  const simulated = cyclesWithPayments(cycles, payments, startDay);
  const first = simulated.find((cycle) => cycle.chargeMinor > 0);
  const base = first && first.beforeMinor > 0 ? first : undefined;
  const last = payments.at(-1);
  /* La capacidad cuenta también el dinero de tus cuentas. Si el sueldo de ese mes
     no cubre el pago, se dice aquí mismo: abajo ese mes sale en negativo. */
  const beyond = fits && first && first.afterMinor < 0 ? first : undefined;

  return (
    <>
      {!unknown && (
        <span className="personal-stack is-gauge" role="img" aria-label={`${quotas ? "Primera cuota" : "Gasto"} ${m(pays)}, ${name} ${m(total)}`}>
          {pays > 0 && <i style={{ width: `${pct(pays, Math.max(total, pays))}%`, background: fits ? "var(--color-ink-primary)" : "var(--color-data-outflow)" }} />}
          <i style={{ flex: 1, background: "var(--color-data-income)" }} />
        </span>
      )}
      {unknown ? (
        <div className="personal-answer" aria-live="polite">
          <strong>Sin sueldo previsto para ese pago</strong>
          {due && <span>{due}</span>}
        </div>
      ) : (
        <div className={`personal-answer ${amount === 0 || beyond ? "" : fits ? "is-ok" : "is-over"}`.trim()} aria-live="polite">
          <strong>{amount === 0 ? `${capital(name)}: ${m(total)}` : fits ? `Dentro de tu ${name}` : `Supera tu ${name} por ${m(-left)}`}</strong>
          {(paid || (amount > 0 && fits)) && <span>{[amount > 0 && fits ? `Saldo después ${quotas ? "de la primera cuota" : "del gasto"}: ${m(left)}` : "", due].filter(Boolean).join(". ")}</span>}
          {beyond && <span>Saldo de tu sueldo en {nameOf(beyond.cycle)}: {m(beyond.afterMinor)}</span>}
        </div>
      )}
      {card && amount > 0 && (
        <div className="personal-simulate-groups cuota-compare">
          <span className="house-eyebrow">Pago en cuotas</span>
          <span className="house-seg" role="group" aria-label="Intereses">
            <button type="button" aria-pressed={!sim.withInterest} onClick={() => onChange({ withInterest: false })}>Sin intereses</button>
            <button type="button" aria-pressed={sim.withInterest} onClick={() => onChange({ withInterest: true })}>Con la TEA</button>
          </span>
          <div className={`cuota-picks ${sim.withInterest ? "has-interest" : ""} ${base ? "has-share" : ""}`.replace(/\s+/g, " ").trim()}>
            <div className="cuota-pick is-head" aria-hidden="true"><span>Cuotas</span><span>Al mes</span>{sim.withInterest && <span>Intereses</span>}{base && <span>De {sim.withInterest ? cycleMonthName(base.cycle, startDay).toLowerCase() : nameOf(base.cycle)}</span>}</div>
            <div role="radiogroup" aria-label="Número de cuotas">
              {options.map((option) => {
                const label = option.count === 1 ? "Contado" : `${option.count} cuotas`;
                const share = base ? `${Math.round((option.monthlyMinor / base.beforeMinor) * 100)} %` : "";
                return (
                  <button key={option.count} type="button" role="radio" aria-checked={option.count === sim.count} className="cuota-pick" onClick={() => onChange({ count: option.count })}
                    aria-label={[label, `${m(option.monthlyMinor)}${option.count > 1 ? " al mes" : ""}`, option.interestMinor > 0 ? `intereses ${m(option.interestMinor)}` : "", base ? `${share} del saldo de ${nameOf(base.cycle)}` : ""].filter(Boolean).join(", ")}>
                    <b>{option.count === 1 ? label : `${option.count}×`}</b><span>{m(option.monthlyMinor)}</span>
                    {sim.withInterest && <span>{m(option.interestMinor)}</span>}
                    {base && <span>{share}</span>}
                  </button>
                );
              })}
            </div>
          </div>
          <small className="field-hint">
            {[
              sim.withInterest && (card.annualRatePercent != null
                ? `TEA de ${card.name}: ${card.annualRatePercent} %, sin seguros ni comisiones.`
                : `${card.name} no tiene TEA registrada. Regístrala en Tarjetas para calcular los intereses.`),
              base && `Proporción del saldo de tu sueldo en ${nameOf(base.cycle)}, ${m(base.beforeMinor)}.`
            ].filter(Boolean).join(" ")}
          </small>
        </div>
      )}
      {first && (
        <CycleBalances title={`Saldo de tu sueldo ${quotas ? `con ${sim.count} cuotas` : "con este gasto"}`} cycles={simulated} nameOf={nameOf} m={m}
          note={quotas && last ? `Última cuota: ${dayMonthMaybeYear(last.dueOn, view.today).replace(/\.$/, "")}.` : undefined} />
      )}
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
