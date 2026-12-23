/* Las hojas de Categorías: la de un grupo y la de una categoría, con su ícono,
 * su color, su historia y lo que pasa al retirarla (sale de CategoryBoard). */
import { useEffect, useMemo, useRef, useState } from "react";
import type { ColorRole, ProfileDocument } from "../data/model";
import { store } from "../state/useStore";
import { categoryColor } from "../visual-kit/categoryVisual";
import { addMonths, financialMonthKeyOf, todayISO } from "../data/dates";
import { monthLabelShort } from "../data/format";
import { formatMoney } from "../data/money";
import { HOUSE_GROUP_ID } from "../data/groupPlan";
import { currentCycleKey } from "../data/limits";
import { categoryLimitOn } from "../data/selectors";
import { displayTransactions } from "../state/display";
import { BarChart } from "./ChartKit";
import { FieldError } from "./FormFeedback";
import { ColorField, IconField } from "./IconField";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { Medidor } from "./Medidor";
import { Select } from "./Select";
import { limitNote } from "./SpendLimits";

const live = (item: { deletedAt?: number; archived?: boolean }) => item.deletedAt == null && !item.archived;

export function GroupForm({ doc, id, onDone }: { doc: ProfileDocument; id?: string; onDone: () => void }) {
  const group = id ? doc.categoryGroups.find((candidate) => candidate.id === id) : undefined;
  const [name, setName] = useState(group?.name ?? "");
  const [emoji, setEmoji] = useState(group?.emoji ?? "");
  const [colorRole, setColorRole] = useState<ColorRole>(group?.colorRole ?? "other");
  const look = { id, emoji: emoji || undefined, colorRole };
  const order = doc.categoryGroups.filter(live).filter((candidate) => candidate.id !== HOUSE_GROUP_ID).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const place = order.findIndex((candidate) => candidate.id === id);
  const [error, setError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // El foco vuelve al campo cuando el error YA se dibujó (aria-invalid puesto).
  useEffect(() => { if (error) input.current?.focus(); }, [error]);
  const empty = !doc.categories.some((category) => category.deletedAt == null && category.groupId === id);
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) { setError("Escribe un nombre para el grupo."); return; }
    const ok = store.upsertCategoryGroup({ id: id ?? `pg-${Date.now().toString(36)}`, name: name.trim(), emoji: emoji || undefined, colorRole });
    if (!ok) { setError(store.getSnapshot().notice?.message ?? "No se pudo guardar."); return; }
    onDone();
  };
  return (
    <form ref={form} className="panel-form house-detail" onSubmit={save} noValidate>
      <IconField value={emoji} onChange={setEmoji} label="Ícono del grupo" color={categoryColor(look)} name={name}>
      <label className={`field ${error ? "is-error" : ""}`}><span>Nombre del grupo</span>
        <input ref={input} autoFocus value={name} onChange={(event) => { setName(event.target.value); setError(undefined); }} placeholder="Ej. Disfrutar"
          aria-invalid={Boolean(error)} aria-describedby={error ? "group-name-error" : undefined} />
        <FieldError id="group-name-error">{error}</FieldError>
      </label>
      </IconField>
      {id !== HOUSE_GROUP_ID && <ColorField item={look} onChange={setColorRole} />}
      <button className="button-primary" type="submit">Guardar</button>
      {place >= 0 && order.length > 1 && (
        <div className="group-order" role="group" aria-label="Orden del grupo">
          <span><b>Orden</b><small aria-live="polite">{place + 1} de {order.length}</small></span>
          <button type="button" className="button-secondary" disabled={place === 0} onClick={() => store.moveCategoryGroup(id!, -1)}>Subir</button>
          <button type="button" className="button-secondary" disabled={place === order.length - 1} onClick={() => store.moveCategoryGroup(id!, 1)}>Bajar</button>
        </div>
      )}
      {id && id !== HOUSE_GROUP_ID && (confirming
        ? <InlineDeleteConfirmation ariaLabel={`Confirmar retiro del grupo ${group?.name ?? ""}`} title="¿Retirar el grupo?" detail="Deja de aparecer en tu plan y al registrar."
            confirmLabel="Retirar" onCancel={() => { setConfirming(false); window.requestAnimationFrame(() => trigger.current?.focus()); }} onConfirm={() => { if (store.removeCategoryGroup(id)) onDone(); }} />
        : <div className="group-retire">
            <button ref={trigger} type="button" className="button-secondary" disabled={!empty} onClick={() => setConfirming(true)}>Retirar el grupo</button>
            {!empty && <p className="detail-note">Disponible cuando el grupo no tenga categorías.</p>}
          </div>)}
    </form>
  );
}

export function CategoryForm({ initialName = "", usedMinor, onStep, doc, id, groupId, onDone, onNotify, currency }: { initialName?: string; usedMinor: number; onStep: (step: "expenses" | "limit") => void; doc: ProfileDocument; id?: string; groupId: string; onDone: () => void; onNotify?: (message: string, undo?: boolean) => void; currency: string }) {
  const category = id ? doc.categories.find((candidate) => candidate.id === id) : undefined;
  const [name, setName] = useState(category?.name ?? initialName);
  const [emoji, setEmoji] = useState(category?.emoji ?? "");
  const [group, setGroup] = useState(category?.groupId ?? groupId);
  /* Una nueva nace del color de su grupo hasta que se escoge otro. */
  const [picked, setPicked] = useState<ColorRole>();
  const colorRole = picked ?? category?.colorRole ?? doc.categoryGroups.find((candidate) => candidate.id === group)?.colorRole ?? "other";
  const look = { id, emoji: emoji || undefined, colorRole };
  const [error, setError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const [mergeInto, setMergeInto] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // El foco vuelve al campo cuando el error YA se dibujó (aria-invalid puesto).
  useEffect(() => { if (error) input.current?.focus(); }, [error]);
  const groups = doc.categoryGroups.filter(live).filter((candidate) => candidate.id !== HOUSE_GROUP_ID);
  const others = doc.categories.filter(live).filter((candidate) => candidate.id !== id).sort((a, b) => a.name.localeCompare(b.name, "es"));
  const target = others.find((candidate) => candidate.id === mergeInto);
  const merge = () => {
    if (!id || !target) return;
    const result = store.mergeCategory(id, target.id);
    if (!result) { setError(store.getSnapshot().notice?.message ?? "No se pudo fusionar."); return; }
    onNotify?.(`${category?.name ?? "La categoría"} se fusionó con ${target.name}: ${result.moved} ${result.moved === 1 ? "movimiento pasó" : "movimientos pasaron"}.`, true);
    onDone();
  };
  // Cuántas veces se usó: antes de renombrarla o retirarla, se sabe qué toca.
  const uses = id ? doc.movements.filter((movement) => movement.deletedAt == null && "categoryId" in movement && movement.categoryId === id).length : 0;
  const limitMinor = category ? categoryLimitOn(category, currentCycleKey(doc)) : 0;
  const note = limitNote({ limitMinor, usedMinor }, currency);
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) { setError("Escribe un nombre para la categoría."); return; }
    const ok = store.upsertCategory({ id: id ?? `cat-${Date.now().toString(36)}`, name: name.trim(), emoji: emoji || undefined, colorRole, groupId: group || undefined });
    if (!ok) { setError(store.getSnapshot().notice?.message ?? "No se pudo guardar."); return; }
    onDone();
  };
  return (
    <form ref={form} className="panel-form house-detail" onSubmit={save} noValidate>
      {category && id && (
        <section className="category-now" aria-label="Gasto y límite de este ciclo">
          <div className="category-now-figure">
            <span><strong>{formatMoney(usedMinor, currency)}</strong> este ciclo</span>
            <span className={note.over ? "is-over" : undefined}>{note.text}</span>
          </div>
          {limitMinor > 0 && <Medidor spent={usedMinor} total={limitMinor} color={categoryColor(look)} />}
          <div className="category-now-actions">
            {usedMinor > 0 && <button type="button" className="button-secondary" onClick={() => onStep("expenses")}>Ver gastos</button>}
            <button type="button" className="button-secondary" onClick={() => onStep("limit")}>{limitMinor > 0 || category.budgetNext ? "Editar límite" : "Poner límite"}</button>
          </div>
        </section>
      )}
      <IconField value={emoji} onChange={setEmoji} label="Ícono de la categoría" color={categoryColor(look)} name={name}>
      <label className={`field ${error ? "is-error" : ""}`}><span>Nombre</span>
        <input ref={input} autoFocus={!id} value={name} onChange={(event) => { setName(event.target.value); setError(undefined); }} placeholder="Ej. Comer fuera"
          aria-invalid={Boolean(error)} aria-describedby={error ? "category-name-error" : undefined} />
        <FieldError id="category-name-error">{error}</FieldError>
      </label>
      </IconField>
      <ColorField item={look} onChange={setPicked} />
      <div className="field category-group-field"><span>Grupo</span>
        <Select value={group} onChange={setGroup} ariaLabel="Grupo de la categoría" options={groups.map((candidate) => ({ value: candidate.id, label: candidate.name, emoji: candidate.emoji }))} />
      </div>
      <button className="button-primary" type="submit">Guardar</button>
      {id && uses > 0 && <CategoryHistory doc={doc} categoryId={id} currency={currency} color={categoryColor(look)} />}
      {/* Fase 7: con movimientos ya no se queda trabada: se fusiona con otra y
          todo lo suyo (gastos, repartos, fijos, reglas, presupuesto) pasa allá. */}
      {id && uses > 0 && (
        <div className="category-merge">
          <div className="field"><span>Fusionar con otra categoría</span>
            <Select value={mergeInto} onChange={setMergeInto} ariaLabel="Categoría que recibe sus movimientos" placeholder="Categoría de destino"
              options={others.map((candidate) => ({ value: candidate.id, label: candidate.name, emoji: candidate.emoji }))} />
          </div>
          {target && <button type="button" className="button-secondary" onClick={merge}>Pasar {uses === 1 ? "su movimiento" : `sus ${uses} movimientos`} a {target.name} y retirarla</button>}
          <p className="detail-note">Incluye sus pagos fijos, reglas automáticas y límite. Se puede deshacer.</p>
        </div>
      )}
      {id && uses === 0 && (confirming
        ? <InlineDeleteConfirmation ariaLabel={`Confirmar retiro de la categoría ${category?.name ?? ""}`} title="¿Retirar la categoría?" detail="Deja de aparecer en tu plan y al registrar."
            confirmLabel="Retirar" onCancel={() => { setConfirming(false); window.requestAnimationFrame(() => trigger.current?.focus()); }} onConfirm={() => { if (store.removeCategory(id)) onDone(); }} />
        : <button ref={trigger} type="button" className="button-secondary" onClick={() => setConfirming(true)}>Retirar la categoría</button>)}
    </form>
  );
}

/* Lo gastado por ciclo, desde el primero con gasto y hasta doce. Cuenta la parte
 * que le toca de un gasto repartido y resta las devoluciones. */
function CategoryHistory({ doc, categoryId, currency, color }: { doc: ProfileDocument; categoryId: string; currency: string; color: string }) {
  const values = useMemo(() => {
    const startDay = doc.preferences.startDayOfMonth ?? 1;
    const current = financialMonthKeyOf(todayISO(), startDay);
    const byMonth = new Map(Array.from({ length: 12 }, (_, i) => [addMonths(`${current}-01`, i - 11).slice(0, 7), 0] as [string, number]));
    for (const t of displayTransactions(doc)) {
      if (t.type !== "expense" || t.currency !== currency) continue;
      const part = t.splits?.length
        ? t.splits.filter((x) => x.categoryId === categoryId).reduce((sum, x) => sum + x.amountMinor, 0)
        : t.categoryId === categoryId ? Math.round(t.amount * 100) : 0;
      const key = financialMonthKeyOf(t.date, startDay);
      if (part && byMonth.has(key)) byMonth.set(key, byMonth.get(key)! + (t.refund ? -part : part));
    }
    const all = [...byMonth].map(([key, minor]) => ({ key, minor }));
    const first = all.findIndex((v) => v.minor > 0);
    return first < 0 ? [] : all.slice(first);
  }, [doc, categoryId, currency]);
  const active = values.filter((v) => v.minor > 0);
  // Con un solo ciclo repetiría la cifra de arriba.
  if (active.length < 2) return null;
  const average = Math.round(active.reduce((sum, v) => sum + v.minor, 0) / active.length);
  return (
    <section className="category-history" aria-label="Gasto por ciclo">
      <p className="category-history-head"><b>Gasto por ciclo</b><small>Promedio {formatMoney(average, currency)}</small></p>
      <BarChart values={values.map((v) => v.minor / 100)} labels={values.map((v) => monthLabelShort(v.key))} highlight={values.length - 1} color={color} label="Gasto por ciclo" unit={currency === "USD" ? "US$" : "S/"} />
    </section>
  );
}
