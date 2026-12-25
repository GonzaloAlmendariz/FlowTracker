import { DetailSheet } from "./TaskPrimitives";
import { publishAviso } from "../account/session";
import { useEffect, useId, useMemo, useState, type CSSProperties } from "react";
import { motivoDelRechazo, store } from "../state/useStore";
import { TransactionList } from "./TransactionList";
import { ExpenseBudgetPlanner, ExpenseCategories, FlowTaxonomyWorkspace } from "./Planner";
import { columnsFor } from "./CategoryBoard";
import { IconField } from "./IconField";
import { Select } from "./Select";
import { KpiTile } from "./KpiTile";
import { incomeSourceUsageCounts, totals } from "../data/selectors";
import { factOr, formatMoney } from "../data/money";
import type { DisplayCategory, DisplayTx } from "../state/display";
import type { IncomeSource, ProfileDocument } from "../data/model";
import { IconAdd } from "../visual-kit/icons";
import { FlowSearch } from "./FlowSearch";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { RecurrencesView } from "./Recurrences";
import { namesOfCounted } from "../data/format";
import { Glifo } from "./Glifo";
import { HojaPie } from "./HojaPie";

const live = <T extends { deletedAt?: number; archived?: boolean }>(r: T): boolean => r.deletedAt == null && !r.archived;

interface FlowProps {
  doc: ProfileDocument;
  monthKey: string;
  transactions: DisplayTx[];
  categories: DisplayCategory[];
  onAdd: (type: "income" | "expense") => void;
  onEdit: (tx: DisplayTx) => void;
  onDelete: (id: string) => boolean;
  shared?: boolean;
}

interface ExpenseFlowProps extends FlowProps {
  tab: string;
  searchRequest?: number;
}

interface IncomeFlowProps extends FlowProps {
  tab: string;
}

const normalizeSearch = (value: string): string => value
  .normalize("NFD")
  .replace(/\p{Diacritic}/gu, "")
  .toLocaleLowerCase("es-PE")
  .trim();

// ---- Ingresos ------------------------------------------------------------------

export function IncomeView({ tab, doc, monthKey, transactions, categories, onAdd, onEdit, onDelete }: IncomeFlowProps) {
  const t = totals(doc, monthKey);
  const incomeTotal = t.incomeMinor.PEN ?? 0;
  const income = transactions.filter((x) => x.type === "income");
  const srcMap = new Map(doc.incomeSources.map((s) => [s.id, s]));
  const bySrc = new Map<string, number>();
  for (const movement of income) {
    if (movement.currency === "PEN") bySrc.set(movement.categoryId, (bySrc.get(movement.categoryId) ?? 0) + Math.round(movement.amount * 100));
  }
  const sourceRows = [...bySrc.entries()].map(([id, amt]) => ({ id, source: srcMap.get(id), amt })).sort((a, b) => b.amt - a.amt);
  const fuentesVivas = doc.incomeSources.filter(live);

  if (tab === "categorias") return <div className="domain-view flow-taxonomy" id="income-panel" role="tabpanel" aria-label="Categorías de ingresos"><SourceEditor doc={doc} /></div>;
  if (tab === "recurrentes") return <RecurrencesView doc={doc} type="income" />;

  return (
    <div className="domain-view" id="income-panel" role="tabpanel" aria-label="Movimientos de Ingresos">
      <div className="domain-kpis">
        <KpiTile label="Ingresos del mes" value={factOr(incomeTotal !== 0, formatMoney(incomeTotal, "PEN"))} detail={sourceRows.length ? `${sourceRows.length} ${sourceRows.length === 1 ? "fuente" : "fuentes"} con movimiento` : "Sin ingresos este mes"} />
        <KpiTile label="Fuentes activas" value={String(fuentesVivas.length)} detail={namesOfCounted(fuentesVivas.map((source) => source.name), "Sin fuentes")} />
      </div>
      <div className="domain-cols">
        <DomainPanel className="income-panel">
          <PanelHeading title="Ingresos del mes">
            <div className="panel-actions">
              <button className="pill-button primary" onClick={() => onAdd("income")}><IconAdd size={15} /> Añadir ingreso</button>
            </div>
          </PanelHeading>
          <div className={`panel-body income-content-grid ${sourceRows.length ? "" : "single"}`.trim()}>
            {sourceRows.length > 0 && (
              <div className="source-breakdown">
                <span className="card-ledger-title">Ingresos por fuente</span>
                {sourceRows.map((r) => (
                  <div className="source-row" key={r.id}>
                    <span className="source-emoji" aria-hidden="true"><Glifo emoji={r.source?.emoji} fallback="💰" /></span>
                    <strong>{r.source?.name ?? "Fuente"}</strong>
                    <span className="source-bar"><span style={{ width: `${incomeTotal ? Math.round((r.amt / incomeTotal) * 100) : 0}%` }} /></span>
                    <strong>{formatMoney(r.amt, "PEN")}</strong>
                  </div>
                ))}
              </div>
            )}
            <div className="income-ledger">
              <span className="card-ledger-title">Movimientos del periodo</span>
              <TransactionList transactions={income} categories={categories} emptyAction={() => onAdd("income")} emptyActionLabel="Añadir ingreso" emptyKind="income" emptyLabel="Sin ingresos en este periodo" emptyDetail="Los ingresos se agrupan por su fuente." onEdit={onEdit} onDelete={onDelete} />
            </div>
          </div>
        </DomainPanel>
      </div>
    </div>
  );
}

/* Un solo editor de categorías (microinteracciones P1, aprobada 2026-12-12).
 * Los ingresos usaban otro patrón que los gastos —lista con ícono de ajustes,
 * tarjeta con borde y botones Cancelar · Retirar · Guardar—. Ahora es el
 * mismo de Gastos: fichas, un + en la cabecera y la misma hoja (nombre, emoji,
 * dónde va; Guardar abajo y Retirar aparte). */
function SourceEditor({ doc }: { doc: ProfileDocument }) {
  const sources = doc.incomeSources.filter(live);
  const usos = useMemo(() => incomeSourceUsageCounts(doc), [doc]);
  const [sheet, setSheet] = useState<{ id?: string; parentId?: string } | null>(null);
  const parents = sources.filter((source) => !source.parentId);
  const ordered = parents.flatMap((parent) => [parent, ...sources.filter((child) => child.parentId === parent.id)]);
  const editing = sheet?.id ? sources.find((source) => source.id === sheet.id) : undefined;
  return (
    <div className="source-taxonomy category-board is-single">
      <section className="house-card category-board-group" style={{ "--cols": columnsFor(ordered.length, 4), "--cols-tableta": columnsFor(ordered.length, 3) } as CSSProperties}>
        <div className="category-board-top">
          <div className="category-board-head is-static">
            <span className="house-glyph" style={{ "--tono": "var(--color-data-income)" } as CSSProperties} aria-hidden="true"><Glifo emoji="💼" /></span>
            <span className="category-board-name"><b>Fuentes de ingreso</b><small>{`${sources.length} ${sources.length === 1 ? "fuente" : "fuentes"}`}</small></span>
          </div>
          <button id="new-income-source" type="button" className="category-board-add" onClick={() => setSheet({})} aria-haspopup="dialog" aria-label="Nueva fuente de ingreso"><IconAdd size={16} aria-hidden="true" /></button>
        </div>
        <div className="category-board-chips">
          {ordered.map((source) => {
            const parent = source.parentId ? sources.find((candidate) => candidate.id === source.parentId) : undefined;
            return (
              <button key={source.id} type="button" className="category-fila" style={{ "--tono": "var(--color-data-income)" } as CSSProperties} onClick={() => setSheet({ id: source.id })} aria-haspopup="dialog" aria-label={`Editar ${source.name}`}>
                <span className="ficha" aria-hidden="true"><Glifo emoji={source.emoji} fallback="💼" /></span>
                <span className="category-chip-name">{source.name}</span>
                {parent && <small className="category-chip-limit">{parent.name}</small>}
              </button>
            );
          })}
        </div>
      </section>
      <DetailSheet open={Boolean(sheet)} title={editing ? editing.name : "Nueva fuente de ingreso"} onClose={() => setSheet(null)}>
        {sheet && <SourceForm key={sheet.id ?? "nueva"} source={editing} sources={sources} usos={editing ? usos.get(editing.id) ?? 0 : 0} onDone={() => setSheet(null)} />}
      </DetailSheet>
    </div>
  );
}

function SourceForm({ source, sources, usos, onDone }: { source?: IncomeSource; sources: IncomeSource[]; usos: number; onDone: () => void }) {
  const [name, setName] = useState(source?.name ?? "");
  const [emoji, setEmoji] = useState(source?.emoji ?? "");
  const [parentId, setParentId] = useState(source?.parentId ?? "");
  const [confirming, setConfirming] = useState(false);
  const formId = useId();
  const [nameError, setNameError] = useState<string>();
  const save = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!name.trim()) {
      setNameError("Escribe un nombre para la fuente.");
      focusFirstInvalid(e.currentTarget);
      return;
    }
    const ok = source
      ? store.upsertIncomeSource({ id: source.id, name: name.trim(), parentId: parentId || undefined, emoji: emoji || undefined })
      : store.upsertIncomeSource({ name: name.trim(), parentId: parentId || undefined, emoji: emoji || undefined, colorRole: "income", iconKey: "income" });
    if (!ok) { setNameError(store.getSnapshot().notice?.message ?? "No se pudo guardar la fuente."); return; }
    onDone();
  };
  return (
    <form className="panel-form house-detail source-editor-form" onSubmit={save} noValidate>
      {source && <p className="category-usage">{usos === 0 ? "Sin movimientos" : `${usos} ${usos === 1 ? "movimiento" : "movimientos"}`}</p>}
      <label className={`field ${nameError ? "is-error" : ""}`}><span>Nombre</span><input autoFocus value={name} onChange={(e) => { setName(e.target.value); setNameError(undefined); }} placeholder="Ej. Alquiler" aria-invalid={Boolean(nameError)} aria-describedby={nameError ? `${formId}-name-error` : undefined} /><FieldError id={`${formId}-name-error`}>{nameError}</FieldError></label>
      <IconField value={emoji} onChange={setEmoji} label="Ícono de la fuente" />
      <div className="field"><span>Categoría principal <small>opcional</small></span><Select value={parentId} onChange={setParentId} ariaLabel="Categoría de ingreso padre" options={[{ value: "", label: "Categoría principal" }, ...sources.filter((candidate) => !candidate.parentId && candidate.id !== source?.id).map((candidate) => ({ value: candidate.id, label: candidate.name }))]} /></div>
      <HojaPie><button className="button-primary" type="submit">{source ? "Guardar" : "Crear fuente"}</button></HojaPie>
      {source && (confirming
        ? <InlineDeleteConfirmation ariaLabel={`Confirmar retiro de ${source.name}`} title="¿Retirar esta fuente de ingreso?" detail="Solo puede retirarse si no tiene movimientos, ingresos fijos ni subcategorías." confirmLabel="Retirar" onCancel={() => { setConfirming(false); window.requestAnimationFrame(() => document.getElementById(`remove-source-${source.id}`)?.focus()); }} onConfirm={() => { if (store.removeIncomeSource(source.id)) { onDone(); publishAviso({ message: `${source.name}: fuente de ingreso retirada.`, undo: true }); } else return motivoDelRechazo("No se pudo retirar la fuente."); }} />
        : <button id={`remove-source-${source.id}`} type="button" className="button-secondary" onClick={() => setConfirming(true)}>Retirar la fuente</button>)}
    </form>
  );
}

// ---- Gastos --------------------------------------------------------------------

export function ExpensesView({ tab, ...props }: ExpenseFlowProps) {
  if (tab === "categorias") return <FlowTaxonomyWorkspace domain="Gastos"><ExpenseCategories doc={props.doc} /></FlowTaxonomyWorkspace>;
  if (tab === "presupuesto") return <ExpenseBudgetPlanner doc={props.doc} monthKey={props.monthKey} />;
  if (tab === "recurrentes") return <RecurrencesView doc={props.doc} type="expense" />;

  return <ExpenseMovements {...props} />;
}

function ExpenseMovements({ doc, monthKey, transactions, categories, onAdd, onEdit, onDelete, searchRequest = 0, shared = false }: FlowProps & { searchRequest?: number }) {
  const t = totals(doc, monthKey);
  const accrual = t.expenseAccrualMinor.PEN ?? 0;
  const fixed = t.fixedMinor.PEN ?? 0;
  const flexible = t.flexibleMinor.PEN ?? 0;
  // Gastos shows what went out of his pocket, and money he put up for the house did
  // go out — he asked to see it here. It carries its own type, so the two places that
  // TOTAL this month still exclude it: seeing it and counting it are different things.
  const expenses = transactions.filter((x) => x.type === "expense" || x.type === "household");
  /* «Ver» y «contar» son distintos, y la pantalla lo decía mal: con un solo
     adelanto para la casa, la casilla del mes daba «—» con el renglón «Aún no
     registras ningún gasto este mes» mientras la casilla de al lado contaba
     «1» y la lista de abajo enseñaba la fila. Medido con la lavadora de
     S/ 1,800: dos casillas de la MISMA pantalla, una diciendo ninguno y otra
     uno. El importe hace bien en excluirlo —es gasto de la casa, y así lo
     manda ADR-0009—, así que lo que hay que arreglar es lo que se afirma. */
  const paraLaCasa = expenses.filter((x) => x.type === "household" || Boolean(x.householdLabel)).length;
  const soloParaLaCasa = paraLaCasa > 0
    ? `${paraLaCasa} ${paraLaCasa === 1 ? "gasto" : "gastos"} de la casa`
    : undefined;
  const fijos = expenses.filter((x) => x.behavior === "fixed");
  const flexibles = expenses.filter((x) => x.behavior !== "fixed");
  const [query, setQuery] = useState("");
  const normalizedQuery = normalizeSearch(query);
  const filteredExpenses = useMemo(() => {
    if (!normalizedQuery) return expenses;
    const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
    return expenses.filter((expense) => normalizeSearch([
      expense.description,
      categoryNames.get(expense.categoryId),
      expense.behavior === "fixed" ? "fijo" : "flexible variable",
      expense.paymentLabel,
      expense.mediumLabel,
      expense.date,
      expense.amount.toFixed(2)
    ].filter(Boolean).join(" ")).includes(normalizedQuery));
  }, [categories, expenses, normalizedQuery]);

  useEffect(() => {
    if (searchRequest <= 0) return;
    const frame = window.requestAnimationFrame(() => document.getElementById("transaction-search")?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [searchRequest]);

  return (
    <div className="domain-view" id="expenses-panel" role="tabpanel" aria-label="Movimientos de Gastos">
      <div className="domain-kpis">
        <KpiTile label="Gasto del ciclo mensual" value={factOr(accrual !== 0, formatMoney(accrual, "PEN"))} detail={accrual !== 0 ? (shared ? "todo lo que gastó la casa, lo pagara quien lo pagara" : "débito + consumos a crédito") : soloParaLaCasa ?? (shared ? "La casa aún no registra ningún gasto este mes" : "Aún no registras ningún gasto este mes")} />
        <KpiTile label="Fijo vs. variable" value={factOr(accrual !== 0, `${accrual ? Math.round((fixed / accrual) * 100) : 0}% fijo`)} detail={accrual !== 0 ? `${formatMoney(fixed, "PEN")} fijo y ${formatMoney(flexible, "PEN")} variable` : soloParaLaCasa ? "No incluye los gastos de la casa" : "Sin gastos registrados"} />
        <KpiTile label="Movimientos" value={String(expenses.length)} detail={paraLaCasa > 0 ? `${paraLaCasa} ${paraLaCasa === 1 ? "es" : "son"} para la casa` : "Gastos registrados este mes"} />
      </div>
      <DomainPanel>
        <PanelHeading title="Gastos del mes">
          <div className="panel-actions">
            <button className="pill-button primary" onClick={() => onAdd("expense")}><IconAdd size={15} /> Añadir gasto</button>
          </div>
        </PanelHeading>
        <div className="panel-body">
          <FlowSearch
            id="transaction-search"
            value={query}
            onChange={setQuery}
            resultText={normalizedQuery ? `${filteredExpenses.length} de ${expenses.length}` : `${expenses.length} ${expenses.length === 1 ? "gasto" : "gastos"}`}
            summaryId="expense-search-summary"
          />
          {normalizedQuery ? (
            <div className="expense-group search-results">
              <span className="card-ledger-title">Resultados</span>
              <TransactionList
                transactions={filteredExpenses}
                categories={categories}
                emptyLabel="No encontramos gastos"
                emptyDetail="Prueba otra descripción, subcategoría, medio de pago o importe."
                emptyKind="search"
                onEdit={onEdit}
                onDelete={onDelete}
                showDate
              />
            </div>
          ) : (
            <>
              <div className="expense-group">
                <span className="card-ledger-title">Gastos fijos</span>
                <TransactionList transactions={fijos} categories={categories} emptyKind="fixed" emptyLabel="Sin gastos fijos este periodo" emptyDetail="Registra un compromiso estable para distinguirlo de los gastos flexibles." onEdit={onEdit} onDelete={onDelete} showDate />
              </div>
              <div className="expense-group">
                <span className="card-ledger-title">Gastos variables</span>
                <TransactionList transactions={flexibles} categories={categories} emptyKind="variable" emptyLabel="Sin gastos variables este periodo" emptyDetail="Las compras y gastos que cambian de un periodo a otro aparecerán aquí." onEdit={onEdit} onDelete={onDelete} showDate />
              </div>
            </>
          )}
        </div>
      </DomainPanel>
    </div>
  );
}
