/* Categorías, por grupo (Gonzalo, 2026-09-26; buscador, filtros y color, 2026-12-23).
 *
 * Los grupos y sus categorías en una sola vista: cada grupo es una tarjeta
 * con sus categorías como fichas. Tocar un grupo o una ficha abre su propia
 * hoja para renombrar, cambiar el ícono y el color, mover de grupo o retirar. El grupo
 * «Casa» (lo que pones para la casa) se ve aparte: no entra al reparto. */
import { Fragment, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { IconAdd, IconConfirmed } from "../visual-kit/icons";
import type { ProfileDocument } from "../data/model";
import { store, useStore } from "../state/useStore";
import { categoryColor, categoryShades } from "../visual-kit/categoryVisual";
import { DetailSheet } from "./TaskPrimitives";
import { FieldError } from "./FormFeedback";
import { suggestedCategories, type SuggestedGroup } from "../data/categorySeeds";
import { HOUSE_GROUP_ID } from "../data/groupPlan";
import { todayISO } from "../data/dates";
import { sharePercentLabel } from "../data/format";
import { formatMoney } from "../data/money";
import type { DisplayTx } from "../state/display";
import { categoryReading } from "../data/readings";
import { categoryLimitOn, normalizeForMatch } from "../data/selectors";
import { currentCycleKey, limitLevel } from "../data/limits";
import { CategoryExpenses, CategoryLimitForm } from "./SpendLimits";
import { CategoryForm, GroupForm } from "./CategoryForms";
import { EstadoTag } from "./EstadoTag";
import { FlowSearch } from "./FlowSearch";
import { Vacio } from "./Vacio";
import { Glifo } from "./Glifo";
import { Medidor } from "./Medidor";

const live = <T extends { deletedAt?: number; archived?: boolean }>(item: T) => item.deletedAt == null && !item.archived;

/* Un grupo largo muestra las primeras y abre el resto con «Ver más»: con las 69
 * de fábrica, la página del teléfono pasaba de cuatro mil píxeles. */
const FIRST = 6;

/* Con pocas categorías se ven todas de un vistazo: los filtros sólo empujaban la lista. */
const ENOUGH = 10;

type Filter = "all" | "spent" | "limit" | "unused";
const FILTERS: readonly (readonly [Filter, string])[] = [["all", "Todas"], ["spent", "Gasto este ciclo"], ["limit", "Con límite"], ["unused", "Sin movimientos"]];

/* En PC, dos grupos seguidos de una o dos categorías comparten renglón: cada uno
 * en su propia fila dejaba media tarjeta vacía. El que queda sin pareja va entero. */
export function halfCards(cards: readonly { id: string; size: number }[]): Set<string> {
  const small = (card?: { size: number }) => card != null && card.size > 0 && card.size <= 2;
  const out = new Set<string>();
  for (let i = 0; i < cards.length - 1; i++) {
    if (small(cards[i]) && small(cards[i + 1])) { out.add(cards[i].id).add(cards[i + 1].id); i++; }
  }
  return out;
}

/** Cuántas columnas llenan el último renglón, o casi, sin pasar de `most`. */
export const columnsFor = (count: number, most: number): number => {
  if (count <= most) return Math.max(1, count);
  const gap = (columns: number) => (columns - (count % columns)) % columns;
  return [most, most - 1].reduce((best, columns) => (gap(columns) < gap(best) ? columns : best));
};

type Sheet =
  | { kind: "add" }
  | { kind: "suggested" }
  | { kind: "group"; id?: string }
  | { kind: "category"; id?: string; groupId: string; name?: string; step?: "expenses" | "limit" };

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
  const reading = useMemo(() => categoryReading(readDoc, cycle, "expense", currency, todayISO()), [readDoc, cycle, currency]);
  const spent = useMemo(() => new Map(reading.rows.map((row) => [row.id, Math.max(0, row.amountMinor)])), [reading]);
  const used = useMemo(() => {
    const ids = new Set<string>();
    for (const movement of doc.movements) {
      if (movement.deletedAt != null || movement.kind !== "expense") continue;
      if (movement.categoryId) ids.add(movement.categoryId);
      for (const split of movement.splits ?? []) if (split.categoryId) ids.add(split.categoryId);
    }
    return ids;
  }, [doc.movements]);
  const passes = (category: ProfileDocument["categories"][number], kind: Filter) =>
    kind === "all" || (kind === "spent" ? (spent.get(category.id) ?? 0) > 0 : kind === "limit" ? categoryLimitOn(category, cycle) > 0 : !used.has(category.id));
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [opened, setOpened] = useState<readonly string[]>([]);
  const asked = normalizeForMatch(query);
  const narrowed = asked !== "" || filter !== "all";
  const groupName = new Map(groups.map((group) => [group.id, normalizeForMatch(group.name)]));
  const matches = (category: ProfileDocument["categories"][number]) => passes(category, filter)
    && (!asked || normalizeForMatch(category.name).includes(asked) || Boolean(category.groupId && groupName.get(category.groupId)?.includes(asked)));
  const ownable = categories.filter((category) => category.groupId !== HOUSE_GROUP_ID);
  const filterable = ownable.length > ENOUGH || narrowed;
  const total = ownable.filter(matches).length;
  const firstGroup = groups.find((group) => group.id !== HOUSE_GROUP_ID);
  const tools = <div className="category-board-tools">
    {ownable.length > 0 && <FlowSearch id="category-search" value={query} onChange={setQuery} label="Buscar una categoría o un grupo" placeholder="Buscar categoría" quietSummary
      resultText={narrowed ? `${total} ${total === 1 ? "categoría" : "categorías"}` : ""} />}
    <button type="button" className="category-board-plus" onClick={() => setSheet({ kind: "add" })} aria-haspopup="dialog" aria-label="Agregar una categoría o un grupo"><IconAdd size={18} aria-hidden="true" /></button>
    <div className="category-board-actions">
      {firstGroup && <button type="button" className="button-secondary" onClick={() => setSheet({ kind: "category", groupId: firstGroup.id })} aria-haspopup="dialog" aria-label="Nueva categoría"><IconAdd size={15} aria-hidden="true" /> Categoría</button>}
      <button type="button" className="button-secondary" onClick={() => setSheet({ kind: "group" })} aria-haspopup="dialog" aria-label="Nuevo grupo"><IconAdd size={15} aria-hidden="true" /> Grupo</button>
      {suggested.length > 0 && <button type="button" className="button-secondary" onClick={() => setSheet({ kind: "suggested" })} aria-haspopup="dialog" aria-label="Categorías sugeridas">Sugeridas</button>}
    </div>
    {filterable && <div className="category-board-filters" role="group" aria-label="Filtrar categorías">
      {FILTERS.map(([kind, label]) => {
        const count = ownable.filter((category) => passes(category, kind)).length;
        return <button key={kind} type="button" className="house-chip is-pick" aria-pressed={filter === kind} disabled={count === 0 && filter !== kind} onClick={(event) => { setFilter(kind); event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "center" }); }}>{label} <b>{count}</b></button>;
      })}
    </div>}
  </div>;
  const chipBody = (category: ProfileDocument["categories"][number]) => {
    const limitMinor = categoryLimitOn(category, cycle);
    const usedMinor = spent.get(category.id) ?? 0;
    const level = limitMinor > 0 ? limitLevel({ usedMinor, limitMinor }) : undefined;
    return <>
      <span className="ficha" aria-hidden="true"><Glifo emoji={category.emoji} fallback="•" /></span>
      <span className="category-chip-name">{category.name}</span>
      {limitMinor === 0 && usedMinor > 0 && <span className="category-chip-limit">{formatMoney(usedMinor, currency)}</span>}
      {limitMinor > 0 && <>
        <span className={`category-chip-limit${level === "over" ? " is-over" : ""}`}>{usedMinor > 0 ? `${formatMoney(usedMinor, currency)} de ${formatMoney(limitMinor, currency).replace(/^\D+/, "")}` : `Límite ${formatMoney(limitMinor, currency).replace(/^\D+/, "")}`}</span>
        <Medidor spent={usedMinor} total={limitMinor} color={categoryColor(category)} />
        {level === "over" ? <EstadoTag estado="excedido" /> : level === "near" ? <EstadoTag estado="por-exceder" /> : null}
      </>}
    </>;
  };

  const inGroup = (id: string) => categories.filter((category) => category.groupId === id);
  const visibleIn = (id: string) => (narrowed ? inGroup(id).filter(matches) : inGroup(id));
  const spentIn = (id: string) => inGroup(id).reduce((sum, category) => sum + (spent.get(category.id) ?? 0), 0);
  const shares = groups.map((group) => ({ id: group.id, name: group.name, emoji: group.emoji, colorRole: group.colorRole, minor: spentIn(group.id) })).filter((row) => row.minor > 0);
  const grouped = shares.reduce((sum, row) => sum + row.minor, 0);
  const shareOf = (minor: number) => (reading.totalMinor > 0 ? sharePercentLabel((minor / reading.totalMinor) * 100) : "");
  const tones = categoryShades(shares);
  const halves = halfCards(groups.filter((group) => !narrowed || visibleIn(group.id).length > 0).map((group) => ({ id: group.id, size: group.id === HOUSE_GROUP_ID ? 0 : visibleIn(group.id).length })));

  return (
    <div className={`category-board${drag ? " is-dragging" : ""}${narrowed ? " is-narrowed" : ""}`}>
      {!narrowed && grouped > 0 && <section className="house-card category-shares" aria-label="Gastos por grupo">
        <p><span><b>Gastos por grupo</b><small>Este ciclo</small></span><strong>{formatMoney(reading.totalMinor, currency)}</strong></p>
        <div className="category-shares-bar" role="img" aria-label={shares.map((row) => `${row.name}, ${shareOf(row.minor)}`).join("; ")}>
          {shares.map((row) => <i key={row.id} title={`${row.name}, ${shareOf(row.minor)}`} style={{ flexGrow: row.minor, "--tono": tones.get(row.id) } as CSSProperties}><Glifo emoji={row.emoji} /></i>)}
        </div>
      </section>}
      {tools}
      {groups.map((group) => {
        const members = inGroup(group.id);
        const shown = visibleIn(group.id);
        if (narrowed && shown.length === 0) return null;
        // Esconder una sola detrás de un botón ocupa lo mismo que mostrarla.
        const cut = !narrowed && shown.length > FIRST + 1;
        const open = opened.includes(group.id);
        const rows = cut && !open ? shown.slice(0, FIRST) : shown;
        const hidden = shown.slice(FIRST);
        const hiddenSpent = hidden.reduce((sum, category) => sum + (spent.get(category.id) ?? 0), 0);
        const groupSpent = spentIn(group.id);
        const house = group.id === HOUSE_GROUP_ID;
        const marker = drag?.over?.groupId === group.id ? drag.over.index : -1;
        const visibles = rows.filter((category) => category.id !== drag?.id);
        return (
          <section key={group.id} className={`house-card category-board-group ${house ? "is-house" : halves.has(group.id) ? "is-half" : ""} ${marker >= 0 ? "is-drop" : ""}`.replace(/\s+/g, " ").trim()} data-drop-group={house ? undefined : group.id}
            style={{ "--cols": columnsFor(rows.length, 4), "--cols-tableta": columnsFor(rows.length, 3) } as CSSProperties}>
            <div className="category-board-top">
              <button type="button" className="category-board-head" onClick={() => setSheet({ kind: "group", id: group.id })} aria-haspopup="dialog" aria-label={`Editar el grupo ${group.name}`}>
                <span className="house-glyph" style={{ "--tono": categoryColor(group) } as CSSProperties} aria-hidden="true"><Glifo emoji={group.emoji} fallback="•" /></span>
                <span className="category-board-name"><b>{group.name}</b><small>{house ? "Aporte a la casa, fuera del reparto" : members.length === 0 ? "Sin categorías" : `${narrowed && shown.length < members.length ? `${shown.length} de ` : ""}${members.length} ${members.length === 1 ? "categoría" : "categorías"}`}</small></span>
                {groupSpent > 0 && <span className="category-board-spent"><b>{formatMoney(groupSpent, currency)}</b><small>{shareOf(groupSpent)}</small></span>}
              </button>
              {!house && <button type="button" className="category-board-add" onClick={() => setSheet({ kind: "category", groupId: group.id })} aria-haspopup="dialog" aria-label={`Nueva categoría en ${group.name}`}><IconAdd size={16} aria-hidden="true" /></button>}
            </div>
            {!house && (members.length > 0 || drag) && (
              <div className="category-board-chips">
                {rows.map((category) => {
                  const index = visibles.indexOf(category);
                  return (
                    <Fragment key={category.id}>
                      {marker >= 0 && index === marker && <span className="category-drop-mark" aria-hidden="true" />}
                      <button type="button" data-cat={category.id} className={`category-fila${drag?.id === category.id ? " is-lifted-source" : ""}`} style={{ "--tono": categoryColor(category) } as CSSProperties}
                        onPointerDown={(event) => { if (!narrowed) start(event, category.id); }}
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
            {!house && cut && (
              <button type="button" className="button-secondary category-board-more" aria-expanded={open} aria-label={`${open ? "Ver menos" : `Ver ${hidden.length} más`} en ${group.name}`}
                onClick={() => setOpened(open ? opened.filter((id) => id !== group.id) : [...opened, group.id])}>
                {open ? "Ver menos" : `Ver ${hidden.length} más`}{!open && hiddenSpent > 0 && <small>{formatMoney(hiddenSpent, currency)}</small>}
              </button>
            )}
          </section>
        );
      })}
      {narrowed && total === 0 && <section className="house-card"><Vacio dibujo="buscar" title="Sin resultados" detail={asked ? `Ninguna categoría coincide con "${query.trim()}".` : "Ninguna categoría cumple este filtro."}
        actionLabel={asked && firstGroup ? `Crear "${query.trim()}"` : undefined} onAction={() => firstGroup && setSheet({ kind: "category", groupId: firstGroup.id, name: query.trim() })} secondary popup /></section>}
      {orphans.some(matches) && (
        <section className="house-card category-board-group" style={{ "--cols": 3, "--cols-tableta": 2 } as CSSProperties}>
          <header className="house-section-head">
            <h2>{groups.length ? "Sin grupo" : `${orphans.length} ${orphans.length === 1 ? "categoría" : "categorías"}`}</h2>
            {!groups.length && <button type="button" className="button-secondary house-cap" onClick={() => setSheet({ kind: "group" })} aria-haspopup="dialog">Nuevo grupo</button>}
          </header>
          <div className="category-board-chips">
            {orphans.filter(matches).map((category) => (
              <button key={category.id} type="button" data-cat={category.id} className={`category-fila${drag?.id === category.id ? " is-lifted-source" : ""}`} style={{ "--tono": categoryColor(category) } as CSSProperties}
                onPointerDown={(event) => { if (!narrowed) start(event, category.id); }}
                onClick={() => { if (!wasDrag()) setSheet({ kind: "category", id: category.id, groupId: "" }); }}
                data-name={category.name} aria-haspopup="dialog">{chipBody(category)}</button>
            ))}
          </div>
        </section>
      )}
      {drag && createPortal(
        <span className="house-chip is-pick category-drag-ghost" aria-hidden="true"
          style={{ left: drag.x - drag.dx, top: drag.y - drag.dy, width: drag.w, height: drag.h }}><Glifo emoji={doc.categories.find((category) => category.id === drag.id)?.emoji} fallback="•" />{drag.label}</span>,
        document.body
      )}

      <DetailSheet open={Boolean(sheet)} full={sheet?.kind === "suggested" || (sheet?.kind === "category" && sheet.step != null)} title={sheetTitle(doc, sheet)} onClose={() => setSheet(null)}
        action={sheet?.kind === "category" && sheet.step ? <button type="button" className="button-secondary limit-back" onClick={() => setSheet({ ...sheet, step: undefined })}>Ver categoría</button> : undefined}>
        {sheet?.kind === "add" && <div className="category-add-list">
          {firstGroup && <button type="button" onClick={() => setSheet({ kind: "category", groupId: firstGroup.id })}><span className="ficha" aria-hidden="true"><Glifo emoji="🏷️" /></span><b>Nueva categoría</b></button>}
          <button type="button" onClick={() => setSheet({ kind: "group" })}><span className="ficha" aria-hidden="true"><Glifo emoji="🗂️" /></span><b>Nuevo grupo</b></button>
          {suggested.length > 0 && <button type="button" onClick={() => setSheet({ kind: "suggested" })}><span className="ficha" aria-hidden="true"><Glifo emoji="✨" /></span><b>Categorías sugeridas</b><small>{suggested.reduce((sum, group) => sum + group.categories.length, 0)}</small></button>}
        </div>}
        {sheet?.kind === "suggested" && <SuggestedForm groups={suggested} onDone={() => setSheet(null)} onNotify={onNotify} />}
        {sheet?.kind === "group" && <GroupForm key={sheet.id ?? "nuevo"} doc={doc} id={sheet.id} onDone={() => setSheet(null)} />}
        {sheet?.kind === "category" && sheet.id && sheet.step === "expenses" && <CategoryExpenses doc={doc} readDoc={readDoc} categoryId={sheet.id} currency={currency} transactions={transactions}
          onEdit={onEdit ? (transaction) => { setSheet(null); onEdit(transaction); } : undefined} onLimit={() => setSheet({ ...sheet, step: "limit" })} />}
        {sheet?.kind === "category" && sheet.id && sheet.step === "limit" && <CategoryLimitForm doc={doc} readDoc={readDoc} categoryId={sheet.id} currency={currency}
          onDone={(message) => { setSheet({ ...sheet, step: undefined }); onNotify?.(message, true); }} />}
        {sheet?.kind === "category" && !sheet.step && <CategoryForm key={sheet.id ?? "nueva"} initialName={sheet.name} usedMinor={sheet.id ? spent.get(sheet.id) ?? 0 : 0} onStep={(step) => setSheet({ ...sheet, step })} doc={doc} id={sheet.id} groupId={sheet.groupId} onDone={() => setSheet(null)} onNotify={onNotify} currency={currency} />}
      </DetailSheet>
    </div>
  );
}

const sheetTitle = (doc: ProfileDocument, sheet: Sheet | null) => {
  if (!sheet) return "";
  if (sheet.kind === "add") return "Agregar";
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
  const whole = (group: SuggestedGroup) => group.categories.every((category) => chosen.includes(category.id));
  const toggleAll = (group: SuggestedGroup) => {
    const ids = group.categories.map((category) => category.id);
    setChosen(whole(group) ? chosen.filter((id) => !ids.includes(id)) : [...new Set([...chosen, ...ids])]);
  };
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
          <header><h3><Glifo emoji={group.emoji} antes />{group.name}</h3>
            <button type="button" className="button-secondary" aria-label={`${whole(group) ? "Quitar" : "Elegir"} todas las de ${group.name}`} onClick={() => toggleAll(group)}>{whole(group) ? "Quitar todas" : "Elegir todas"}</button></header>
          <div className="category-board-chips">
            {group.categories.map((category) => (
              <button key={category.id} type="button" className="house-chip is-pick" aria-pressed={chosen.includes(category.id)} onClick={() => toggle(category.id)}><Glifo emoji={category.emoji} antes /><span>{category.name}</span>{chosen.includes(category.id) ? <IconConfirmed size={16} aria-hidden="true" /> : <IconAdd size={16} aria-hidden="true" />}</button>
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
