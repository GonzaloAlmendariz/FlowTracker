import { DetailSheet } from "./TaskPrimitives";
import { useId, useMemo, useState, type CSSProperties } from "react";
import { motivoDelRechazo, store } from "../state/useStore";
import { categoryColor, iconComponentFor, subcategoryColor } from "../visual-kit/categoryVisual";
import { factOr, formatMoney, parseMoneyToMinor } from "../data/money";
import { monthLabelLong } from "../data/format";
import { byCategory, categoryUsageCounts } from "../data/selectors";
import type { Category, CategoryGroup, ProfileDocument } from "../data/model";
import { IconAdd, IconDelete, IconTune } from "../visual-kit/icons";
import { IconField } from "./IconField";
import { Select } from "./Select";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { ProgressTrack } from "./ProgressTrack";
import { Glifo } from "./Glifo";
import { MarcaCategoria } from "./MarcaCategoria";
import { HojaPie } from "./HojaPie";

const live = <T extends { deletedAt?: number; archived?: boolean }>(record: T) => record.deletedAt == null && !record.archived;
const bySort = (a: { sortOrder?: number }, b: { sortOrder?: number }) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
/* «Sin categoría» es una opción, no un hueco por llenar. El modelo ya admite
   subcategorías sueltas —el planificador las agrupa bajo ese mismo nombre— y
   «Otros» es justo eso: lo que no entra en ninguna. Pedir un padre dejaba esa
   fila atrapada, sin poder ni renombrarse. */
const parentOptions = (groups: { id: string; name: string }[]) => [
  { value: "", label: "Sin categoría" },
  ...groups.map((group) => ({ value: group.id, label: group.name }))
];
const amountError = (value: string, parsed: number | null | undefined) => value.trim() && (parsed == null || parsed < 0)
  ? "Ingresa un presupuesto válido, mayor o igual que cero."
  : undefined;

/** Shared Movimientos/Categorías section recipe consumed by both flow domains. */
export function FlowTaxonomyWorkspace({ domain, children }: { domain: "Ingresos" | "Gastos"; children: React.ReactNode }) {
  return (
    <div className="domain-view flow-taxonomy" id={domain === "Ingresos" ? "income-panel" : "expenses-panel"} role="tabpanel" aria-label={`Categorías de ${domain}`}>
      <DomainPanel>
        <PanelHeading title={`Categorías de ${domain.toLocaleLowerCase("es-PE")}`} />
        <div className="panel-body">{children}</div>
      </DomainPanel>
    </div>
  );
}

/** Expense taxonomy only: public category → public subcategory. Budgets live in their own subtab. */
export function ExpenseCategories({ doc }: { doc: ProfileDocument }) {
  const groups = doc.categoryGroups.filter(live).sort(bySort);
  const categories = doc.categories.filter(live).sort(bySort);
  const groupIds = new Set(groups.map((group) => group.id));
  const ungrouped = categories.filter((category) => !category.groupId || !groupIds.has(category.groupId));
  /* Cuántos movimientos usa cada subcategoría. Se calcula UNA vez por
     documento y baja por props: cada fila llamando al selector recorrería el
     libro entero por subcategoría. */
  const usos = useMemo(() => categoryUsageCounts(doc), [doc]);
  const [addingGroup, setAddingGroup] = useState(false);
  const [addingCategory, setAddingCategory] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupEmoji, setGroupEmoji] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [categoryEmoji, setCategoryEmoji] = useState("");
  const [parentId, setParentId] = useState("");
  const groupFormId = useId();
  const categoryFormId = useId();
  const [groupError, setGroupError] = useState<string>();
  const [categoryError, setCategoryError] = useState<string>();
  const [parentError, setParentError] = useState<string>();

  const submitGroup = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!groupName.trim()) {
      setGroupError("Escribe un nombre para la categoría.");
      focusFirstInvalid(event.currentTarget);
      return;
    }
    if (!store.upsertCategoryGroup({ name: groupName.trim(), emoji: groupEmoji || undefined, sortOrder: groups.length })) {
      setGroupError(store.getSnapshot().notice?.message ?? "No se pudo guardar la categoría.");
      return;
    }
    setGroupName(""); setGroupEmoji(""); setGroupError(undefined); setAddingGroup(false);
  };
  const submitCategory = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!categoryName.trim() || !parentId) {
      setCategoryError(!categoryName.trim() ? "Escribe un nombre para la subcategoría." : undefined);
      setParentError(!parentId ? "Elige la categoría que contendrá esta subcategoría." : undefined);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    if (!store.upsertCategory({ name: categoryName.trim(), emoji: categoryEmoji || undefined, colorRole: "custom", iconKey: "custom", groupId: parentId || undefined, sortOrder: categories.length })) {
      setCategoryError(store.getSnapshot().notice?.message ?? "No se pudo guardar la subcategoría.");
      return;
    }
    setCategoryName(""); setCategoryEmoji(""); setParentId(""); setCategoryError(undefined); setParentError(undefined); setAddingCategory(false);
  };

  return (
    <div className="planner taxonomy-planner">
      <div className="planner-toolbar">
        <button id="new-category-group" className={`pill-button ${addingGroup ? "primary" : ""}`} onClick={() => { setAddingGroup(true); setAddingCategory(false); }}><IconAdd size={14} /> {"Nueva categoría"}</button>
        <button id="new-category" className={`pill-button ${addingCategory ? "" : "primary"}`} onClick={() => { setAddingCategory(true); setAddingGroup(false); }}>{<><IconAdd size={14} /> Nueva subcategoría</>}</button>
      </div>
      <DetailSheet open={addingGroup} title="Nueva categoría" onClose={() => setAddingGroup(false)}>
        <form className="inline-category-form" onSubmit={submitGroup}>
          <label className={`field ${groupError ? "is-error" : ""}`}><span>Nombre de la categoría</span><input autoFocus value={groupName} onChange={(event) => { setGroupName(event.target.value); setGroupError(undefined); }} placeholder="Ej. Esenciales" aria-invalid={Boolean(groupError)} aria-describedby={groupError ? `${groupFormId}-name-error` : undefined} /><FieldError id={`${groupFormId}-name-error`}>{groupError}</FieldError></label>
          <IconField value={groupEmoji} onChange={setGroupEmoji} label="Ícono de la categoría" />
          <HojaPie><button className="button-primary" type="submit">Crear categoría</button></HojaPie>
        </form>
      </DetailSheet>
      <DetailSheet open={addingCategory} title="Nueva subcategoría" onClose={() => setAddingCategory(false)}>
        <form className="inline-category-form taxonomy-subcategory-form" onSubmit={submitCategory}>
          <label className={`field ${categoryError ? "is-error" : ""}`}><span>Nombre de la subcategoría</span><input autoFocus value={categoryName} onChange={(event) => { setCategoryName(event.target.value); setCategoryError(undefined); }} placeholder="Ej. Mascotas" aria-invalid={Boolean(categoryError)} aria-describedby={categoryError ? `${categoryFormId}-name-error` : undefined} /><FieldError id={`${categoryFormId}-name-error`}>{categoryError}</FieldError></label>
          <IconField value={categoryEmoji} onChange={setCategoryEmoji} />
          <label className={`field ${parentError ? "is-error" : ""}`}><span>Categoría</span><Select value={parentId} onChange={(value) => { setParentId(value); setParentError(undefined); }} ariaLabel="Categoría padre" options={parentOptions(groups)} invalid={Boolean(parentError)} describedBy={parentError ? `${categoryFormId}-parent-error` : undefined} /><FieldError id={`${categoryFormId}-parent-error`}>{parentError}</FieldError></label>
          <HojaPie><button className="button-primary" type="submit">Crear subcategoría</button></HojaPie>
        </form>
      </DetailSheet>
      {groups.map((group) => <ExpenseCategoryGroup key={group.id} group={group} groups={groups} categories={categories.filter((category) => category.groupId === group.id)} usos={usos} />)}
      {ungrouped.length > 0 && <div className="planner-group"><header className="planner-group-head"><strong>Sin categoría</strong></header><div className="category-plan-list">{ungrouped.map((category) => <ExpenseSubcategoryRow key={category.id} category={category} groups={groups} usos={usos.get(category.id) ?? 0} />)}</div></div>}
    </div>
  );
}

function ExpenseCategoryGroup({ group, groups, categories, usos }: { group: CategoryGroup; groups: CategoryGroup[]; categories: Category[]; usos: Map<string, number> }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(group.name);
  const [emoji, setEmoji] = useState(group.emoji ?? "");
  const [error, setError] = useState<string>();
  const [pendingRemoval, setPendingRemoval] = useState(false);
  const formId = useId();
  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) { setError("Escribe un nombre para la categoría."); focusFirstInvalid(event.currentTarget); return; }
    if (!store.upsertCategoryGroup({ id: group.id, name: name.trim(), emoji: emoji || undefined })) {
      setError(store.getSnapshot().notice?.message ?? "No se pudo guardar la categoría.");
      return;
    }
    setError(undefined); setEditing(false);
  };
  /* Cada apertura parte de lo guardado: sin esto, cancelar con el nombre
     borrado y volver a abrir mostraba el campo vacío con el error viejo. */
  const openEditor = () => { setName(group.name); setEmoji(group.emoji ?? ""); setError(undefined); setPendingRemoval(false); setEditing(true); };
  const cancelRemoval = () => {
    setPendingRemoval(false);
    window.requestAnimationFrame(() => document.getElementById(`remove-group-${group.id}`)?.focus());
  };
  const confirmRemoval = () => {
    const removed = store.removeCategoryGroup(group.id);
    if (removed) { setPendingRemoval(false); setEditing(false); }
    window.requestAnimationFrame(() => document.getElementById(removed ? "new-category-group" : `remove-group-${group.id}`)?.focus());
    if (!removed) return motivoDelRechazo("No se pudo retirar la categoría.");
  };
  return (
    <div className="planner-group">
      <header className="planner-group-head"><span className="planner-group-emoji" aria-hidden="true"><MarcaCategoria color={categoryColor(group)} /></span><strong>{group.name}</strong><span className="planner-group-budget">{categories.length} {categories.length === 1 ? "subcategoría" : "subcategorías"}</span><button className="row-action" onClick={openEditor} aria-label={`Editar categoría ${group.name}`} aria-haspopup="dialog"><IconTune /></button></header>
      <DetailSheet open={editing} title={`Editar ${group.name}`} onClose={() => setEditing(false)}><form className="category-edit-form taxonomy-edit-form" onSubmit={save}><label className={`field ${error ? "is-error" : ""}`}><span>Nombre</span><input autoFocus value={name} onChange={(event) => { setName(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-name-error` : undefined} /><FieldError id={`${formId}-name-error`}>{error}</FieldError></label><IconField value={emoji} onChange={setEmoji} /><HojaPie><button className="button-secondary" type="button" onClick={() => setEditing(false)}>Cancelar</button><button className="button-primary" type="submit">Guardar</button></HojaPie><div className="category-edit-actions"><button className="button-secondary" type="button" onClick={() => { store.setCategoryGroupArchived(group.id, true); setEditing(false); }}>Archivar</button><button id={`remove-group-${group.id}`} className="button-danger" type="button" onClick={() => setPendingRemoval(!pendingRemoval)} aria-expanded={pendingRemoval}><IconDelete /> Retirar</button></div></form>{pendingRemoval && <InlineDeleteConfirmation ariaLabel={`Confirmar eliminación de la categoría ${group.name}`} title="¿Retirar esta categoría?" detail="Solo puede retirarse cuando sus subcategorías hayan sido reasignadas." confirmLabel="Retirar categoría" onCancel={cancelRemoval} onConfirm={confirmRemoval} />}</DetailSheet>
      <div className="category-plan-list">{categories.map((category) => <ExpenseSubcategoryRow key={category.id} category={category} groups={groups} usos={usos.get(category.id) ?? 0} />)}</div>
    </div>
  );
}

/* La línea secundaria dice SI LA SUBCATEGORÍA SE USA, no de qué tipo es.
 *
 * Decía «Subcategoría de gasto» en las nueve filas del libro de Gonzalo: un
 * texto constante, en la única línea que cada fila tiene para decir algo, y
 * que además repetía lo que la sangría y el «3 subcategorías» del grupo ya
 * decían. El hecho que sí gobierna qué se puede hacer con una subcategoría es
 * cuántos movimientos la usan —retirarla exige que no tenga ninguno— y hasta
 * ahora sólo se descubría intentando retirarla y leyendo el rechazo. */
function ExpenseSubcategoryRow({ category, groups, usos }: { category: Category; groups: CategoryGroup[]; usos: number }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [emoji, setEmoji] = useState(category.emoji ?? "");
  const [groupId, setGroupId] = useState(category.groupId ?? "");
  const [error, setError] = useState<string>();
  const [groupError, setGroupError] = useState<string>();
  const [pendingRemoval, setPendingRemoval] = useState(false);
  const formId = useId();
  const Icon = iconComponentFor(category.iconKey);
  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Escribe un nombre para la subcategoría.");
      focusFirstInvalid(event.currentTarget);
      return;
    }
    if (!store.upsertCategory({ id: category.id, name: name.trim(), emoji: emoji || undefined, groupId: groupId || undefined })) {
      setError(store.getSnapshot().notice?.message ?? "No se pudo guardar la subcategoría.");
      return;
    }
    setError(undefined); setGroupError(undefined); setEditing(false);
  };
  const openEditor = () => { setName(category.name); setEmoji(category.emoji ?? ""); setGroupId(category.groupId ?? ""); setError(undefined); setGroupError(undefined); setPendingRemoval(false); setEditing(true); };
  const cancelRemoval = () => {
    setPendingRemoval(false);
    window.requestAnimationFrame(() => document.getElementById(`remove-category-${category.id}`)?.focus());
  };
  const confirmRemoval = () => {
    const removed = store.removeCategory(category.id);
    if (removed) { setPendingRemoval(false); setEditing(false); }
    window.requestAnimationFrame(() => document.getElementById(removed ? "new-category" : `remove-category-${category.id}`)?.focus());
    if (!removed) return motivoDelRechazo("No se pudo retirar la subcategoría.");
  };
  return (
    <div className="category-plan-group">
      <article className="category-plan-row taxonomy-row"><span className="transaction-icon" style={{ color: subcategoryColor(category, groups) }}>{category.emoji ? <span aria-hidden="true"><Glifo emoji={category.emoji} /></span> : <Icon />}</span><div><strong>{category.name}</strong><span>{usos === 0 ? "Sin movimientos todavía" : `${usos} ${usos === 1 ? "movimiento" : "movimientos"}`}</span></div><button className="row-action" onClick={openEditor} aria-label={`Editar subcategoría ${category.name}`} aria-haspopup="dialog"><IconTune /></button></article>
      <DetailSheet open={editing} title={`Editar ${category.name}`} onClose={() => setEditing(false)}><form className="category-edit-form taxonomy-subcategory-form" onSubmit={save}><label className={`field ${error ? "is-error" : ""}`}><span>Nombre</span><input autoFocus value={name} onChange={(event) => { setName(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-name-error` : undefined} /><FieldError id={`${formId}-name-error`}>{error}</FieldError></label><IconField value={emoji} onChange={setEmoji} /><label className={`field ${groupError ? "is-error" : ""}`}><span>Categoría</span><Select value={groupId} onChange={(value) => { setGroupId(value); setGroupError(undefined); }} ariaLabel="Categoría padre" options={parentOptions(groups)} invalid={Boolean(groupError)} describedBy={groupError ? `${formId}-parent-error` : undefined} /><FieldError id={`${formId}-parent-error`}>{groupError}</FieldError></label><HojaPie><button className="button-secondary" type="button" onClick={() => setEditing(false)}>Cancelar</button><button className="button-primary" type="submit">Guardar</button></HojaPie><div className="category-edit-actions"><button className="button-secondary" type="button" onClick={() => { store.setCategoryArchived(category.id, true); setEditing(false); }}>Archivar</button>{category.id.startsWith("cat-") && <button id={`remove-category-${category.id}`} className="button-danger" type="button" onClick={() => setPendingRemoval(!pendingRemoval)} aria-expanded={pendingRemoval}><IconDelete /> Retirar</button>}</div></form>{pendingRemoval && <InlineDeleteConfirmation ariaLabel={`Confirmar eliminación de la subcategoría ${category.name}`} title="¿Retirar esta subcategoría?" detail="Solo se puede retirar si no tiene movimientos asociados." confirmLabel="Retirar subcategoría" onCancel={cancelRemoval} onConfirm={confirmRemoval} />}</DetailSheet>
    </div>
  );
}

type BudgetRowProps = {
  label: string;
  level: "general" | "category" | "subcategory";
  ordinal: string;
  description?: string;
  assignedMinor: number;
  usedMinor: number;
  childAssignedMinor?: number;
  parentMinor?: number;
  color: string;
  onSave: (value: number | undefined) => boolean;
};

function BudgetRow({ label, level, ordinal, description, assignedMinor, usedMinor, childAssignedMinor, parentMinor, color, onSave }: BudgetRowProps) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(assignedMinor > 0 ? String(assignedMinor / 100) : "");
  const [error, setError] = useState<string>();
  const formId = useId();
  const remainingMinor = assignedMinor - usedMinor;
  const hasZeroBaseOverrun = assignedMinor === 0 && usedMinor > 0;
  const percent = assignedMinor > 0 ? Math.round((usedMinor / assignedMinor) * 100) : hasZeroBaseOverrun ? 101 : 0;
  const percentLabel = hasZeroBaseOverrun ? "Sin presupuesto" : `${percent}%`;
  /* Sin presupuesto asignado no hay exceso: no se puede rebasar un límite que no
     existe. Decía «EXCESO S/ 60.00» justo al lado de «USO · Sin presupuesto», que
     se contradicen. El hecho que falta es el disponible, y se dice con «—». */
  const childDelta = childAssignedMinor == null ? undefined : assignedMinor - childAssignedMinor;
  const parentOver = parentMinor != null && assignedMinor > parentMinor;
  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = value.trim() ? parseMoneyToMinor(value, "PEN") : undefined;
    const nextError = amountError(value, parsed);
    setError(nextError);
    if (nextError) { focusFirstInvalid(event.currentTarget); return; }
    if (!onSave(parsed ?? undefined)) {
      setError(store.getSnapshot().notice?.message ?? "No se pudo guardar el presupuesto.");
      return;
    }
    setEditing(false);
  };
  const title = level === "subcategory" ? <h4>{label}</h4> : <h3>{label}</h3>;
  return (
    <article className="budget-level" data-level={level} data-over={remainingMinor < 0 || parentOver || (childDelta != null && childDelta < 0) ? "true" : undefined} style={{ "--budget-accent": color } as CSSProperties}>
      <header className="budget-level-head"><div className="budget-level-identity"><span className="budget-level-index" aria-hidden="true">{ordinal}</span><div><span className="card-ledger-title">{level === "general" ? "Presupuesto general" : level === "category" ? "Categoría" : "Subcategoría"}</span>{title}{description && <p>{description}</p>}</div></div><button className="row-action" onClick={() => { setValue(assignedMinor > 0 ? String(assignedMinor / 100) : ""); setEditing(true); }} aria-label={`Editar presupuesto de ${label}`} aria-haspopup="dialog"><IconTune /></button></header>
      <dl className="budget-facts"><div><dt>{level === "general" ? "Presupuesto mensual" : "Asignado"}</dt><dd>{factOr(assignedMinor !== 0, formatMoney(assignedMinor, "PEN"))}</dd></div>{/* Con un presupuesto asignado, «cuánto llevas gastado» es un hecho que
          existe y puede valer cero: §V3.16 lo dice en su excepción. La fila
          escondía ese cero tras un guion mientras, dos casillas a la derecha,
          afirmaba «Disponible S/ 220.00» y «Uso 0%» — dos cifras que sólo se
          pueden calcular sabiendo que el gasto es cero. */}
        <div><dt>Gastado</dt><dd>{factOr(usedMinor !== 0 || assignedMinor !== 0, formatMoney(usedMinor, "PEN"))}</dd></div><div><dt>{remainingMinor < 0 && !hasZeroBaseOverrun ? "Exceso" : "Disponible"}</dt><dd>{factOr(assignedMinor !== 0, formatMoney(Math.abs(remainingMinor), "PEN"))}</dd></div><div><dt>Uso</dt><dd>{percentLabel}</dd></div></dl>
      <ProgressTrack label={`Uso del presupuesto de ${label}`} percent={percent} over={remainingMinor < 0 || parentOver || (childDelta != null && childDelta < 0)} color={remainingMinor < 0 ? "var(--color-data-outflow)" : color} valueText={hasZeroBaseOverrun ? `${formatMoney(usedMinor, "PEN")} gastado sin presupuesto asignado` : `${percent}% utilizado${remainingMinor < 0 ? `; excedido por ${formatMoney(Math.abs(remainingMinor), "PEN")}` : ""}`} />
      {/* «Todo asignado» sobre CERO es la misma mentira que un «S/ 0.00» sobre
          la nada: sin límite mensual no hay nada que repartir, y la fila
          afirmaba que el reparto estaba completo. Medido en su libro real, que
          no tiene presupuesto: la pantalla abría diciendo «Sin presupuesto» en
          Uso y «Todo asignado» dos líneas más abajo, las dos a la vez. Un
          reparto que EXCEDE una base de cero sí se declara, porque ahí sí hay
          un hecho que contar. */}
      {childDelta != null && !(assignedMinor === 0 && childDelta === 0) && <p className="budget-reconciliation" data-over={childDelta < 0 ? "true" : undefined}>{childDelta < 0 ? `Excede el presupuesto por ${formatMoney(Math.abs(childDelta), "PEN")}` : childDelta === 0 ? "Todo asignado" : `Sin asignar: ${formatMoney(childDelta, "PEN")}`}</p>}
      {parentOver && <p className="budget-reconciliation" data-over="true">Excede {level === "subcategory" ? "el presupuesto de la categoría" : "el presupuesto general"} por {formatMoney(assignedMinor - (parentMinor ?? 0), "PEN")}</p>}
      <DetailSheet open={editing} title={`Presupuesto · ${label}`} onClose={() => setEditing(false)}><form className="inline-category-form budget-inline-form" onSubmit={save}><label className={`field ${error ? "is-error" : ""}`}><span>Monto mensual</span><span className="input-affix"><b>S/</b><input autoFocus inputMode="decimal" value={value} onChange={(event) => { setValue(event.target.value); setError(undefined); }} placeholder="0" aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-amount-error` : undefined} /></span><FieldError id={`${formId}-amount-error`}>{error}</FieldError></label><HojaPie><button className="button-secondary" type="button" onClick={() => setEditing(false)}>Cancelar</button><button className="button-primary" type="submit">Guardar</button></HojaPie></form></DetailSheet>
    </article>
  );
}

type BudgetAllocation = { id: string; label: string; amountMinor: number; color: string };

function BudgetAllocationMap({ ceilingMinor, allocations }: { ceilingMinor: number; allocations: BudgetAllocation[] }) {
  const assignedMinor = allocations.reduce((sum, allocation) => sum + allocation.amountMinor, 0);
  const deltaMinor = ceilingMinor - assignedMinor;
  const remainderMinor = Math.max(deltaMinor, 0);
  const visibleSegments = allocations.filter((allocation) => allocation.amountMinor > 0);
  const trackSegments = remainderMinor > 0
    ? [...visibleSegments, { id: "unassigned", label: "Por asignar", amountMinor: remainderMinor, color: "var(--color-line-subtle)" }]
    : visibleSegments;
  const ariaLabel = deltaMinor < 0
    ? `${formatMoney(assignedMinor, "PEN")} asignados a categorías; exceden el presupuesto general por ${formatMoney(Math.abs(deltaMinor), "PEN")}`
    : `${formatMoney(assignedMinor, "PEN")} asignados a categorías; quedan ${formatMoney(deltaMinor, "PEN")} sin asignar`;

  return (
    <figure className="budget-allocation" data-over={deltaMinor < 0 ? "true" : undefined}>
      <figcaption className="budget-allocation-head">
        <div><span className="card-ledger-title">Categorías</span><h3>Asignación del presupuesto</h3></div>
        <div className="budget-allocation-total"><span>{deltaMinor < 0 ? "Exceso" : "Asignado"}</span><strong>{formatMoney(deltaMinor < 0 ? Math.abs(deltaMinor) : assignedMinor, "PEN")}</strong></div>
      </figcaption>
      <div className="budget-allocation-track" role="img" aria-label={ariaLabel}>
        {trackSegments.map((segment) => <span key={segment.id} className="budget-allocation-segment" data-empty={segment.id === "unassigned" ? "true" : undefined} style={{ flexGrow: segment.amountMinor, "--budget-segment-color": segment.color } as CSSProperties} />)}
      </div>
      <ul className="budget-allocation-legend" aria-label="Detalle de asignación por categoría">
        {allocations.map((allocation) => <li key={allocation.id} data-zero={allocation.amountMinor === 0 ? "true" : undefined}><span className="budget-allocation-swatch" style={{ "--budget-segment-color": allocation.color } as CSSProperties} aria-hidden="true" /><strong>{allocation.label}</strong><span>{formatMoney(allocation.amountMinor, "PEN")}</span></li>)}
        {/* Con el delta en cero la leyenda decía «Sin asignar S/ 0.00» mientras la
            reconciliación, dos bloques más abajo, decía «Todo asignado»: dos voces
            para el mismo hecho, y una de ellas un cero. Manda la que no lo es.
            Y un techo de cero sin nada repartido no es un reparto completo: el
            delta también da cero ahí, y «Todo asignado» afirmaría de un plan
            que no existe que ya está hecho. */}
        <li className="budget-allocation-balance" data-over={deltaMinor < 0 ? "true" : undefined}><span className="budget-allocation-swatch" aria-hidden="true" /><strong>{deltaMinor < 0 ? "Excede el presupuesto" : ceilingMinor === 0 && assignedMinor === 0 ? "Sin presupuesto que repartir" : deltaMinor === 0 ? "Todo asignado" : "Sin asignar"}</strong><span>{factOr(deltaMinor !== 0, formatMoney(Math.abs(deltaMinor), "PEN"))}</span></li>
      </ul>
    </figure>
  );
}

/** Three-level, exact-minor-unit expense budget cascade. */
export function ExpenseBudgetPlanner({ doc, monthKey }: { doc: ProfileDocument; monthKey: string }) {
  const general = doc.preferences.monthlyExpenseBudgetMinor;
  const groups = doc.categoryGroups.filter(live).sort(bySort);
  const categories = doc.categories.filter(live).sort(bySort);
  const usage = useMemo(() => {
    return new Map(byCategory(doc, monthKey).filter((slice) => slice.currency === "PEN").map((slice) => [slice.categoryId, slice.amountMinor]));
  }, [doc, monthKey]);
  const usedTotal = [...usage.values()].reduce((sum, value) => sum + value, 0);
  const categoryAssigned = groups.reduce((sum, group) => sum + (group.budgetMinor ?? 0), 0);
  const periodLabel = monthLabelLong(monthKey);
  const allocations = groups.map((group) => ({ id: group.id, label: group.name, amountMinor: group.budgetMinor ?? 0, color: categoryColor(group) }));

  if (general == null) {
    return (
      <div className="domain-view" id="expenses-panel" role="tabpanel" aria-label="Presupuesto de Gastos">
        <DomainPanel className="budget-panel">
          <PanelHeading title="Plan mensual base" />
          <div className="panel-body budget-empty">
            <BudgetRow label="Define el límite mensual base" level="general" ordinal="01" description={`Este límite se aplicará a cada mes. El uso mostrado corresponde a ${periodLabel}.`} assignedMinor={0} usedMinor={usedTotal} childAssignedMinor={0} color="var(--color-data-outflow)" onSave={(value) => store.setPreference("monthlyExpenseBudgetMinor", value)} />
            <ol className="budget-next-levels" aria-label="Siguientes niveles del presupuesto">
              <li><span aria-hidden="true">02</span><div><strong>Asigna por categoría</strong><p>Define un monto para cada categoría.</p></div></li>
              <li><span aria-hidden="true">03</span><div><strong>Asigna por subcategoría</strong><p>Distribuye el monto de cada categoría.</p></div></li>
            </ol>
          </div>
        </DomainPanel>
      </div>
    );
  }

  return (
    <div className="domain-view" id="expenses-panel" role="tabpanel" aria-label="Presupuesto de Gastos">
      <DomainPanel className="budget-panel">
        <PanelHeading title="Plan mensual base" />
        <div className="panel-body budget-cascade">
          <section className="budget-monthly-overview" aria-label={`Presupuesto general de ${periodLabel}`}>
            <BudgetRow label="Límite mensual base" level="general" ordinal="01" description={`Se aplica a cada mes; el uso mostrado corresponde a ${periodLabel}.`} assignedMinor={general} usedMinor={usedTotal} childAssignedMinor={categoryAssigned} color="var(--color-data-outflow)" onSave={(value) => store.setPreference("monthlyExpenseBudgetMinor", value)} />
            <BudgetAllocationMap ceilingMinor={general} allocations={allocations} />
          </section>
          <section className="budget-distribution" aria-labelledby="budget-distribution-title">
            <header className="budget-distribution-head">
              <div><span className="card-ledger-title">Nivel 02 · Categorías</span><h2 id="budget-distribution-title">Presupuesto por categoría</h2><p>Define el monto de cada categoría. Después puedes repartirlo entre sus subcategorías.</p></div>
              <dl><div><dt>Categorías</dt><dd>{groups.length}</dd></div><div><dt>Total asignado</dt><dd>{formatMoney(categoryAssigned, "PEN")}</dd></div></dl>
            </header>
            <div className="budget-children" aria-label="Presupuesto por categoría">
            {groups.map((group, groupIndex) => {
              const children = categories.filter((category) => category.groupId === group.id);
              const used = children.reduce((sum, category) => sum + (usage.get(category.id) ?? 0), 0);
              const childAssigned = children.reduce((sum, category) => sum + (category.budgetMinor ?? 0), 0);
              const groupOrdinal = `2.${groupIndex + 1}`;
              return <section className="budget-category" key={group.id} style={{ "--budget-accent": categoryColor(group) } as CSSProperties}><BudgetRow label={group.name} level="category" ordinal={groupOrdinal} assignedMinor={group.budgetMinor ?? 0} usedMinor={used} childAssignedMinor={childAssigned} parentMinor={general} color={categoryColor(group)} onSave={(value) => store.upsertCategoryGroup({ id: group.id, name: group.name, budgetMinor: value })} />{/* El nivel 03 ya no se esconde tras un monto en el macrogrupo. Los
                  macrogrupos nacen SIN monto, así que un perfil recién creado
                  nunca veía los presupuestos que sus propias semillas traen en
                  las subcategorías: la cascada se presentaba vacía y parecía que
                  no había nada que configurar. Sin subcategorías sigue diciendo
                  que no las hay, que es un hecho distinto. */}
                {children.length > 0 ? <div className="budget-subcategory-region"><header className="budget-subcategory-head"><div><span className="card-ledger-title">Nivel 03 · Subcategorías</span><h3>Subcategorías de {group.name}</h3></div><span>{children.length} {children.length === 1 ? "subcategoría" : "subcategorías"}</span></header><div className="budget-subcategories" aria-label={`Subcategorías de ${group.name}`}>{children.map((category, categoryIndex) => <BudgetRow key={category.id} label={category.name} level="subcategory" ordinal={`3.${categoryIndex + 1}`} assignedMinor={category.budgetMinor ?? 0} usedMinor={usage.get(category.id) ?? 0} parentMinor={group.budgetMinor} color={categoryColor(group)} onSave={(value) => store.upsertCategory({ id: category.id, name: category.name, budgetMinor: value })} />)}</div></div> : <p className="budget-lower-empty">{group.name} todavía no tiene subcategorías.</p>}</section>;
            })}
            </div>
          </section>
        </div>
      </DomainPanel>
    </div>
  );
}

/** Compatibility export for callers not yet split by subtab. */
export const Planner = ExpenseCategories;
