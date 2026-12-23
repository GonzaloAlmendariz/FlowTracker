/* Ajustes › Categorías, por grupo (Gonzalo, 2026-09-26).
 *
 * Los grupos y sus categorías en una sola vista: cada grupo es una tarjeta
 * con sus categorías como fichas. Tocar un grupo o una ficha abre su propia
 * hoja para renombrar, cambiar el emoji, mover de grupo o retirar. El grupo
 * «Casa» (lo que pones para la casa) se ve aparte: no entra al reparto. */
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { IconAdd } from "../visual-kit/icons";
import type { ProfileDocument } from "../data/model";
import { store, useStore } from "../state/useStore";
import { categoryColor } from "../visual-kit/categoryVisual";
import { DetailSheet } from "./TaskPrimitives";
import { EmojiField } from "./EmojiField";
import { Select } from "./Select";
import { FieldError } from "./FormFeedback";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { suggestedCategories, type SuggestedGroup } from "../data/categorySeeds";
import { HOUSE_GROUP_ID } from "../data/groupPlan";
import { addMonths, financialMonthKeyOf, todayISO } from "../data/dates";
import { monthLabelShort } from "../data/format";
import { formatMoney } from "../data/money";
import { displayTransactions, type DisplayTx } from "../state/display";
import { categoryReading } from "../data/readings";
import { categoryLimitOn } from "../data/selectors";
import { currentCycleKey } from "../data/limits";
import { CategoryExpenses, CategoryLimitForm, limitNote } from "./SpendLimits";
import { Glifo } from "./Glifo";
import { Medidor } from "./Medidor";

const live = <T extends { deletedAt?: number; archived?: boolean }>(item: T) => item.deletedAt == null && !item.archived;

type Sheet =
  | { kind: "suggested" }
  | { kind: "group"; id?: string }
  | { kind: "category"; id?: string; groupId: string; step?: "expenses" | "limit" };

/* Arrastrar para ordenar y para mover entre grupos (microinteracciones P1,
 * aprobada 2026-12-12). Con ratón empieza al moverse 5 px con el botón
 * apretado; con el dedo, al mantener presionado 300 ms (antes de eso la
 * página se desplaza como siempre). La ficha se levanta, una marca dice dónde
 * caerá y al soltar se guarda en un solo paso, con su Deshacer. Mover de
 * grupo sin arrastrar sigue en la hoja de la categoría («Grupo»). */
type Arrastre = { id: string; label: string; x: number; y: number; dx: number; dy: number; w: number; h: number; over: { groupId: string; index: number } | null };

function useArrastre(onDrop: (id: string, groupId: string, index: number) => void) {
  const [drag, setDrag] = useState<Arrastre | null>(null);
  const moved = useRef(false);
  const start = (event: React.PointerEvent<HTMLElement>, id: string) => {
    if (event.button !== 0) return;
    const chip = event.currentTarget;
    const rect = chip.getBoundingClientRect();
    const origin = { x: event.clientX, y: event.clientY };
    const touch = event.pointerType !== "mouse";
    let active = false;
    let current: Arrastre | null = null;
    let timer = 0;
    const where = (x: number, y: number): Arrastre["over"] => {
      const group = document.elementsFromPoint(x, y).map((el) => (el as HTMLElement).closest<HTMLElement>("[data-drop-group]")).find(Boolean);
      if (!group) return null;
      const chips = [...group.querySelectorAll<HTMLElement>("[data-cat]")].filter((el) => el.dataset.cat !== id);
      let index = chips.length;
      for (let i = 0; i < chips.length; i++) {
        const r = chips[i]!.getBoundingClientRect();
        const sameRow = y >= r.top - 6 && y <= r.bottom + 6;
        /* En filas de ancho entero manda la altura; lado a lado, el costado. */
        const before = r.width > group.clientWidth * .6 ? y < r.top + r.height / 2 : (sameRow && x < r.left + r.width / 2) || y < r.top - 6;
        if (before) { index = i; break; }
      }
      return { groupId: group.dataset.dropGroup!, index };
    };
    const begin = (x: number, y: number) => {
      active = true;
      moved.current = true;
      chip.setPointerCapture?.(event.pointerId);
      current = { id, label: chip.querySelector(".category-chip-name")?.textContent ?? chip.textContent ?? "", x, y, dx: origin.x - rect.left, dy: origin.y - rect.top, w: rect.width, h: rect.height, over: where(x, y) };
      setDrag(current);
    };
    const blockScroll = (e: TouchEvent) => { if (active) e.preventDefault(); };
    const move = (e: PointerEvent) => {
      const far = Math.hypot(e.clientX - origin.x, e.clientY - origin.y);
      if (!active) {
        if (touch) { if (far > 8) cleanup(); return; }
        if (far > 5) begin(e.clientX, e.clientY);
        return;
      }
      current = { ...current!, x: e.clientX, y: e.clientY, over: where(e.clientX, e.clientY) };
      setDrag(current);
    };
    const up = () => {
      if (active && current?.over) onDrop(id, current.over.groupId, current.over.index);
      cleanup();
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", cleanup);
      document.removeEventListener("touchmove", blockScroll);
      setDrag(null);
      /* El clic que llega justo después de soltar no abre la hoja. */
      window.setTimeout(() => { moved.current = false; }, 0);
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", cleanup);
    document.addEventListener("touchmove", blockScroll, { passive: false });
    if (touch) timer = window.setTimeout(() => begin(origin.x, origin.y), 300);
  };
  return { drag, start, wasDrag: () => moved.current };
}

export function CategoryBoard({ doc, readDoc = doc, onNotify, currency = "PEN", transactions = [], onEdit }: {
  doc: ProfileDocument;
  /** El mismo libro ya en una sola moneda, para leer lo gastado. */
  readDoc?: ProfileDocument;
  onNotify?: (message: string, undo?: boolean) => void;
  currency?: string;
  transactions?: readonly DisplayTx[];
  onEdit?: (transaction: DisplayTx) => void;
}) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  // Casa al final: no entra al reparto.
  const groups = doc.categoryGroups.filter(live).sort((a, b) => Number(a.id === HOUSE_GROUP_ID) - Number(b.id === HOUSE_GROUP_ID) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const categories = doc.categories.filter(live).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const known = new Set(groups.map((group) => group.id));
  const orphans = categories.filter((category) => !category.groupId || !known.has(category.groupId));
  const household = useStore().registry.profiles.some((profile) => profile.id === doc.profileId && profile.kind === "shared");
  const suggested = suggestedCategories(doc, household);
  const { drag, start, wasDrag } = useArrastre((id, groupId, index) => {
    const ids = categories.filter((category) => category.groupId === groupId && category.id !== id).map((category) => category.id);
    ids.splice(index, 0, id);
    const moving = categories.find((category) => category.id === id);
    const before = categories.filter((category) => category.groupId === groupId).map((category) => category.id).join();
    if (moving?.groupId === groupId && before === ids.join()) return;
    if (store.reorderCategories(groupId, ids)) {
      const group = groups.find((candidate) => candidate.id === groupId);
      onNotify?.(moving?.groupId === groupId ? `${moving?.name ?? "Categoría"}: nuevo orden.` : `${moving?.name ?? "Categoría"} pasó a ${group?.name ?? "otro grupo"}.`, true);
    }
  });

  /* Lo gastado en el ciclo de hoy y el límite de cada categoría, a la vista
     donde se ordenan (2026-12-23): antes había que buscarlos en Inicio. */
  const cycle = currentCycleKey(doc);
  const spent = useMemo(() => new Map(categoryReading(readDoc, cycle, "expense", currency, todayISO()).rows.map((row) => [row.id, Math.max(0, row.amountMinor)])), [readDoc, cycle, currency]);
  const tools = (groups.length > 0 || orphans.length === 0 || suggested.length > 0) && <div className="house-budget-tools category-board-tools">
    {(groups.length > 0 || orphans.length === 0) && <button type="button" className="button-secondary" onClick={() => setSheet({ kind: "group" })} aria-haspopup="dialog"><IconAdd size={15} aria-hidden="true" /> Nuevo grupo</button>}
    {suggested.length > 0 && <button type="button" className="button-secondary" onClick={() => setSheet({ kind: "suggested" })} aria-haspopup="dialog">Categorías sugeridas</button>}
  </div>;
  const chipBody = (category: ProfileDocument["categories"][number]) => {
    const limitMinor = categoryLimitOn(category, cycle);
    const usedMinor = spent.get(category.id) ?? 0;
    const over = usedMinor > limitMinor;
    return <>
      <span className="ficha" aria-hidden="true"><Glifo emoji={category.emoji} fallback="•" /></span>
      <span className="category-chip-name">{category.name}</span>
      {limitMinor === 0 && usedMinor > 0 && <span className="category-chip-limit">{formatMoney(usedMinor, currency)}</span>}
      {limitMinor > 0 && <>
        <span className={`category-chip-limit${over ? " is-over" : ""}`}>{usedMinor > 0 ? `${formatMoney(usedMinor, currency)} de ${formatMoney(limitMinor, currency).replace(/^\D+/, "")}` : `Límite ${formatMoney(limitMinor, currency).replace(/^\D+/, "")}`}</span>
        <Medidor spent={usedMinor} total={limitMinor} color={categoryColor(category)} />
      </>}
    </>;
  };

  return (
    <div className={`category-board${drag ? " is-dragging" : ""}`}>
      {tools}
      {groups.map((group) => {
        const members = categories.filter((category) => category.groupId === group.id);
        const groupSpent = members.reduce((sum, category) => sum + (spent.get(category.id) ?? 0), 0);
        const house = group.id === HOUSE_GROUP_ID;
        const marker = drag?.over?.groupId === group.id ? drag.over.index : -1;
        const visibles = members.filter((category) => category.id !== drag?.id);
        return (
          <section key={group.id} className={`house-card category-board-group ${house ? "is-house" : ""} ${marker >= 0 ? "is-drop" : ""}`.replace(/\s+/g, " ").trim()} data-drop-group={house ? undefined : group.id}>
            <div className="category-board-top">
              <button type="button" className="category-board-head" onClick={() => setSheet({ kind: "group", id: group.id })} aria-haspopup="dialog" aria-label={`Editar el grupo ${group.name}`}>
                <span className="house-glyph" style={{ "--tono": categoryColor(group) } as CSSProperties} aria-hidden="true"><Glifo emoji={group.emoji} fallback="•" /></span>
                <span className="category-board-name"><b>{group.name}</b><small>{house ? "Aporte a la casa, fuera del reparto" : members.length === 0 ? "Sin categorías" : `${members.length} ${members.length === 1 ? "categoría" : "categorías"}`}</small></span>
                {groupSpent > 0 && <span className="category-board-spent"><b>{formatMoney(groupSpent, currency)}</b><small>este ciclo</small></span>}
              </button>
              {!house && <button type="button" className="category-board-add" onClick={() => setSheet({ kind: "category", groupId: group.id })} aria-haspopup="dialog" aria-label={`Nueva categoría en ${group.name}`}><IconAdd size={16} aria-hidden="true" /></button>}
            </div>
            {!house && (members.length > 0 || drag) && (
              <div className="category-board-chips">
                {members.map((category) => {
                  const index = visibles.indexOf(category);
                  return (
                    <Fragment key={category.id}>
                      {marker >= 0 && index === marker && <span className="category-drop-mark" aria-hidden="true" />}
                      <button type="button" data-cat={category.id} className={`category-fila${drag?.id === category.id ? " is-lifted-source" : ""}`} style={{ "--tono": categoryColor(category) } as CSSProperties}
                        onPointerDown={(event) => start(event, category.id)}
                        onClick={() => { if (!wasDrag()) setSheet({ kind: "category", id: category.id, groupId: group.id }); }}
                        onContextMenu={(event) => event.preventDefault()}
                        data-name={category.name} aria-haspopup="dialog">
                        {chipBody(category)}
                      </button>
                    </Fragment>
                  );
                })}
                {marker >= 0 && marker >= visibles.length && <span className="category-drop-mark" aria-hidden="true" />}
              </div>
            )}
          </section>
        );
      })}
      {orphans.length > 0 && (
        <section className="house-card category-board-group">
          <header className="house-section-head">
            <h2>{groups.length ? "Sin grupo" : `${orphans.length} ${orphans.length === 1 ? "categoría" : "categorías"}`}</h2>
            {!groups.length && <button type="button" className="button-secondary house-cap" onClick={() => setSheet({ kind: "group" })} aria-haspopup="dialog">Nuevo grupo</button>}
          </header>
          <div className="category-board-chips">
            {orphans.map((category) => (
              <button key={category.id} type="button" data-cat={category.id} className={`category-fila${drag?.id === category.id ? " is-lifted-source" : ""}`} style={{ "--tono": categoryColor(category) } as CSSProperties}
                onPointerDown={(event) => start(event, category.id)}
                onClick={() => { if (!wasDrag()) setSheet({ kind: "category", id: category.id, groupId: "" }); }}
                data-name={category.name} aria-haspopup="dialog">{chipBody(category)}</button>
            ))}
          </div>
        </section>
      )}
      {drag && createPortal(
        <span className="house-chip is-pick category-drag-ghost" aria-hidden="true"
          style={{ left: drag.x - drag.dx, top: drag.y - drag.dy, width: drag.w, height: drag.h }}>{drag.label}</span>,
        document.body
      )}

      <DetailSheet open={Boolean(sheet)} full={sheet?.kind === "suggested" || (sheet?.kind === "category" && sheet.step != null)} title={sheetTitle(doc, sheet)} onClose={() => setSheet(null)}
        action={sheet?.kind === "category" && sheet.step ? <button type="button" className="button-secondary limit-back" onClick={() => setSheet({ ...sheet, step: undefined })}>Ver categoría</button> : undefined}>
        {sheet?.kind === "suggested" && <SuggestedForm groups={suggested} onDone={() => setSheet(null)} onNotify={onNotify} />}
        {sheet?.kind === "group" && <GroupForm doc={doc} id={sheet.id} onDone={() => setSheet(null)} />}
        {sheet?.kind === "category" && sheet.id && sheet.step === "expenses" && <CategoryExpenses doc={doc} readDoc={readDoc} categoryId={sheet.id} currency={currency} transactions={transactions}
          onEdit={onEdit ? (transaction) => { setSheet(null); onEdit(transaction); } : undefined} onLimit={() => setSheet({ ...sheet, step: "limit" })} />}
        {sheet?.kind === "category" && sheet.id && sheet.step === "limit" && <CategoryLimitForm doc={doc} readDoc={readDoc} categoryId={sheet.id} currency={currency}
          onDone={(message) => { setSheet({ ...sheet, step: undefined }); onNotify?.(message, true); }} />}
        {sheet?.kind === "category" && !sheet.step && <CategoryForm usedMinor={sheet.id ? spent.get(sheet.id) ?? 0 : 0} onStep={(step) => setSheet({ ...sheet, step })} doc={doc} id={sheet.id} groupId={sheet.groupId} onDone={() => setSheet(null)} onNotify={onNotify} currency={currency} />}
      </DetailSheet>
    </div>
  );
}

const sheetTitle = (doc: ProfileDocument, sheet: Sheet | null) => {
  if (!sheet) return "";
  if (sheet.kind === "suggested") return "Categorías sugeridas";
  if (sheet.kind === "group") return sheet.id ? doc.categoryGroups.find((group) => group.id === sheet.id)?.name ?? "Grupo" : "Nuevo grupo";
  const name = sheet.id ? doc.categories.find((category) => category.id === sheet.id)?.name ?? "Categoría" : "Nueva categoría";
  return sheet.step === "limit" ? `Límite de ${name}` : name;
};

/* Las de fábrica que este libro no tiene (Gonzalo, 2026-12-22). Nada viene
 * marcado: a quien ya ordenó sus categorías no se le suma ninguna sola. */
function SuggestedForm({ groups, onDone, onNotify }: { groups: SuggestedGroup[]; onDone: () => void; onNotify?: (message: string, undo?: boolean) => void }) {
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [error, setError] = useState<string>();
  const toggle = (id: string) => setChosen((current) => (current.includes(id) ? current.filter((other) => other !== id) : [...current, id]));
  const count = `${chosen.length} ${chosen.length === 1 ? "categoría" : "categorías"}`;
  const add = () => {
    if (!store.addSuggestedCategories(chosen)) { setError(store.getSnapshot().notice?.message ?? "No se pudieron agregar."); return; }
    onNotify?.(chosen.length === 1 ? "1 categoría agregada." : `${count} agregadas.`, true);
    onDone();
  };
  return (
    <div className="panel-form house-detail category-suggested">
      {groups.map((group) => (
        <section key={group.id} aria-label={group.name}>
          <h3><Glifo emoji={group.emoji} antes />{group.name}</h3>
          <div className="category-board-chips">
            {group.categories.map((category) => (
              <button key={category.id} type="button" className="house-chip is-pick" aria-pressed={chosen.includes(category.id)} onClick={() => toggle(category.id)}><Glifo emoji={category.emoji} antes />{category.name}</button>
            ))}
          </div>
        </section>
      ))}
      <footer>
        <FieldError id="category-suggested-error">{error}</FieldError>
        <button type="button" className="button-primary" disabled={chosen.length === 0} onClick={add}>{chosen.length === 0 ? "Agregar" : `Agregar ${count}`}</button>
      </footer>
    </div>
  );
}

function GroupForm({ doc, id, onDone }: { doc: ProfileDocument; id?: string; onDone: () => void }) {
  const group = id ? doc.categoryGroups.find((candidate) => candidate.id === id) : undefined;
  const [name, setName] = useState(group?.name ?? "");
  const [emoji, setEmoji] = useState(group?.emoji ?? "");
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
    const ok = store.upsertCategoryGroup({ id: id ?? `pg-${Date.now().toString(36)}`, name: name.trim(), emoji: emoji || undefined });
    if (!ok) { setError(store.getSnapshot().notice?.message ?? "No se pudo guardar."); return; }
    onDone();
  };
  return (
    <form ref={form} className="panel-form house-detail" onSubmit={save} noValidate>
      <label className={`field ${error ? "is-error" : ""}`}><span>Nombre del grupo</span>
        <input ref={input} autoFocus value={name} onChange={(event) => { setName(event.target.value); setError(undefined); }} placeholder="Ej. Disfrutar"
          aria-invalid={Boolean(error)} aria-describedby={error ? "group-name-error" : undefined} />
        <FieldError id="group-name-error">{error}</FieldError>
      </label>
      <EmojiField value={emoji} onChange={setEmoji} label="Emoji del grupo" />
      <button className="button-primary" type="submit">Guardar</button>
      {id && id !== HOUSE_GROUP_ID && (confirming
        ? <InlineDeleteConfirmation ariaLabel={`Confirmar retiro del grupo ${group?.name ?? ""}`} title="¿Retirar el grupo?" detail="Deja de aparecer en tu plan y al registrar."
            confirmLabel="Retirar" onCancel={() => { setConfirming(false); window.requestAnimationFrame(() => trigger.current?.focus()); }} onConfirm={() => { if (store.removeCategoryGroup(id)) onDone(); }} />
        : <button ref={trigger} type="button" className="button-secondary" disabled={!empty} onClick={() => setConfirming(true)}>
            {empty ? "Retirar el grupo" : "Para retirarlo, mueve antes sus categorías"}
          </button>)}
    </form>
  );
}

function CategoryForm({ usedMinor, onStep, doc, id, groupId, onDone, onNotify, currency }: { usedMinor: number; onStep: (step: "expenses" | "limit") => void; doc: ProfileDocument; id?: string; groupId: string; onDone: () => void; onNotify?: (message: string, undo?: boolean) => void; currency: string }) {
  const category = id ? doc.categories.find((candidate) => candidate.id === id) : undefined;
  const [name, setName] = useState(category?.name ?? "");
  const [emoji, setEmoji] = useState(category?.emoji ?? "");
  const [group, setGroup] = useState(category?.groupId ?? groupId);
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
    const ok = store.upsertCategory({ id: id ?? `cat-${Date.now().toString(36)}`, name: name.trim(), emoji: emoji || undefined, groupId: group || undefined });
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
          {limitMinor > 0 && <Medidor spent={usedMinor} total={limitMinor} color={categoryColor(category)} />}
          <div className="category-now-actions">
            {usedMinor > 0 && <button type="button" className="button-secondary" onClick={() => onStep("expenses")}>Ver gastos</button>}
            <button type="button" className="button-secondary" onClick={() => onStep("limit")}>{limitMinor > 0 || category.budgetNext ? "Editar límite" : "Poner límite"}</button>
          </div>
        </section>
      )}
      {id && uses > 0 && <CategoryHistory doc={doc} categoryId={id} currency={currency} />}
      <label className={`field ${error ? "is-error" : ""}`}><span>Nombre</span>
        <input ref={input} autoFocus={!id} value={name} onChange={(event) => { setName(event.target.value); setError(undefined); }} placeholder="Ej. Comer fuera"
          aria-invalid={Boolean(error)} aria-describedby={error ? "category-name-error" : undefined} />
        <FieldError id="category-name-error">{error}</FieldError>
      </label>
      <EmojiField value={emoji} onChange={setEmoji} label="Emoji de la categoría" />
      <div className="field"><span>Grupo</span>
        <Select value={group} onChange={setGroup} ariaLabel="Grupo de la categoría" options={groups.map((candidate) => ({ value: candidate.id, label: candidate.name, emoji: candidate.emoji }))} />
      </div>
      <button className="button-primary" type="submit">Guardar</button>
      {/* Fase 7: con movimientos ya no se queda trabada: se fusiona con otra y
          todo lo suyo (gastos, repartos, fijos, reglas, presupuesto) pasa allá. */}
      {id && uses > 0 && (
        <div className="category-merge">
          <div className="field"><span>Fusionar con otra categoría</span>
            <Select value={mergeInto} onChange={setMergeInto} ariaLabel="Categoría que recibe sus movimientos" placeholder="Elige a cuál pasan…"
              options={others.map((candidate) => ({ value: candidate.id, label: candidate.name, emoji: candidate.emoji }))} />
          </div>
          {target && <button type="button" className="button-secondary" onClick={merge}>Pasar {uses === 1 ? "su movimiento" : `sus ${uses} movimientos`} a {target.name} y retirarla</button>}
          <p className="detail-note">También pasan sus fijos, sus reglas automáticas y su presupuesto. Se puede deshacer.</p>
        </div>
      )}
      {id && uses === 0 && (confirming
        ? <InlineDeleteConfirmation ariaLabel={`Confirmar retiro de la categoría ${category?.name ?? ""}`} title="¿Retirar la categoría?" detail="Deja de aparecer en tu plan y al registrar."
            confirmLabel="Retirar" onCancel={() => { setConfirming(false); window.requestAnimationFrame(() => trigger.current?.focus()); }} onConfirm={() => { if (store.removeCategory(id)) onDone(); }} />
        : <button ref={trigger} type="button" className="button-secondary" onClick={() => setConfirming(true)}>Retirar la categoría</button>)}
    </form>
  );
}

/* Fase 7: los últimos 12 ciclos de una categoría, en una lista con su barra.
 * Cuenta la parte que le toca de un gasto repartido y resta las devoluciones. */
function CategoryHistory({ doc, categoryId, currency }: { doc: ProfileDocument; categoryId: string; currency: string }) {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const current = financialMonthKeyOf(todayISO(), startDay);
  const months = Array.from({ length: 12 }, (_, i) => addMonths(`${current}-01`, i - 11).slice(0, 7));
  const byMonth = new Map(months.map((key) => [key, 0]));
  for (const t of displayTransactions(doc)) {
    if (t.type !== "expense" || t.currency !== currency) continue;
    const part = t.splits?.length
      ? t.splits.filter((x) => x.categoryId === categoryId).reduce((sum, x) => sum + x.amountMinor, 0)
      : t.categoryId === categoryId ? Math.round(t.amount * 100) : 0;
    if (!part) continue;
    const key = financialMonthKeyOf(t.date, startDay);
    if (byMonth.has(key)) byMonth.set(key, byMonth.get(key)! + (t.refund ? -part : part));
  }
  const values = months.map((key) => ({ key, minor: byMonth.get(key) ?? 0 }));
  const max = Math.max(1, ...values.map((v) => v.minor));
  const active = values.filter((v) => v.minor > 0);
  const average = active.length ? Math.round(active.reduce((sum, v) => sum + v.minor, 0) / active.length) : 0;
  return (
    <section className="category-history" aria-label="Últimos 12 ciclos">
      <p className="category-history-head"><b>Últimos 12 ciclos</b><small>promedio {formatMoney(average, currency)} en los meses con gasto</small></p>
      <ol>
        {values.map((v) => (
          <li key={v.key} className={v.key === current ? "is-current" : undefined}>
            <span>{monthLabelShort(v.key)}</span>
            <i aria-hidden="true"><em style={{ width: `${Math.max(0, (v.minor / max) * 100)}%` }} /></i>
            <b>{v.minor ? formatMoney(v.minor, currency) : "—"}</b>
          </li>
        ))}
      </ol>
    </section>
  );
}
