/* Ahorro (antes «Metas»; Gonzalo, 2026-12-23: «más claro para qué sirve»).
 *
 * Arriba, qué parte del dinero de tus cuentas ya tiene destino y cuánto toca
 * aportar en este ciclo. Abajo, un ahorro por tarjeta con su avance, su aporte y
 * cuándo se completaría. Tocar la tarjeta abre el ahorro: su historial, aportar,
 * sacar y editar. En el modelo siguen llamándose `savingsGoals`. */
import { useId, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { useFichaPedida } from "../state/fichaPedida";
import type { ColorRole, ProfileDocument } from "../data/model";
import type { SavingsRoom } from "../data/savingsRoom";
import { goalAccountSplits, goalEntries, goalPlan, type AccountSplit, type GoalPlan } from "../data/goalPlan";
import { averageMonthlyExpense } from "../data/selectors";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { compareISO, todayISO, cyclesUntil } from "../data/dates";
import { monthLabelShort } from "../data/format";
import { accountViews, goalCurrencySummaries, goalViews, overcommitViews, type AccountView, type GoalView } from "../state/views";
import { store } from "../state/useStore";
import { IconAdd, IconOutflow } from "../visual-kit/icons";
import { accountColors } from "./CashNow";
import { Cifra } from "./Cifra";
import { DateField } from "./DateField";
import { EstadoTag, type Estado } from "./EstadoTag";
import { StatusBanner } from "./FeedbackPrimitives";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Glifo } from "./Glifo";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { Medidor } from "./Medidor";
import { Select } from "./Select";
import { DetailSheet } from "./TaskPrimitives";
import { Vacio } from "./Vacio";

const fecha = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short", year: "numeric" });
const dateText = (iso: string) => fecha.format(new Date(`${iso}T12:00:00`));
const monthText = (monthKey: string) => `${monthLabelShort(monthKey)} ${monthKey.slice(0, 4)}`;
const HISTORY_ROWS = 6;

// ---- para qué es ------------------------------------------------------------------

interface Destino { id: string; label: string; emoji: string; colorRole: ColorRole }
/** El destino pone el nombre, el dibujo y el color; todo se puede cambiar. */
const DESTINOS: Destino[] = [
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

export function SavingsView({ doc, room = null }: { doc: ProfileDocument; room?: SavingsRoom | null }) {
  const today = todayISO();
  const goals = goalViews(doc, today);
  const accounts = accountViews(doc);
  const overcommits = overcommitViews(doc);
  const plans = new Map(goals.map((goal) => [goal.id, goalPlan(doc, goal.id, today)]));
  const splits = goalAccountSplits(doc, today);
  const summaries = goalCurrencySummaries(goals);
  /* Dos ahorros pueden guardar el mismo color: en la barra se confundirían. */
  const colors = accountColors(doc.savingsGoals.filter((goal) => goals.some((view) => view.id === goal.id)));
  const [adding, setAdding] = useState<Destino | "libre" | null>(null);

  const cycle = summaries.map(({ currency }) => {
    const rows = goals.filter((goal) => goal.currency === currency).flatMap((goal) => plans.get(goal.id) ?? []).filter((plan) => plan.dueMinor != null);
    const dueMinor = rows.reduce((sum, plan) => sum + (plan.dueMinor ?? 0), 0);
    const pendingMinor = rows.reduce((sum, plan) => sum + plan.pendingMinor, 0);
    return { currency, dueMinor, pendingMinor };
  }).filter((row) => row.dueMinor > 0);
  const own = room && cycle.find((row) => row.currency === room.currency);
  const excess = own && room ? own.pendingMinor - room.roomMinor : 0;

  const sheet = (
    <DetailSheet open={adding != null} title="Nuevo ahorro" onClose={() => setAdding(null)}>
      {adding != null && <GoalCreateForm doc={doc} accounts={accounts} inicial={adding === "libre" ? undefined : adding} onDone={() => setAdding(null)} />}
    </DetailSheet>
  );

  if (goals.length === 0) return (
    <div className="domain-view">
      <section className="house-card fondos-vacio">
        <Vacio dibujo="meta" title="Dinero apartado para un fin" detail="Una parte del dinero de tus cuentas, separada para un viaje, una compra o una emergencia." actionId="new-goal" actionLabel="Nuevo ahorro" popup onAction={() => setAdding("libre")} />
        <div className="fondos-ejemplo">
          <h3>Ejemplo: viaje en junio</h3>
          <ol className="fondos-pasos">
            <li><b>Monto objetivo</b><span>S/ 1,200.00</span></li>
            <li><b>Aporte por ciclo</b><span>S/ 200.00 durante 6 ciclos</span></li>
            <li><b>Avance al segundo ciclo</b><span>S/ 400.00 de S/ 1,200.00</span></li>
          </ol>
        </div>
      </section>
      {sheet}
    </div>
  );

  return (
    <div className="domain-view">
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
            <button id="new-goal" type="button" className="button-secondary" aria-haspopup="dialog" onClick={() => setAdding("libre")}><IconAdd size={15} aria-hidden="true" /> Nuevo ahorro</button>
          </div>
          {splits.length > 0 && <div className="fondos-cuentas">{splits.map((split) => <AccountBar key={split.accountId} split={split} goals={goals} colors={colors} />)}</div>}
          {(cycle.length > 0 || room) && (
            <dl className="plan-reparto-source">
              {cycle.length > 0 && <div><dt>Aporte pendiente de este ciclo</dt><dd>{cycle.map((row) => formatMoney(row.pendingMinor, row.currency)).join(" y ")}</dd></div>}
              {room && <div><dt>Capacidad de ahorro</dt><dd>{formatMoney(room.roomMinor, room.currency)}</dd></div>}
            </dl>
          )}
          {room && excess > 0 && <p className="plan-reparto-sentence is-over">El aporte pendiente supera tu capacidad de ahorro en {formatMoney(excess, room.currency)}.</p>}
        </section>
        {overcommits.length > 0 && (
          <StatusBanner tone="error" icon={IconOutflow}>Lo apartado supera el saldo de {overcommits.map((o) => `${o.accountName} (${o.earmarkedLabel} de ${o.realLabel})`).join(", ")}.</StatusBanner>
        )}
        <div className="goal-cards">
          {goals.map((goal) => <GoalCard key={goal.id} doc={doc} goal={goal} plan={plans.get(goal.id) ?? null} color={colors.get(goal.id) ?? goal.color} accounts={accounts} />)}
        </div>
      </div>
      {sheet}
    </div>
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

function GoalCard({ doc, goal, plan, color, accounts }: { doc: ProfileDocument; goal: GoalView; plan: GoalPlan | null; color: string; accounts: AccountView[] }) {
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
      <button type="button" className="goal-card-open" onClick={() => open("detalle", "detalle")} aria-label={`Ver ${goal.name}`} aria-haspopup="dialog">
        <span className="house-glyph" aria-hidden="true"><Glifo emoji={goal.emoji ?? "🎯"} /></span>
        <span className="goal-card-name"><strong>{goal.name}</strong><small>{when}</small></span>
        {estado && <span className="goal-status"><EstadoTag key={estado} estado={estado} nuevo={complete && !wasComplete} /></span>}
        <span className="goal-card-figure" data-largo={goal.reservedLabel.length + goal.targetLabel.length > 24 || undefined}><strong><Cifra texto={goal.reservedLabel} /></strong><small>de {goal.targetLabel}</small><b>{goal.percent}%</b></span>
        <Medidor className="goal-card-bar" spent={Math.min(100, goal.percent)} total={100} color={color} label={`${goal.percent}% completado`} />
      </button>
      <dl className="goal-card-facts">{facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
      <button type="button" className={`${plan && plan.pendingMinor > 0 ? "button-primary" : "button-secondary"} goal-card-add`} onClick={() => open(complete ? "sacar" : "aportar", "tarjeta")} aria-label={`${complete ? "Retirar de" : "Aportar a"} ${goal.name}`} aria-haspopup="dialog">{complete ? "Retirar" : "Aportar"}</button>

      <DetailSheet full open={hoja != null} title={title} onClose={close}>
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
            <div className="fondo-acciones">
              {!complete && <button type="button" className="button-primary" onClick={() => open("aportar", "detalle")}>Aportar</button>}
              {goal.reservedMinor > 0 && <button type="button" className={complete ? "button-primary" : "button-secondary"} onClick={() => open("sacar", "detalle")}>Retirar</button>}
              <button type="button" className="button-secondary" onClick={() => open("editar", "detalle")}>Editar</button>
            </div>
            <GoalHistory doc={doc} goal={goal} accounts={accounts} />
          </div>
        )}
        {(hoja === "aportar" || hoja === "sacar") && <GoalMoneyForm key={hoja} goal={goal} plan={plan} accounts={accounts} taking={hoja === "sacar"} onDone={close} />}
        {hoja === "editar" && <GoalEditForm doc={doc} goal={goal} onDone={close} onRemoved={() => { setHoja(null); window.requestAnimationFrame(() => document.getElementById("new-goal")?.focus()); }} />}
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

function GoalMoneyForm({ goal, plan, accounts, taking, onDone }: { goal: GoalView; plan: GoalPlan | null; accounts: AccountView[]; taking: boolean; onDone: () => void }) {
  const earmark = goal.funding === "earmark";
  const eligible = accounts.filter((account) => account.currency === goal.currency && (!earmark || account.id === goal.backingAccountId));
  /* Lo que toca este ciclo ya viene escrito: es lo que casi siempre se aporta. */
  const [amount, setAmount] = useState(!taking && plan && plan.pendingMinor > 0 ? (plan.pendingMinor / 100).toFixed(2) : "");
  const [accountId, setAccountId] = useState(eligible.find((account) => account.id === goal.backingAccountId)?.id ?? eligible[0]?.id ?? "");
  const [errors, setErrors] = useState<{ account?: string; amount?: string }>({});
  const formId = useId();
  const m = (minor: number) => formatMoney(minor, goal.currency);
  const account = eligible.find((candidate) => candidate.id === accountId);
  const minor = parseMoneyToMinor(amount, goal.currency) ?? 0;
  const signed = (taking ? -1 : 1) * Math.max(0, minor);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = {
      account: accountId ? undefined : "Elige una cuenta.",
      amount: minor <= 0 ? "Ingresa un monto mayor que cero."
        : taking && minor > goal.reservedMinor ? `Dispones de ${goal.reservedLabel} en este ahorro.`
        : !taking && account && minor > account.availableMinor ? `Dispones de ${account.availableLabel} sin apartar en ${account.name}.` : undefined
    };
    if (next.account || next.amount) { setErrors(next); focusFirstInvalid(event.currentTarget); return; }
    const own = { kind: "account" as const, id: accountId };
    const pot = { kind: "savings" as const, id: goal.id };
    const saved = earmark
      ? store.allocateSavings(goal.id, signed, todayISO())
      : store.addMovement({ kind: "transfer", amountMinor: minor, date: todayISO(), from: taking ? pot : own, to: taking ? own : pot, goalId: goal.id });
    if (!saved) { setErrors({ amount: store.getSnapshot().notice?.message ?? "No se pudo guardar." }); return; }
    onDone();
  };

  return (
    <form className="fondo-form" onSubmit={submit}>
      <label className={`field ${errors.amount ? "is-error" : ""}`}><span>Monto</span><span className="input-affix"><b>{simboloDeMoneda(goal.currency)}</b><input inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setErrors({}); }} placeholder="0.00" autoFocus aria-invalid={Boolean(errors.amount)} aria-describedby={errors.amount ? `${formId}-amount` : undefined} /></span><FieldError id={`${formId}-amount`}>{errors.amount}</FieldError></label>
      {(eligible.length > 1 || errors.account) && (
        <label className={`field ${errors.account ? "is-error" : ""}`}><span>{taking ? "Cuenta de destino" : "Cuenta de origen"}</span><Select value={accountId} onChange={(value) => { setAccountId(value); setErrors({}); }} ariaLabel={taking ? "Cuenta de destino" : "Cuenta de origen"} options={eligible.map((option) => ({ value: option.id, label: option.name }))} invalid={Boolean(errors.account)} describedBy={errors.account ? `${formId}-account` : undefined} /><FieldError id={`${formId}-account`}>{errors.account}</FieldError></label>
      )}
      <dl className="goal-card-facts fondo-despues">
        <div><dt>{goal.name}</dt><dd>{goal.reservedLabel}{minor > 0 && <> <span aria-hidden="true">→</span> <b>{m(Math.max(0, goal.reservedMinor + signed))}</b></>}</dd></div>
        {account && eligible.length === 1 && <div><dt>Cuenta</dt><dd>{account.name}</dd></div>}
        {account && <div><dt>Sin apartar</dt><dd>{account.availableLabel}{minor > 0 && account.availableMinor >= signed && <> <span aria-hidden="true">→</span> <b>{m(account.availableMinor - signed)}</b></>}</dd></div>}
      </dl>
      <button className="button-primary" type="submit">{taking ? "Retirar" : "Aportar"}</button>
    </form>
  );
}

// ---- crear y editar ---------------------------------------------------------------

function GoalCreateForm({ doc, accounts, inicial, onDone }: { doc: ProfileDocument; accounts: AccountView[]; inicial?: Destino; onDone: () => void }) {
  const penAccounts = accounts.filter((account) => account.currency === "PEN");
  const [destino, setDestino] = useState<Destino | undefined>(inicial);
  const [name, setName] = useState(inicial?.label ?? "");
  const [target, setTarget] = useState("");
  const [byMonths, setByMonths] = useState(inicial?.id === "emergencia");
  const [months, setMonths] = useState("3");
  const [targetDate, setTargetDate] = useState("");
  const [funding, setFunding] = useState<"earmark" | "backed">("earmark");
  const [accountId, setAccountId] = useState((penAccounts.find((account) => /ahorro/i.test(account.name)) ?? penAccounts[0])?.id ?? "");
  const [errors, setErrors] = useState<{ name?: string; target?: string; account?: string }>({});
  const formId = useId();
  const averageMinor = useMemo(() => averageMonthlyExpense(doc).PEN ?? 0, [doc]);
  const monthsCount = Number(months.replace(",", "."));
  const targetMinor = byMonths ? (monthsCount > 0 ? Math.round(monthsCount * averageMinor) : 0) : parseMoneyToMinor(target || "0", "PEN") ?? 0;
  const today = todayISO();
  const cycles = targetDate && compareISO(targetDate, today) >= 0
    ? cyclesUntil(targetDate, today, doc.preferences.startDayOfMonth ?? 1) : 0;

  const pick = (next: Destino) => {
    /* El nombre sigue al destino mientras nadie haya escrito otro. */
    if (!name.trim() || DESTINOS.some((option) => option.label === name)) setName(next.id === "otro" || next.id === "compra" ? "" : next.label);
    setByMonths(next.id === "emergencia" && averageMinor > 0);
    setDestino(next); setErrors({});
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = {
      name: name.trim() ? undefined : "Escribe un nombre para el ahorro.",
      target: targetMinor > 0 ? undefined
        : !byMonths ? "Ingresa un monto mayor que cero."
        : averageMinor <= 0 ? "Todavía no hay gastos registrados para calcular un promedio." : "Ingresa cuántos meses de gastos cubre.",
      account: accountId ? undefined : "Elige una cuenta."
    };
    if (next.name || next.target || next.account) { setErrors(next); focusFirstInvalid(event.currentTarget); return; }
    const saved = store.upsertGoal({
      name: name.trim(), currency: "PEN", targetAmountMinor: byMonths ? 0 : targetMinor, targetMode: byMonths ? "monthsOfExpenses" : "fixed",
      monthsOfExpenses: byMonths ? monthsCount : undefined, funding, backingAccountId: accountId, targetDate: targetDate || undefined,
      emoji: destino?.emoji, ...(destino ? { colorRole: destino.colorRole } : {})
    });
    if (!saved) { setErrors({ name: store.getSnapshot().notice?.message ?? "No se pudo guardar el ahorro." }); return; }
    onDone();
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
        ? <label className={`field ${errors.target ? "is-error" : ""}`}><span>Meses de gastos</span><input inputMode="decimal" value={months} onChange={(event) => { setMonths(event.target.value); setErrors((current) => ({ ...current, target: undefined })); }} aria-invalid={Boolean(errors.target)} aria-describedby={errors.target ? `${formId}-target` : undefined} /><FieldError id={`${formId}-target`}>{errors.target}</FieldError></label>
        : <label className={`field ${errors.target ? "is-error" : ""}`}><span>Monto objetivo</span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={target} onChange={(event) => { setTarget(event.target.value); setErrors((current) => ({ ...current, target: undefined })); }} placeholder="0.00" aria-invalid={Boolean(errors.target)} aria-describedby={errors.target ? `${formId}-target` : undefined} /></span><FieldError id={`${formId}-target`}>{errors.target}</FieldError></label>}
      <div className="field"><span>Fecha objetivo <small>opcional</small></span><DateField value={targetDate} onChange={setTargetDate} ariaLabel="Fecha objetivo" /></div>
      <label className={`field ${errors.account ? "is-error" : ""}`}><span>Cuenta</span><Select value={accountId} onChange={(value) => { setAccountId(value); setErrors((current) => ({ ...current, account: undefined })); }} ariaLabel="Cuenta" options={penAccounts.map((account) => ({ value: account.id, label: account.name }))} invalid={Boolean(errors.account)} describedBy={errors.account ? `${formId}-account` : undefined} /><FieldError id={`${formId}-account`}>{errors.account}</FieldError></label>
      <label className="field"><span>Dinero del ahorro</span><Select value={funding} onChange={(value) => setFunding(value as typeof funding)} ariaLabel="Dinero del ahorro" options={[{ value: "earmark", label: "Se queda en la cuenta" }, { value: "backed", label: "Sale de la cuenta" }]} /></label>
      {targetMinor > 0 && (byMonths || cycles > 0) && (
        <dl className="goal-card-facts fondo-despues">
          {byMonths && <><div><dt>Gasto promedio al mes</dt><dd>{formatMoney(averageMinor, "PEN")}</dd></div><div><dt>Monto objetivo</dt><dd><b>{formatMoney(targetMinor, "PEN")}</b></dd></div></>}
          {cycles > 0 && <div><dt>Aporte por ciclo</dt><dd><b>{formatMoney(Math.round(targetMinor / cycles), "PEN")}</b></dd></div>}
        </dl>
      )}
      <button className="button-primary" type="submit">Crear ahorro</button>
    </form>
  );
}

function GoalEditForm({ doc, goal, onDone, onRemoved }: { doc: ProfileDocument; goal: GoalView; onDone: () => void; onRemoved: () => void }) {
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
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(target, goal.currency);
    const count = Number(months.replace(",", "."));
    if (!name.trim()) { setError("Escribe un nombre para el ahorro."); return; }
    if (byMonths ? !(count > 0) : minor == null || minor <= 0) { setError(byMonths ? "Ingresa cuántos meses de gastos cubre." : "Ingresa un monto mayor que cero."); return; }
    const ok = store.upsertGoal({ id: goal.id, name: name.trim(), currency: goal.currency, ...(byMonths ? { monthsOfExpenses: count } : { targetAmountMinor: minor ?? 0 }), targetDate: date || undefined, ...(picked && destino ? { emoji: destino.emoji, colorRole: destino.colorRole } : {}) });
    if (!ok) { setError(store.getSnapshot().notice?.message ?? "No se pudo guardar el ahorro."); return; }
    onDone();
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
          ? <label className="field"><span>Meses de gastos</span><input inputMode="decimal" value={months} onChange={(event) => { setMonths(event.target.value); setError(undefined); }} /></label>
          : <label className="field"><span>Monto objetivo</span><span className="input-affix"><b>{simboloDeMoneda(goal.currency)}</b><input inputMode="decimal" value={target} onChange={(event) => { setTarget(event.target.value); setError(undefined); }} /></span></label>}
        <div className="field"><span>Fecha objetivo <small>opcional</small></span><DateField value={date} onChange={setDate} ariaLabel={`Fecha objetivo de ${goal.name}`} />{date && <button type="button" className="button-secondary" onClick={() => setDate("")}>Sin fecha</button>}</div>
        <FieldError id={`goal-edit-${goal.id}-error`}>{error}</FieldError>
        <button className="button-primary" type="submit">Guardar</button>
      </form>
      <div className="rule-remove">
        {!confirming && <button id={`remove-goal-${goal.id}`} type="button" className="button-danger" onClick={() => setConfirming(true)}>Eliminar ahorro</button>}
        {confirming && <InlineDeleteConfirmation ariaLabel={`Confirmar eliminación de ${goal.name}`} title="Eliminar este ahorro" detail={removalDetail} confirmLabel="Eliminar ahorro"
          onCancel={() => { setConfirming(false); window.requestAnimationFrame(() => document.getElementById(`remove-goal-${goal.id}`)?.focus()); }}
          onConfirm={() => { if (store.removeGoal(goal.id, { forceUntraceable: true })) onRemoved(); else setError(store.getSnapshot().notice?.message ?? "No se pudo eliminar el ahorro."); }} />}
      </div>
    </>
  );
}
