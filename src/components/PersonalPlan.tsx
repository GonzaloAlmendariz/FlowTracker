/* Plan del perfil personal (Gonzalo, 2026-09-26).
 *
 * «Este ciclo» es un reparto que hace ÉL: lo que hay para el ciclo, y cada
 * categoría con − / + (o su monto escrito) hasta que cuadra. La barra se llena
 * con el color de cada categoría; lo que falta repartir va rayado; si se pasa,
 * la barra lo dice. La app no propone montos.
 *
 * «Próximos» muestra el sueldo de los ciclos que vienen contra lo que ya tiene
 * dueño: la parte de la casa (con las cuotas de la lavadora) y los fijos. */
import { juntaPotsAhead } from "../data/juntas";
import { JuntaPotsAhead } from "./Juntas";
import { useMemo, useState, type FormEvent } from "react";
import { dayMonthLabel, dayMonthMaybeYear, monthName as fullMonthName } from "../data/format";
import type { ProfileDocument, RecurringRule } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { addMonths, financialMonthRange, todayISO } from "../data/dates";
import { cyclePlan, groupAmount, UNGROUPED_ID, type CyclePlan, type CyclePlanGroup } from "../data/groupPlan";
import { withGroupLimit } from "../data/limits";
import { isCompleteCycle, recurringRuleCurrency, rulesByState, type RuleState } from "../data/selectors";
import { DebtsAside } from "./DebtsAside";
import { committedOfRow, cycleMonthName as monthName, incomeOfRow, lowestIncomeCycle, type UpcomingCycleRow } from "../data/upcomingCycles";
import { categoryColor } from "../visual-kit/categoryVisual";
import { IconOpen } from "../visual-kit/icons";
import type { PersonalCycleView } from "../data/personalCycle";
import type { DisplayTx } from "../state/display";
import { store } from "../state/useStore";
import { DetailSheet } from "./TaskPrimitives";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Cifra } from "./Cifra";
import { DayTile, PartialBar, toneOfState } from "./FixedPieces";
import { RuleForm } from "./Recurrences";
import { CategoryExpenses, GroupLimitForm } from "./SpendLimits";
import { FirstBalancesForm, useFirstStepsStage } from "./FirstSteps";
import { Glifo } from "./Glifo";
import { MarcaCategoria } from "./MarcaCategoria";
import { Medidor } from "./Medidor";
import { Vacio } from "./Vacio";
import { HojaPie } from "./HojaPie";

/** La hoja de una categoría: su detalle, su límite o sus gastos. */
type PlanSheet = { groupId: string; step: "detail" | "limit" } | { groupId: string; step: "expenses"; categoryId?: string };

const amountText = (minor: number) => (minor > 0 ? (minor / 100).toFixed(2) : "");
/** Lo escrito en un campo: vacío es cero, y lo que no es un monto, nada. */
const amountOf = (raw: string, currency: string): number | null => {
  const minor = raw.trim() ? parseMoneyToMinor(raw, currency) : 0;
  return minor == null || minor < 0 ? null : minor;
};
const draftNote = (group: CyclePlanGroup, m: (minor: number) => string): string => {
  if (groupAmount(group) > 0 && group.leftMinor < 0) return `Exceso: ${m(-group.leftMinor)}`;
  if (groupAmount(group) > 0) return group.spentMinor > 0 ? `Gastado ${m(group.spentMinor)}, saldo ${m(group.leftMinor)}` : "Sin gastos";
  return group.spentMinor > 0 ? `Gastado ${m(group.spentMinor)}` : "Sin gastos";
};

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
    : { figure: "Sin asignar", text: "tus categorías aún no tienen límite", tone: "" };
  if (plan.freeMinor < 0 && plan.baseMinor <= 0) return { figure: m(plan.committedMinor), text: "asignado a tus categorías, sin dinero disponible en este ciclo", tone: "is-over" };
  if (plan.freeMinor < 0) return { figure: m(-plan.freeMinor), text: `asignado en exceso, de ${m(plan.baseMinor)}`, tone: "is-over" };
  if (plan.assignedMinor === 0) return { figure: m(plan.freeMinor), text: "para repartir entre tus categorías", tone: "" };
  if (plan.freeMinor === 0) return { figure: m(0), text: `por asignar, de ${m(plan.baseMinor)}`, tone: "is-done" };
  return { figure: m(plan.freeMinor), text: `por asignar, de ${m(plan.baseMinor)}`, tone: "" };
};

/** `doc` puede venir convertido a soles; `book` es el libro tal como está
 *  guardado, y es el que se edita. */
export function PlanCycle({ doc, book = doc, monthKey, view, transactions, onEdit, onManageFixed, onManageGroups, onNotify }: {
  doc: ProfileDocument; book?: ProfileDocument; monthKey: string; view: PersonalCycleView | null;
  /** Los movimientos como se muestran, para nombrar cada gasto y abrirlo. */
  transactions?: readonly DisplayTx[]; onEdit?: (transaction: DisplayTx) => void;
  onManageFixed: () => void; onManageGroups?: () => void; onNotify?: (message: string) => void;
}) {
  const today = todayISO();
  const currency = view?.currency ?? "PEN";
  const m = (minor: number) => formatMoney(minor, currency);
  /* Lo que se escribe en «Editar límites» se ve en el reparto antes de guardarlo. */
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [draftError, setDraftError] = useState<string>();
  const savedPlan = useMemo(() => cyclePlan(doc, monthKey, view, currency, today), [doc, monthKey, view, currency, today]);
  const changes = useMemo(() => !draft ? [] : savedPlan.groups.flatMap((group) => {
    const amountMinor = group.id in draft ? amountOf(draft[group.id], currency) : null;
    return amountMinor == null || amountMinor === groupAmount(group) ? [] : [{ id: group.id, amountMinor }];
  }), [draft, savedPlan, currency]);
  const plan = useMemo(() => changes.length === 0 ? savedPlan
    : cyclePlan(changes.reduce((next, change) => withGroupLimit(next, change.id, { cycle: monthKey, amountMinor: change.amountMinor }, today, 0), doc), monthKey, view, currency, today),
  [changes, savedPlan, doc, monthKey, view, currency, today]);
  const { groups } = plan;
  const current = plan.moment === "current";
  const [open, setOpen] = useState<PlanSheet | null>(null);
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const [addingRule, setAddingRule] = useState(false);
  /* Sin un saldo anotado, «S/ 0.00 para repartir» es un cero que nadie dijo. */
  const unanswered = useFirstStepsStage(book) != null && current && plan.assignedMinor === 0 && plan.baseMinor <= 0;
  const [declaring, setDeclaring] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string>();
  const selected = groups.find((group) => group.id === open?.groupId);
  const fixed = useMemo(() => fixedRows(book, today), [book, today]);
  const head = headline(plan, m);
  const barTotal = current ? Math.max(plan.baseMinor, plan.committedMinor) : plan.committedMinor;
  const shown = groups.filter((group) => group.committedMinor > 0);

  const previousKey = addMonths(`${monthKey}-01`, -1).slice(0, 7);
  /* El gasto de un ciclo a medio registrar no sirve de referencia. */
  const fillable = draft && isCompleteCycle(doc, previousKey) ? groups.filter((group) => draft[group.id] === "" && group.previousMinor > 0) : [];
  const startDraft = () => {
    setDraftError(undefined);
    setDraft(Object.fromEntries(groups.filter((group) => group.id !== UNGROUPED_ID).map((group) => [group.id, amountText(groupAmount(group))])));
  };
  const saveDraft = (event: FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    const wrong = groups.find((group) => group.id in draft && amountOf(draft[group.id], currency) == null);
    if (wrong) { focusFirstInvalid(event.currentTarget as HTMLFormElement); return; }
    if (changes.length > 0 && !store.setPlanAmounts(changes, today)) { setDraftError(store.getSnapshot().notice?.message ?? "No se pudieron guardar los límites."); return; }
    setDraft(null);
    if (changes.length > 0) onNotify?.(changes.length === 1 ? `Límite de ${groups.find((group) => group.id === changes[0].id)?.name}: ${m(changes[0].amountMinor)}.` : `${changes.length} límites guardados.`);
  };
  const expenseDay = current ? today : financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1).endDate;
  const openCategory = open?.step === "expenses" && open.categoryId ? selected?.categories.find((category) => category.id === open.categoryId) : undefined;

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
        {current && view && view.shortfallMinor > 0 && <p className="plan-reparto-sentence is-over">Pagos sin cubrir {view.shortfallUntil === today ? "hoy" : `hasta el ${dayMonthMaybeYear(view.shortfallUntil, today)}`}: {m(view.shortfallMinor)}</p>}
      </section>}
      <DetailSheet open={declaring} title="Dinero disponible hoy" onClose={() => setDeclaring(false)}>
        {declaring && <FirstBalancesForm doc={book} onLater={() => setDeclaring(false)} onSaved={() => { onNotify?.("Saldo registrado."); setDeclaring(false); }} />}
      </DetailSheet>

      <section className="house-section plan-column" aria-label="Categorías">
        <header className="house-section-head"><h2>Categorías</h2>
          {current && !draft && groups.filter((group) => group.id !== UNGROUPED_ID).length > 1 && <button type="button" className="pill-button plan-limits-open" onClick={startDraft}>Editar límites</button>}
          {fillable.length > 0 && <button type="button" className="pill-button" onClick={() => setDraft({ ...draft, ...Object.fromEntries(fillable.map((group) => [group.id, amountText(group.previousMinor)])) })}>Usar gasto de {fullMonthName(previousKey)}</button>}
        </header>
        {groups.length === 0 && (
          <div className="house-card">
            <Vacio dibujo="barras" title="Sin categorías" detail="Las categorías agrupan subcategorías, como Casa o Comida." actionLabel="Nueva categoría" onAction={onManageGroups} />
          </div>
        )}
        {draft && (
          <form className="house-card plan-limits" noValidate onSubmit={saveDraft} onKeyDown={(event) => { if (event.key === "Escape") setDraft(null); }}>
            <ul className="house-list">
              {groups.filter((group) => group.id in draft).map((group, index) => {
                const color = categoryColor(group);
                // El error se lee en su propia fila, en lugar de un saldo que ya no corresponde.
                const invalid = amountOf(draft[group.id], currency) == null;
                return (
                  <li key={group.id} className="plan-limits-row">
                    <span className="house-glyph" style={{ "--tono": color } as React.CSSProperties} aria-hidden="true"><MarcaCategoria color={color} /></span>
                    <span className="plan-group-name"><b>{group.name}</b><small id={`plan-limit-${group.id}`} className={invalid || (groupAmount(group) > 0 && group.leftMinor < 0) ? "is-over" : undefined}>{invalid ? "Monto no válido" : draftNote(group, m)}</small></span>
                    <span className={`field ${invalid ? "is-error" : ""}`.trim()}><span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input aria-label={`Límite de ${group.name}`} inputMode="decimal" autoFocus={index === 0} value={draft[group.id]} placeholder="0.00"
                      aria-invalid={invalid} aria-describedby={`plan-limit-${group.id}`}
                      onFocus={(event) => event.currentTarget.select()} onChange={(event) => { setDraft({ ...draft, [group.id]: event.target.value }); setDraftError(undefined); }} /></span></span>
                  </li>
                );
              })}
            </ul>
            <FieldError id="plan-limits-error">{draftError}</FieldError>
            <footer className="plan-limits-foot">
              <span>Vigencia: desde {fullMonthName(monthKey)}</span>
              <button type="button" className="button-secondary" onClick={() => setDraft(null)}>Cancelar</button>
              <button type="submit" className="button-primary">Guardar límites</button>
            </footer>
          </form>
        )}
        {!draft && groups.length > 0 && <ul className="house-card house-list plan-groups">
          {groups.map((group) => {
            const amount = groupAmount(group);
            const left = group.leftMinor;
            const color = categoryColor(group);
            const untouched = group.spentMinor <= 0 && group.pendingFixedMinor === 0;
            return (
              <li key={group.id}>
                <button type="button" className={`plan-group-row ${amount > 0 ? "" : "is-empty"}`.trim()} onClick={() => setOpen({ groupId: group.id, step: "detail" })} aria-haspopup="dialog">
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
      <DetailSheet open={Boolean(selected)} onClose={() => setOpen(null)}
        title={!selected ? "" : open?.step === "limit" ? `Límite de ${selected.name}` : openCategory?.name ?? selected.name}
        action={open && open.step !== "detail" ? <button type="button" className="button-secondary limit-back" onClick={() => setOpen({ groupId: open.groupId, step: "detail" })}>Ver categoría</button> : undefined}>
        {selected && open?.step === "detail" && <GroupDetail group={selected} currency={currency}
          onLimit={selected.id === UNGROUPED_ID || plan.moment === "past" ? undefined : () => setOpen({ groupId: selected.id, step: "limit" })}
          onExpenses={plan.moment === "future" ? undefined : (categoryId) => setOpen({ groupId: selected.id, categoryId, step: "expenses" })} />}
        {selected && open?.step === "limit" && <GroupLimitForm doc={book} readDoc={doc} groupId={selected.id} currency={currency} today={today} cycle={monthKey}
          room={current ? { totalMinor: plan.freeMinor + selected.committedMinor, takenMinor: Math.max(0, selected.spentMinor) + selected.pendingFixedMinor } : undefined}
          onDone={(message) => { setOpen(null); onNotify?.(message); }} />}
        {selected && open?.step === "expenses" && <CategoryExpenses key={open.categoryId ?? selected.id} doc={book} readDoc={doc} {...(open.categoryId ? { categoryId: open.categoryId } : { groupId: selected.id })}
          currency={currency} today={expenseDay} transactions={transactions}
          onEdit={onEdit ? (transaction) => { setOpen(null); onEdit(transaction); } : undefined}
          onLimit={current && selected.id !== UNGROUPED_ID ? () => setOpen({ groupId: selected.id, step: "limit" }) : undefined} />}
      </DetailSheet>
      <DetailSheet open={resetting} title="Empezar de cero" onClose={() => setResetting(false)}>
        <section className="house-detail">
          <p className="house-quiet">Las categorías y sus subcategorías vuelven a 0. Lo gastado no cambia.</p>
          <FieldError id="plan-reset-error">{resetError}</FieldError>
          <HojaPie>
            <button type="button" className="button-secondary" onClick={() => setResetting(false)}>Cancelar</button>
            <button type="button" className="button-primary" onClick={() => {
              if (!store.resetPlanAmounts()) { setResetError(store.getSnapshot().notice?.message ?? "No se pudieron restablecer los límites."); return; }
              setResetting(false);
              onNotify?.("Límites en 0.");
            }}>Poner todo en 0</button>
          </HojaPie>
        </section>
      </DetailSheet>
    </div>
  );
}

/** El detalle de un grupo: cuánto le queda, su monto, el ciclo pasado y lo
 *  gastado en cada categoría. El monto es sólo del grupo. */
function GroupDetail({ group, currency, onLimit, onExpenses }: {
  group: CyclePlanGroup; currency: string;
  /** Ausente en un ciclo cerrado: su límite ya no se cambia. */
  onLimit?: () => void;
  /** Los gastos de la categoría, o los de una subcategoría. */
  onExpenses?: (categoryId?: string) => void;
}) {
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
          <div><dt>Límite</dt><dd>{amount > 0 ? m(amount) : "Sin asignar"}</dd></div>
          <div><dt>Gastado</dt><dd>{m(group.spentMinor)}</dd></div>
          {group.pendingFixedMinor > 0 && <div><dt>Por pagar</dt><dd>{m(group.pendingFixedMinor)}</dd></div>}
          <div><dt>Ciclo pasado</dt><dd>{m(group.previousMinor)}</dd></div>
        </dl>
      </div>
      {(onLimit || (onExpenses && group.id !== UNGROUPED_ID)) && <div className="house-actions">
        {onExpenses && group.id !== UNGROUPED_ID && <button type="button" className="button-secondary" onClick={() => onExpenses()}>Ver gastos</button>}
        {onLimit && <button type="button" className="button-secondary" onClick={onLimit}>{amount > 0 ? "Editar límite" : "Asignar límite"}</button>}
      </div>}
      <header className="house-section-head"><h2>Subcategorías</h2><span className="house-eyebrow">Gastado</span></header>
      <ul className="house-card house-list">
        {group.categories.map((category) => {
          const inside = <>
            <span className="plan-cat-name" style={{ "--tono": color } as React.CSSProperties}><Glifo emoji={category.emoji} antes />{category.name}<small>Ciclo pasado: {m(category.previousMinor)}</small></span>
            <b className="plan-cat-spent">{m(category.spentMinor)}</b>
          </>;
          return <li key={category.id}>{onExpenses && category.spentMinor !== 0
            ? <button type="button" className="plan-cat-row" onClick={() => onExpenses(category.id)}>{inside}<IconOpen size={14} aria-hidden="true" /></button>
            : <div className="plan-cat-row">{inside}</div>}</li>;
        })}
      </ul>
    </section>
  );
}

/* ───────────────────────────── Próximos ciclos ───────────────────────────── */

export type { UpcomingCycleRow } from "../data/upcomingCycles";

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
  /* El pozo de una junta no entra en el saldo previsto hasta registrarlo: va aparte. */
  const pots = doc ? juntaPotsAhead(doc, todayISO()) : [];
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
        {doc && <DebtsAside doc={doc} today={todayISO()} from="estos saldos" />}
      </section>

      {pots.length > 0 && (
        <section className="house-card plan-por-recibir" aria-label="Por recibir">
          <div className="house-section-head"><h2>Por recibir</h2></div>
          <JuntaPotsAhead readings={pots} named />
        </section>
      )}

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
                {(selected.fixedItems ?? []).map((item) => <li key={item.id}><span><Glifo emoji="🧾" antes />{item.label}{item.note ? ` (${item.note})` : ""}</span><strong>{item.open ? "Por definir" : item.unconverted ? "Sin sumar" : `−${m(item.amountMinor)}`}</strong></li>)}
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
