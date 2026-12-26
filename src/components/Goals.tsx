/* Ahorro (antes «Metas»; Gonzalo, 2026-12-23: «más claro para qué sirve»).
 *
 * Arriba, qué parte del dinero de tus cuentas ya tiene destino y cuánto toca
 * aportar en este ciclo. Abajo, un ahorro por tarjeta con su avance, su aporte y
 * cuándo se completaría. Tocar la tarjeta abre el ahorro: su historial, aportar,
 * retirar y editar. Los que ya se usaron van al final, en «Usados». En el modelo siguen llamándose `savingsGoals`. */
import { useId, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { useFichaPedida } from "../state/fichaPedida";
import type { ColorRole, ProfileDocument } from "../data/model";
import type { SavingsRoom } from "../data/savingsRoom";
import { goalAccountSplits, goalEntries, goalPlan, monthlyPaymentsNow, type AccountSplit, type GoalPlan } from "../data/goalPlan";
import { formatMoney, montoEditable, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { compareISO, cyclesUntil, todayISO } from "../data/dates";
import { monthLabelShort } from "../data/format";
import { accountViews, goalCurrencySummaries, goalViews, overcommitViews, type AccountView, type GoalView } from "../state/views";
import { store } from "../state/useStore";
import { publishAviso } from "../account/session";
import type { MovementDraft } from "./TransactionDialog";
import { IconAdd, IconOutflow } from "../visual-kit/icons";
import { accountColors } from "./CashNow";
import { Cifra } from "./Cifra";
import { DateField } from "./DateField";
import { useEnElSaldo } from "./EnElSaldo";
import { EstadoTag, type Estado } from "./EstadoTag";
import { StatusBanner } from "./FeedbackPrimitives";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Glifo } from "./Glifo";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { Medidor } from "./Medidor";
import { SwitchRow } from "./ProductPrimitives";
import { Select } from "./Select";
import { DetailSheet } from "./TaskPrimitives";
import { Vacio } from "./Vacio";
import { HojaPie } from "./HojaPie";
import { JuntasSection, NuevaJunta } from "./Juntas";

const fecha = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short", year: "numeric" });
const dateText = (iso: string) => fecha.format(new Date(`${iso}T12:00:00`));
const monthText = (monthKey: string) => `${monthLabelShort(monthKey)} ${monthKey.slice(0, 4)}`;
const HISTORY_ROWS = 6;
/** Cada cambio en un ahorro lo dice y se puede deshacer, como en el resto de la app. */
const avisar = (message: string) => publishAviso({ message, undo: true });

// ---- para qué es ------------------------------------------------------------------

export interface Destino { id: string; label: string; emoji: string; colorRole: ColorRole }
/** El destino pone el nombre, el dibujo y el color; todo se puede cambiar. */
export const DESTINOS: Destino[] = [
  { id: "emergencia", label: "Emergencias", emoji: "🛟", colorRole: "transport" },
  { id: "viaje", label: "Viaje", emoji: "✈️", colorRole: "leisure" },
  { id: "compra", label: "Compra", emoji: "🛍️", colorRole: "food" },
  { id: "vivienda", label: "Vivienda", emoji: "🏠", colorRole: "housing" },
  { id: "estudios", label: "Estudios", emoji: "🎓", colorRole: "education" },
  { id: "otro", label: "Otro", emoji: "🎯", colorRole: "savings" }
];

function DestinoChips({ value, onPick }: { value?: string; onPick: (destino: Destino) => void }) {
  return (
    <div className="fondo-destinos" role="radiogroup" aria-label="Destino">
      {DESTINOS.map((destino) => (
        <button key={destino.id} type="button" role="radio" aria-checked={value === destino.id} className={`fondo-destino ${value === destino.id ? "is-on" : ""}`.trim()} onClick={() => onPick(destino)}>
          <Glifo emoji={destino.emoji} /><span>{destino.label}</span>
        </button>
      ))}
    </div>
  );
}

// ---- la pantalla ------------------------------------------------------------------

export function SavingsView({ doc, room = null, houseShareMinor = 0, onDraft }: { doc: ProfileDocument; room?: SavingsRoom | null; /** Tu parte de la casa en el ciclo. */ houseShareMinor?: number; onDraft?: (draft: MovementDraft) => void }) {
  const today = todayISO();
  const all = goalViews(doc, today);
  const goals = all.filter((goal) => goal.usedOn == null);
  const used = all.filter((goal) => goal.usedOn != null).sort((a, b) => compareISO(b.usedOn!, a.usedOn!));
  const accounts = accountViews(doc);
  const overcommits = overcommitViews(doc);
  const plans = new Map(goals.map((goal) => [goal.id, goalPlan(doc, goal.id, today)]));
  const splits = goalAccountSplits(doc, today);
  const summaries = goalCurrencySummaries(goals);
  /* Dos ahorros pueden guardar el mismo color: en la barra se confundirían. */
  const colors = accountColors(doc.savingsGoals.filter((goal) => goals.some((view) => view.id === goal.id)));
  const [adding, setAdding] = useState<Destino | "libre" | null>(null);
  const [newJunta, setNewJunta] = useState(false);

  const cycle = summaries.map(({ currency }) => {
    const rows = goals.filter((goal) => goal.currency === currency).flatMap((goal) => plans.get(goal.id) ?? []).filter((plan) => plan.dueMinor != null);
    const dueMinor = rows.reduce((sum, plan) => sum + (plan.dueMinor ?? 0), 0);
    const pendingMinor = rows.reduce((sum, plan) => sum + plan.pendingMinor, 0);
    return { currency, dueMinor, pendingMinor };
  }).filter((row) => row.dueMinor > 0);
  const own = room && cycle.find((row) => row.currency === room.currency);
  const excess = own && room ? own.dueMinor - room.roomMinor : 0;

  const juntaButton = <button id="new-junta" type="button" className="button-secondary" aria-haspopup="dialog" onClick={() => setNewJunta(true)}><IconAdd size={15} aria-hidden="true" /> Nueva junta</button>;
  const sheet = (
    <>
    <DetailSheet open={adding != null} title="Nuevo ahorro" onClose={() => setAdding(null)}>
      {adding != null && <GoalCreateForm doc={doc} houseShareMinor={houseShareMinor} accounts={accounts} inicial={adding === "libre" ? undefined : adding} onDone={() => setAdding(null)} />}
    </DetailSheet>
    <NuevaJunta doc={doc} open={newJunta} onClose={() => setNewJunta(false)} />
    </>
  );

  if (goals.length === 0) return (
    <div className="domain-view" id="plan-panel" role="tabpanel" aria-label="Plan, ahorro">
      <div className="fondos">
      <JuntasSection doc={doc} solo="abiertas" />
      <section className="house-card fondos-vacio">
        <Vacio dibujo="meta" title="Dinero apartado para un fin" detail="Una parte del dinero de tus cuentas, separada para un viaje, una compra o una emergencia." actionId="new-goal" actionLabel="Nuevo ahorro" popup onAction={() => setAdding("libre")} />
        <div className="fondos-otra">{juntaButton}</div>
        <div className="fondos-ejemplo">
          <h3>Ejemplo: viaje en junio</h3>
          <ol className="fondos-pasos">
            <li><b>Monto objetivo</b><span>S/ 1,200.00</span></li>
            <li><b>Aporte por ciclo</b><span>S/ 200.00 durante 6 ciclos</span></li>
            <li><b>Avance al segundo ciclo</b><span>S/ 400.00 de S/ 1,200.00</span></li>
          </ol>
        </div>
      </section>
      <JuntasSection doc={doc} solo="completas" />
      <UsedGoals goals={used} />
      </div>
      {sheet}
    </div>
  );

  return (
    <div className="domain-view" id="plan-panel" role="tabpanel" aria-label="Plan, ahorro">
      <div className={`fondos ${goals.length === 1 ? "is-single" : ""}`.trim()}>
        <section className="house-card plan-reparto-head goals-head" aria-label="Dinero apartado">
          <div className="plan-reparto-top">
            <div className="goals-totals">
              {summaries.map((summary) => (
                <div className="plan-reparto-headline" key={summary.currency}>
                  <strong><Cifra texto={formatMoney(summary.reservedMinor, summary.currency)} /></strong>
                  <span>Dinero apartado</span>
                </div>
              ))}
            </div>
            <div className="goals-nuevo"><button id="new-goal" type="button" className="button-secondary" aria-haspopup="dialog" onClick={() => setAdding("libre")}><IconAdd size={15} aria-hidden="true" /> Nuevo ahorro</button>{juntaButton}</div>
          </div>
          {splits.length > 0 && <div className="fondos-cuentas">{splits.map((split) => <AccountBar key={split.accountId} split={split} goals={goals} colors={colors} />)}</div>}
          {(cycle.length > 0 || room) && (
            <dl className="plan-reparto-source">
              {cycle.length > 0 && <div><dt>Aporte pendiente de este ciclo</dt><dd>{cycle.map((row) => formatMoney(row.pendingMinor, row.currency)).join(" y ")}</dd></div>}
              {room && <div><dt>Capacidad de ahorro</dt><dd>{formatMoney(room.roomMinor, room.currency)}</dd></div>}
            </dl>
          )}
          {room && excess > 0 && <p className="plan-reparto-sentence is-over">El aporte de este ciclo supera tu capacidad de ahorro en {formatMoney(excess, room.currency)}.</p>}
        </section>
        {overcommits.length > 0 && (
          <StatusBanner tone="error" icon={IconOutflow}>Lo apartado supera el saldo de {overcommits.map((o) => `${o.accountName} (${o.earmarkedLabel} de ${o.realLabel})`).join(", ")}.</StatusBanner>
        )}
        <div className="goal-cards">
          {goals.map((goal) => <GoalCard key={goal.id} doc={doc} goal={goal} plan={plans.get(goal.id) ?? null} color={colors.get(goal.id) ?? goal.color} accounts={accounts} houseShareMinor={houseShareMinor} onDraft={onDraft} />)}
        </div>
        <JuntasSection doc={doc} />
        <UsedGoals goals={used} />
      </div>
      {sheet}
    </div>
  );
}

/** Los ahorros que ya se usaron: cuánto y cuándo. No piden aportes. */
function UsedGoals({ goals }: { goals: GoalView[] }) {
  if (goals.length === 0) return null;
  return (
    <section className="house-card fondos-usados" aria-label="Usados">
      <h2>Usados</h2>
      <ul>
        {goals.map((goal) => (
          <li key={goal.id}>
            <span className="house-glyph" aria-hidden="true"><Glifo emoji={goal.emoji ?? "🎯"} /></span>
            <span className="goal-card-name"><strong>{goal.name}</strong><small>{formatMoney(goal.usedMinor, goal.currency)}, {dateText(goal.usedOn!)}</small></span>
            <button type="button" className="pill-button" aria-label={`Reabrir ${goal.name}`} onClick={() => { if (store.reopenGoal(goal.id)) avisar(`${goal.name}: ahorro reabierto.`); }}>Reabrir</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Una cuenta y a qué está destinado su saldo. */
function AccountBar({ split, goals, colors }: { split: AccountSplit; goals: GoalView[]; colors: Map<string, string> }) {
  const m = (minor: number) => formatMoney(minor, split.currency);
  const whole = Math.max(1, split.freeMinor + split.parts.reduce((sum, part) => sum + part.amountMinor, 0));
  const parts = split.parts.map((part) => ({ ...part, goal: goals.find((goal) => goal.id === part.goalId) }));
  return (
    <div className="fondos-cuenta">
      <p><span>Saldo de {split.name}</span><b>{m(split.balanceMinor)}</b></p>
      <span className="plan-reparto-bar" role="img" aria-label={[...parts.map((part) => `${part.goal?.name}: ${m(part.amountMinor)}`), `Sin apartar: ${m(split.freeMinor)}`].join(", ")}>
        {parts.map((part) => <i key={part.goalId} style={{ width: `${(part.amountMinor / whole) * 100}%`, background: colors.get(part.goalId), "--tramo": colors.get(part.goalId) } as CSSProperties}>{part.goal?.emoji && part.amountMinor / whole >= 0.07 && <span><Glifo emoji={part.goal.emoji} /></span>}</i>)}
        {split.freeMinor > 0 && <i className="is-free" />}
      </span>
      <ul className="fondos-leyenda" aria-hidden="true">
        {parts.map((part) => <li key={part.goalId}><i style={{ background: colors.get(part.goalId) }} />{part.goal?.name}<b>{m(part.amountMinor)}</b></li>)}
        <li><i className="is-free" />Sin apartar<b>{m(split.freeMinor)}</b></li>
      </ul>
    </div>
  );
}

// ---- un ahorro ---------------------------------------------------------------------

type Hoja = "detalle" | "aportar" | "sacar" | "editar";

const estadoDe = (goal: GoalView, plan: GoalPlan | null, complete: boolean): Estado | null =>
  complete ? "completado" : goal.overdue ? "vencido" : !plan || plan.dueMinor == null ? null
    /* Dice lo mismo que el renglón de abajo: si el aporte de este ciclo ya entró. */
    : plan.pendingMinor === 0 ? "al-dia" : "pendiente";

function GoalCard({ doc, goal, plan, color, accounts, houseShareMinor, onDraft }: { doc: ProfileDocument; goal: GoalView; plan: GoalPlan | null; color: string; accounts: AccountView[]; houseShareMinor: number; onDraft?: (draft: MovementDraft) => void }) {
  const [hoja, setHoja] = useState<Hoja | null>(null);
  /* Aportar desde la tarjeta cierra al terminar; desde el ahorro, vuelve a él. */
  const [desde, setDesde] = useState<"tarjeta" | "detalle">("tarjeta");
  const m = (minor: number) => formatMoney(minor, goal.currency);
  const complete = goal.targetMinor > 0 && goal.reservedMinor >= goal.targetMinor;
  const estado = estadoDe(goal, plan, complete);
  useFichaPedida((id) => id === goal.id, () => open("detalle", "detalle"));
  /* La etiqueta entra con su animación sólo si se completó con la vista abierta. */
  const [wasComplete] = useState(complete);
  const account = accounts.find((candidate) => candidate.id === goal.backingAccountId);
  const when = goal.targetDate ? dateText(goal.targetDate) : "Sin fecha";
  const cycleRow = plan?.dueMinor != null
    ? { label: "Aporte de este ciclo", value: plan.pendingMinor === 0 ? m(plan.contributedMinor) : `${m(Math.max(0, plan.contributedMinor))} de ${m(plan.dueMinor)}` }
    : { label: "Pendiente", value: goal.remainingLabel ?? m(0) };
  const estimate = plan?.estimatedMonth ? monthText(plan.estimatedMonth) : "Sin estimación";
  const facts = complete
    ? [{ label: "Cuenta", value: account?.name ?? "Sin cuenta" }, { label: "Pendiente", value: m(0) }]
    : [cycleRow, { label: "Fecha estimada", value: estimate }];
  const open = (next: Hoja, origin: "tarjeta" | "detalle") => { setDesde(origin); setHoja(next); };
  const close = () => setHoja(desde === "detalle" && hoja !== "detalle" ? "detalle" : null);
  const title = hoja === "aportar" ? `Aportar a ${goal.name}` : hoja === "sacar" ? `Retirar de ${goal.name}` : hoja === "editar" ? `Editar ${goal.name}` : goal.name;

  return (
    <article className="house-card goal-row goal-card" style={{ "--meta": color } as CSSProperties}>
      <button type="button" className="goal-card-open" onClick={() => open("detalle", "detalle")} aria-label={`Ver ${goal.name}: ${goal.reservedLabel} de ${goal.targetLabel}, ${goal.percent}%, ${when.toLocaleLowerCase("es-PE")}`} aria-haspopup="dialog">
        <span className="house-glyph" aria-hidden="true"><Glifo emoji={goal.emoji ?? "🎯"} /></span>
        <span className="goal-card-name"><strong>{goal.name}</strong><small>{when}</small></span>
        {estado && <span className="goal-status"><EstadoTag key={estado} estado={estado} nuevo={complete && !wasComplete} /></span>}
        <span className="goal-card-figure" data-largo={goal.reservedLabel.length + goal.targetLabel.length > 24 || undefined}><strong><Cifra texto={goal.reservedLabel} /></strong><small>de {goal.targetLabel}</small><b>{goal.percent}%</b></span>
        <Medidor className="goal-card-bar" spent={Math.min(100, goal.percent)} total={100} color={color} label={`${goal.percent}% completado`} />
      </button>
      <dl className="goal-card-facts">{facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
      <button type="button" className={`${plan && plan.pendingMinor > 0 ? "button-primary" : "button-secondary"} goal-card-add`} onClick={() => open(complete ? "sacar" : "aportar", "tarjeta")} aria-label={`${complete ? "Retirar de" : "Aportar a"} ${goal.name}`} aria-haspopup="dialog">{complete ? "Retirar" : "Aportar"}</button>

      <DetailSheet open={hoja != null} title={title} onClose={close}>
        {hoja === "detalle" && (
          <div className="fondo-detalle">
            <div className="fondo-detalle-cifra">
              {estado && <EstadoTag estado={estado} />}
              <strong><Cifra texto={goal.reservedLabel} /></strong><span>de {goal.targetLabel}, {goal.percent}%</span>
              <Medidor className="goal-card-bar" spent={Math.min(100, goal.percent)} total={100} color={color} label={`${goal.percent}% completado`} />
            </div>
            <dl className="goal-card-facts">
              {goal.monthsOfExpenses && <div><dt>Monto objetivo</dt><dd>{goal.monthsOfExpenses} {goal.monthsOfExpenses === 1 ? "mes" : "meses"} de gastos</dd></div>}
              {!complete && <div><dt>Pendiente</dt><dd>{goal.remainingLabel}</dd></div>}
              {plan?.dueMinor != null && <div><dt>{cycleRow.label}</dt><dd>{cycleRow.value}</dd></div>}
              {plan && !complete && <div><dt>Aporte promedio por ciclo</dt><dd>{m(Math.max(0, plan.averageMinor))}</dd></div>}
              <div><dt>{goal.overdue ? "Fecha vencida" : "Fecha objetivo"}</dt><dd>{when}</dd></div>
              {!complete && <div><dt>Fecha estimada</dt><dd>{estimate}</dd></div>}
              {account && <div><dt>Cuenta</dt><dd>{account.name}</dd></div>}
            </dl>
            <HojaPie>
              {!complete && <button type="button" className="button-primary" onClick={() => open("aportar", "detalle")}>Aportar</button>}
              {goal.reservedMinor > 0 && <button type="button" className={complete ? "button-primary" : "button-secondary"} onClick={() => open("sacar", "detalle")}>Retirar</button>}
              <button type="button" className="button-secondary" onClick={() => open("editar", "detalle")}>Editar</button>
            </HojaPie>
            <GoalHistory doc={doc} goal={goal} accounts={accounts} />
          </div>
        )}
        {(hoja === "aportar" || hoja === "sacar") && <GoalMoneyForm key={hoja} goal={goal} plan={plan} accounts={accounts} taking={hoja === "sacar"} complete={complete} emergency={doc.savingsGoals.find((candidate) => candidate.id === goal.id)?.emoji === DESTINOS[0].emoji} onDone={close} onDraft={onDraft} />}
        {hoja === "editar" && <GoalEditForm doc={doc} goal={goal} houseShareMinor={houseShareMinor} onDone={close} onRemoved={() => { setHoja(null); window.requestAnimationFrame(() => document.getElementById("new-goal")?.focus()); }} />}
      </DetailSheet>
    </article>
  );
}

function GoalHistory({ doc, goal, accounts }: { doc: ProfileDocument; goal: GoalView; accounts: AccountView[] }) {
  const entries = useMemo(() => goalEntries(doc, goal.id), [doc, goal.id]);
  const [all, setAll] = useState(false);
  if (entries.length === 0) return null;
  return (
    <section className="fondo-historial" aria-label="Aportes">
      <h3>Aportes</h3>
      <ul>
        {(all ? entries : entries.slice(0, HISTORY_ROWS)).map((entry) => (
          <li key={entry.id}>
            <span><b>{dateText(entry.date)}</b><small>{entry.amountMinor < 0 ? "A" : "De"} {accounts.find((account) => account.id === entry.accountId)?.name ?? "otra cuenta"}</small></span>
            <strong>{entry.amountMinor < 0 ? "−" : "+"}{formatMoney(Math.abs(entry.amountMinor), goal.currency)}</strong>
          </li>
        ))}
      </ul>
      {!all && entries.length > HISTORY_ROWS && <button type="button" className="button-secondary" onClick={() => setAll(true)}>Ver más</button>}
    </section>
  );
}

// ---- aportar y sacar --------------------------------------------------------------

function GoalMoneyForm({ goal, plan, accounts, taking, complete, emergency, onDone, onDraft }: { goal: GoalView; plan: GoalPlan | null; accounts: AccountView[]; taking: boolean; complete: boolean; emergency: boolean; onDone: () => void; onDraft?: (draft: MovementDraft) => void }) {
  const earmark = goal.funding === "earmark";
  const eligible = accounts.filter((account) => account.currency === goal.currency && (!earmark || account.id === goal.backingAccountId));
  /* Lo que toca este ciclo ya viene escrito: es lo que casi siempre se aporta. */
  const [amount, setAmount] = useState(taking ? (complete ? (goal.reservedMinor / 100).toFixed(2) : "") : plan && plan.pendingMinor > 0 ? (plan.pendingMinor / 100).toFixed(2) : "");
  /* Un fondo de emergencia se vuelve a completar después de usarlo: ahí el motivo se escoge. */
  const [reason, setReason] = useState<"compra" | "otro" | null>(emergency ? null : "compra");
  const [accountId, setAccountId] = useState(eligible.find((account) => account.id === goal.backingAccountId)?.id ?? eligible[0]?.id ?? "");
  const [errors, setErrors] = useState<{ account?: string; amount?: string; reason?: string }>({});
  const formId = useId();
  const m = (minor: number) => formatMoney(minor, goal.currency);
  const account = eligible.find((candidate) => candidate.id === accountId);
  const minor = parseMoneyToMinor(amount, goal.currency) ?? 0;
  const signed = (taking ? -1 : 1) * Math.max(0, minor);
  /* Lo apartado en la misma cuenta no mueve su saldo: no hay nada que indicar. */
  const enSaldo = useEnElSaldo(store.getSnapshot().document, earmark ? "" : accountId, todayISO());

  const buying = taking && reason === "compra" && onDraft != null;
  const closes = taking && reason === "compra" && minor > 0 && minor === goal.reservedMinor;
  const overMinor = taking ? 0 : goal.reservedMinor + signed - goal.targetMinor;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const registering = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "gasto";
    const next = {
      reason: taking && !reason ? "Elige el motivo." : undefined,
      account: accountId ? undefined : "Elige una cuenta.",
      amount: minor <= 0 ? "Ingresa un monto mayor que cero."
        : taking && minor > goal.reservedMinor ? `Dispones de ${goal.reservedLabel} en este ahorro.`
        : !taking && account && !enSaldo.inBalance && minor > account.availableMinor ? `Dispones de ${account.availableLabel} sin apartar en ${account.name}.` : undefined
    };
    if (next.account || next.amount || next.reason) { setErrors(next); focusFirstInvalid(event.currentTarget); return; }
    const own = { kind: "account" as const, id: accountId };
    const pot = { kind: "savings" as const, id: goal.id };
    const saved = taking ? store.withdrawSavings(goal.id, minor, { accountId, date: todayISO(), purchase: reason === "compra", inBalance: enSaldo.inBalance })
      : earmark ? store.allocateSavings(goal.id, minor, todayISO())
      : store.addMovement({ kind: "transfer", amountMinor: minor, date: todayISO(), from: own, to: pot, goalId: goal.id, ...(enSaldo.inBalance ? { inBalance: true } : {}) });
    if (!saved) { setErrors({ amount: store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez." }); return; }
    onDone();
    avisar(`${goal.name}: ${taking ? "retiro" : "aporte"} de ${m(minor)}.`);
    if (registering) onDraft?.({ type: "expense", description: goal.name, amount: montoEditable(minor / 100), accountId });
  };

  return (
    <form className="fondo-form" onSubmit={submit}>
      <label className={`field ${errors.amount ? "is-error" : ""}`}><span>Monto</span><span className="input-affix"><b>{simboloDeMoneda(goal.currency)}</b><input inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setErrors({}); }} placeholder="0.00" autoFocus aria-invalid={Boolean(errors.amount)} aria-describedby={errors.amount ? `${formId}-amount` : undefined} /></span><FieldError id={`${formId}-amount`}>{errors.amount}</FieldError></label>
      {taking && (
        <div className={`field ${errors.reason ? "is-error" : ""}`.trim()}>
          <span id={`${formId}-reason`}>Motivo</span>
          <div className="scope-chips rule-when" role="radiogroup" tabIndex={-1} aria-labelledby={`${formId}-reason`} aria-invalid={Boolean(errors.reason)} aria-describedby={errors.reason ? `${formId}-reason-error` : undefined}>
            {([["compra", "Compra realizada"], ["otro", "Otro uso"]] as const).map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={reason === id} className={`scope-chip ${reason === id ? "is-on" : ""}`.trim()} onClick={() => { setReason(id); setErrors((current) => ({ ...current, reason: undefined })); }}>{label}</button>
            ))}
          </div>
          <FieldError id={`${formId}-reason-error`}>{errors.reason}</FieldError>
        </div>
      )}
      {(eligible.length > 1 || errors.account) && (
        <label className={`field ${errors.account ? "is-error" : ""}`}><span>{taking ? "Cuenta de destino" : "Cuenta de origen"}</span><Select value={accountId} onChange={(value) => { setAccountId(value); setErrors({}); }} ariaLabel={taking ? "Cuenta de destino" : "Cuenta de origen"} options={eligible.map((option) => ({ value: option.id, label: option.name }))} invalid={Boolean(errors.account)} describedBy={errors.account ? `${formId}-account` : undefined} /><FieldError id={`${formId}-account`}>{errors.account}</FieldError></label>
      )}
      {enSaldo.campo}
      <dl className="goal-card-facts fondo-despues">
        <div><dt>{goal.name}</dt><dd>{goal.reservedLabel}{minor > 0 && <> <span aria-hidden="true">→</span> <b>{m(Math.max(0, goal.reservedMinor + signed))}</b></>}</dd></div>
        {account && eligible.length === 1 && <div><dt>Cuenta</dt><dd>{account.name}</dd></div>}
        {/* El gasto sale de lo que se retira: lo que no está apartado no cambia. */}
        {account && buying && <div><dt>Sin apartar después del gasto</dt><dd>{account.availableLabel}</dd></div>}
        {account && !buying && <div><dt>Sin apartar</dt><dd>{account.availableLabel}{minor > 0 && !enSaldo.inBalance && account.availableMinor >= signed && <> <span aria-hidden="true">→</span> <b>{m(account.availableMinor - signed)}</b></>}</dd></div>}
        {minor > 0 && goal.targetMinor > 0 && overMinor > 0 && <div><dt>Exceso sobre el objetivo</dt><dd><b>{m(overMinor)}</b></dd></div>}
        {closes && <div><dt>Este ahorro</dt><dd><b>Pasa a Usados</b></dd></div>}
      </dl>
      {buying ? (
        <HojaPie>
          <button className="button-primary" type="submit" value="gasto">Retirar y registrar gasto</button>
          <button className="button-secondary" type="submit" value="retiro">Solo retirar</button>
        </HojaPie>
      ) : <HojaPie><button className="button-primary" type="submit">{taking ? "Retirar" : "Aportar"}</button></HojaPie>}
    </form>
  );
}

// ---- crear y editar ---------------------------------------------------------------

type PaymentLine = "personalMinor" | "houseMinor" | "loanMinor";
const PAYMENT_LINES: [PaymentLine, string][] = [["personalMinor", "Gasto personal"], ["houseMinor", "Aporte a la casa"], ["loanMinor", "Préstamos"]];

/** Lo que cubre un mes de emergencia, línea por línea. Sale lo que hoy tiene monto. */
function MonthlyPayments({ now, included, onChange }: { now: Record<PaymentLine, number>; included: ReadonlySet<PaymentLine>; onChange: (next: Set<PaymentLine>) => void }) {
  return (
    <div className="fondo-pagos" role="group" aria-label="Pagos incluidos por mes">
      <h3>Pagos incluidos por mes</h3>
      {PAYMENT_LINES.filter(([id]) => now[id] > 0).map(([id, label]) => (
        <SwitchRow key={id} checked={included.has(id)} label={label} value={formatMoney(now[id], "PEN")} onChange={(on) => { const next = new Set(included); if (on) next.add(id); else next.delete(id); onChange(next); }} />
      ))}
    </div>
  );
}
const paymentsOf = (now: Record<PaymentLine, number>, included: ReadonlySet<PaymentLine>) => {
  const rows = PAYMENT_LINES.filter(([id]) => included.has(id) && now[id] > 0);
  return { totalMinor: rows.reduce((sum, [id]) => sum + now[id], 0), payments: Object.fromEntries(rows.map(([id]) => [id, now[id]])) as Partial<Record<PaymentLine, number>> };
};

export function GoalCreateForm({ doc, houseShareMinor, accounts, inicial, initialTarget = "", onDone }: { doc: ProfileDocument; houseShareMinor: number; accounts: AccountView[]; inicial?: Destino; /** El monto objetivo con el que se abre. */ initialTarget?: string; onDone: () => void }) {
  const penAccounts = accounts.filter((account) => account.currency === "PEN");
  const [destino, setDestino] = useState<Destino | undefined>(inicial);
  const [name, setName] = useState(inicial?.label ?? "");
  const [target, setTarget] = useState(initialTarget);
  const [byMonths, setByMonths] = useState(inicial?.id === "emergencia");
  const [months, setMonths] = useState("3");
  const [targetDate, setTargetDate] = useState("");
  const [funding, setFunding] = useState<"earmark" | "backed">("earmark");
  const [accountId, setAccountId] = useState((penAccounts.find((account) => /ahorro/i.test(account.name)) ?? penAccounts[0])?.id ?? "");
  const [errors, setErrors] = useState<{ name?: string; target?: string; account?: string }>({});
  const formId = useId();
  const now = useMemo(() => monthlyPaymentsNow(doc, houseShareMinor), [doc, houseShareMinor]);
  const [included, setIncluded] = useState<ReadonlySet<PaymentLine>>(new Set(PAYMENT_LINES.map(([id]) => id)));
  const { totalMinor: monthMinor, payments } = paymentsOf(now, included);
  const hasPayments = PAYMENT_LINES.some(([id]) => now[id] > 0);
  const monthsCount = Number(months.replace(",", "."));
  const targetMinor = byMonths ? (monthsCount > 0 ? Math.round(monthsCount * monthMinor) : 0) : parseMoneyToMinor(target || "0", "PEN") ?? 0;
  const today = todayISO();
  const cycles = targetDate && compareISO(targetDate, today) >= 0
    ? cyclesUntil(targetDate, today, doc.preferences.startDayOfMonth ?? 1) : 0;

  const pick = (next: Destino) => {
    /* El nombre sigue al destino mientras nadie haya escrito otro. */
    if (!name.trim() || DESTINOS.some((option) => option.label === name)) setName(next.id === "otro" || next.id === "compra" ? "" : next.label);
    setByMonths(next.id === "emergencia" && hasPayments);
    setDestino(next); setErrors({});
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = {
      name: name.trim() ? undefined : "Escribe un nombre para el ahorro.",
      target: targetMinor > 0 ? undefined
        : !byMonths ? "Ingresa un monto mayor que cero."
        : !hasPayments ? "Todavía no hay gastos registrados para calcular un promedio." : monthMinor <= 0 ? "Incluye al menos un pago." : "Ingresa cuántos meses de gastos cubre.",
      account: accountId ? undefined : "Elige una cuenta."
    };
    if (next.name || next.target || next.account) { setErrors(next); focusFirstInvalid(event.currentTarget); return; }
    const saved = store.upsertGoal({
      name: name.trim(), currency: "PEN", targetAmountMinor: targetMinor, targetMode: "fixed",
      ...(byMonths ? { monthsOfExpenses: monthsCount, monthlyPayments: payments } : {}), funding, backingAccountId: accountId, targetDate: targetDate || undefined,
      emoji: destino?.emoji, ...(destino ? { colorRole: destino.colorRole } : {})
    });
    if (!saved) { setErrors({ name: store.getSnapshot().notice?.message ?? "No se pudo guardar el ahorro." }); return; }
    onDone();
    avisar(`${name.trim()}: ahorro creado.`);
  };

  return (
    <form className="fondo-form" onSubmit={submit}>
      <div className="field"><span>Destino</span><DestinoChips value={destino?.id} onPick={pick} /></div>
      <label className={`field ${errors.name ? "is-error" : ""}`}><span>Nombre</span><input value={name} onChange={(event) => { setName(event.target.value); setErrors((current) => ({ ...current, name: undefined })); }} placeholder="Ej. Viaje a Cusco" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? `${formId}-name` : undefined} /><FieldError id={`${formId}-name`}>{errors.name}</FieldError></label>
      {destino?.id === "emergencia" && (
        <div className="scope-chips rule-when" role="radiogroup" aria-label="Monto objetivo">
          <button type="button" role="radio" aria-checked={byMonths} className={`scope-chip ${byMonths ? "is-on" : ""}`.trim()} onClick={() => { setByMonths(true); setErrors({}); }}>Meses de gastos</button>
          <button type="button" role="radio" aria-checked={!byMonths} className={`scope-chip ${!byMonths ? "is-on" : ""}`.trim()} onClick={() => { setByMonths(false); setErrors({}); }}>Monto fijo</button>
        </div>
      )}
      {byMonths
        ? <label className={`field ${errors.target ? "is-error" : ""}`}><span>Cantidad de meses</span><input inputMode="decimal" value={months} onChange={(event) => { setMonths(event.target.value); setErrors((current) => ({ ...current, target: undefined })); }} aria-invalid={Boolean(errors.target)} aria-describedby={errors.target ? `${formId}-target` : undefined} /><FieldError id={`${formId}-target`}>{errors.target}</FieldError></label>
        : <label className={`field ${errors.target ? "is-error" : ""}`}><span>Monto objetivo</span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={target} onChange={(event) => { setTarget(event.target.value); setErrors((current) => ({ ...current, target: undefined })); }} placeholder="0.00" aria-invalid={Boolean(errors.target)} aria-describedby={errors.target ? `${formId}-target` : undefined} /></span><FieldError id={`${formId}-target`}>{errors.target}</FieldError></label>}
      {byMonths && hasPayments && <MonthlyPayments now={now} included={included} onChange={(next) => { setIncluded(next); setErrors((current) => ({ ...current, target: undefined })); }} />}
      {byMonths && targetMinor > 0 && <dl className="goal-card-facts fondo-despues">
        <div><dt>Total al mes</dt><dd>{formatMoney(monthMinor, "PEN")}</dd></div>
        <div><dt>Monto objetivo</dt><dd><b>{formatMoney(targetMinor, "PEN")}</b></dd></div>
      </dl>}
      <div className="field"><span>Fecha objetivo <small>opcional</small></span><DateField value={targetDate} onChange={setTargetDate} ariaLabel="Fecha objetivo" /></div>
      <label className={`field ${errors.account ? "is-error" : ""}`}><span>Cuenta</span><Select value={accountId} onChange={(value) => { setAccountId(value); setErrors((current) => ({ ...current, account: undefined })); }} ariaLabel="Cuenta" options={penAccounts.map((account) => ({ value: account.id, label: account.name }))} invalid={Boolean(errors.account)} describedBy={errors.account ? `${formId}-account` : undefined} /><FieldError id={`${formId}-account`}>{errors.account}</FieldError></label>
      <label className="field"><span>Dinero del ahorro</span><Select value={funding} onChange={(value) => setFunding(value as typeof funding)} ariaLabel="Dinero del ahorro" options={[{ value: "earmark", label: "En la misma cuenta" }, { value: "backed", label: "Fuera de la cuenta" }]} /></label>
      {targetMinor > 0 && cycles > 0 && (
        <dl className="goal-card-facts fondo-despues">
          <div><dt>Aporte por ciclo</dt><dd><b>{formatMoney(Math.round(targetMinor / cycles), "PEN")}</b></dd></div>
        </dl>
      )}
      <HojaPie><button className="button-primary" type="submit">Crear ahorro</button></HojaPie>
    </form>
  );
}

function GoalEditForm({ doc, goal, houseShareMinor, onDone, onRemoved }: { doc: ProfileDocument; goal: GoalView; houseShareMinor: number; onDone: () => void; onRemoved: () => void }) {
  const stored = doc.savingsGoals.find((candidate) => candidate.id === goal.id);
  const [name, setName] = useState(goal.name);
  const [target, setTarget] = useState((goal.targetMinor / 100).toFixed(2));
  const [months, setMonths] = useState(String(goal.monthsOfExpenses ?? ""));
  const [date, setDate] = useState(goal.targetDate ?? "");
  const [destino, setDestino] = useState<Destino | undefined>(DESTINOS.find((option) => option.emoji === stored?.emoji));
  const [picked, setPicked] = useState(false);
  const [error, setError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const byMonths = goal.monthsOfExpenses != null;
  /* El monto de un ahorro ya creado sólo se vuelve a calcular si se cambian sus
     meses o los pagos que incluye, y se ve antes de guardar. */
  const now = useMemo(() => monthlyPaymentsNow(doc, houseShareMinor), [doc, houseShareMinor]);
  const [included, setIncluded] = useState<ReadonlySet<PaymentLine>>(new Set(stored?.monthlyPayments ? PAYMENT_LINES.flatMap(([id]) => (stored.monthlyPayments?.[id] != null ? [id] : [])) : ["personalMinor"]));
  const [recount, setRecount] = useState(false);
  const count = Number(months.replace(",", "."));
  const { totalMinor: monthMinor, payments } = paymentsOf(now, included);
  const recountedMinor = count > 0 ? Math.round(count * monthMinor) : 0;
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(target, goal.currency);
    if (!name.trim()) { setError("Escribe un nombre para el ahorro."); return; }
    if (byMonths ? !(count > 0) : minor == null || minor <= 0) { setError(byMonths ? "Ingresa cuántos meses de gastos cubre." : "Ingresa un monto mayor que cero."); return; }
    if (byMonths && recount && recountedMinor <= 0) { setError("Incluye al menos un pago."); return; }
    const ok = store.upsertGoal({ id: goal.id, name: name.trim(), currency: goal.currency, ...(byMonths ? (recount ? { monthsOfExpenses: count, targetMode: "fixed" as const, targetAmountMinor: recountedMinor, monthlyPayments: payments } : {}) : { targetAmountMinor: minor ?? 0 }), targetDate: date || undefined, ...(picked && destino ? { emoji: destino.emoji, colorRole: destino.colorRole } : {}) });
    if (!ok) { setError(store.getSnapshot().notice?.message ?? "No se pudo guardar el ahorro."); return; }
    onDone();
    avisar(`${name.trim()}: cambios guardados.`);
  };
  const removalDetail = goal.reservedMinor <= 0 ? "Su historial se conserva."
    : goal.funding === "earmark" ? `${goal.reservedLabel} dejan de estar apartados en su cuenta.`
    : `${goal.reservedLabel} vuelven a sus cuentas de origen. Si no se conoce la cuenta de origen, ese saldo se descarta.`;
  return (
    <>
      <form className="fondo-form" onSubmit={save}>
        <div className="field"><span>Destino</span><DestinoChips value={destino?.id} onPick={(next) => { setDestino(next); setPicked(true); }} /></div>
        <label className="field"><span>Nombre</span><input value={name} onChange={(event) => { setName(event.target.value); setError(undefined); }} /></label>
        {byMonths
          ? <label className="field"><span>Cantidad de meses</span><input inputMode="decimal" value={months} onChange={(event) => { setMonths(event.target.value); setRecount(true); setError(undefined); }} /></label>
          : <label className="field"><span>Monto objetivo</span><span className="input-affix"><b>{simboloDeMoneda(goal.currency)}</b><input inputMode="decimal" value={target} onChange={(event) => { setTarget(event.target.value); setError(undefined); }} /></span></label>}
        {byMonths && goal.currency === "PEN" && <MonthlyPayments now={now} included={included} onChange={(next) => { setIncluded(next); setRecount(true); setError(undefined); }} />}
        {byMonths && <dl className="goal-card-facts fondo-despues">
          {recount && <div><dt>Total al mes</dt><dd>{formatMoney(monthMinor, goal.currency)}</dd></div>}
          <div><dt>Monto objetivo</dt><dd>{goal.targetLabel}{recount && recountedMinor > 0 && <> <span aria-hidden="true">→</span> <b>{formatMoney(recountedMinor, goal.currency)}</b></>}</dd></div>
        </dl>}
        <div className="field"><span>Fecha objetivo <small>opcional</small></span><DateField value={date} onChange={setDate} ariaLabel={`Fecha objetivo de ${goal.name}`} />{date && <button type="button" className="button-secondary" onClick={() => setDate("")}>Sin fecha</button>}</div>
        <FieldError id={`goal-edit-${goal.id}-error`}>{error}</FieldError>
        <HojaPie><button className="button-primary" type="submit">Guardar</button></HojaPie>
      </form>
      <div className="rule-remove">
        {!confirming && <button id={`remove-goal-${goal.id}`} type="button" className="button-danger" onClick={() => setConfirming(true)}>Eliminar ahorro</button>}
        {confirming && <InlineDeleteConfirmation ariaLabel={`Confirmar eliminación de ${goal.name}`} title="Eliminar este ahorro" detail={removalDetail} confirmLabel="Eliminar ahorro"
          onCancel={() => { setConfirming(false); window.requestAnimationFrame(() => document.getElementById(`remove-goal-${goal.id}`)?.focus()); }}
          onConfirm={() => { if (store.removeGoal(goal.id, { forceUntraceable: true })) { onRemoved(); avisar(`${goal.name}: ahorro eliminado.`); } else setError(store.getSnapshot().notice?.message ?? "No se pudo eliminar el ahorro."); }} />}
      </div>
    </>
  );
}
