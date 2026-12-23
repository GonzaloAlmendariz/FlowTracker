/* Plan del perfil personal (Gonzalo, 2026-09-26).
 *
 * «Este ciclo» es un reparto que hace ÉL: lo que hay para el ciclo, y cada
 * categoría con − / + (o su monto escrito) hasta que cuadra. La barra se llena
 * con el color de cada categoría; lo que falta repartir va rayado; si se pasa,
 * la barra lo dice. La app no propone montos.
 *
 * «Próximos» muestra el sueldo de los ciclos que vienen contra lo que ya tiene
 * dueño: la parte de la casa (con las cuotas de la lavadora) y los fijos. */
import { useCallback, useMemo, useState } from "react";
import { dayMonthMaybeYear } from "../data/format";
import type { ProfileDocument, RecurringRule } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { financialMonthRange, todayISO } from "../data/dates";
import { cyclePlan, groupAmount, UNGROUPED_ID, type CyclePlan, type CyclePlanGroup, type PlanCategory } from "../data/groupPlan";
import { recurringRuleCurrency, rulesByState, type RuleState } from "../data/selectors";
import type { UpcomingCycleRow } from "../data/upcomingCycles";
import { colorVar } from "../visual-kit/categoryVisual";
import type { PersonalCycleView } from "../data/personalCycle";
import { store } from "../state/useStore";
import { DetailSheet } from "./TaskPrimitives";
import { FieldError } from "./FormFeedback";
import { Cifra } from "./Cifra";
import { DayTile, PartialBar, toneOfState } from "./FixedPieces";
import { RuleForm } from "./Recurrences";
import { FirstBalancesForm, useFirstStepsStage } from "./FirstSteps";

const live = <T extends { deletedAt?: number; archived?: boolean }>(item: T) => item.deletedAt == null && !item.archived;
const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);


type Editing = { kind: "group"; id: string } | { kind: "category"; id: string; groupId: string };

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
    ? { figure: m(plan.assignedMinor), text: "asignado a tus grupos en cada ciclo", tone: "" }
    : { figure: "Sin asignar", text: "todavía no pones montos a tus grupos", tone: "" };
  if (plan.freeMinor < 0) return { figure: m(-plan.freeMinor), text: `asignado de más, de ${m(plan.baseMinor)}`, tone: "is-over" };
  if (plan.assignedMinor === 0) return { figure: m(plan.freeMinor), text: "para repartir entre tus grupos", tone: "" };
  if (plan.freeMinor === 0) return { figure: "Cuadra", text: "todo asignado", tone: "is-done" };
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
  const [editing, setEditing] = useState<Editing | null>(null);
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

  const save = (minor: number): string | undefined => {
    const budgetMinor = minor > 0 ? minor : undefined;
    const group = editing?.kind === "group" ? book.categoryGroups.find((candidate) => candidate.id === editing.id) : undefined;
    const category = editing?.kind === "category" ? book.categories.find((candidate) => candidate.id === editing.id) : undefined;
    const ok = group ? store.upsertCategoryGroup({ id: group.id, name: group.name, budgetMinor })
      : category ? store.upsertCategory({ id: category.id, name: category.name, budgetMinor }) : false;
    return ok ? undefined : store.getSnapshot().notice?.message ?? "No se pudo guardar el monto.";
  };
  const editGroup = editing ? groups.find((group) => group.id === (editing.kind === "group" ? editing.id : editing.groupId)) : undefined;
  const editCategory = editing?.kind === "category" ? editGroup?.categories.find((category) => category.id === editing.id) : undefined;
  const editTarget = editing?.kind === "group" ? editGroup : editCategory;

  return (
    <div className="domain-view personal-plan" id="plan-panel" role="tabpanel" aria-label="Plan, este ciclo">
      {unanswered ? (
        <section className="house-card plan-reparto-head plan-first">
          <div className="plan-first-copy">
            <h2>Falta tu saldo</h2>
            <span>Para repartir entre tus grupos</span>
          </div>
          <button type="button" className="button-primary" aria-haspopup="dialog" onClick={() => setDeclaring(true)}>Anotar saldo</button>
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
            aria-label={`${shown.map((group) => `${group.name} ${m(group.committedMinor)}`).join(", ")}${!current ? "" : plan.freeMinor < 0 ? `; ${m(-plan.freeMinor)} más de lo que hay` : `; por asignar ${m(plan.freeMinor)}`}`}>
            {shown.map((group) => (
              /* El emoji une el tramo con su fila de abajo; sin él, los colores pedían una leyenda. */
              <i key={group.id} style={{ width: `${pct(group.committedMinor, barTotal)}%`, background: colorVar(group.colorRole as never) }}>{group.emoji && group.id !== UNGROUPED_ID && pct(group.committedMinor, barTotal) >= 9 && <span>{group.emoji}</span>}</i>
            ))}
            {current && plan.freeMinor > 0 && <i className="is-free" />}
            {current && plan.freeMinor < 0 && <b className="plan-reparto-over" style={{ left: `${pct(plan.baseMinor, plan.committedMinor)}%` }} />}
          </span>
        )}
        {current && view && (plan.spentMinor !== 0 || plan.pendingFixedMinor > 0) && (
          <dl className="plan-reparto-source">
            <div><dt>Disponible</dt><dd>{m(plan.availableMinor)}</dd></div>
            <div><dt>Ya gastado</dt><dd>{m(plan.spentMinor)}</dd></div>
            {plan.pendingFixedMinor > 0 && <div><dt>Fijos por pagar</dt><dd>{m(plan.pendingFixedMinor)}</dd></div>}
          </dl>
        )}
        {current && (plan.savedMinor > 0 || plan.laterFixedMinor > 0) && (
          <p className="plan-reparto-sentence">Sin contar {[
            plan.savedMinor > 0 ? `${m(plan.savedMinor)} apartados en tus metas` : "",
            plan.laterFixedMinor > 0 ? `${m(plan.laterFixedMinor)} de fijos del próximo ciclo que vencen antes de tu sueldo` : ""
          ].filter(Boolean).join(" ni ")}.</p>
        )}
        {current && view && view.shortfallMinor > 0 && <p className="plan-reparto-sentence is-over">Faltan {m(view.shortfallMinor)} para lo que vence hasta el {dayMonthMaybeYear(view.untilDate, today).replace(/([^.])$/, "$1.")}</p>}
      </section>}
      <DetailSheet open={declaring} title="¿De cuánto dinero dispones hoy?" onClose={() => setDeclaring(false)}>
        {declaring && <FirstBalancesForm doc={book} onLater={() => setDeclaring(false)} onSaved={() => { onNotify?.("Saldo anotado."); setDeclaring(false); }} />}
      </DetailSheet>

      <section className="house-section plan-column" aria-label="Grupos">
        <header className="house-section-head"><h2>Grupos</h2></header>
        {groups.length === 0 && (
          <div className="house-card house-account-empty">
            <strong>Aún no tienes grupos</strong>
            <span>Un grupo junta categorías, como Casa o Comida, para repartir tu dinero entre ellas.</span>
            {onManageGroups && <button type="button" className="button-primary" onClick={onManageGroups}>Crear mis grupos</button>}
          </div>
        )}
        {groups.length > 0 && <ul className="house-card house-list plan-groups">
          {groups.map((group) => {
            const amount = groupAmount(group);
            const left = group.leftMinor;
            const color = colorVar(group.colorRole as never);
            const untouched = group.spentMinor <= 0 && group.pendingFixedMinor === 0;
            return (
              <li key={group.id}>
                <button type="button" className={`plan-group-row ${amount > 0 ? "" : "is-empty"}`.trim()} onClick={() => setOpen(group.id)} aria-haspopup="dialog">
                  <span className="house-glyph" style={{ background: `color-mix(in srgb, ${color} 20%, var(--color-surface-paper))` }} aria-hidden="true">{group.emoji ?? "•"}</span>
                  <span className="plan-group-name"><b>{group.name}</b><small>{group.pendingFixedLabels.length > 0 ? `Por pagar: ${group.pendingFixedLabels.join(", ")}` : group.categories.map((category) => category.name).join(", ")}</small></span>
                  <span className="plan-group-figure">
                    {amount > 0
                      ? untouched
                        // Sin gasto neto (o con reembolsos que lo superan): mostrar «quedan S/ 3,502.50 de 3,500» confundía.
                        ? <><strong>{m(amount)}</strong><small>sin gastos aún</small></>
                        : <><strong className={left < 0 ? "is-over" : undefined}>{m(Math.abs(left))}</strong><small>{left < 0 ? "pasado de" : current ? "quedan de" : "quedaron de"} {Math.round(amount / 100).toLocaleString("es-PE")}</small></>
                      : <><strong className="is-empty">Sin asignar</strong>{(group.spentMinor > 0 || group.previousMinor > 0) && <small>{group.spentMinor > 0 ? `gastado ${m(group.spentMinor)}` : `ciclo pasado ${m(group.previousMinor)}`}</small>}</>}
                  </span>
                  {/* Lleno, lo que queda; claro, lo separado para sus fijos. Si se pasó, el
                      sobrante va rayado, como en Próximos. Sin monto no hay barra que leer. */}
                  {amount > 0 && <span className="house-bar plan-group-bar" aria-hidden="true">
                    {left >= 0
                      ? <><i style={{ width: `${pct(left, amount)}%`, background: color }} />{group.pendingFixedMinor > 0 && <i style={{ width: `${pct(group.pendingFixedMinor, amount)}%`, background: `color-mix(in srgb, ${color} 32%, transparent)` }} />}</>
                      : <><i style={{ width: `${pct(amount, amount - left)}%`, background: color }} /><i className="is-excess" style={{ width: `${pct(-left, amount - left)}%` }} /></>}
                  </span>}
                  <span className="plan-group-chev" aria-hidden="true">›</span>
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
          <div className="house-card house-account-empty">
            <strong>Aún no tienes gastos fijos</strong>
            <span>El alquiler, los recibos o una suscripción: su dinero queda separado hasta que los pagues.</span>
            <button type="button" className="button-primary" aria-haspopup="dialog" onClick={() => setAddingRule(true)}>Agregar gasto fijo</button>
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
          onEditGroup={selected.id === UNGROUPED_ID ? undefined : () => setEditing({ kind: "group", id: selected.id })}
          onEditCategory={(id) => setEditing({ kind: "category", id, groupId: selected.id })} />}
      </DetailSheet>
      <DetailSheet open={Boolean(editing && editTarget)} title={editTarget ? `Monto de ${editTarget.name}` : ""} onClose={() => setEditing(null)}>
        {editing && editTarget && (
          <AmountForm initial={editing.kind === "group" ? editGroup!.amountMinor || groupAmount(editGroup!) : (editTarget as PlanCategory).budgetMinor ?? 0} currency={currency}
            room={current && editing.kind === "group" ? { totalMinor: plan.freeMinor + editGroup!.committedMinor, takenMinor: Math.max(0, editGroup!.spentMinor) + editGroup!.pendingFixedMinor } : undefined}
            onSave={(minor) => { const failure = save(minor); if (!failure) setEditing(null); return failure; }} />
        )}
      </DetailSheet>
      <DetailSheet open={resetting} title="Empezar de cero" onClose={() => setResetting(false)}>
        <section className="house-detail">
          <p className="house-quiet">Los grupos y sus categorías vuelven a 0. Lo gastado no cambia.</p>
          <FieldError id="plan-reset-error">{resetError}</FieldError>
          <div className="house-actions">
            <button type="button" className="button-secondary" onClick={() => setResetting(false)}>Cancelar</button>
            <button type="button" className="button-primary" onClick={() => {
              if (!store.resetPlanAmounts()) { setResetError(store.getSnapshot().notice?.message ?? "No se pudo poner todo en 0."); return; }
              setResetting(false);
              onNotify?.("Tus montos están en 0.");
            }}>Poner todo en 0</button>
          </div>
        </section>
      </DetailSheet>
    </div>
  );
}

/** El detalle de un grupo: cuánto le queda, su monto, el ciclo pasado y sus
 *  categorías con su monto opcional. */
function GroupDetail({ group, currency, daysLeft, onEditGroup, onEditCategory }: { group: CyclePlanGroup; currency: string; daysLeft?: number; onEditGroup?: () => void; onEditCategory: (id: string) => void }) {
  const m = (minor: number) => formatMoney(minor, currency);
  const amount = groupAmount(group);
  const left = group.leftMinor;
  const color = colorVar(group.colorRole as never);
  const inside = group.categoriesAssignedMinor;
  return (
    <section className="house-detail plan-group-detail">
      <div className="plan-group-ring-row">
        <div className="house-ring plan-group-ring" style={{ "--ring": color } as React.CSSProperties}>
          <svg viewBox="0 0 36 36" aria-hidden="true">
            <circle cx="18" cy="18" r="15.9" pathLength={100} className="house-ring-track" />
            {/* Con 0 la punta redonda dejaba un punto suelto; pasado, el anillo va entero en rojo. */}
            {amount > 0 && left > 0 && group.pendingFixedMinor > 0 && <circle cx="18" cy="18" r="15.9" pathLength={100} className="house-ring-value" style={{ stroke: `color-mix(in srgb, ${color} 32%, transparent)` }} strokeDasharray={`${pct(left + group.pendingFixedMinor, amount)} 100`} />}
            {amount > 0 && left !== 0 && <circle cx="18" cy="18" r="15.9" pathLength={100} className="house-ring-value" style={{ stroke: left < 0 ? "var(--color-data-outflow)" : color }} strokeDasharray={`${left < 0 ? 100 : pct(left, amount)} 100`} />}
          </svg>
          <div className="house-ring-center"><strong>{amount > 0 ? m(Math.abs(left)) : "—"}</strong><small>{amount === 0 ? "sin asignar" : left < 0 ? "pasado" : "quedan"}</small></div>
        </div>
        <dl className="plan-group-side">
          <div><dt>Asignado al grupo</dt><dd>{onEditGroup ? <button type="button" className="plan-edit" onClick={onEditGroup} aria-haspopup="dialog">{amount > 0 ? m(amount) : "Asignar"}</button> : m(amount)}</dd></div>
          <div><dt>Gastado</dt><dd>{m(group.spentMinor)}</dd></div>
          {group.pendingFixedMinor > 0 && <div><dt>Por pagar</dt><dd>{m(group.pendingFixedMinor)}</dd></div>}
          <div><dt>Ciclo pasado</dt><dd>{m(group.previousMinor)}</dd></div>
          {amount > 0 && left > 0 && daysLeft != null && <div><dt>Por día</dt><dd>{m(Math.floor(left / Math.max(1, daysLeft)))}</dd></div>}
        </dl>
      </div>
      <header className="house-section-head"><h2>Categorías del grupo</h2><span className="house-eyebrow">Monto opcional</span></header>
      <ul className="house-card house-list">
        {group.categories.map((category) => (
          <li key={category.id} className="plan-cat-row">
            <span className="plan-cat-name">{category.emoji ? `${category.emoji} ` : ""}{category.name}<small>{category.spentMinor > 0 ? `gastado ${m(category.spentMinor)}` : `ciclo pasado ${m(category.previousMinor)}`}</small></span>
            <button type="button" className={`plan-edit ${category.budgetMinor ? "" : "is-empty"}`.trim()} onClick={() => onEditCategory(category.id)} aria-haspopup="dialog"
              aria-label={`${category.name}: ${category.budgetMinor ? m(category.budgetMinor) : "sin monto"}. Escribir el monto`}>
              {category.budgetMinor ? Math.round(category.budgetMinor / 100).toLocaleString("es-PE") : "—"}
            </button>
          </li>
        ))}
      </ul>
      {group.amountMinor > 0 && inside > 0 && (
        <p className={`plan-reparto-sentence ${inside > group.amountMinor ? "is-over" : ""}`.trim()}>
          {inside > group.amountMinor ? `Las categorías suman ${m(inside)}: ${m(inside - group.amountMinor)} más que el grupo.`
            : `${m(inside)} repartidos en categorías y ${m(group.amountMinor - inside)} libres dentro del grupo.`}
        </p>
      )}
    </section>
  );
}

function AmountForm({ initial, currency, room, onSave }: {
  initial: number; currency: string;
  /** Lo que este grupo podría ocupar y lo que ya ocupa sin que nadie lo asigne. */
  room?: { totalMinor: number; takenMinor: number };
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
        {room && <small className="field-hint">{after < 0 ? `Pasa lo que hay por ${formatMoney(-after, currency)}` : `Quedan ${formatMoney(after, currency)} por asignar`}</small>}
      </label>
      <button className="button-primary" type="submit">Guardar</button>
    </form>
  );
}

/* ───────────────────────────── Próximos ciclos ───────────────────────────── */

export type { UpcomingCycleRow } from "../data/upcomingCycles";

const monthName = (cycle: string, startDay: number, style: "short" | "long" = "short") =>
  new Intl.DateTimeFormat("es-PE", { month: style }).format(new Date(`${financialMonthRange(cycle, startDay).endDate}T12:00:00`));

const CARD_CUOTAS = "var(--color-data-food)";
const HOUSE_CUOTAS = "color-mix(in srgb, var(--color-data-housing) 55%, var(--color-surface-paper))";

/** Lo que ya tiene destino en un ciclo. */
const committedOf = (row: UpcomingCycleRow) => row.houseMinor + row.fixedMinor + (row.cardMinor ?? 0);

/** Lo que queda del sueldo, mes a mes: barras apiladas (casa, cuotas de la
 *  casa, fijos, cuotas de tarjeta, lo que queda) con la línea del sueldo; cada mes se abre en su
 *  cuenta, cifra por cifra. */
export function PlanUpcoming({ rows, currency, startDay, doc, onNotify }: {
  rows: UpcomingCycleRow[]; currency: string; startDay: number;
  /** El libro, para agregar el sueldo aquí mismo cuando falta. */
  doc?: ProfileDocument; onNotify?: (message: string) => void;
}) {
  const [addingSalary, setAddingSalary] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  /* Como «Tu ciclo»: el dibujo mide lo que su caja, así los rótulos tienen el
     mismo tamaño en el Mac y en el iPhone (investigación: con el viewBox fijo
     de 320 crecían ×2,1 en escritorio). */
  const [boxWidth, setBoxWidth] = useState(320);
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const read = () => { const next = Math.round(node.clientWidth); if (next > 0) setBoxWidth(next); };
    read();
    if (typeof ResizeObserver === "undefined") return;
    new ResizeObserver(read).observe(node);
  }, []);
  const m = (minor: number) => formatMoney(minor, currency);
  if (rows.length === 0) return (
    <div className="domain-view personal-plan" id="plan-panel" role="tabpanel" aria-label="Plan, próximos">
      <section className="house-card house-account-empty">
        <strong>Falta tu sueldo</strong>
        <span>Con su monto y su día, aquí ves qué queda de cada mes después de lo fijo.</span>
        {doc && <button type="button" className="button-primary" aria-haspopup="dialog" onClick={() => setAddingSalary(true)}>Agregar sueldo</button>}
      </section>
      <DetailSheet open={addingSalary} title="Tu sueldo" onClose={() => setAddingSalary(false)}>
        {doc && addingSalary && <RuleForm doc={doc} type="income" initialLabel="Sueldo" onDone={() => { onNotify?.("Sueldo agregado."); setAddingSalary(false); }} />}
      </DetailSheet>
    </div>
  );
  const selected = rows.find((row) => row.cycle === open);
  const W = Math.max(280, boxWidth - 6), H = W > 520 ? 240 : 190, L = 32;
  const salary = Math.max(...rows.map((row) => row.salaryMinor));
  // El techo cubre también lo comprometido cuando pasa el sueldo (si no, la barra se cortaba arriba).
  const highest = Math.max(salary * 1.08, ...rows.map(committedOf)) * 1.02;
  /* Una raya cada mil servía hasta diez mil: con un sueldo de S/ 40,000 eran
     cuarenta rayas encimadas. El paso crece para que nunca pasen de nueve. */
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].map((thousands) => thousands * 100000).find((size) => highest / size <= 8) ?? highest;
  const top = Math.max(step, Math.ceil(highest / step) * step);
  const y = (minor: number) => H - (minor / top) * H;
  const slot = (W - L) / rows.length;
  const bw = Math.min(56, slot * 0.58);
  const ticks: number[] = [];
  for (let value = 0; value <= top; value += step) ticks.push(value);
  const free = (row: UpcomingCycleRow) => row.salaryMinor - committedOf(row);
  const lowest = Math.min(...rows.map(free));
  /* Con todos los meses iguales no hay un mes más justo que señalar. */
  const uneven = rows.some((row) => free(row) !== lowest);
  /* El sueldo puede cambiar de un mes a otro (semanal, o un contrato que
     termina): entonces la raya va por mes y no de lado a lado. */
  const steady = rows.every((row) => row.salaryMinor === salary);
  /* Sin casa compartida la columna «Casa» era una fila de ceros: no se muestra. */
  const hasHouse = rows.some((row) => row.houseMinor > 0);
  const hasCards = rows.some((row) => (row.cardMinor ?? 0) > 0);
  const segments = (row: UpcomingCycleRow) => [
    { value: row.houseMinor - row.cuotasMinor, color: "var(--color-data-housing)" },
    // Las cuotas SON de la casa (Gonzalo, 2026-09-26): el mismo amarillo, más claro.
    { value: row.cuotasMinor, color: HOUSE_CUOTAS },
    { value: row.fixedMinor, color: "var(--color-data-leisure)" },
    { value: row.cardMinor ?? 0, color: CARD_CUOTAS },
    { value: Math.max(0, free(row)), color: "var(--color-data-income)" }
  ];
  return (
    <div className="domain-view personal-plan is-upcoming" id="plan-panel" role="tabpanel" aria-label="Plan, próximos">
      <section className="house-card plan-upcoming-card">
        <div className="house-section-head"><h2>Saldo de tu sueldo</h2></div>
        <div className={`plan-reparto-headline ${lowest < 0 ? "is-over" : ""}`.trim()}>
          <strong><Cifra texto={m(Math.abs(lowest))} /></strong>
          <span>{uneven ? `${lowest < 0 ? "te faltan" : "te quedan"} en ${monthName(rows.find((row) => free(row) === lowest)!.cycle, startDay, "long").toLowerCase()}, tu mes más justo` : `${lowest < 0 ? "te faltan" : "te quedan"} cada mes`}</span>
        </div>
        <div ref={measure} className="personal-chart-box">
        <svg viewBox={`-2 -10 ${W + 6} ${H + 32}`} width={W + 6} height={H + 32} className="personal-chart plan-upcoming-chart" role="img"
          aria-label={rows.map((row) => `${monthName(row.cycle, startDay, "long")}: queda ${m(free(row))}`).join(". ")}>
          <defs>
            <pattern id="plan-falta-rayas" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" className="plan-falta-fondo" /><rect width="3" height="6" className="plan-falta-raya" />
            </pattern>
          </defs>
          {ticks.map((value) => (
            <g key={value}>
              <line x1={L} x2={W} y1={y(value)} y2={y(value)} className={value === 0 ? "personal-chart-base" : "personal-chart-grid"} />
              <text x={L - 6} y={y(value) + 3} textAnchor="end" className="personal-chart-axis">{value === 0 ? "0" : `${value / 100000}k`}</text>
            </g>
          ))}
          {rows.map((row, index) => {
            const bx = L + index * slot + (slot - bw) / 2;
            let acc = 0;
            const q = free(row);
            return (
              <g key={row.cycle} className="plan-upcoming-col" onClick={() => setOpen(row.cycle)}>
                <rect x={bx - 4} y={-6} width={bw + 8} height={H + 26} rx={8} className={`plan-upcoming-hit ${open === row.cycle ? "is-on" : ""}`.trim()} />
                {segments(row).map((segment, segmentIndex) => {
                  if (segment.value <= 0) return null;
                  const y0 = y(acc + segment.value);
                  const height = y(acc) - y0;
                  acc += segment.value;
                  return <rect key={segmentIndex} x={bx} y={y0} width={bw} height={Math.max(0, height - 1.5)} rx={4} fill={segment.color} />;
                })}
                {q < 0 && <rect x={bx} y={y(row.salaryMinor - q)} width={bw} height={Math.max(0, y(row.salaryMinor) - y(row.salaryMinor - q))} rx={4} className="plan-falta-svg" />}
                {/* Con barras angostas (teléfono) la cifra no cabe: la dice la tabla de abajo. */}
                {bw >= 40 && <text x={bx + bw / 2} y={q > 0 ? y(row.salaryMinor - q / 2) + 4 : y(committedOf(row)) - 6} textAnchor="middle" className={`plan-upcoming-value ${uneven && q === lowest ? "is-low" : ""} ${q <= 0 ? "is-neg" : ""}`.trim()}>
                  {Math.round(q / 100).toLocaleString("es-PE")}
                </text>}
                <text x={bx + bw / 2} y={H + 16} textAnchor="middle" className="personal-chart-axis">{monthName(row.cycle, startDay)}</text>
              </g>
            );
          })}
          {/* El sueldo va encima de las barras: si lo comprometido lo pasa, la raya y su cifra siguen a la vista. */}
          {steady ? <line x1={L} x2={W} y1={y(salary)} y2={y(salary)} className="plan-upcoming-salary" />
            : rows.map((row, index) => row.salaryMinor > 0 && <line key={row.cycle} x1={L + index * slot + 2} x2={L + (index + 1) * slot - 2} y1={y(row.salaryMinor)} y2={y(row.salaryMinor)} className="plan-upcoming-salary" />)}
          <text x={W} y={y(salary) - 5} textAnchor="end" className="plan-upcoming-salary-label plan-halo">{steady ? "Sueldo" : "Sueldo, hasta"} {Math.round(salary / 100).toLocaleString("es-PE")}</text>
        </svg>
        </div>
        <span className="house-legend">
          {hasHouse && <span><i style={{ background: "var(--color-data-housing)" }} />Casa</span>}
          {rows.some((row) => row.cuotasMinor > 0) && <span><i style={{ background: HOUSE_CUOTAS }} />Cuotas de la casa</span>}
          {rows.some((row) => row.fixedMinor > 0) && <span><i style={{ background: "var(--color-data-leisure)" }} />Fijos</span>}
          {hasCards && <span><i style={{ background: CARD_CUOTAS }} />Cuotas de tarjeta</span>}
          {rows.some((row) => free(row) > 0) && <span><i style={{ background: "var(--color-data-income)" }} />Queda</span>}
          {rows.some((row) => free(row) < 0) && <span><i className="plan-falta-chip" />Falta</span>}
        </span>
      </section>

      <div className={`house-card plan-month-table ${hasHouse ? "" : "no-house"} ${hasCards ? "has-cards" : ""}`.replace(/\s+/g, " ").trim()}>
        {/* Una tabla, no una frase: cada cifra en su columna y con su nombre. */}
        <div className="plan-month-head" aria-hidden="true"><span>Mes</span>
          {hasHouse && <span><i style={{ background: "var(--color-data-housing)" }} />Casa</span>}
          <span><i style={{ background: "var(--color-data-leisure)" }} />Fijos</span>
          {hasCards && <span><i style={{ background: CARD_CUOTAS }} />Cuotas</span>}
          <span><i style={{ background: "var(--color-data-income)" }} />Queda</span><span /></div>
        <ul className="house-list">
        {rows.map((row) => {
          const q = free(row);
          return (
            <li key={row.cycle}>
              <button type="button" className="plan-month-row" onClick={() => setOpen(row.cycle)} aria-haspopup="dialog"
                aria-label={`${monthName(row.cycle, startDay, "long")}: ${hasHouse ? `casa ${m(row.houseMinor)}, ` : ""}fijos ${m(row.fixedMinor)}, ${hasCards ? `cuotas de tarjeta ${m(row.cardMinor ?? 0)}, ` : ""}te queda ${m(q)}`}>
                <b>{monthName(row.cycle, startDay)}</b>
                {hasHouse && <span className="plan-month-num">{Math.round(row.houseMinor / 100).toLocaleString("es-PE")}</span>}
                <span className="plan-month-num">{Math.round(row.fixedMinor / 100).toLocaleString("es-PE")}</span>
                {hasCards && <span className="plan-month-num">{Math.round((row.cardMinor ?? 0) / 100).toLocaleString("es-PE")}</span>}
                <strong className={`${uneven && q === lowest ? "is-low" : ""} ${q < 0 ? "is-neg" : ""}`.trim() || undefined}>{Math.round(q / 100).toLocaleString("es-PE")}</strong>
                <span className="plan-month-chev" aria-hidden="true">›</span>
              </button>
            </li>
          );
        })}
        </ul>
      </div>

      <DetailSheet open={Boolean(selected)} title={selected ? monthName(selected.cycle, startDay, "long").replace(/^./, (c) => c.toUpperCase()) : ""} onClose={() => setOpen(null)}>
        {selected && (() => {
          const range = financialMonthRange(selected.cycle, startDay);
          const q = free(selected);
          return (
            <section className="house-detail">
              <span className="house-chip">{`${range.startDate.slice(8)}/${range.startDate.slice(5, 7)} – ${range.endDate.slice(8)}/${range.endDate.slice(5, 7)}`}</span>
              <ul className="house-card house-list plan-month-lines">
                <li><span>💼 Sueldo</span><strong className="is-in">+{m(selected.salaryMinor)}</strong></li>
                {hasHouse && <li><span>🏡 Tu parte de la casa</span><strong>−{m(selected.houseMinor - selected.cuotasMinor)}</strong></li>}
                {selected.cuotasMinor > 0 && <li><span>🏡 Tus cuotas de la casa</span><strong>−{m(selected.cuotasMinor)}</strong></li>}
                {(selected.fixedItems ?? []).map((item) => <li key={item.id}><span>🧾 {item.label}{item.note ? ` (${item.note})` : ""}</span><strong>{item.unconverted ? "Sin sumar" : `−${m(item.amountMinor)}`}</strong></li>)}
                {(selected.cardItems ?? []).map((item) => <li key={item.id}><span>💳 {item.label}{item.note ? ` (${item.note})` : ""}</span><strong>{item.unconverted ? "Sin sumar" : `−${m(item.amountMinor)}`}</strong></li>)}
                <li className="is-total"><span>Queda para tus grupos</span><strong className={q < 0 ? "is-neg" : undefined}>{m(q)}</strong></li>
              </ul>
              <span className="personal-stack is-gauge" aria-hidden="true">
                {segments(selected).map((segment, index) => segment.value > 0 && <i key={index} style={{ width: `${pct(segment.value, Math.max(selected.salaryMinor, selected.salaryMinor - q))}%`, background: segment.color }} />)}
              </span>
              {selected.groupsMinor != null && selected.groupsMinor > 0 && (
                <ul className="house-card house-list plan-month-lines">
                  <li><span>Montos de tus grupos, sin sus fijos</span><strong>−{m(selected.groupsMinor)}</strong></li>
                  <li className="is-total"><span>Saldo después de tus grupos</span><strong className={selected.groupsMinor > q ? "is-neg" : undefined}>{m(q - selected.groupsMinor)}</strong></li>
                </ul>
              )}
            </section>
          );
        })()}
      </DetailSheet>
    </div>
  );
}
