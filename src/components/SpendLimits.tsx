/* Mayores gastos, límite de un grupo y «Después de este gasto»
 * (Gonzalo, 2026-12-22, maqueta aprobada).
 *
 * Tres momentos de la misma pregunta: en Inicio, qué se está llevando más; al
 * tocar una categoría, qué compras son; en el límite de su grupo, cuánto se quiere gastar por ciclo; y al registrar,
 * qué queda si se compra. La app no propone un monto: enseña los de la propia
 * persona. Los colores son los de cada categoría; el rojo es sólo lo pasado. */
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { afterExpense } from "../data/afterExpense";
import { FIGURES } from "../data/figures";
import { HOUSE_GROUP_ID } from "../data/groupPlan";
import { categoryExpenses, categoryHistory, currentCycleKey, groupAlert, groupLimits, groupMembers, nextCycleKey, scheduledLimit, topSpending, type GroupLimit, type SpendingRow } from "../data/limits";
import { proponerGasto, type CapturaDelAtajo } from "../data/captures";
import { dayMonthLabel, dayMonthMaybeYear, monthLabelShort, monthName, sinPuntoFinal } from "../data/format";
import { stageName } from "./PaymentCapacity";
import { daysBetween, financialMonthRange, todayISO } from "../data/dates";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import type { ProfileDocument } from "../data/model";
import { groupLimitOn } from "../data/selectors";
import { pagosRecordados } from "../account/buzon";
import type { DisplayTx } from "../state/display";
import { store } from "../state/useStore";
import { categoryColor, stackByColor, subcategoryColor } from "../visual-kit/categoryVisual";
import { IconOpen } from "../visual-kit/icons";
import { FieldError } from "./FormFeedback";
import { LimitBar, LimitLegend } from "./LimitBar";
import { DomainPanel, PanelHeading, SwitchRow } from "./ProductPrimitives";
import { RollingMoney } from "./RollingMoney";
import { DetailSheet } from "./TaskPrimitives";
import { Glifo } from "./Glifo";

const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);
/** Una estimación se dice sin céntimos: no los tiene. */
const units = (minor: number) => Math.round(minor / 100).toLocaleString("es-PE");
const STEP_MINOR = 1000;
/** Cuántos gastos de una categoría se ven antes de pedirlos todos. */
const LARGEST = 5;

/** «S/ 245.00 más que al 18 nov.» */
export const againstPrevious = (amountMinor: number, previousMinor: number, until: string, currency: string): string => {
  const delta = amountMinor - previousMinor;
  return delta === 0 ? `Igual que al ${dayMonthLabel(until)}` : `${formatMoney(Math.abs(delta), currency)} ${delta > 0 ? "más" : "menos"} que al ${dayMonthLabel(until)}`;
};

/** «Día a día: saldo S/ 773.10»: el límite es del grupo y la fila, de una categoría. */
const groupNote = (limit: GroupLimit, currency: string): { name: string; text: string; over: boolean } => {
  const left = limit.limitMinor - limit.usedMinor;
  return { name: `${limit.name}:`, text: `${left < 0 ? "exceso" : "saldo"} ${formatMoney(Math.abs(left), currency)}`, over: left < 0 };
};

/** Lo que dice un grupo sobre su límite. */
export const limitNote = (row: Pick<GroupLimit, "limitMinor" | "usedMinor"> & { projectedMinor?: number }, currency: string): { text: string; over: boolean } => {
  if (row.limitMinor <= 0) return { text: "Sin límite", over: false };
  const left = row.limitMinor - row.usedMinor;
  return left < 0
    ? { text: `Exceso: ${formatMoney(-left, currency)}`, over: true }
    : (row.projectedMinor ?? 0) > row.limitMinor
      ? { text: `Exceso previsto ${simboloDeMoneda(currency)} ${units(row.projectedMinor! - row.limitMinor)}`, over: true }
      : { text: `Saldo: ${formatMoney(left, currency)} de ${formatMoney(row.limitMinor, currency).replace(/^\D+/, "")}`, over: false };
};

/** Filas a la vista en Inicio; las demás se abren ahí mismo. */
const SHOWN_ROWS = 3;

export function TopSpendingPanel({ doc, readDoc = doc, currency = "PEN", today = todayISO(), captures = [], transactions = [], onEdit, onNotify }: {
  /** El libro, para guardar el límite. */
  doc: ProfileDocument;
  /** El mismo libro ya en una sola moneda, para leer lo gastado. */
  readDoc?: ProfileDocument;
  currency?: string;
  today?: string;
  /** Lo que dejaron los atajos del iPhone y aún no se anota. */
  captures?: readonly CapturaDelAtajo[];
  /** Los movimientos como se muestran, para nombrar cada gasto y abrirlo. */
  transactions?: readonly DisplayTx[];
  onEdit?: (transaction: DisplayTx) => void;
  onNotify?: (message: string) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  /** Primero los gastos de la categoría; el límite de su grupo, un paso después. */
  const [step, setStep] = useState<"expenses" | "limit">("expenses");
  const show = (id: string, next: "expenses" | "limit") => { setStep(next); setOpenId(id); };
  const top = useMemo(() => topSpending(readDoc, currency, today), [readDoc, currency, today]);
  const colors = useMemo(() => new Map(readDoc.categories.map((category) => [category.id, subcategoryColor(category, readDoc.categoryGroups)])), [readDoc]);
  if (top.rows.length === 0) return null;
  const m = (minor: number) => formatMoney(minor, currency);
  const color = (row: SpendingRow) => colors.get(row.id) ?? "var(--color-data-other)";
  const shown = all ? top.rows : top.rows.slice(0, SHOWN_ROWS);
  const largest = top.rows[0].amountMinor;
  const share = (minor: number) => pct(minor, top.totalMinor);
  const known = new Set(doc.categories.map((category) => category.id));
  const open = openId ? doc.categories.find((category) => category.id === openId) : undefined;

  const openGroup = open ? doc.categoryGroups.find((group) => group.id === open.groupId) : undefined;

  return (
    <DomainPanel className="top-spending">
      <PanelHeading title="Mayores gastos"><span className="top-spending-scope">Sin gastos fijos</span></PanelHeading>
      <div className="panel-body">
        <div className="top-spending-total">
          <strong><RollingMoney text={m(top.totalMinor)} /></strong>
          {top.comparable && <span className={top.toDateMinor > top.previousMinor ? "is-over" : undefined}>{againstPrevious(top.toDateMinor, top.previousMinor, top.previousUntil, currency)}</span>}
        </div>
        <span className="personal-stack" role="img" aria-label={[...top.rows.map((row) => `${row.name} ${Math.round(share(row.amountMinor))}%`), ...(top.restMinor > 0 ? [`Otras ${Math.round(share(top.restMinor))}%`] : [])].join(", ")}>
          {stackByColor(top.rows, color, (row) => row.amountMinor).map((row) => <i key={row.id} style={{ width: `${share(row.amountMinor)}%`, background: color(row) }} />)}
          {top.restMinor > 0 && <i style={{ width: `${share(top.restMinor)}%`, background: "var(--color-line-strong)" }} />}
        </span>
        <ul className="top-spending-rows">
          {shown.map((row) => {
            const note = row.limit ? groupNote(row.limit, currency) : undefined;
            const inside = (
              <>
                <span className="top-spending-glyph" aria-hidden="true"><Glifo emoji={row.emoji} fallback="•" /></span>
                <span className="top-spending-text"><b>{row.name}</b><b>{m(row.amountMinor)}</b></span>
                <span className="top-spending-text"><small>{row.count} {row.count === 1 ? "compra" : "compras"}</small>{note && <small className={`top-spending-limit${note.over ? " is-over" : ""}`}><span>{note.name}</span><span>{note.text}</span></small>}</span>
                <span className="top-spending-bar" aria-hidden="true"><i style={{ width: `${pct(row.amountMinor, largest)}%` }} /></span>
              </>
            );
            const style = { "--tono": color(row) } as CSSProperties;
            return (
              <li key={row.id}>
                {known.has(row.id)
                  ? <button type="button" className="top-spending-row" style={style} onClick={() => show(row.id, "expenses")} aria-haspopup="dialog">{inside}</button>
                  : <div className="top-spending-row" style={style}>{inside}</div>}
              </li>
            );
          })}
          {top.rise && (
            <li className="top-spending-rise">
              <span>{top.rise.name}: {againstPrevious(top.rise.toDateMinor, top.rise.previousMinor, top.previousUntil, currency)}</span>
              <button type="button" className="button-primary" onClick={() => show(top.rise!.id, "limit")} aria-haspopup="dialog">Poner límite</button>
            </li>
          )}
        </ul>
        {top.rows.length > SHOWN_ROWS && <button type="button" className="button-secondary top-spending-all" aria-expanded={all} onClick={() => setAll((value) => !value)}>{all ? "Ver menos" : `Ver las ${top.rows.length} subcategorías`}</button>}
      </div>
      <DetailSheet full open={open != null} title={!open ? "Gastos" : step === "limit" ? `Límite de ${openGroup?.name ?? open.name}` : open.name} onClose={() => setOpenId(null)}
        action={step === "limit" ? <button type="button" className="button-secondary limit-back" onClick={() => setStep("expenses")}>Ver gastos</button> : undefined}>
        {open && (step === "limit" && openGroup
          ? <GroupLimitForm key={openGroup.id} doc={doc} readDoc={readDoc} groupId={openGroup.id} currency={currency} today={today} captures={captures}
              onDone={(message) => { setStep("expenses"); onNotify?.(message); }} />
          : <CategoryExpenses key={open.id} doc={doc} readDoc={readDoc} categoryId={open.id} currency={currency} today={today} transactions={transactions}
              onEdit={onEdit} onLimit={() => setStep("limit")} />)}
      </DetailSheet>
    </DomainPanel>
  );
}

/** Al cambiar de paso la hoja empieza arriba y con el foco dentro: el botón que
 *  se tocó ya no existe. */
const useStepStart = <T extends HTMLElement>() => {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.closest(".detail-body")?.scrollTo({ top: 0 });
    ref.current?.focus({ preventScroll: true });
  }, []);
  return ref;
};

/** Los gastos más grandes del ciclo en una categoría; los demás, al pedirlos. */
export function CategoryExpenses({ doc, readDoc = doc, categoryId, groupId, currency = "PEN", today = todayISO(), transactions = [], onEdit, onLimit, insight }: {
  doc: ProfileDocument;
  readDoc?: ProfileDocument;
  categoryId?: string;
  /** Todas las categorías de un grupo, en vez de una. */
  groupId?: string;
  /** Qué explica el gasto del ciclo; va entre lo gastado y la lista. */
  insight?: ReactNode;
  currency?: string;
  today?: string;
  transactions?: readonly DisplayTx[];
  onEdit?: (transaction: DisplayTx) => void;
  /** Abre el límite del grupo. Ausente en un ciclo cerrado: ya no se cambia. */
  onLimit?: () => void;
}) {
  const start = useStepStart<HTMLDivElement>();
  const listId = useId();
  const [all, setAll] = useState(false);
  const category = groupId ? doc.categoryGroups.find((candidate) => candidate.id === groupId) : doc.categories.find((candidate) => candidate.id === categoryId);
  const ids = useMemo(() => (groupId ? groupMembers(doc, groupId) : categoryId ? [categoryId] : []), [doc, groupId, categoryId]);
  const rows = useMemo(() => categoryExpenses(readDoc, ids, currency, today), [readDoc, ids, currency, today]);
  const shown = useMemo(() => new Map(transactions.map((transaction) => [transaction.id, transaction])), [transactions]);
  if (!category) return null;
  const m = (minor: number) => formatMoney(minor, currency);
  const usedMinor = rows.reduce((sum, row) => sum + row.amountMinor, 0);
  const cycle = financialMonthRange(currentCycleKey(doc, today), doc.preferences.startDayOfMonth ?? 1);
  /* El límite es del grupo: en una categoría se nombra, porque la cifra de
     arriba es sólo una parte de lo que cuenta. */
  const own = groupId ?? (category as { groupId?: string }).groupId;
  const group = own && own !== HOUSE_GROUP_ID ? doc.categoryGroups.find((candidate) => candidate.id === own && candidate.deletedAt == null) : undefined;
  const limit = group ? groupLimits(readDoc, currency, today).get(group.id) : undefined;
  const note = limit ? limitNote(limit, currency) : undefined;
  const elapsedShare = Math.min(1, (daysBetween(cycle.startDate, today) + 1) / (daysBetween(cycle.startDate, cycle.endDate) + 1));

  return (
    <div className="limit-sheet" ref={start} tabIndex={-1} style={{ "--tono": subcategoryColor(category, doc.categoryGroups) } as CSSProperties}>
      <section className="limit-block">
        <div className="category-spent">
          <span><strong><RollingMoney text={m(usedMinor)} /></strong></span>
          <span>Desde el {dayMonthLabel(cycle.startDate)}</span>
        </div>
      </section>
      {group && (limit || onLimit) && (
        <section className="limit-block" style={{ "--tono": categoryColor(group) } as CSSProperties}>
          <h3>Límite de {group.name}</h3>
          {limit && <>
            <div className="category-spent"><span><b>{m(limit.usedMinor)}</b> de {m(limit.limitMinor)}</span></div>
            <LimitBar usedMinor={limit.usedMinor} limitMinor={limit.limitMinor} projectedMinor={limit.projectedMinor} elapsedShare={elapsedShare} /><LimitLegend open={elapsedShare < 1} />
          </>}
          <div className="limit-row">
            <span className={note?.over ? "is-over" : undefined}>{limit && note && !note.over ? `Saldo: ${m(limit.limitMinor - limit.usedMinor)}` : note?.text ?? "Sin límite"}</span>
            {onLimit && <button type="button" className="button-secondary" onClick={onLimit}>{limit || group.budgetNext ? "Editar límite" : "Poner límite"}</button>}
          </div>
        </section>
      )}
      {insight}
      <section className="limit-block">
        <h3>Gastos más grandes</h3>
        {rows.length > 0 && (
          <ul className="category-expenses" id={listId}>
            {(all ? rows : rows.slice(0, LARGEST)).map((row) => {
              const transaction = shown.get(row.id);
              const detail = [dayMonthLabel(row.date), transaction?.paymentLabel, row.fixed ? "Fijo" : undefined, row.refund ? "Reembolso" : undefined].filter(Boolean).join(", ");
              const inside = (
                <>
                  <span className="category-expense-text"><b>{transaction?.description ?? row.note ?? category.name}</b><small>{detail}</small></span>
                  <b className="category-expense-amount">{row.amountMinor < 0 ? `+${m(-row.amountMinor)}` : m(row.amountMinor)}</b>
                </>
              );
              return (
                <li key={row.id}>
                  {transaction && onEdit
                    ? <button type="button" className="category-expense" onClick={() => onEdit(transaction)} aria-haspopup="dialog">{inside}<IconOpen size={14} aria-hidden="true" /></button>
                    : <div className="category-expense">{inside}</div>}
                </li>
              );
            })}
          </ul>
        )}
        {rows.length > LARGEST && (
          <button type="button" className="button-secondary category-expenses-all" aria-expanded={all} aria-controls={listId} onClick={() => setAll(!all)}>
            {all ? `Ver los ${LARGEST} más grandes` : `Ver los ${rows.length} gastos`}
          </button>
        )}
      </section>
    </div>
  );
}

/** Lo que espera en el buzón del iPhone y caería en esta categoría. */
const pendingFromPhone = (doc: ProfileDocument, captures: readonly CapturaDelAtajo[], ids: readonly string[], currency: string) => {
  if (captures.length === 0) return { count: 0, amountMinor: 0 };
  const remembered = pagosRecordados();
  let count = 0;
  let amountMinor = 0;
  for (const capture of captures) {
    if (capture.tipo || (capture.moneda ?? currency) !== currency || !ids.includes(proponerGasto(doc, capture, remembered).categoryId ?? "")) continue;
    const minor = parseMoneyToMinor(capture.monto, currency);
    if (minor == null || minor <= 0) continue;
    count += 1;
    amountMinor += minor;
  }
  return { count, amountMinor };
};

/** Desde cuándo vale el límite: el ciclo que corre en adelante, solo ese, o uno futuro. */
type LimitFrom = "current" | "only" | "next";

export function GroupLimitForm({ doc, readDoc = doc, groupId, currency = "PEN", today = todayISO(), captures = [], cycle, room, onDone }: {
  doc: ProfileDocument;
  readDoc?: ProfileDocument;
  groupId: string;
  /** El ciclo que se está viendo en Plan: uno futuro ya viene elegido. */
  cycle?: string;
  /** Lo que esta categoría podría ocupar del ciclo y lo que ya ocupa. */
  room?: { totalMinor: number; takenMinor: number };
  currency?: string;
  today?: string;
  captures?: readonly CapturaDelAtajo[];
  onDone: (message: string) => void;
}) {
  const id = useId();
  const start = useStepStart<HTMLFormElement>();
  const group = doc.categoryGroups.find((candidate) => candidate.id === groupId);
  const ids = useMemo(() => groupMembers(doc, groupId), [doc, groupId]);
  const currentKey = currentCycleKey(doc, today);
  const nextKey = nextCycleKey(doc, today);
  const waiting = scheduledLimit(doc, groupId, today);
  const nowLimit = groupLimitOn(doc, groupId, currentKey);
  /* Solo se guarda un cambio programado: si hay uno, «Desde» es su ciclo. */
  const targetKey = waiting?.fromCycle ?? (cycle && cycle > currentKey ? cycle : nextKey);
  const savedFor = (when: LimitFrom) => (when === "next" && waiting ? waiting.amountMinor : nowLimit);
  const textFor = (when: LimitFrom) => (savedFor(when) > 0 ? (savedFor(when) / 100).toFixed(2) : "");
  const [from, setFrom] = useState<LimitFrom>((cycle && cycle > currentKey) || (nowLimit === 0 && waiting) ? "next" : "current");
  const [raw, setRaw] = useState(() => textFor(from));
  const [alert, setAlert] = useState(nowLimit === 0 || groupAlert(doc, groupId));
  const [error, setError] = useState<string>();
  const history = useMemo(() => categoryHistory(readDoc, ids, currency, today), [readDoc, ids, currency, today]);
  const phone = useMemo(() => pendingFromPhone(doc, captures, ids, currency), [doc, captures, ids, currency]);
  if (!group) return null;

  const m = (minor: number) => formatMoney(minor, currency);
  const limit = Math.max(0, parseMoneyToMinor(raw, currency) ?? 0);
  const write = (minor: number) => { setRaw((minor / 100).toFixed(2)); setError(undefined); };
  const move = (by: 1 | -1) => {
    const base = limit || history.previous?.amountMinor || history.usedMinor;
    write(Math.max(STEP_MINOR, (by > 0 ? Math.floor(base / STEP_MINOR) : Math.ceil(base / STEP_MINOR)) * STEP_MINOR + by * STEP_MINOR));
  };
  // Cada vigencia muestra su monto; lo que la persona ya escribió se queda.
  const choose = (when: LimitFrom) => {
    if (raw === textFor(from)) setRaw(textFor(when));
    setFrom(when);
    setError(undefined);
  };
  const top = Math.max(limit, ...history.cycles.map((cycle) => cycle.amountMinor), 1);
  const left = limit - history.usedMinor;
  const startOf = (key: string) => dayMonthMaybeYear(financialMonthRange(key, doc.preferences.startDayOfMonth ?? 1).startDate, today);
  /* Con un cambio programado para el ciclo siguiente, el de hoy ya vale solo en
     este: «Desde diciembre» prometería más. */
  const spans: { id: LimitFrom; word: "Desde" | "Solo"; key: string }[] = [
    { id: "current", word: waiting?.fromCycle === nextKey ? "Solo" : "Desde", key: currentKey },
    ...(!waiting && targetKey === nextKey ? [{ id: "only" as const, word: "Solo" as const, key: currentKey }] : []),
    { id: "next", word: "Desde", key: targetKey }
  ];
  const after = from === "only" ? { key: nextKey, amountMinor: nowLimit } : from === "current" && waiting ? { key: waiting.fromCycle, amountMinor: waiting.amountMinor } : undefined;
  const state = limit === 0 ? "Sin límite"
    : from === "next" ? `${m(limit)} desde el ${startOf(targetKey)}`
    : left < 0 ? `Límite superado por ${m(-left)}` : m(left);
  const free = room && from !== "next" ? room.totalMinor - Math.max(limit, room.takenMinor) : undefined;
  const finish = (ok: boolean, message: string) => {
    if (!ok) { setError(store.getSnapshot().notice?.message ?? "No se pudo guardar el límite."); return; }
    onDone(message);
  };
  const when = from === "next" ? ` desde el ${sinPuntoFinal(startOf(targetKey))}` : from === "only" ? ` solo en ${monthName(currentKey)}` : "";
  const save = () => finish(
    store.setPlanAmount(group.id, limit, from === "next" ? targetKey : currentKey, today, { alert, only: from === "only" }),
    `Límite de ${group.name}: ${m(limit)}${when}.`
  );
  const drop = () => from === "next" && waiting
    ? finish(store.dropScheduledLimit(group.id, today), `${group.name} ya no tiene un límite programado.`)
    : finish(store.setPlanAmount(group.id, 0, from === "next" ? targetKey : currentKey, today, { only: from === "only" }), `${group.name} no tiene límite${when}.`);
  const removable = from === "next" && waiting ? "Quitar programado" : nowLimit > 0 ? "Quitar límite" : undefined;

  return (
    <form className="limit-sheet" ref={start} tabIndex={-1} style={{ "--tono": categoryColor(group) } as CSSProperties} noValidate
      onSubmit={(event) => { event.preventDefault(); if (limit <= 0) { setError("Escribe un monto mayor que cero."); return; } save(); }}>
      <section className="limit-block">
        <h3>Gasto por ciclo{limit > 0 && <small><i aria-hidden="true" />Límite</small>}</h3>
        <div className="limit-chart">
          <ol className="limit-bars">
            {history.cycles.map((cycle) => (
              <li key={cycle.key} aria-label={`${monthName(cycle.key)}: ${m(cycle.amountMinor)}`}>
                <span className="limit-bar" aria-hidden="true"><i className={limit > 0 && cycle.amountMinor > limit ? "is-over" : undefined} style={{ height: `${pct(cycle.amountMinor, top)}%` }} /></span>
                <b aria-hidden="true">{Math.round(cycle.amountMinor / 100).toLocaleString("es-PE")}</b>
                <small aria-hidden="true">{cycle.key === currentKey ? `al ${dayMonthLabel(today)}` : monthLabelShort(cycle.key)}</small>
              </li>
            ))}
          </ol>
          {limit > 0 && <span className="limit-line" aria-hidden="true"><i style={{ bottom: `${pct(limit, top)}%` }} /></span>}
        </div>
      </section>

      <section className="limit-block">
        <div className="limit-amount">
          <button type="button" className="plan-step" onClick={() => move(-1)} aria-label="Bajar 10 soles">−</button>
          <label className={`field ${error ? "is-error" : ""}`.trim()} htmlFor={id}>
            <span>Límite por ciclo</span>
            <span className="input-affix"><b>{simboloDeMoneda(currency)}</b>
              <input id={id} inputMode="decimal" value={raw} placeholder="0.00" aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined}
                onChange={(event) => { setRaw(event.target.value); setError(undefined); }} />
            </span>
          </label>
          <button type="button" className="plan-step" onClick={() => move(1)} aria-label="Subir 10 soles">+</button>
        </div>
        <FieldError id={`${id}-error`}>{error}</FieldError>
        {limit === 0 && history.previous && history.previous.amountMinor > 0 && (
          <button type="button" className="button-secondary" onClick={() => write(history.previous!.amountMinor)}>Usar {m(history.previous.amountMinor)} de {monthName(history.previous.key)}</button>
        )}
        {limit > 0 && (
          <dl className="limit-facts">
            {history.averageMinor > 0 && <div><dt>Compras dentro del límite</dt><dd>{Math.floor(limit / history.averageMinor)}</dd></div>}
            {history.averageMinor > 0 && <div><dt>Compra promedio</dt><dd>{m(history.averageMinor)}</dd></div>}
            <div><dt>Por semana</dt><dd>{m(Math.floor((limit * 7) / history.daysInCycle))}</dd></div>
            {history.previous && <div><dt>Frente al gasto de {monthName(history.previous.key)}</dt><dd>{limit === history.previous.amountMinor ? "Igual" : `${m(Math.abs(limit - history.previous.amountMinor))} ${limit < history.previous.amountMinor ? "menos" : "más"}`}</dd></div>}
          </dl>
        )}
      </section>

      <section className="limit-block">
        <div className="limit-span">
          <span id={`${id}-from`}>Vigencia</span>
          <span className="house-seg" role="group" aria-labelledby={`${id}-from`}>
            {spans.map((span) => (
              <button key={span.id} type="button" aria-pressed={from === span.id} aria-label={`${span.word} ${monthName(span.key)}`} onClick={() => choose(span.id)}>
                {span.word} <span className="limit-span-long">{monthName(span.key)}</span><span className="limit-span-short">{monthLabelShort(span.key)}</span>
              </button>
            ))}
          </span>
        </div>
        <dl className="limit-facts">
          <div><dt>{limit > 0 && from !== "next" && left >= 0 ? "Saldo" : "Estado"}</dt><dd className={limit > 0 && from !== "next" && left < 0 ? "is-over" : undefined}>{state}</dd></div>
          {free !== undefined && <div><dt>{free < 0 ? "Asignado en exceso" : "Por asignar"}</dt><dd className={free < 0 ? "is-over" : undefined}>{m(Math.abs(free))}</dd></div>}
          {after && <div><dt>Desde el {startOf(after.key)}</dt><dd>{after.amountMinor > 0 ? m(after.amountMinor) : "Sin límite"}</dd></div>}
          {phone.count > 0 && <div><dt>Por confirmar del iPhone</dt><dd>{m(phone.amountMinor)}, {phone.count} {phone.count === 1 ? "compra" : "compras"}</dd></div>}
        </dl>
        <SwitchRow checked={alert} onChange={setAlert} label="Aviso al 80% del límite" />
      </section>

      <div className="detail-actions limit-actions">
        {removable && <button type="button" className="button-secondary" onClick={drop}>{removable}</button>}
        <button type="submit" className="button-primary">Guardar límite</button>
      </div>
    </form>
  );
}

// ---- al registrar ---------------------------------------------------------------

/** Lo que este gasto le pide a un sueldo posterior, y cuándo se paga. El límite
 *  y lo disponible van en la franja, sobre «Guardar gasto». */
export function AfterExpense({ result, currency }: { result: ReturnType<typeof afterExpense>; currency: string }) {
  const m = (minor: number) => formatMoney(minor, currency);
  const { capacity, available } = result;
  const due = available?.dueOn && `${available.installments > 1 ? `Primera cuota: ${m(available.chargeMinor)}, ` : "Pago: "}${dayMonthLabel(available.dueOn)}`;
  if (!capacity) return due ? <p className="field-hint after-expense-due">{due}</p> : null;
  const over = capacity.leftMinor < 0;
  const scale = Math.max(capacity.capacityMinor, capacity.addMinor);
  return (
    <section className="after-expense" aria-live="polite" aria-label={FIGURES.capacidadDePago.label}>
      <div className={`after-expense-line ${over ? "is-over" : ""}`.trim()} style={{ "--tono": "var(--color-data-income)" } as CSSProperties}>
        <span>{FIGURES.capacidadDePago.label} de {stageName(capacity)}</span>
        <b>{over ? `Exceso: ${m(-capacity.leftMinor)}` : capacity.addMinor === 0 ? "Sin cambios" : m(capacity.leftMinor)}</b>
        <span className="after-expense-bar" aria-hidden="true"><i className="is-this" style={{ width: `${pct(capacity.addMinor, scale)}%` }} /></span>
        <small>{due ?? `Cargo en cuenta: ${dayMonthLabel(capacity.payOn)}`}</small>
      </div>
    </section>
  );
}
