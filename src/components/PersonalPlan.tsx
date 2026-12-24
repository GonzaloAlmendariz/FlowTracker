/* Plan del perfil personal (Gonzalo, 2026-09-26).
 *
 * «Este ciclo» es un reparto que hace ÉL: lo que hay para el ciclo, y cada
 * categoría con − / + (o su monto escrito) hasta que cuadra. La barra se llena
 * con el color de cada categoría; lo que falta repartir va rayado; si se pasa,
 * la barra lo dice. La app no propone montos.
 *
 * «Próximos» muestra el sueldo de los ciclos que vienen contra lo que ya tiene
 * dueño: la parte de la casa (con las cuotas de la lavadora) y los fijos. */
import { useMemo, useState } from "react";
import { dayMonthLabel, dayMonthMaybeYear, sinPuntoFinal } from "../data/format";
import type { ProfileDocument, RecurringRule } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { financialMonthRange, todayISO } from "../data/dates";
import { cyclePlan, groupAmount, UNGROUPED_ID, type CyclePlan, type CyclePlanGroup } from "../data/groupPlan";
import { scheduledLimit } from "../data/limits";
import { recurringRuleCurrency, rulesByState, type RuleState } from "../data/selectors";
import { committedOfRow, incomeOfRow, lowestIncomeCycle, type UpcomingCycleRow } from "../data/upcomingCycles";
import { categoryColor } from "../visual-kit/categoryVisual";
import { IconOpen } from "../visual-kit/icons";
import type { PersonalCycleView } from "../data/personalCycle";
import { store } from "../state/useStore";
import { DetailSheet } from "./TaskPrimitives";
import { FieldError } from "./FormFeedback";
import { Cifra } from "./Cifra";
import { DayTile, PartialBar, toneOfState } from "./FixedPieces";
import { RuleForm } from "./Recurrences";
import { FirstBalancesForm, useFirstStepsStage } from "./FirstSteps";
import { Glifo } from "./Glifo";
import { MarcaCategoria } from "./MarcaCategoria";
import { Medidor } from "./Medidor";
import { Vacio } from "./Vacio";

const live = <T extends { deletedAt?: number; archived?: boolean }>(item: T) => item.deletedAt == null && !item.archived;
const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);



/** Lo que falta (o ya se pagó) de cada fijo, en palabras: una lista de nombres
 *  con «Día 5» no decía si el alquiler de este mes ya salió. */
const fixedRows = (doc: ProfileDocument, today: string) =>
  rulesByState(doc, doc.recurringRules.filter(live).filter((rule) => rule.type === "expense"), today).filter(({ state }) => state.kind !== "terminado");

const stateText = ({ kind, date, next, leftMinor }: RuleState, today: string): string => {
  const day = (iso?: string) => (iso ? dayMonthMaybeYear(iso, today).replace(/ /g, "\u00a0") : "");
  if (leftMinor) return `Pagado en parte, ${date && date < today ? "venció" : "vence"} el ${day(date)}`;
  if (kind === "atrasado") return `Sin registrar desde el ${day(date)}`;
  if (kind === "pendiente") return date === today ? "Vence hoy" : `Vence el ${day(date)}`;
  if (kind === "sin-dia") return "Sin día fijo";
  const done = kind === "pagado" ? "Pagado" : "Omitido";
  return next ? `${done}, sigue el ${day(next)}` : done;
};

/** La cifra grande del reparto y lo que dice de ella. En un ciclo que no es el
 *  de hoy no hay plata que repartir: ahí se lee lo gastado o lo asignado. */
const headline = (plan: CyclePlan, m: (minor: number) => string): { figure: string; text: string; tone: "" | "is-over" | "is-done" } => {
  if (plan.moment === "past") return { figure: m(plan.spentMinor), text: plan.assignedMinor > 0 ? `gastado en este ciclo, de ${m(plan.assignedMinor)} asignados hoy` : "gastado en este ciclo", tone: "" };
  if (plan.moment === "future") return plan.assignedMinor > 0
    ? { figure: m(plan.assignedMinor), text: "asignado a tus categorías en cada ciclo", tone: "" }
    : { figure: "Sin asignar", text: "tus categorías aún no tienen monto", tone: "" };
  if (plan.freeMinor < 0) return { figure: m(-plan.freeMinor), text: `asignado en exceso, de ${m(plan.baseMinor)}`, tone: "is-over" };
  if (plan.assignedMinor === 0) return { figure: m(plan.freeMinor), text: "para repartir entre tus categorías", tone: "" };
  if (plan.freeMinor === 0) return { figure: m(0), text: `por asignar, de ${m(plan.baseMinor)}`, tone: "is-done" };
  return { figure: m(plan.freeMinor), text: `por asignar, de ${m(plan.baseMinor)}`, tone: "" };
};

/** `doc` puede venir convertido a soles; `book` es el libro tal como está
 *  guardado, y es el que se edita. */
export function PlanCycle({ doc, book = doc, monthKey, view, onManageFixed, onManageGroups, onNotify }: {
  doc: ProfileDocument; book?: ProfileDocument; monthKey: string; view: PersonalCycleView | null; onManageFixed: () => void; onManageGroups?: () => void; onNotify?: (message: string) => void;
}) {
  const today = todayISO();
  const currency = view?.currency ?? "PEN";
  const m = (minor: number) => formatMoney(minor, currency);
  const plan = useMemo(() => cyclePlan(doc, monthKey, view, currency, today), [doc, monthKey, view, currency, today]);
  const { groups } = plan;
  const current = plan.moment === "current";
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const [addingRule, setAddingRule] = useState(false);
  /* Sin un saldo anotado, «S/ 0.00 para repartir» es un cero que nadie dijo. */
  const unanswered = useFirstStepsStage(book) != null && current && plan.assignedMinor === 0 && plan.baseMinor <= 0;
  const [declaring, setDeclaring] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string>();
  const selected = groups.find((group) => group.id === open);
  const fixed = useMemo(() => fixedRows(book, today), [book, today]);
  const head = headline(plan, m);
  const barTotal = current ? Math.max(plan.baseMinor, plan.committedMinor) : plan.committedMinor;
  const shown = groups.filter((group) => group.committedMinor > 0);

  const save = (minor: number): string | undefined => editing && store.setPlanAmount(editing, minor, monthKey, today)
    ? undefined : store.getSnapshot().notice?.message ?? "No se pudo guardar el monto.";
  const editGroup = groups.find((group) => group.id === editing);

  return (
    <div className="domain-view personal-plan" id="plan-panel" role="tabpanel" aria-label="Plan, este ciclo">
      {unanswered ? (
        <section className="house-card plan-reparto-head plan-first">
          <div className="plan-first-copy">
            <h2>Sin saldo registrado</h2>
            <span>Para repartir entre tus categorías</span>
          </div>
          <button type="button" className="button-primary" aria-haspopup="dialog" onClick={() => setDeclaring(true)}>Registrar saldo</button>
        </section>
      ) : <section className="house-card plan-reparto-head">
        <div className="plan-reparto-top">
          <div className={`plan-reparto-headline ${head.tone}`.trim()}>
            <strong><Cifra texto={head.figure} /></strong>
            <span>{head.text}</span>
          </div>
          {current && plan.assignedMinor > 0 && <button type="button" className="pill-button" onClick={() => { setResetError(undefined); setResetting(true); }} aria-haspopup="dialog">Empezar de cero</button>}
        </div>
        {barTotal > 0 && (
          <span className="plan-reparto-bar" role="img"
            aria-label={`${shown.map((group) => `${group.name} ${m(group.committedMinor)}`).join(", ")}${!current ? "" : plan.freeMinor < 0 ? `, ${m(-plan.freeMinor)} asignado en exceso` : `, por asignar ${m(plan.freeMinor)}`}`}>
            {shown.map((group) => (
              <i key={group.id} style={{ width: `${pct(group.committedMinor, barTotal)}%`, background: categoryColor(group) }}></i>
            ))}
            {current && plan.freeMinor > 0 && <i className="is-free" />}
            {current && plan.freeMinor < 0 && <b className="plan-reparto-over" style={{ left: `${pct(plan.baseMinor, plan.committedMinor)}%` }} />}
          </span>
        )}
        {current && view && (plan.spentMinor !== 0 || plan.pendingFixedMinor > 0) && (
          <dl className="plan-reparto-source">
            <div><dt>Disponible</dt><dd>{m(plan.availableMinor)}</dd></div>
            <div><dt>Gastado</dt><dd>{m(plan.spentMinor)}</dd></div>
            {plan.pendingFixedMinor > 0 && <div><dt>Fijos desde tus cuentas</dt><dd>{m(plan.pendingFixedMinor)}</dd></div>}
          </dl>
        )}
        {current && (plan.savedMinor > 0 || plan.laterFixedMinor > 0) && (
          <p className="plan-reparto-sentence">Sin contar {[
            plan.savedMinor > 0 ? `${m(plan.savedMinor)} apartados en Ahorro` : "",
            plan.laterFixedMinor > 0 ? `${m(plan.laterFixedMinor)} de fijos del próximo ciclo que vencen antes de tu sueldo` : ""
          ].filter(Boolean).join(" ni ")}.</p>
        )}
        {current && view && view.shortfallMinor > 0 && <p className="plan-reparto-sentence is-over">Pagos sin cubrir hasta el {dayMonthMaybeYear(view.untilDate, today)}: {m(view.shortfallMinor)}</p>}
      </section>}
      <DetailSheet open={declaring} title="Dinero disponible hoy" onClose={() => setDeclaring(false)}>
        {declaring && <FirstBalancesForm doc={book} onLater={() => setDeclaring(false)} onSaved={() => { onNotify?.("Saldo registrado."); setDeclaring(false); }} />}
      </DetailSheet>

      <section className="house-section plan-column" aria-label="Categorías">
        <header className="house-section-head"><h2>Categorías</h2></header>
        {groups.length === 0 && (
          <div className="house-card">
            <Vacio dibujo="barras" title="Sin categorías" detail="Las categorías agrupan subcategorías, como Casa o Comida." actionLabel="Nueva categoría" onAction={onManageGroups} />
          </div>
        )}
        {groups.length > 0 && <ul className="house-card house-list plan-groups">
          {groups.map((group) => {
            const amount = groupAmount(group);
            const left = group.leftMinor;
            const color = categoryColor(group);
            const untouched = group.spentMinor <= 0 && group.pendingFixedMinor === 0;
            return (
              <li key={group.id}>
                <button type="button" className={`plan-group-row ${amount > 0 ? "" : "is-empty"}`.trim()} onClick={() => setOpen(group.id)} aria-haspopup="dialog">
                  <span className="house-glyph" style={{ "--tono": color } as React.CSSProperties} aria-hidden="true"><MarcaCategoria color={color} /></span>
                  <span className="plan-group-name"><b>{group.name}</b><small>{group.pendingFixedLabels.length > 0 ? `Por pagar: ${group.pendingFixedLabels.join(", ")}` : group.categories.map((category) => category.name).join(", ")}</small></span>
                  <span className="plan-group-figure">
                    {amount > 0
                      ? untouched
                        // Sin gasto neto (o con reembolsos que lo superan): mostrar «saldo S/ 3,502.50 de 3,500» confundía.
                        ? <><strong>{m(amount)}</strong><small>sin gastos</small></>
                        : <><strong className={left < 0 ? "is-over" : undefined}>{m(Math.abs(left))}</strong><small>{left < 0 ? "exceso sobre" : "saldo de"} {Math.round(amount / 100).toLocaleString("es-PE")}</small></>
                      : <><strong className="is-empty">Sin asignar</strong>{(group.spentMinor > 0 || group.previousMinor > 0) && <small>{group.spentMinor > 0 ? `gastado ${m(group.spentMinor)}` : `ciclo pasado ${m(group.previousMinor)}`}</small>}</>}
                  </span>
                  {/* Lleno, lo gastado; claro, lo separado para sus fijos. Sin monto no hay barra que leer. */}
                  {amount > 0 && <Medidor className="plan-group-bar" spent={group.spentMinor} pending={group.pendingFixedMinor} total={amount} color={color} />}
                  <span className="plan-group-chev" aria-hidden="true"><IconOpen size={14} /></span>
                </button>
              </li>
            );
          })}
        </ul>}
      </section>

      {/* Sin fijos esta sección desaparecía, y en el teléfono era el único camino para agregar el primero. */}
      {current && fixed.length === 0 && (
        <section className="house-section" aria-label="Gastos fijos">
          <header className="house-section-head"><h2>Gastos fijos</h2><button type="button" className="pill-button" onClick={onManageFixed}>Ver fijos</button></header>
          <div className="house-card">
            <Vacio dibujo="calendario" title="Sin gastos fijos" detail="Alquiler, recibos y suscripciones. Su monto se separa hasta la fecha de pago." actionLabel="Agregar gasto fijo" onAction={() => setAddingRule(true)} popup />
          </div>
        </section>
      )}
      <DetailSheet open={addingRule} title="Nuevo gasto fijo" onClose={() => setAddingRule(false)}>
        {addingRule && <RuleForm doc={book} type="expense" onDone={() => { onNotify?.("Gasto fijo agregado."); setAddingRule(false); }} />}
      </DetailSheet>

      {current && fixed.length > 0 && (
        <section className="house-section plan-column is-following" aria-label="Gastos fijos">
          <header className="house-section-head"><h2>Gastos fijos</h2><button type="button" className="pill-button" onClick={onManageFixed}>Ver fijos</button></header>
          <ul className="house-card house-list fixed-list" tabIndex={-1}>
            {fixed.map(({ rule, state }) => {
              const card = rule.cardId ? book.creditCards.find((candidate) => candidate.id === rule.cardId) : undefined;
              const own = (minor: number) => formatMoney(minor, recurringRuleCurrency(book, rule) ?? currency);
              const total = own(rule.amountMinor);
              return (
                <li key={rule.id}>
                  {/* Tocar un fijo lo corrige aquí mismo: antes había que ir a Fijos y buscarlo otra vez. */}
                  <button type="button" className="house-row" data-kind="fecha" onClick={() => setEditingRule(rule)} aria-haspopup="dialog">
                    <DayTile date={state.date} tone={toneOfState(state)} />
                    <span className="house-row-name">{rule.label}<small>{[stateText(state, today), card?.name].filter(Boolean).join(", ")}</small></span>
                    <span className="house-row-figure">
                      <strong className={rule.amountVaries ? "is-estimate" : undefined}>{state.leftMinor ? own(state.leftMinor) : `${rule.amountVaries ? "~" : ""}${total}`}</strong>
                      {state.leftMinor && <small>faltan de {total}</small>}
                    </span>
                    {state.leftMinor && <PartialBar paidMinor={rule.amountMinor - state.leftMinor} totalMinor={rule.amountMinor} />}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <DetailSheet open={Boolean(editingRule)} title={editingRule ? `Editar ${editingRule.label}` : ""} onClose={() => setEditingRule(null)}>
        {editingRule && <RuleForm key={editingRule.id} doc={book} type="expense" rule={editingRule} onDone={() => { onNotify?.(`${editingRule.label}: cambios guardados.`); setEditingRule(null); }} />}
      </DetailSheet>
      <DetailSheet open={Boolean(selected) && !editing} title={selected?.name ?? ""} onClose={() => setOpen(null)}>
        {selected && <GroupDetail group={selected} currency={currency} daysLeft={current ? view?.daysLeft : undefined}
          onEditGroup={selected.id === UNGROUPED_ID ? undefined : () => setEditing(selected.id)} />}
      </DetailSheet>
      <DetailSheet open={Boolean(editGroup)} title={editGroup ? `Monto de ${editGroup.name}` : ""} onClose={() => setEditing(null)}>
        {editGroup && (
          <AmountForm initial={groupAmount(editGroup)} currency={currency}
            room={current ? { totalMinor: plan.freeMinor + editGroup.committedMinor, takenMinor: Math.max(0, editGroup.spentMinor) + editGroup.pendingFixedMinor } : undefined}
            note={amountNote(book, editGroup.id, plan.moment, monthKey, today, m)}
            onSave={(minor) => { const failure = save(minor); if (!failure) setEditing(null); return failure; }} />
        )}
      </DetailSheet>
      <DetailSheet open={resetting} title="Empezar de cero" onClose={() => setResetting(false)}>
        <section className="house-detail">
          <p className="house-quiet">Las categorías y sus subcategorías vuelven a 0. Lo gastado no cambia.</p>
          <FieldError id="plan-reset-error">{resetError}</FieldError>
          <div className="house-actions">
            <button type="button" className="button-secondary" onClick={() => setResetting(false)}>Cancelar</button>
            <button type="button" className="button-primary" onClick={() => {
              if (!store.resetPlanAmounts()) { setResetError(store.getSnapshot().notice?.message ?? "No se pudieron restablecer los montos."); return; }
              setResetting(false);
              onNotify?.("Montos en 0.");
            }}>Poner todo en 0</button>
          </div>
        </section>
      </DetailSheet>
    </div>
  );
}

/** El detalle de un grupo: cuánto le queda, su monto, el ciclo pasado y lo
 *  gastado en cada categoría. El monto es sólo del grupo. */
function GroupDetail({ group, currency, daysLeft, onEditGroup }: { group: CyclePlanGroup; currency: string; daysLeft?: number; onEditGroup?: () => void }) {
  const m = (minor: number) => formatMoney(minor, currency);
  const amount = groupAmount(group);
  const left = group.leftMinor;
  const color = categoryColor(group);
  return (
    <section className="house-detail plan-group-detail">
      <div className="plan-group-ring-row">
        <div className="house-ring plan-group-ring" style={{ "--ring": color } as React.CSSProperties}>
          <svg viewBox="0 0 36 36" aria-hidden="true">
            <circle cx="18" cy="18" r="15.9" pathLength={100} className="house-ring-track" />
            {/* Con 0 la punta redonda dejaba un punto suelto; pasado, el anillo va entero en rojo. */}
            {amount > 0 && left >= 0 && group.pendingFixedMinor > 0 && <circle cx="18" cy="18" r="15.9" pathLength={100} className="house-ring-value" style={{ stroke: `color-mix(in srgb, ${color} 32%, transparent)` }} strokeDasharray={`${pct(group.spentMinor + group.pendingFixedMinor, amount)} 100`} />}
            {amount > 0 && (left < 0 || group.spentMinor > 0) && <circle cx="18" cy="18" r="15.9" pathLength={100} className="house-ring-value" style={{ stroke: left < 0 ? "var(--color-data-outflow)" : color }} strokeDasharray={`${left < 0 ? 100 : pct(group.spentMinor, amount)} 100`} />}
          </svg>
          <div className="house-ring-center"><strong data-largo={amount > 0 && m(Math.abs(left)).length > 11 ? "" : undefined}>{amount > 0 ? m(Math.abs(left)) : "—"}</strong><small>{amount === 0 ? "sin asignar" : left < 0 ? "exceso" : "saldo"}</small></div>
        </div>
        <dl className="plan-group-side">
          <div><dt>Asignado a la categoría</dt><dd>{onEditGroup ? <button type="button" className="plan-edit" onClick={onEditGroup} aria-haspopup="dialog">{amount > 0 ? m(amount) : "Asignar"}</button> : m(amount)}</dd></div>
          <div><dt>Gastado</dt><dd>{m(group.spentMinor)}</dd></div>
          {group.pendingFixedMinor > 0 && <div><dt>Por pagar</dt><dd>{m(group.pendingFixedMinor)}</dd></div>}
          <div><dt>Ciclo pasado</dt><dd>{m(group.previousMinor)}</dd></div>
          {amount > 0 && left > 0 && daysLeft != null && <div><dt>Por día</dt><dd>{m(Math.floor(left / Math.max(1, daysLeft)))}</dd></div>}
        </dl>
      </div>
      <header className="house-section-head"><h2>Subcategorías</h2><span className="house-eyebrow">Gastado</span></header>
      <ul className="house-card house-list">
        {group.categories.map((category) => (
          <li key={category.id} className="plan-cat-row">
            <span className="plan-cat-name" style={{ "--tono": color } as React.CSSProperties}><Glifo emoji={category.emoji} antes />{category.name}<small>Ciclo pasado: {m(category.previousMinor)}</small></span>
            <b className="plan-cat-spent">{m(category.spentMinor)}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Desde cuándo vale el monto, sólo si no es lo mismo en todos los ciclos. */
const amountNote = (doc: ProfileDocument, groupId: string, moment: CyclePlan["moment"], monthKey: string, today: string, m: (minor: number) => string): string | undefined => {
  const startOf = (cycle: string) => dayMonthMaybeYear(financialMonthRange(cycle, doc.preferences.startDayOfMonth ?? 1).startDate, today);
  if (moment === "future") return `Vigente desde el ${sinPuntoFinal(startOf(monthKey))}. Los ciclos anteriores conservan su monto.`;
  const scheduled = moment === "current" ? scheduledLimit(doc, groupId, today) : undefined;
  return scheduled && (scheduled.amountMinor > 0
    ? `Monto programado desde el ${startOf(scheduled.fromCycle)}: ${m(scheduled.amountMinor)}`
    : `Sin monto desde el ${startOf(scheduled.fromCycle)}`);
};

function AmountForm({ initial, currency, room, note, onSave }: {
  initial: number; currency: string;
  /** Lo que este grupo podría ocupar y lo que ya ocupa sin que nadie lo asigne. */
  room?: { totalMinor: number; takenMinor: number };
  note?: string;
  /** Devuelve por qué no se pudo guardar, o nada. */
  onSave: (minor: number) => string | undefined;
}) {
  const [value, setValue] = useState(initial > 0 ? (initial / 100).toFixed(2) : "");
  const [error, setError] = useState<string>();
  const minor = value.trim() ? parseMoneyToMinor(value, currency) : 0;
  const after = room ? room.totalMinor - Math.max(minor ?? 0, room.takenMinor) : 0;
  return (
    <form className="panel-form house-detail" onSubmit={(event) => {
      event.preventDefault();
      if (minor == null || minor < 0) { setError("Escribe un monto válido."); return; }
      setError(onSave(minor));
    }}>
      <label className={`field ${error ? "is-error" : ""}`}>
        <span>Monto del ciclo</span>
        <span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input autoFocus inputMode="decimal" value={value} placeholder="0.00" onChange={(event) => { setValue(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} aria-describedby={error ? "plan-amount-error" : undefined} /></span>
        <FieldError id="plan-amount-error">{error}</FieldError>
        {room && <small className="field-hint">{after < 0 ? `Supera el monto disponible por ${formatMoney(-after, currency)}` : `Por asignar: ${formatMoney(after, currency)}`}</small>}
        {note && <small className="field-hint">{note}</small>}
      </label>
      <button className="button-primary" type="submit">Guardar</button>
    </form>
  );
}

/* ───────────────────────────── Próximos ciclos ───────────────────────────── */

export type { UpcomingCycleRow } from "../data/upcomingCycles";

const monthName = (cycle: string, startDay: number, style: "short" | "long" = "short") =>
  new Intl.DateTimeFormat("es-PE", { month: style }).format(new Date(`${financialMonthRange(cycle, startDay).endDate}T12:00:00`));

/* El rojo de las tarjetas, el mismo de «Tu ciclo». El de antes era el de Comida. */
const CARD_PAYMENTS = "var(--color-data-outflow)";
const HOUSE_CUOTAS = "color-mix(in srgb, var(--color-data-housing) 55%, var(--color-surface-paper))";

/** Lo que queda de los ingresos, mes a mes, en una sola lista: el gráfico de columnas y
 *  la tabla de al lado repetían los mismos números. Cada mes se abre en su
 *  cuenta, cifra por cifra. */
export function PlanUpcoming({ rows, currency, startDay, doc, onNotify }: {
  rows: UpcomingCycleRow[]; currency: string; startDay: number;
  /** El libro, para agregar el sueldo aquí mismo cuando falta. */
  doc?: ProfileDocument; onNotify?: (message: string) => void;
}) {
  const [addingSalary, setAddingSalary] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const m = (minor: number) => formatMoney(minor, currency);
  const salarySheet = (
    <DetailSheet open={addingSalary} title="Tu sueldo" onClose={() => setAddingSalary(false)}>
      {doc && addingSalary && <RuleForm doc={doc} type="income" initialLabel="Sueldo" onDone={() => { onNotify?.("Sueldo agregado."); setAddingSalary(false); }} />}
    </DetailSheet>
  );
  if (rows.every((row) => incomeOfRow(row) === 0 && committedOfRow(row) === 0)) return (
    <div className="domain-view personal-plan" id="plan-panel" role="tabpanel" aria-label="Plan, próximos">
      <section className="house-card">
        <Vacio dibujo="barras" title="Sueldo sin registrar" detail="Permite calcular el saldo de cada mes después de los gastos fijos." actionLabel={doc ? "Agregar sueldo" : undefined} onAction={() => setAddingSalary(true)} popup />
      </section>
      {salarySheet}
    </div>
  );
  const selected = rows.find((row) => row.cycle === open);
  /* Sin un ingreso previsto no hay saldo que calcular, pero los pagos sí se
     conocen: cada mes dice cuánto pide, y no inventa lo que quedaría. */
  const paymentsOnly = rows.every((row) => row.salaryMinor === 0 && !row.fixedIncomeMinor);
  const income = (row: UpcomingCycleRow) => (paymentsOnly ? 0 : incomeOfRow(row));
  /* Todas las filas con la misma vara: el ingreso más alto, o lo comprometido si lo pasa. */
  const full = Math.max(1, ...rows.map((row) => Math.max(income(row), committedOfRow(row))));
  const free = (row: UpcomingCycleRow) => income(row) - committedOfRow(row);
  const figure = (row: UpcomingCycleRow) => (paymentsOnly ? committedOfRow(row) : free(row));
  /* El mes en curso sin ningún ingreso registrado no es el más bajo: le falta el dato. */
  const compared = !paymentsOnly && rows.length > 1 && income(rows[0]) === 0 ? rows.slice(1) : rows;
  const lowest = Math.min(...compared.map(free));
  /* Con todos los meses iguales no hay un saldo más bajo que señalar. */
  const uneven = compared.some((row) => free(row) !== lowest);
  /* Sin casa compartida la columna «Casa» era una fila de ceros: no se muestra. */
  const headlineRow = compared.find((row) => free(row) === lowest)!;
  const hasIncomeRule = doc?.recurringRules.some((rule) => live(rule) && rule.type === "income" && rule.cadence !== "yearly");
  const leanest = paymentsOnly && doc ? lowestIncomeCycle(doc, currency, todayISO()) : undefined;
  const incomeLabel = (row: UpcomingCycleRow) => (row.salaryMinor > 0 && !row.fixedIncomeMinor && !row.otherIncomeMinor ? "Sueldo" : "Ingresos");
  const hasHouse = rows.some((row) => row.houseMinor > 0);
  const hasCards = rows.some((row) => (row.cardMinor ?? 0) > 0);
  /* El saldo va primero: arranca en el mismo punto en todos los meses y se
     comparan de un vistazo. Apilado al final, cada uno empezaba en otro sitio. */
  const segments = (row: UpcomingCycleRow) => [
    { label: "Saldo", value: Math.max(0, free(row)), color: "var(--color-data-income)" },
    { label: "Tarjeta", value: row.cardMinor ?? 0, color: CARD_PAYMENTS },
    { label: "Casa", value: row.houseMinor - row.cuotasMinor, color: "var(--color-data-housing)" },
    // Las cuotas SON de la casa (Gonzalo, 2026-09-26): el mismo color, más claro.
    { label: "Cuotas de la casa", value: row.cuotasMinor, color: HOUSE_CUOTAS },
    { label: "Fijos", value: row.fixedMinor, color: "var(--color-data-leisure)" }
  ];
  const long = (row: UpcomingCycleRow) => monthName(row.cycle, startDay, "long").replace(/^./, (c) => c.toUpperCase());
  const whole = (minor: number) => Math.round(minor / 100).toLocaleString("es-PE");
  return (
    <div className="domain-view personal-plan is-upcoming" id="plan-panel" role="tabpanel" aria-label="Plan, próximos">
      <section className="house-card plan-upcoming-card">
        <div className="house-section-head"><h2>{paymentsOnly ? "Pagos previstos" : "Saldo previsto"}</h2>{paymentsOnly && doc && !hasIncomeRule && <button type="button" className="pill-button" onClick={() => setAddingSalary(true)} aria-haspopup="dialog">Agregar sueldo</button>}</div>
        <div className={`plan-reparto-headline ${!paymentsOnly && lowest < 0 ? "is-over" : ""}`.trim()}>
          <strong><Cifra texto={m(Math.abs(lowest))} /></strong>
          <span>{`${!paymentsOnly && lowest < 0 ? "negativo " : ""}${uneven ? `en ${long(headlineRow).toLowerCase()}, el más ${paymentsOnly ? "alto" : "bajo"} de ${compared.length} meses` : "en cada mes"}`}</span>
          {leanest && <span>{`Ingreso más bajo: ${m(leanest.amountMinor)}, en ${monthName(leanest.cycle, startDay, "long").toLowerCase()}`}</span>}
        </div>
        <ul className={`salary-months ${paymentsOnly ? "is-payments" : ""}`.trim()}>
          {rows.map((row) => {
            const q = free(row);
            const parts = segments(row).filter((segment) => segment.value > 0);
            return (
              <li key={row.cycle}>
                <button type="button" className="plan-month-row" onClick={() => setOpen(row.cycle)} aria-haspopup="dialog"
                  aria-label={`${long(row)}: ${paymentsOnly ? "pagos" : "saldo"} ${m(figure(row))}, ${hasHouse ? `casa ${m(row.houseMinor)}, ` : ""}fijos ${m(row.fixedMinor)}${hasCards ? `, tarjeta ${m(row.cardMinor ?? 0)}` : ""}`}>
                  <b>{long(row)}</b>
                  <strong className={`${uneven && q === lowest ? "is-low" : ""} ${!paymentsOnly && q < 0 ? "is-neg" : ""}`.trim() || undefined}>{m(figure(row))}</strong>
                  <span className="salary-bar" aria-hidden="true">
                    <span style={{ inlineSize: `${pct(Math.max(income(row), committedOfRow(row)), full)}%` }}>
                      {parts.map((segment) => <i key={segment.label} style={{ flexGrow: segment.value, background: segment.color }} />)}
                      {/* Lo que pasa de los ingresos, rayado sobre el final de la barra. */}
                      {!paymentsOnly && q < 0 && <u style={{ inlineSize: `${pct(-q, committedOfRow(row))}%` }} />}
                    </span>
                  </span>
                  <span className="salary-parts" aria-hidden="true">
                    {parts.filter((segment) => segment.label !== "Saldo").map((segment) => <small key={segment.label}>{segment.label} {whole(segment.value)}</small>)}
                    {income(row) > 0 && <small>{incomeLabel(row)} {whole(income(row))}</small>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <span className="house-legend">
          {rows.some((row) => free(row) > 0) && <span><i style={{ background: "var(--color-data-income)" }} />Saldo</span>}
          {hasCards && <span><i style={{ background: CARD_PAYMENTS }} />Pagos de tarjeta</span>}
          {hasHouse && <span><i style={{ background: "var(--color-data-housing)" }} />Casa</span>}
          {rows.some((row) => row.cuotasMinor > 0) && <span><i style={{ background: HOUSE_CUOTAS }} />Cuotas de la casa</span>}
          {rows.some((row) => row.fixedMinor > 0) && <span><i style={{ background: "var(--color-data-leisure)" }} />Fijos</span>}
          {!paymentsOnly && rows.some((row) => free(row) < 0) && <span><i className="plan-falta-chip" />Saldo negativo</span>}
        </span>
      </section>

      <DetailSheet open={Boolean(selected)} title={selected ? monthName(selected.cycle, startDay, "long").replace(/^./, (c) => c.toUpperCase()) : ""} onClose={() => setOpen(null)}>
        {selected && (() => {
          const range = financialMonthRange(selected.cycle, startDay);
          const q = free(selected);
          return (
            <section className="house-detail">
              <span className="house-chip">Del {dayMonthLabel(range.startDate)} al {dayMonthLabel(range.endDate)}</span>
              <ul className="house-card house-list plan-month-lines">
                {!paymentsOnly && (selected.salaryMinor > 0 || !(selected.otherIncomeMinor || selected.incomeItems)) && <li><span><Glifo emoji="💼" antes />Sueldo{selected.salaryOn ? ` (recibido el ${dayMonthLabel(selected.salaryOn).replace(/\.$/, "")})` : ""}</span><strong className="is-in">+{m(selected.salaryMinor)}</strong></li>}
                {(selected.incomeItems ?? []).map((item) => <li key={item.id}><span><Glifo emoji="💵" antes />{item.label}{item.note ? ` (${item.note})` : ""}</span><strong className="is-in">{item.unconverted ? "Sin sumar" : `+${m(item.amountMinor)}`}</strong></li>)}
                {!paymentsOnly && selected.otherIncomeMinor != null && <li><span><Glifo emoji="💵" antes />Otros ingresos recibidos</span><strong className="is-in">+{m(selected.otherIncomeMinor)}</strong></li>}
                {hasHouse && <li><span><Glifo emoji="🏠" antes />Tu parte de la casa</span><strong>−{m(selected.houseMinor - selected.cuotasMinor)}</strong></li>}
                {selected.cuotasMinor > 0 && <li><span><Glifo emoji="🏠" antes />Tus cuotas de la casa</span><strong>−{m(selected.cuotasMinor)}</strong></li>}
                {(selected.fixedItems ?? []).map((item) => <li key={item.id}><span><Glifo emoji="🧾" antes />{item.label}{item.note ? ` (${item.note})` : ""}</span><strong>{item.unconverted ? "Sin sumar" : `−${m(item.amountMinor)}`}</strong></li>)}
                {(selected.cardItems ?? []).map((item) => <li key={item.id}><span><Glifo emoji="💳" antes />{item.label}{item.note ? ` (${item.note})` : ""}</span><strong>{item.unconverted ? "Sin sumar" : `−${m(item.amountMinor)}`}</strong></li>)}
                <li className="is-total"><span>{paymentsOnly ? "Pagos previstos" : "Saldo para tus categorías"}</span><strong className={paymentsOnly || q < 0 ? "is-neg" : undefined}>{!paymentsOnly && q < 0 ? `−${m(-q)}` : m(figure(selected))}</strong></li>
              </ul>
              <span className="personal-stack is-gauge" aria-hidden="true">
                {segments(selected).map((segment, index) => segment.value > 0 && <i key={index} style={{ width: `${pct(segment.value, Math.max(income(selected), committedOfRow(selected)))}%`, background: segment.color }} />)}
              </span>
              {!paymentsOnly && selected.groupsMinor != null && selected.groupsMinor > 0 && (
                <ul className="house-card house-list plan-month-lines">
                  <li><span>Montos de tus categorías, sin sus fijos</span><strong>−{m(selected.groupsMinor)}</strong></li>
                  <li className="is-total"><span>Saldo después de tus categorías</span><strong className={selected.groupsMinor > q ? "is-neg" : undefined}>{q < selected.groupsMinor ? `−${m(selected.groupsMinor - q)}` : m(q - selected.groupsMinor)}</strong></li>
                </ul>
              )}
            </section>
          );
        })()}
      </DetailSheet>
      {salarySheet}
    </div>
  );
}
