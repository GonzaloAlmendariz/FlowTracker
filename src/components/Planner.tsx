import { useState } from "react";
import { store } from "../state/useStore";
import { byCategory, byGroup } from "../data/selectors";
import { colorVar, iconComponentFor } from "../lib/categoryVisual";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { monthKeyOf, todayISO } from "../data/dates";
import type { Category, CategoryGroup, ProfileDocument } from "../data/model";
import { IconAdd, IconContinue, IconDelete, IconTune } from "../lib/icons";
import { EmojiField } from "./EmojiField";
import { Select } from "./Select";

const groupSelectOptions = (groups: { id: string; name: string }[]) => [{ value: "", label: "Sin grupo" }, ...groups.map((g) => ({ value: g.id, label: g.name }))];

const live = <T extends { deletedAt?: number; archived?: boolean }>(r: T): boolean => r.deletedAt == null && !r.archived;
const bySort = (a: { sortOrder?: number }, b: { sortOrder?: number }) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0);

function SectionHeading({ eyebrow, title, action, onAction }: { eyebrow: string; title: string; action?: string; onAction?: () => void }) {
  return (
    <header className="section-heading">
      <div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>
      {action && <button onClick={onAction}>{action} <IconContinue size={15} /></button>}
    </header>
  );
}

export function Planner({ doc }: { doc: ProfileDocument }) {
  const monthKey = monthKeyOf(todayISO());
  const groups = doc.categoryGroups.filter(live).sort(bySort);
  const categories = doc.categories.filter(live).sort(bySort);
  const catUsed = new Map(byCategory(doc, monthKey).map((s) => [s.categoryId, s.amountMinor]));
  const grpUsed = new Map(byGroup(doc, monthKey).map((s) => [s.groupId, s.amountMinor]));
  const groupIds = new Set(groups.map((g) => g.id));
  const ungrouped = categories.filter((c) => !c.groupId || !groupIds.has(c.groupId));

  const [addingGroup, setAddingGroup] = useState(false);
  const [addingCat, setAddingCat] = useState(false);
  const [gName, setGName] = useState("");
  const [gEmoji, setGEmoji] = useState("");
  const [gBudget, setGBudget] = useState("");
  const [cName, setCName] = useState("");
  const [cEmoji, setCEmoji] = useState("");
  const [cBudget, setCBudget] = useState("");
  const [cGroup, setCGroup] = useState("");

  const submitGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!gName.trim()) return;
    store.upsertCategoryGroup({ name: gName.trim(), emoji: gEmoji || undefined, budgetMinor: gBudget ? parseMoneyToMinor(gBudget, "PEN") ?? undefined : undefined, sortOrder: groups.length });
    setGName(""); setGEmoji(""); setGBudget(""); setAddingGroup(false);
  };
  const submitCat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    store.upsertCategory({ name: cName.trim(), emoji: cEmoji || undefined, colorRole: "custom", iconKey: "custom", groupId: cGroup || undefined, budgetMinor: cBudget ? parseMoneyToMinor(cBudget, "PEN") ?? undefined : undefined, sortOrder: categories.length });
    setCName(""); setCEmoji(""); setCBudget(""); setCGroup(""); setAddingCat(false);
  };

  return (
    <div className="plan-grid">
      <section className="paper-section route-surface">
        <SectionHeading eyebrow="PLAN" title="Grupos y categorías" action={addingCat ? "Cerrar" : "Nueva categoría"} onAction={() => { setAddingCat(!addingCat); setAddingGroup(false); }} />
        <div className="planner-actions">
          <button className="button-secondary" onClick={() => { setAddingGroup(!addingGroup); setAddingCat(false); }}><IconAdd size={14} /> {addingGroup ? "Cerrar" : "Nuevo macrogrupo"}</button>
        </div>

        {addingGroup && (
          <form className="inline-category-form" onSubmit={submitGroup}>
            <label className="field"><span>Nombre del grupo</span><input autoFocus value={gName} onChange={(e) => setGName(e.target.value)} placeholder="Ej. Esenciales" /></label>
            <EmojiField value={gEmoji} onChange={setGEmoji} label="Emoji del grupo" />
            <label className="field"><span>Plan mensual <small>opcional</small></span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={gBudget} onChange={(e) => setGBudget(e.target.value)} placeholder="0" /></span></label>
            <button className="button-primary" type="submit">Crear grupo</button>
          </form>
        )}
        {addingCat && (
          <form className="inline-category-form" onSubmit={submitCat}>
            <label className="field"><span>Nombre</span><input autoFocus value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Ej. Mascotas" /></label>
            <EmojiField value={cEmoji} onChange={setCEmoji} />
            <label className="field"><span>Grupo</span><Select value={cGroup} onChange={setCGroup} ariaLabel="Grupo" options={groupSelectOptions(groups)} /></label>
            <label className="field"><span>Plan mensual</span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={cBudget} onChange={(e) => setCBudget(e.target.value)} placeholder="0" /></span></label>
            <button className="button-primary" type="submit">Crear categoría</button>
          </form>
        )}

        {groups.map((group) => (
          <GroupBlock
            key={group.id}
            group={group}
            groups={groups}
            categories={categories.filter((c) => c.groupId === group.id)}
            catUsed={catUsed}
            usedMinor={grpUsed.get(group.id) ?? 0}
          />
        ))}

        {ungrouped.length > 0 && (
          <div className="planner-group">
            <header className="planner-group-head"><strong>Sin grupo</strong></header>
            <div className="category-plan-list">
              {ungrouped.map((category) => <CategoryRow key={category.id} category={category} groups={groups} usedMinor={catUsed.get(category.id) ?? 0} />)}
            </div>
          </div>
        )}
      </section>

      <aside className="plan-aside">
        <section className="fixed-flex-field">
          <span className="eyebrow light">MACROGRUPOS</span>
          <h2>Ordena tu gasto en familias</h2>
          <p className="backup-note">Agrupa categorías (ej. Esenciales, Estilo de vida) y ponle un presupuesto al grupo entero. Cada categoría puede llevar su emoji.</p>
        </section>
        <section className="insight-note"><span className="note-index">NOTA</span><p>El presupuesto del grupo suma el gasto de todas sus categorías del mes.</p></section>
      </aside>
    </div>
  );
}

function GroupBlock({ group, groups, categories, catUsed, usedMinor }: { group: CategoryGroup; groups: CategoryGroup[]; categories: Category[]; catUsed: Map<string, number>; usedMinor: number }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(group.name);
  const [emoji, setEmoji] = useState(group.emoji ?? "");
  const [budget, setBudget] = useState(String(group.budgetMinor != null ? group.budgetMinor / 100 : ""));
  const budgetMinor = group.budgetMinor ?? 0;
  const percent = budgetMinor > 0 ? Math.round((usedMinor / budgetMinor) * 100) : 0;
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    store.upsertCategoryGroup({ id: group.id, name: name.trim(), emoji: emoji || undefined, budgetMinor: budget ? parseMoneyToMinor(budget, "PEN") ?? undefined : undefined });
    setEditing(false);
  };
  return (
    <div className="planner-group">
      <header className="planner-group-head">
        <span className="planner-group-emoji" aria-hidden={group.emoji ? undefined : true}>{group.emoji ?? "•"}</span>
        <strong>{group.name}</strong>
        {budgetMinor > 0 && <span className="planner-group-budget">{formatMoney(usedMinor, "PEN")} / {formatMoney(budgetMinor, "PEN")} · {percent}%</span>}
        <button className="row-action" onClick={() => setEditing(!editing)} aria-label={`Editar grupo ${group.name}`} aria-expanded={editing}><IconTune /></button>
      </header>
      {budgetMinor > 0 && <div className="budget-track" aria-label={`${group.name}: ${percent} por ciento`}><span style={{ width: `${Math.min(percent, 100)}%`, background: colorVar(group.colorRole) }} /></div>}
      {editing && (
        <form className="category-edit-form" onSubmit={save}>
          <label className="field"><span>Nombre</span><input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
          <EmojiField value={emoji} onChange={setEmoji} label="Emoji" />
          <label className="field"><span>Plan mensual</span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} /></span></label>
          <div className="category-edit-actions">
            <button className="button-secondary" type="button" onClick={() => setEditing(false)}>Cancelar</button>
            <button className="button-primary" type="submit">Guardar</button>
            <button className="button-danger" type="button" onClick={() => store.removeCategoryGroup(group.id)}><IconDelete /> Retirar grupo</button>
          </div>
        </form>
      )}
      <div className="category-plan-list">
        {categories.map((category) => <CategoryRow key={category.id} category={category} groups={groups} usedMinor={catUsed.get(category.id) ?? 0} />)}
      </div>
    </div>
  );
}

function CategoryRow({ category, groups, usedMinor }: { category: Category; groups: CategoryGroup[]; usedMinor: number }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [emoji, setEmoji] = useState(category.emoji ?? "");
  const [budget, setBudget] = useState(String(category.budgetMinor != null ? category.budgetMinor / 100 : ""));
  const [groupId, setGroupId] = useState(category.groupId ?? "");
  const budgetMinor = category.budgetMinor ?? 0;
  const percent = budgetMinor > 0 ? Math.round((usedMinor / budgetMinor) * 100) : 0;
  const Icon = iconComponentFor(category.iconKey);
  const custom = category.id.startsWith("cat-");
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    store.upsertCategory({ id: category.id, name: name.trim(), emoji: emoji || undefined, groupId: groupId || undefined, budgetMinor: budget ? parseMoneyToMinor(budget, "PEN") ?? undefined : undefined });
    setEditing(false);
  };
  return (
    <div className="category-plan-group">
      <article className="category-plan-row">
        <span className="transaction-icon" style={{ color: colorVar(category.colorRole) }}>{category.emoji ? <span role="img" aria-label={category.name}>{category.emoji}</span> : <Icon />}</span>
        <div><strong>{category.name}</strong><span>{budgetMinor > 0 ? `${percent}% utilizado` : "sin presupuesto"}</span></div>
        <div className="budget-track"><span style={{ width: `${Math.min(percent, 100)}%`, background: colorVar(category.colorRole) }} /></div>
        <strong>{formatMoney(usedMinor, "PEN")} <small>/ {formatMoney(budgetMinor, "PEN")}</small></strong>
        <button className="row-action" onClick={() => setEditing(!editing)} aria-label={`Editar ${category.name}`} aria-expanded={editing}><IconTune /></button>
      </article>
      {editing && (
        <form className="category-edit-form" onSubmit={save}>
          <label className="field"><span>Nombre</span><input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
          <EmojiField value={emoji} onChange={setEmoji} />
          <label className="field"><span>Grupo</span><Select value={groupId} onChange={setGroupId} ariaLabel="Grupo" options={groupSelectOptions(groups)} /></label>
          <label className="field"><span>Plan mensual</span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} /></span></label>
          <div className="category-edit-actions">
            <button className="button-secondary" type="button" onClick={() => setEditing(false)}>Cancelar</button>
            <button className="button-primary" type="submit">Guardar</button>
            {custom && <button className="button-danger" type="button" onClick={() => store.removeCategory(category.id)}><IconDelete /> Retirar</button>}
          </div>
        </form>
      )}
    </div>
  );
}
