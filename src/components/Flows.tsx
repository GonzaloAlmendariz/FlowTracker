import { DetailSheet } from "./TaskPrimitives";
import { useEffect, useId, useMemo, useState } from "react";
import { store } from "../state/useStore";
import { TransactionList } from "./TransactionList";
import { ExpenseBudgetPlanner, ExpenseCategories, FlowTaxonomyWorkspace } from "./Planner";
import { EmojiField } from "./EmojiField";
import { Select } from "./Select";
import { KpiTile } from "./KpiTile";
import { incomeSourceUsageCounts, totals } from "../data/selectors";
import { factOr, formatMoney } from "../data/money";
import { colorVar, iconComponentFor } from "../visual-kit/categoryVisual";
import type { DisplayCategory, DisplayTx } from "../state/display";
import type { IncomeSource, ProfileDocument } from "../data/model";
import { IconAdd, IconDelete, IconTune } from "../visual-kit/icons";
import { FlowSearch } from "./FlowSearch";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { RecurrencesView } from "./Recurrences";
import { namesOfCounted } from "../data/format";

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

  if (tab === "categorias") return <FlowTaxonomyWorkspace domain="Ingresos"><SourceEditor doc={doc} /></FlowTaxonomyWorkspace>;
  if (tab === "recurrentes") return <RecurrencesView doc={doc} type="income" />;

  return (
    <div className="domain-view" id="income-panel" role="tabpanel" aria-label="Movimientos de Ingresos">
      <div className="domain-kpis">
        <KpiTile label="Ingreso del mes" value={factOr(incomeTotal !== 0, formatMoney(incomeTotal, "PEN"))} detail={sourceRows.length ? `${sourceRows.length} ${sourceRows.length === 1 ? "fuente" : "fuentes"} con movimiento` : "Aún no registras ningún ingreso este mes"} />
        <KpiTile label="Fuentes activas" value={String(fuentesVivas.length)} detail={namesOfCounted(fuentesVivas.map((source) => source.name), "Todavía no declaras ninguna fuente")} />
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
                <span className="card-ledger-title">Por fuente · este mes</span>
                {sourceRows.map((r) => (
                  <div className="source-row" key={r.id}>
                    <span className="source-emoji" aria-hidden="true">{r.source?.emoji ?? "💰"}</span>
                    <strong>{r.source?.name ?? "Fuente"}</strong>
                    <span className="source-bar"><span style={{ width: `${incomeTotal ? Math.round((r.amt / incomeTotal) * 100) : 0}%` }} /></span>
                    <strong>{formatMoney(r.amt, "PEN")}</strong>
                  </div>
                ))}
              </div>
            )}
            <div className="income-ledger">
              <span className="card-ledger-title">Movimientos del periodo</span>
              <TransactionList transactions={income} categories={categories} emptyAction={() => onAdd("income")} emptyActionLabel="Añadir ingreso" emptyKind="income" emptyLabel="Aún no hay ingresos este periodo" emptyDetail="Registra un ingreso para identificar su fuente y ver cómo cambia el saldo del mes." onEdit={onEdit} onDelete={onDelete} />
            </div>
          </div>
        </DomainPanel>
      </div>
    </div>
  );
}

function SourceEditor({ doc }: { doc: ProfileDocument }) {
  const sources = doc.incomeSources.filter(live);
  /* Cuántos movimientos usa cada fuente. Una vez por documento y baja por
     props: cada fila llamando al selector recorrería el libro entero. */
  const usos = useMemo(() => incomeSourceUsageCounts(doc), [doc]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("");
  const [parentId, setParentId] = useState("");
  const formId = useId();
  const [nameError, setNameError] = useState<string>();
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!name.trim()) {
      setNameError("Escribe un nombre para la fuente.");
      focusFirstInvalid(e.currentTarget);
      return;
    }
    if (!store.upsertIncomeSource({ name: name.trim(), parentId: parentId || undefined, emoji: emoji || undefined, colorRole: "income", iconKey: "income" })) {
      setNameError(store.getSnapshot().notice?.message ?? "No se pudo guardar la fuente.");
      return;
    }
    setName(""); setEmoji(""); setParentId(""); setNameError(undefined); setAdding(false);
  };
  return (
    <div className="source-taxonomy">
      <div className="planner-toolbar"><button id="new-income-source" className={`pill-button ${adding ? "" : "primary"}`} onClick={() => setAdding(true)}>{<><IconAdd size={15} /> Nueva categoría o subcategoría</>}</button></div>
      <DetailSheet open={adding} title="Nueva fuente de ingreso" onClose={() => setAdding(false)}>
        <form className="inline-category-form source-editor-form panel-form" onSubmit={submit}>
          <label className={`field ${nameError ? "is-error" : ""}`}><span>Nombre</span><input autoFocus value={name} onChange={(e) => { setName(e.target.value); setNameError(undefined); }} placeholder="Ej. Alquiler" aria-invalid={Boolean(nameError)} aria-describedby={nameError ? `${formId}-name-error` : undefined} /><FieldError id={`${formId}-name-error`}>{nameError}</FieldError></label>
          <EmojiField value={emoji} onChange={setEmoji} />
          <label className="field"><span>Categoría padre <small>opcional</small></span><Select value={parentId} onChange={setParentId} ariaLabel="Categoría de ingreso padre" options={[{ value: "", label: "Categoría principal" }, ...sources.filter((source) => !source.parentId).map((source) => ({ value: source.id, label: source.name }))]} /></label>
          <button className="button-primary" type="submit">Crear fuente</button>
        </form>
      </DetailSheet>
      <div className="source-list">
        {sources.filter((source) => !source.parentId).map((source) => <div className="planner-group" key={source.id}><SourceRow source={source} sources={sources} usos={usos.get(source.id) ?? 0} /><div className="category-plan-list">{sources.filter((child) => child.parentId === source.id).map((child) => <SourceRow key={child.id} source={child} sources={sources} usos={usos.get(child.id) ?? 0} child />)}</div></div>)}
      </div>
    </div>
  );
}

/* La línea secundaria dice SI LA FUENTE SE USA, no de qué tipo es. Decía
 * «Categoría de ingreso» en todas las filas: un texto constante donde cabe
 * el hecho que gobierna qué se puede hacer con ella —retirarla exige no
 * tener movimientos—. Es el mismo arreglo que ya tenía la taxonomía de
 * gastos; esta pantalla se había quedado sin él. */
function SourceRow({ source, sources, usos, child = false }: { source: IncomeSource; sources: IncomeSource[]; usos: number; child?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(source.name);
  const [emoji, setEmoji] = useState(source.emoji ?? "");
  const [parentId, setParentId] = useState(source.parentId ?? "");
  const formId = useId();
  const [nameError, setNameError] = useState<string>();
  const [pendingRemoval, setPendingRemoval] = useState(false);
  const Icon = iconComponentFor(source.iconKey ?? "income");
  /* Cada apertura parte de lo guardado, y la confirmación de retiro vive
     DENTRO de la hoja: fuera quedaba detrás del velo, sin poder tocarla. */
  const openEditor = () => { setName(source.name); setEmoji(source.emoji ?? ""); setParentId(source.parentId ?? ""); setNameError(undefined); setPendingRemoval(false); setEditing(true); };
  const save = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!name.trim()) {
      setNameError("Escribe un nombre para la fuente.");
      focusFirstInvalid(e.currentTarget);
      return;
    }
    if (!store.upsertIncomeSource({ id: source.id, name: name.trim(), parentId: parentId || undefined, emoji: emoji || undefined })) {
      setNameError(store.getSnapshot().notice?.message ?? "No se pudo guardar la fuente.");
      return;
    }
    setNameError(undefined);
    setEditing(false);
  };
  return (
    <div className="category-plan-group">
      <article className={`source-editor-row ${child ? "is-child" : ""}`}>
        <span className="transaction-icon" style={{ color: colorVar(source.colorRole ?? "income") }}>{source.emoji ? <span aria-hidden="true">{source.emoji}</span> : <Icon />}</span>
        <div><strong>{source.name}</strong><span>{usos === 0 ? "Sin movimientos todavía" : `${usos} ${usos === 1 ? "movimiento" : "movimientos"}`}</span></div>
        <button className="row-action" onClick={openEditor} aria-label={`Editar ${source.name}`} aria-haspopup="dialog"><IconTune /></button>
      </article>
      <DetailSheet open={editing} title={`Editar ${source.name}`} onClose={() => setEditing(false)}>
        <form className="category-edit-form source-editor-form" onSubmit={save}>
          <label className={`field ${nameError ? "is-error" : ""}`}><span>Nombre</span><input value={name} onChange={(e) => { setName(e.target.value); setNameError(undefined); }} autoFocus aria-invalid={Boolean(nameError)} aria-describedby={nameError ? `${formId}-name-error` : undefined} /><FieldError id={`${formId}-name-error`}>{nameError}</FieldError></label>
          <EmojiField value={emoji} onChange={setEmoji} />
          <label className="field"><span>Categoría padre</span><Select value={parentId} onChange={setParentId} ariaLabel="Categoría de ingreso padre" options={[{ value: "", label: "Categoría principal" }, ...sources.filter((candidate) => !candidate.parentId && candidate.id !== source.id).map((candidate) => ({ value: candidate.id, label: candidate.name }))]} /></label>
          <div className="category-edit-actions">
            <button className="button-secondary" type="button" onClick={() => setEditing(false)}>Cancelar</button>
            <button className="button-primary" type="submit">Guardar</button>
            <button id={`remove-source-${source.id}`} className="button-danger" type="button" onClick={() => setPendingRemoval(!pendingRemoval)} aria-expanded={pendingRemoval}><IconDelete /> Retirar</button>
          </div>
        </form>
        {pendingRemoval && <InlineDeleteConfirmation ariaLabel={`Confirmar retiro de ${source.name}`} title="¿Retirar esta categoría de ingreso?" detail="Solo puede retirarse si no tiene movimientos, recurrencias ni subcategorías asociadas." confirmLabel="Retirar categoría" onCancel={() => { setPendingRemoval(false); window.requestAnimationFrame(() => document.getElementById(`remove-source-${source.id}`)?.focus()); }} onConfirm={() => { const removed = store.removeIncomeSource(source.id); if (removed) { setPendingRemoval(false); setEditing(false); } window.requestAnimationFrame(() => document.getElementById(removed ? "new-income-source" : `remove-source-${source.id}`)?.focus()); }} />}
      </DetailSheet>
    </div>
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
        <KpiTile label="Fijo vs. variable" value={factOr(accrual !== 0, `${accrual ? Math.round((fixed / accrual) * 100) : 0}% fijo`)} detail={accrual !== 0 ? `${formatMoney(fixed, "PEN")} fijo · ${formatMoney(flexible, "PEN")} flexible` : soloParaLaCasa ? "Los gastos de la casa no entran en tu proporción" : "Sin gastos no hay proporción que repartir"} />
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
                emptyDetail="Prueba otra descripción, categoría, medio de pago o importe."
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
