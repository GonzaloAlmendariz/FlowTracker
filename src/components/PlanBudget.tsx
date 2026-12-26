/* Plan › Presupuesto (revamp F4).
 *
 * La cascada de tres niveles —límite general, grupo, subcategoría— era una
 * pila de tarjetas grandes con un lápiz cada una que desplegaba su formulario.
 * Los tres niveles se conservan, pero se leen como lo que son: un bloque con
 * el presupuesto del ciclo y su ritmo, y debajo la LISTA por grupo, con la
 * barra, el ritmo y el ciclo pasado a la misma fecha de cada subcategoría.
 * Tocar cualquiera abre su propia pantalla para ajustar el monto (identidad
 * 4.2.0); la de una subcategoría muestra además sus movimientos del ciclo. */

import { useId, useMemo, useState, type CSSProperties } from "react";
import { categoryReading } from "../data/readings";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { dayMonthLabel } from "../data/format";
import type { ProfileDocument } from "../data/model";
import { store } from "../state/useStore";
import { displayCategories, displayTransactions } from "../state/display";
import { categoryColor, subcategoryColor } from "../visual-kit/categoryVisual";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { TransactionList } from "./TransactionList";
import { FieldError } from "./FormFeedback";
import { Block, CategoryRow, DetailSheet, type FigureReference } from "./TaskPrimitives";
import { financialMonthRange, isWithinRange, todayISO } from "../data/dates";
import { Glifo } from "./Glifo";
import { MarcaCategoria } from "./MarcaCategoria";
import { Medidor } from "./Medidor";
import { HojaPie } from "./HojaPie";

const BASE = "PEN";
const live = <T extends { deletedAt?: number; archived?: boolean }>(r: T) => r.deletedAt == null && !r.archived;

type Editing = { kind: "general" } | { kind: "group"; id: string } | { kind: "category"; id: string };

export function PlanBudget({ doc, monthKey }: { doc: ProfileDocument; monthKey: string }) {
  const today = todayISO();
  const reading = useMemo(() => categoryReading(doc, monthKey, "expense", BASE, today), [doc, monthKey, today]);
  const rowOf = new Map(reading.rows.map((r) => [r.id, r]));
  const groups = doc.categoryGroups.filter(live).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const categories = doc.categories.filter(live).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const general = doc.preferences.monthlyExpenseBudgetMinor;
  const spent = reading.totalMinor;
  const previousLabel = `al ${dayMonthLabel(reading.previousWindow.endDate)}`;
  const display = useMemo(() => new Map(displayCategories(doc).map((c) => [c.id, c])), [doc]);
  const [editing, setEditing] = useState<Editing | null>(null);

  const generalRef: FigureReference = general == null || general <= 0
    ? { missing: "sin límite del ciclo: tócalo para fijarlo" }
    : spent > general
      ? { direction: "up", tone: "bad", text: `${formatMoney(spent - general, BASE)} por encima · gastado ${formatMoney(spent, BASE)}` }
      : { direction: "flat", tone: reading.daysElapsed > 0 && spent / general > reading.daysElapsed / Math.max(1, reading.daysInCycle) + 0.1 ? "bad" : "good",
        text: `gastado ${formatMoney(spent, BASE)} (${Math.round((spent / general) * 100)}%) · van ${reading.daysElapsed} de ${reading.daysInCycle} días` };

  const rowFor = (id: string) => rowOf.get(id) ?? {
    id, amountMinor: 0, previousToDateMinor: 0, budgetMinor: null, projectedMinor: 0, pendingMinor: 0, pace: "sin-presupuesto" as const
  };
  const groupUsed = (groupId: string) => categories.filter((c) => c.groupId === groupId).reduce((s, c) => s + (rowOf.get(c.id)?.amountMinor ?? 0), 0);
  const ungrouped = categories.filter((c) => !c.groupId || !groups.some((g) => g.id === c.groupId));
  const scale = Math.max(1, ...reading.rows.map((r) => Math.max(r.amountMinor, r.budgetMinor ?? 0)));

  const list = (cats: typeof categories) => (
    <ul className="task-row-list">
      {cats.map((c) => (
        <CategoryRow key={c.id} row={rowFor(c.id)} name={c.name} glyph={<Glifo emoji={c.emoji} fallback="•" />} color={subcategoryColor(c, doc.categoryGroups)} currency={BASE} scaleMinor={scale}
          comparable={reading.comparable} previousLabel={previousLabel} hideComparison onOpen={() => setEditing({ kind: "category", id: c.id })} />
      ))}
    </ul>
  );

  return (
    <div className="domain-view plan-budget" id="plan-panel" role="tabpanel" aria-label="Presupuesto">
      <Block label="Presupuesto del ciclo mensual" value={general ? formatMoney(general, BASE) : "—"} reference={generalRef} openLabel={general ? "Ajustar" : "Fijar límite"} onOpen={() => setEditing({ kind: "general" })} />
      {groups.map((group) => {
        const kids = categories.filter((c) => c.groupId === group.id);
        const used = groupUsed(group.id);
        const budget = group.budgetMinor ?? 0;
        return (
          <DomainPanel key={group.id} className="plan-group" style={{ ["--group-hue" as string]: categoryColor(group) } as CSSProperties}>
            <button type="button" className="plan-group-head" onClick={() => setEditing({ kind: "group", id: group.id })}>
              <span className="plan-group-name"><MarcaCategoria color={categoryColor(group)} />{group.name}</span>
              <span className="plan-group-figure"><strong>{formatMoney(used, BASE)}</strong><small>{budget > 0 ? `de ${formatMoney(budget, BASE)}` : "sin presupuesto"}</small></span>
              {budget > 0 && <Medidor className="plan-group-bar" spent={used} total={budget} color={categoryColor(group)} label={`${Math.round((used / budget) * 100)}% del presupuesto de ${group.name}`} />}
            </button>
            <div className="panel-body">{kids.length ? list(kids) : <p className="home-task-note">{group.name} todavía no tiene subcategorías.</p>}</div>
          </DomainPanel>
        );
      })}
      {ungrouped.length > 0 && (
        <DomainPanel className="plan-group"><PanelHeading title="Sin categoría" /><div className="panel-body">{list(ungrouped)}</div></DomainPanel>
      )}
      <BudgetEditor doc={doc} monthKey={monthKey} editing={editing} onClose={() => setEditing(null)} display={display} />
    </div>
  );
}

function BudgetEditor({ doc, monthKey, editing, onClose, display }: {
  doc: ProfileDocument; monthKey: string; editing: Editing | null; onClose: () => void; display: Map<string, ReturnType<typeof displayCategories>[number]>;
}) {
  const formId = useId();
  const group = editing?.kind === "group" ? doc.categoryGroups.find((g) => g.id === editing.id) : undefined;
  const category = editing?.kind === "category" ? doc.categories.find((c) => c.id === editing.id) : undefined;
  const current = editing?.kind === "general" ? doc.preferences.monthlyExpenseBudgetMinor
    : group ? group.budgetMinor : category?.budgetMinor;
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();
  const [openedFor, setOpenedFor] = useState<string>("");
  const key = editing ? `${editing.kind}:${"id" in editing ? editing.id : ""}` : "";
  // Al abrir (o reabrir) una pantalla, el campo trae el monto guardado.
  if (key !== openedFor) {
    setOpenedFor(key);
    if (key) { setValue(current ? (current / 100).toFixed(2) : ""); setError(undefined); }
  }
  const title = editing?.kind === "general" ? "Presupuesto del ciclo mensual" : group ? `Presupuesto · ${group.name}` : category ? `Presupuesto · ${category.name}` : "";
  const cycle = financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1);
  const movements = category
    ? displayTransactions(doc).filter((t) => t.categoryId === category.id && t.type !== "income" && isWithinRange(t.date, cycle))
    : [];

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = value.trim() === "" ? 0 : parseMoneyToMinor(value, BASE);
    if (minor == null || minor < 0) { setError("Ingresa un monto válido, o déjalo vacío para no tener presupuesto."); return; }
    const ok = editing?.kind === "general" ? store.setPreference("monthlyExpenseBudgetMinor", minor > 0 ? minor : undefined)
      : group ? store.upsertCategoryGroup({ id: group.id, name: group.name, budgetMinor: minor > 0 ? minor : undefined })
      : category ? store.upsertCategory({ id: category.id, name: category.name, budgetMinor: minor > 0 ? minor : undefined })
      : false;
    if (!ok) { setError(store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez."); return; }
    onClose();
  };

  return (
    <DetailSheet open={Boolean(editing)} title={title} onClose={onClose}>
      <form onSubmit={save}>
        <label className={`field ${error ? "is-error" : ""}`}>
          <span>{editing?.kind === "general" ? "Límite del ciclo mensual" : "Monto del ciclo mensual"}</span>
          <span className="input-affix"><b>S/</b><input autoFocus inputMode="decimal" value={value} placeholder="0.00" aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-error` : undefined}
            onChange={(e) => { setValue(e.target.value); setError(undefined); }} /></span>
          <FieldError id={`${formId}-error`}>{error}</FieldError>
        </label>
        <HojaPie><button className="button-secondary" type="button" onClick={onClose}>Cancelar</button><button className="button-primary" type="submit">Guardar</button></HojaPie>
      </form>
      {category && (
        <section className="plan-budget-movements" aria-label={`Movimientos de ${category.name} en el ciclo`}>
          <h3 className="task-block-label">Este ciclo</h3>
          <TransactionList transactions={movements} categories={[...display.values()]} emptyLabel="Sin gastos en este ciclo" emptyDetail={`Lo que registres en ${category.name} aparece aquí.`} showDate />
        </section>
      )}
    </DetailSheet>
  );
}
