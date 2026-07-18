import { useState } from "react";
import { store } from "../state/useStore";
import { TransactionList } from "./TransactionList";
import { Planner } from "./Planner";
import { EmojiField } from "./EmojiField";
import { KpiTile } from "./KpiTile";
import { totals } from "../data/selectors";
import { formatMoney } from "../data/money";
import { monthKeyOf } from "../data/dates";
import { colorVar, iconComponentFor } from "../lib/categoryVisual";
import type { DisplayCategory, DisplayTx } from "../state/display";
import type { IncomeSource, ProfileDocument } from "../data/model";
import { IconAdd, IconTune } from "../lib/icons";

const live = <T extends { deletedAt?: number; archived?: boolean }>(r: T): boolean => r.deletedAt == null && !r.archived;

interface FlowProps {
  doc: ProfileDocument;
  monthKey: string;
  transactions: DisplayTx[];
  categories: DisplayCategory[];
  onAdd: (type: "income" | "expense") => void;
  onEdit: (tx: DisplayTx) => void;
  onDelete: (id: string) => void;
}

// ---- Ingresos ------------------------------------------------------------------

export function IncomeView({ doc, monthKey, transactions, categories, onAdd, onEdit, onDelete }: FlowProps) {
  const t = totals(doc, monthKey);
  const incomeTotal = t.incomeMinor.PEN ?? 0;
  const income = transactions.filter((x) => x.type === "income");
  const srcMap = new Map(doc.incomeSources.map((s) => [s.id, s]));
  const bySrc = new Map<string, number>();
  for (const m of doc.movements) {
    if (m.deletedAt == null && m.kind === "income" && monthKeyOf(m.date) === monthKey) bySrc.set(m.sourceId, (bySrc.get(m.sourceId) ?? 0) + m.amountMinor);
  }
  const sourceRows = [...bySrc.entries()].map(([id, amt]) => ({ id, source: srcMap.get(id), amt })).sort((a, b) => b.amt - a.amt);

  return (
    <div className="domain-view">
      <div className="domain-kpis">
        <KpiTile label="Ingreso del mes" value={formatMoney(incomeTotal, "PEN")} detail={`${sourceRows.length} fuente(s) con movimiento`} />
        <KpiTile label="Fuentes activas" value={String(doc.incomeSources.filter(live).length)} detail="Sueldo, freelance, extras…" />
      </div>
      <div className="domain-cols with-rail">
        <section className="domain-panel">
          <header className="panel-head">
            <h2>Ingresos del mes</h2>
            <div className="panel-actions">
              <button className="pill-button primary" onClick={() => onAdd("income")}><IconAdd size={15} /> Añadir ingreso</button>
            </div>
          </header>
          <div className="panel-body">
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
            <TransactionList transactions={income} categories={categories} emptyAction={() => onAdd("income")} emptyLabel="Aún no hay ingresos" onEdit={onEdit} onDelete={onDelete} />
          </div>
        </section>
        <div className="domain-rail">
          <SourceEditor doc={doc} />
        </div>
      </div>
    </div>
  );
}

function SourceEditor({ doc }: { doc: ProfileDocument }) {
  const sources = doc.incomeSources.filter(live);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    store.upsertIncomeSource({ name: name.trim(), emoji: emoji || undefined, colorRole: "income", iconKey: "income" });
    setName(""); setEmoji(""); setAdding(false);
  };
  return (
    <section className="domain-panel">
      <header className="panel-head">
        <h2>Fuentes</h2>
        <div className="panel-actions">
          <button className={`pill-button ${adding ? "" : "primary"}`} onClick={() => setAdding(!adding)}>{adding ? "Cerrar" : <><IconAdd size={15} /> Nueva</>}</button>
        </div>
      </header>
      {adding && (
        <form className="inline-category-form source-editor-form panel-form" onSubmit={submit}>
          <label className="field"><span>Nombre</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Alquiler" /></label>
          <EmojiField value={emoji} onChange={setEmoji} />
          <button className="button-primary" type="submit">Crear fuente</button>
        </form>
      )}
      <div className="panel-body">
        <div className="source-list">
          {sources.map((s) => <SourceRow key={s.id} source={s} />)}
        </div>
      </div>
    </section>
  );
}

function SourceRow({ source }: { source: IncomeSource }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(source.name);
  const [emoji, setEmoji] = useState(source.emoji ?? "");
  const Icon = iconComponentFor(source.iconKey ?? "income");
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    store.upsertIncomeSource({ id: source.id, name: name.trim(), emoji: emoji || undefined });
    setEditing(false);
  };
  return (
    <div className="category-plan-group">
      <article className="source-editor-row">
        <span className="transaction-icon" style={{ color: colorVar(source.colorRole ?? "income") }}>{source.emoji ? <span role="img" aria-label={source.name}>{source.emoji}</span> : <Icon />}</span>
        <strong>{source.name}</strong>
        <button className="row-action" onClick={() => setEditing(!editing)} aria-label={`Editar ${source.name}`} aria-expanded={editing}><IconTune /></button>
      </article>
      {editing && (
        <form className="category-edit-form source-editor-form" onSubmit={save}>
          <label className="field"><span>Nombre</span><input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
          <EmojiField value={emoji} onChange={setEmoji} />
          <div className="category-edit-actions">
            <button className="button-secondary" type="button" onClick={() => setEditing(false)}>Cancelar</button>
            <button className="button-primary" type="submit">Guardar</button>
          </div>
        </form>
      )}
    </div>
  );
}

// ---- Gastos --------------------------------------------------------------------

export function ExpensesView({ doc, monthKey, transactions, categories, onAdd, onEdit, onDelete }: FlowProps) {
  const t = totals(doc, monthKey);
  const accrual = t.expenseAccrualMinor.PEN ?? 0;
  const fixed = t.fixedMinor.PEN ?? 0;
  const flexible = t.flexibleMinor.PEN ?? 0;
  const expenses = transactions.filter((x) => x.type === "expense");
  const fijos = expenses.filter((x) => x.behavior === "fixed");
  const variables = expenses.filter((x) => x.behavior !== "fixed");
  const [showCategories, setShowCategories] = useState(false);

  return (
    <div className="domain-view">
      <div className="domain-kpis">
        <KpiTile label="Gasto del mes (devengado)" value={formatMoney(accrual, "PEN")} detail="débito + consumos a crédito" />
        <KpiTile label="Fijo vs. variable" value={`${accrual ? Math.round((fixed / accrual) * 100) : 0}% fijo`} detail={`${formatMoney(fixed, "PEN")} fijo · ${formatMoney(flexible, "PEN")} variable`} />
        <KpiTile label="Movimientos" value={String(expenses.length)} detail="Gastos registrados este mes" />
      </div>
      <section className="domain-panel">
        <header className="panel-head">
          <h2>{showCategories ? "Categorías y grupos" : "Gastos del mes"}</h2>
          <div className="panel-actions">
            <button className={`pill-button ${showCategories ? "primary" : ""}`} onClick={() => setShowCategories(!showCategories)}>{showCategories ? "Ver gastos" : "Editar categorías"}</button>
            {!showCategories && <button className="pill-button primary" onClick={() => onAdd("expense")}><IconAdd size={15} /> Añadir gasto</button>}
          </div>
        </header>
        <div className="panel-body">
          {showCategories ? (
            <Planner doc={doc} />
          ) : (
            <>
              <div className="expense-group">
                <span className="card-ledger-title">Gastos fijos</span>
                <TransactionList transactions={fijos} categories={categories} emptyLabel="Sin gastos fijos este periodo" onEdit={onEdit} onDelete={onDelete} showDate />
              </div>
              <div className="expense-group">
                <span className="card-ledger-title">Gastos variables</span>
                <TransactionList transactions={variables} categories={categories} emptyLabel="Sin gastos variables este periodo" onEdit={onEdit} onDelete={onDelete} showDate />
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
