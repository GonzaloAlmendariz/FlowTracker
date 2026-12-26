/* Las hojas de Categorías: la de un grupo y la de una categoría, con su ícono,
 * su color, su historia y lo que pasa al retirarla (sale de CategoryBoard). */
import { publishAviso } from "../account/session";
import { useEffect, useRef, useState } from "react";
import type { ColorRole, ProfileDocument } from "../data/model";
import { motivoDelRechazo, store } from "../state/useStore";
import { categoryColor, freeColorRole, subcategoryColor } from "../visual-kit/categoryVisual";
import { formatMoney } from "../data/money";
import { HOUSE_GROUP_ID } from "../data/groupPlan";
import { Cifra } from "./Cifra";
import { FieldError } from "./FormFeedback";
import { ColorField, IconField } from "./IconField";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { Medidor } from "./Medidor";
import { Select } from "./Select";
import { limitNote } from "./SpendLimits";
import { HojaPie } from "./HojaPie";

const live = (item: { deletedAt?: number; archived?: boolean }) => item.deletedAt == null && !item.archived;

export function GroupForm({ doc, id, currency, limit, onStep, onDone }: { doc: ProfileDocument; id?: string; currency: string; limit?: { limitMinor: number; usedMinor: number }; onStep: (step: "expenses" | "limit") => void; onDone: () => void }) {
  const group = id ? doc.categoryGroups.find((candidate) => candidate.id === id) : undefined;
  const [name, setName] = useState(group?.name ?? "");
  /* La categoría se distingue sólo por su color: una nueva nace con el primero libre. */
  const [colorRole, setColorRole] = useState<ColorRole>(() => group?.colorRole ?? freeColorRole(doc.categoryGroups.filter(live)));
  const look = { id, emoji: group?.emoji, colorRole };
  const sharing = doc.categoryGroups.filter(live).filter((candidate) => candidate.id !== id && categoryColor(candidate) === categoryColor(look)).map((candidate) => candidate.name);
  const order = doc.categoryGroups.filter(live).filter((candidate) => candidate.id !== HOUSE_GROUP_ID).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const place = order.findIndex((candidate) => candidate.id === id);
  const [error, setError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // El foco vuelve al campo cuando el error YA se dibujó (aria-invalid puesto).
  useEffect(() => { if (error) input.current?.focus(); }, [error]);
  const note = limitNote(limit ?? { limitMinor: 0, usedMinor: 0 }, currency);
  const empty = !doc.categories.some((category) => category.deletedAt == null && category.groupId === id);
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) { setError("Escribe un nombre para la categoría."); return; }
    const ok = store.upsertCategoryGroup({ id: id ?? `pg-${Date.now().toString(36)}`, name: name.trim(), emoji: group?.emoji, colorRole });
    if (!ok) { setError(store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez."); return; }
    onDone();
  };
  return (
    <form ref={form} className="panel-form house-detail" onSubmit={save} noValidate>
      {group && limit && (
        <section className="category-now" aria-label="Límite de este ciclo">
          <div className="category-now-figure">
            <span><strong><Cifra texto={formatMoney(limit.usedMinor, currency)} /></strong> este ciclo</span>
            <span className={note.over ? "is-over" : undefined}>{note.text}</span>
          </div>
          {limit.limitMinor > 0 && <Medidor spent={limit.usedMinor} total={limit.limitMinor} color={categoryColor(look)} />}
          <div className="category-now-actions">
            {limit.usedMinor > 0 && <button type="button" className="button-secondary" onClick={() => onStep("expenses")}>Ver gastos</button>}
            <button type="button" className="button-secondary" onClick={() => onStep("limit")}>{limit.limitMinor > 0 || group.budgetNext ? "Editar límite" : "Poner límite"}</button>
          </div>
        </section>
      )}
      <label className={`field ${error ? "is-error" : ""}`}><span>Nombre de la categoría</span>
        <input ref={input} autoFocus={!id} value={name} onChange={(event) => { setName(event.target.value); setError(undefined); }} placeholder="Ej. Disfrutar"
          aria-invalid={Boolean(error)} aria-describedby={error ? "group-name-error" : undefined} />
        <FieldError id="group-name-error">{error}</FieldError>
      </label>
      {id !== HOUSE_GROUP_ID && <ColorField item={look} onChange={setColorRole} note={sharing.length ? `Color en uso: ${sharing.join(", ")}` : undefined} />}
      <HojaPie><button className="button-primary" type="submit">Guardar</button></HojaPie>
      {place >= 0 && order.length > 1 && (
        <div className="group-order" role="group" aria-label="Orden de la categoría">
          <span><b>Orden</b><small aria-live="polite">{place + 1} de {order.length}</small></span>
          <button type="button" className="button-secondary" disabled={place === 0} onClick={() => store.moveCategoryGroup(id!, -1)}>Subir</button>
          <button type="button" className="button-secondary" disabled={place === order.length - 1} onClick={() => store.moveCategoryGroup(id!, 1)}>Bajar</button>
        </div>
      )}
      {id && id !== HOUSE_GROUP_ID && (confirming
        ? <InlineDeleteConfirmation ariaLabel={`Confirmar retiro de la categoría ${group?.name ?? ""}`} title="¿Retirar la categoría?" detail="Deja de aparecer en tu plan y al registrar."
            confirmLabel="Retirar" onCancel={() => { setConfirming(false); window.requestAnimationFrame(() => trigger.current?.focus()); }} onConfirm={() => { if (store.removeCategoryGroup(id)) { onDone(); publishAviso({ message: `${group?.name ?? "Categoría"}: categoría retirada.`, undo: true }); } else return motivoDelRechazo("No se pudo retirar la categoría."); }} />
        : <div className="group-retire">
            <button ref={trigger} type="button" className="button-secondary" disabled={!empty} onClick={() => setConfirming(true)}>Retirar la categoría</button>
            {!empty && <p className="detail-note">Disponible cuando la categoría no tenga subcategorías.</p>}
          </div>)}
    </form>
  );
}

const SIN_FUSION = "sin-fusion";

export function CategoryForm({ initialName = "", usedMinor, onExpenses, doc, id, groupId, onDone, onNotify, currency }: { initialName?: string; usedMinor: number; onExpenses: () => void; doc: ProfileDocument; id?: string; groupId: string; onDone: () => void; onNotify?: (message: string, undo?: boolean) => void; currency: string }) {
  const category = id ? doc.categories.find((candidate) => candidate.id === id) : undefined;
  const [name, setName] = useState(category?.name ?? initialName);
  const [emoji, setEmoji] = useState(category?.emoji ?? "");
  const [group, setGroup] = useState(category?.groupId ?? groupId);
  const colorRole = category?.colorRole ?? doc.categoryGroups.find((candidate) => candidate.id === group)?.colorRole ?? "other";
  const color = subcategoryColor({ id, emoji: emoji || undefined, colorRole, groupId: group }, doc.categoryGroups);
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
    onNotify?.(`${category?.name ?? "La subcategoría"} se fusionó con ${target.name}: ${result.moved} ${result.moved === 1 ? "movimiento pasó" : "movimientos pasaron"}.`, true);
    onDone();
  };
  // Cuántas veces se usó: antes de renombrarla o retirarla, se sabe qué toca.
  // Un gasto repartido también la usa: sin contarlo se ofrecía retirarla, y no se podía ni eso ni fusionarla.
  const uses = id ? doc.movements.filter((movement) => movement.deletedAt == null && "categoryId" in movement
    && (movement.categoryId === id || (movement.kind === "expense" && movement.splits?.some((part) => part.categoryId === id)))).length : 0;
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    /* Con un destino elegido, el botón de abajo fusiona: antes guardaba, cerraba
       la hoja y la fusión se perdía sin decirlo (T-66). */
    if (target) { merge(); return; }
    if (!name.trim()) { setError("Escribe un nombre para la subcategoría."); return; }
    const ok = store.upsertCategory({ id: id ?? `cat-${Date.now().toString(36)}`, name: name.trim(), emoji: emoji || undefined, colorRole, groupId: group || undefined });
    if (!ok) { setError(store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez."); return; }
    onDone();
  };
  return (
    <form ref={form} className="panel-form house-detail" onSubmit={save} noValidate>
      {category && usedMinor > 0 && (
        <section className="category-now is-row" aria-label="Gasto de este ciclo">
          <span className="category-now-figure"><span><strong><Cifra texto={formatMoney(usedMinor, currency)} /></strong> este ciclo</span></span>
          <button type="button" className="button-secondary" onClick={onExpenses}>Ver gastos</button>
        </section>
      )}
      <IconField value={emoji} onChange={setEmoji} label="Ícono de la subcategoría" color={color} name={name}>
      <label className={`field ${error ? "is-error" : ""}`}><span>Nombre</span>
        <input ref={input} autoFocus={!id} value={name} onChange={(event) => { setName(event.target.value); setError(undefined); }} placeholder="Ej. Comer fuera"
          aria-invalid={Boolean(error)} aria-describedby={error ? "category-name-error" : undefined} />
        <FieldError id="category-name-error">{error}</FieldError>
      </label>
      </IconField>
      <div className="field category-group-field"><span>Categoría</span>
        <Select value={group} onChange={setGroup} ariaLabel="Categoría de la subcategoría" options={groups.map((candidate) => ({ value: candidate.id, label: candidate.name, color: categoryColor(candidate) }))} />
      </div>
      <HojaPie><button className="button-primary" type="submit">{target ? "Fusionar" : "Guardar"}</button></HojaPie>
      {/* Fase 7: con movimientos ya no se queda trabada: se fusiona con otra y
          todo lo suyo (gastos, repartos, fijos, reglas, presupuesto) pasa allá. */}
      {id && uses > 0 && (
        <div className="category-merge">
          <div className="field"><span>Fusionar con otra subcategoría</span>
            <Select value={mergeInto} onChange={(value) => setMergeInto(value === SIN_FUSION ? "" : value)} ariaLabel="Subcategoría que recibe sus movimientos" placeholder="Subcategoría de destino"
              options={[...(target ? [{ value: SIN_FUSION, label: "Sin fusionar" }] : []), ...others.map((candidate) => ({ value: candidate.id, label: candidate.name, emoji: candidate.emoji }))]} />
          </div>
          <p className="detail-note">{target ? `${uses === 1 ? "Su movimiento pasa" : `Sus ${uses} movimientos pasan`} a ${target.name} y esta subcategoría se retira. ` : ""}Incluye sus pagos fijos y reglas automáticas. Se puede deshacer.</p>
        </div>
      )}
      {id && uses === 0 && (confirming
        ? <InlineDeleteConfirmation ariaLabel={`Confirmar retiro de la subcategoría ${category?.name ?? ""}`} title="¿Retirar la subcategoría?" detail="Deja de aparecer en tu plan y al registrar."
            confirmLabel="Retirar" onCancel={() => { setConfirming(false); window.requestAnimationFrame(() => trigger.current?.focus()); }} onConfirm={() => { if (store.removeCategory(id)) { onDone(); publishAviso({ message: `${category?.name ?? "Subcategoría"}: subcategoría retirada.`, undo: true }); } else return motivoDelRechazo("No se pudo retirar la subcategoría."); }} />
        : <button ref={trigger} type="button" className="button-secondary" onClick={() => setConfirming(true)}>Retirar la subcategoría</button>)}
    </form>
  );
}
