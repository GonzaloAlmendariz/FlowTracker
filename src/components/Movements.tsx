/* Movimientos: el registro único (identidad 4.1.0, ADR-0011).
 *
 * Ingresos y Gastos eran dos destinos con la misma forma —lista, categorías,
 * recurrentes— para dos tipos de un solo libro, que el modelo unifica desde
 * ADR-0003. Aquí vuelven a ser una lista: el tipo es una pestaña (con hash,
 * así sobrevive a recargar), y la cuenta o tarjeta y la búsqueda son filtros.
 * Categorías y recurrentes se fueron a Plan. */

import { useEsperaAlConfirmar } from "../lib/salida";
import { startTransition, useEffect, useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { amountsLabel, categoryFilterMatcher, highlightWords, movementMatcher, movementTotals } from "../state/movementSearch";
import { compareISO, porMomento } from "../data/dates";
import type { HouseSpendTotal } from "../data/houseInsight";
import { HOUSE_SPEND_CATEGORY_ID } from "../data/houseSpending";
import { Select } from "./Select";
import { DateField } from "./DateField";
import { countsInCategory, type DisplayCategory, type DisplayCategoryGroup, type DisplayTx } from "../state/display";
import { DomainPanel } from "./ProductPrimitives";
import { FlowSearch } from "./FlowSearch";
import { TransactionList } from "./TransactionList";
import { IconDelete, IconFilter, IconSelectMany } from "../visual-kit/icons";
import { NAVIGATION } from "../navigation";
import { DetailSheet } from "./TaskPrimitives";
import { dayMonthLabel } from "../data/format";
import { useCoincide } from "../lib/viewport";
import { MovementAside, MovementTally, type SortKey, sortMovements, MovementsTableHead } from "./MovementsDesk";
import { HojaPie } from "./HojaPie";

export type MovementsTab = "todos" | "gastos" | "ingresos" | "reembolsos";

/** Con qué filtros se abre la lista cuando se llega desde otra pantalla. */
export interface MovementsFilter { categoryId?: string; source?: string; history?: boolean; query?: string }

/* Un pedido (buscar, abrir filtrado) se atiende una vez. La lista se vuelve a
   montar en cada visita: sin esto, tras usar «Buscar» una vez, el teclado se
   abría solo cada vez que entrabas a Movimientos. */
let searchServed = 0;
let filterServed = 0;

const effect = (tx: DisplayTx) => (tx.refund ? -tx.amount : tx.amount);

/** Cuántas filas se pintan buscando en todo el historial. Una lista de miles no
 *  se lee: se afina el filtro. */
const HISTORY_ROW_CAP = 300;
/** Las que se dibujan al entrar, antes que el resto. */
const FIRST_ROWS = 20;
/** Cuántas se agregan cada vez hasta completar la lista. */
const ROWS_STEP = 70;

/* El mismo lector que al registrar: «12,50» es doce con cincuenta y «1,500»
   mil quinientos. Antes borraba las comas y «12,50» filtraba desde 1 250. */
const parseAmount = (value: string): number | null => {
  const minor = parseMoneyToMinor(value, "PEN");
  return minor != null && minor >= 0 ? minor / 100 : null;
};

const VACIO: Record<string, string> = { gastos: "gastos", ingresos: "ingresos", reembolsos: "reembolsos" };

export function MovementsView({ tab, transactions, allTransactions, categories, archivedToo = categories, categoryGroups = [], onEdit, onDelete, onRepeat, canRepeat, onBulkRecategorize, onBulkDelete, onBulkTag, onBulkMerge, attachedIds, searchRequest = 0, filterRequest, shared = false, houseTotal, people }: {
  tab: string;
  /** En la casa: quién es quién, para decir quién pagó cada gasto. */
  people?: ReadonlyMap<string, string>;
  /** Los del ciclo elegido. */
  transactions: DisplayTx[];
  /** Todo el libro, para buscar fuera del ciclo. Sin él, sólo se busca en el ciclo. */
  allTransactions?: DisplayTx[];
  categories: DisplayCategory[];
  /** Con las archivadas: sus gastos siguen siendo de su grupo y se buscan por su nombre. */
  archivedToo?: DisplayCategory[];
  /** Los grupos: se filtra por un grupo entero o por una de sus categorías. */
  categoryGroups?: DisplayCategoryGroup[];
  onEdit: (tx: DisplayTx) => void;
  onDelete: (id: string) => boolean;
  /** Abrir un registro nuevo, de hoy, con lo mismo. */
  onRepeat?: (tx: DisplayTx) => void;
  canRepeat?: (tx: DisplayTx) => boolean;
  /** Edición de varios: devuelven si se hizo algo; el aviso (con «Deshacer») lo da quien llama. */
  onBulkRecategorize?: (ids: string[], categoryId: string) => boolean;
  onBulkDelete?: (ids: string[]) => boolean;
  onBulkTag?: (ids: string[], tag: string) => boolean;
  /** Juntar varios gastos en uno (el pasaje de S/ 1, anotado suelto). */
  onBulkMerge?: (ids: string[], note: string) => boolean;
  /** Movimientos con voucher en este dispositivo. */
  attachedIds?: ReadonlySet<string>;
  searchRequest?: number;
  /** Abrir ya filtrado: `id` cambia con cada pedido. */
  filterRequest?: MovementsFilter & { id: number };
  shared?: boolean;
  /** El gasto del ciclo de la casa: vale con la lista completa, no al filtrar. */
  houseTotal?: HouseSpendTotal;
}) {
  const filterId = useId();
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  /* Buscar «¿cuándo pagué el SOAT?» no cabe en un ciclo: el alcance es un
     control propio, y los filtros finos viven plegados para no cargar la lista
     de todos los días. */
  const [scope, setScope] = useState<"ciclo" | "todo">("ciclo");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [bulkTag, setBulkTag] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const esperaAlEliminar = useEsperaAlConfirmar();
  /* Escritorio ancho: tabla ordenable con el detalle al costado (plan 2027, fase 3). */
  const desk = useCoincide("(min-width: 1180px)");
  /* En el teléfono la cuenta se elige en Filtros: eran cuatro filas de
     controles antes del primer movimiento. */
  const phone = useCoincide("(max-width: 760px)");
  /* El detalle al costado sólo cuando la tabla aún respira a su lado (≥ 1 400). */
  const wide = useCoincide("(min-width: 1400px)");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "date", dir: -1 });
  const [activeId, setActiveId] = useState<string>();
  const [anchorId, setAnchorId] = useState<string>();
  const [mergeOpen, setMergeOpen] = useState(false);
  const [taggingOpen, setTaggingOpen] = useState(false);
  const [mergeNote, setMergeNote] = useState("");
  /* Un reembolso es de un gasto: se filtra por las mismas categorías. */
  const deGastos = tab === "gastos" || tab === "reembolsos";
  const q = query.trim();
  const min = parseAmount(minAmount);
  const max = parseAmount(maxAmount);
  const fineFilters = [phone && source, categoryFilter, min != null, max != null, fromDate, toDate, tagFilter].filter(Boolean).length;
  const history = scope === "todo" && allTransactions != null;
  const pool = history ? allTransactions : transactions;

  const ofTab = useMemo(() => (tx: DisplayTx) =>
    tab === "reembolsos" ? Boolean(tx.refund) : tab === "gastos" ? tx.type !== "income" && tx.type !== "transfer" : tab === "ingresos" ? tx.type === "income"
      /* Una transferencia no se clasifica ni se junta: al elegir varios no está. */
      : !(selecting && tx.type === "transfer"), [tab, selecting]);
  const ofType = useMemo(() => pool.filter(ofTab), [pool, ofTab]);

  /* Los filtros se ofrecen desde lo que HAY en el ciclo, no desde todas las
     cuentas del libro: un chip que no filtra nada es un control muerto. */
  const sources = useMemo(() => {
    const seen = new Map<string, number>();
    for (const tx of ofType) for (const label of [tx.paymentLabel, tx.transferTo]) if (label) seen.set(label, (seen.get(label) ?? 0) + 1);
    return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([label]) => label);
  }, [ofType]);
  useEffect(() => { if (source && !sources.includes(source)) setSource(""); }, [source, sources]);

  /* Un filtro de gasto no sobrevive a la pestaña Ingresos (ni al revés): dejaba
     la lista en blanco por una categoría que esa pestaña ni siquiera ofrece. */
  useEffect(() => {
    if (!categoryFilter || tab === "todos") return;
    const isIncome = !categoryFilter.startsWith("g:") && Boolean(categories.find((c) => c.id === categoryFilter)?.isIncome);
    if (isIncome !== (tab === "ingresos")) setCategoryFilter("");
  }, [tab, categoryFilter, categories]);

  /* «g:<id>» es el grupo entero: cualquier categoría suya, también en un reparto. */
  const inFilter = useMemo(() => (categoryFilter ? categoryFilterMatcher(categoryFilter, archivedToo) : undefined),
    [archivedToo, categoryFilter]);
  const passes = useMemo(() => {
    const matchesQuery = movementMatcher(q, archivedToo, undefined, people);
    // Al revés («hasta» menor que «desde») se entiende igual, en vez de dejar la lista en blanco.
    const [low, high] = min != null && max != null && min > max ? [max, min] : [min, max];
    const [since, until] = fromDate && toDate && compareISO(fromDate, toDate) > 0 ? [toDate, fromDate] : [fromDate, toDate];
    return (tx: DisplayTx) => {
      if (source && tx.paymentLabel !== source && tx.transferTo !== source) return false;
      if (categoryFilter === HOUSE_SPEND_CATEGORY_ID && !shared) {
        if (!countsInCategory(tx, HOUSE_SPEND_CATEGORY_ID, "expense")) return false;
      } else if (inFilter && !(tx.splits?.length ? tx.splits.some((part) => inFilter(part.categoryId)) : inFilter(tx.categoryId))) return false;
      if (low != null && tx.amount < low) return false;
      if (high != null && tx.amount > high) return false;
      if (since && compareISO(tx.date, since) < 0) return false;
      if (until && compareISO(tx.date, until) > 0) return false;
      if (tagFilter && !tx.tags?.includes(tagFilter)) return false;
      return matchesQuery(tx);
    };
  }, [archivedToo, people, shared, source, q, categoryFilter, inFilter, min, max, fromDate, toDate, tagFilter]);
  const visible = useMemo(() => ofType.filter(passes), [ofType, passes]);
  /* Las etiquetas que existen en el alcance elegido: un filtro por una etiqueta
     que no aparece en ninguna fila sería un control muerto. */
  const tagOptions = useMemo(() => {
    const seen = new Map<string, number>();
    for (const tx of ofType) for (const tag of tx.tags ?? []) seen.set(tag, (seen.get(tag) ?? 0) + 1);
    return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([tag]) => ({ value: tag, label: `#${tag}` }));
  }, [ofType]);
  /* Se ordena TODO y después se corta: al revés, «Monto» en todo el historial
     ordenaba sólo los 300 más recientes y el gasto más grande no aparecía. */
  const sorted = useMemo(() => (desk ? sortMovements(visible, sort.key, sort.dir, categories) : visible), [visible, desk, sort, categories]);
  const shown = useMemo(() => (history && sorted.length > HISTORY_ROW_CAP ? sorted.slice(0, HISTORY_ROW_CAP) : sorted), [history, sorted]);
  /* Al entrar, y al cambiar lo que se busca o su alcance, se dibujan primero las filas
     que llenan la pantalla; las demás, por partes y sin detener lo que se toque. Al
     cambiar solo el alcance quedan las que ya estaban: «Ver más» está al final de la
     lista. Después va siempre entera: un gasto recién guardado no espera. */
  const vista = [q, source, categoryFilter, min, max, fromDate, toDate, tagFilter].join("|");
  const [dibujo, setDibujo] = useState({ vista, scope, filas: FIRST_ROWS, antes: 0 });
  if (dibujo.vista !== vista) setDibujo({ vista, scope, filas: FIRST_ROWS, antes: 0 });
  else if (dibujo.scope !== scope) setDibujo({ vista, scope, filas: Math.max(FIRST_ROWS, dibujo.antes), antes: dibujo.antes });
  const drawn = dibujo.filas < shown.length ? shown.slice(0, dibujo.filas) : shown;
  const falta = drawn.length < shown.length;
  useEffect(() => {
    if (dibujo.filas === Infinity) return;
    const paso = window.setTimeout(() => startTransition(() => setDibujo((d) => (d === dibujo ? { ...d, filas: falta ? d.filas + ROWS_STEP : Infinity, antes: drawn.length } : d))));
    return () => window.clearTimeout(paso);
  }, [drawn.length, dibujo, falta]);
  const active = wide ? shown.find((tx) => tx.id === activeId) : undefined;
  const aside = wide && visible.length > 0;
  const filtering = Boolean(q || source || fineFilters);
  /* Lo mismo que se busca, fuera del ciclo: un «no encontramos nada» que sí
     está en noviembre se resuelve con un toque, no adivinando el alcance. */
  const elsewhere = useMemo(() => {
    if (history || !filtering || !allTransactions) return 0;
    const inCycle = new Set(transactions.map((tx) => tx.id));
    return allTransactions.filter((tx) => !inCycle.has(tx.id) && ofTab(tx) && passes(tx)).length;
  }, [history, filtering, allTransactions, transactions, ofTab, passes]);
  /* Lo que pusiste para la casa no es una categoría tuya, pero sí una pregunta:
     se ofrece como filtro cuando hay algo que mostrar. */
  const offersHouse = useMemo(() => !shared && tab !== "ingresos" && (categoryFilter === HOUSE_SPEND_CATEGORY_ID || (allTransactions ?? transactions).some((tx) => tx.type === "household" || tx.householdLabel)), [shared, tab, categoryFilter, allTransactions, transactions]);
  const seeElsewhere = elsewhere > 0 ? (visible.length ? `Ver ${elsewhere} más en todo el historial` : `Ver ${elsewhere} en todo el historial`) : "";
  const categoryOptions = useMemo(() => [
    { value: "all", label: "Todas las categorías" },
    ...categories.filter((c) => (tab === "ingresos" ? c.isIncome : deGastos ? !c.isIncome : true)).map((c) => ({ value: c.id, label: c.name, emoji: c.emoji }))
  ], [categories, tab, deGastos]);
  /* Por GRUPO (maqueta v2): el mismo mapa que Plan. Cada grupo ofrece «todo el
     grupo» y luego sus categorías; las fuentes de ingreso van aparte. */
  const categorySelectGroups = useMemo(() => {
    if (!categoryGroups.length) return undefined;
    const option = (c: { id: string; emoji?: string; name: string }) => ({ value: c.id, label: c.name, emoji: c.emoji });
    // Casa al final, como en Plan y Categorías.
    const ordered = [...categoryGroups].sort((a, b) => Number(a.id === "pg-casa") - Number(b.id === "pg-casa"));
    const expenses = tab === "ingresos" ? [] : ordered.map((group) => ({
      label: group.name,
      options: [{ value: `g:${group.id}`, label: `Todo ${group.name}` },
        ...categories.filter((c) => !c.isIncome && c.groupId === group.id).map(option)]
    })).filter((group) => group.options.length > 1);
    const known = new Set(categoryGroups.map((group) => group.id));
    const loose = tab === "ingresos" ? [] : categories.filter((c) => !c.isIncome && (!c.groupId || !known.has(c.groupId)));
    const sources = deGastos ? [] : categories.filter((c) => c.isIncome);
    return [
      { label: "Todo", options: [{ value: "all", label: "Todas las categorías" }] },
      ...expenses,
      ...(offersHouse && !categories.some((c) => c.id === HOUSE_SPEND_CATEGORY_ID) ? [{ label: "Casa", options: [{ value: HOUSE_SPEND_CATEGORY_ID, label: "Para la casa", emoji: "🏠" }] }] : []),
      ...(loose.length ? [{ label: "Sin categoría", options: loose.map(option) }] : []),
      ...(sources.length ? [{ label: "Ingresos", options: sources.map(option) }] : [])
    ];
  }, [categories, categoryGroups, tab, deGastos, offersHouse]);
  /* Lo elegido que ya no se ve (otro filtro, otro alcance) deja de estar
     elegido: una acción masiva nunca toca filas que la pantalla no muestra. */
  useEffect(() => {
    const ids = new Set(shown.map((tx) => tx.id));
    setSelected((current) => {
      const next = new Set([...current].filter((id) => ids.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [shown]);
  /* Con Mayús, de la última elegida hasta ésta: como en cualquier lista de escritorio. */
  const toggle = (id: string, range?: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (range && anchorId) {
        const a = shown.findIndex((tx) => tx.id === anchorId), b = shown.findIndex((tx) => tx.id === id);
        if (a >= 0 && b >= 0) {
          for (const tx of shown.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(tx.id);
          return next;
        }
      }
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    setAnchorId(id);
  };
  /* J y K recorren la tabla; Enter o E editan la abierta (fase 3). */
  useEffect(() => {
    if (!wide) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], [role='dialog'], [role='listbox'], [role='menu']")) return;
      if (document.querySelector(".dialog-backdrop:not(.is-leaving), .detail-sheet, .cmdk-overlay:not([data-state='closed'])")) return;
      const key = event.key.toLowerCase();
      if (key === "j" || key === "k") {
        if (!shown.length) return;
        event.preventDefault();
        const i = shown.findIndex((tx) => tx.id === activeId);
        const next = key === "j" ? Math.min(shown.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1);
        const id = shown[next].id;
        setActiveId(id);
        window.requestAnimationFrame(() => document.getElementById(`tx-${id}`)?.scrollIntoView({ block: "nearest" }));
      } else if ((key === "e" || key === "enter") && active) {
        event.preventDefault();
        onEdit(active);
      } else if (key === "escape" && activeId) {
        setActiveId(undefined);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [wide, shown, activeId, active, onEdit]);
  /* Sin sitio para el detalle al costado, la fila abre lo mismo que en el
     teléfono: la edición, o su hoja si ahí no se corrige. */
  const openRow = (id: string) => { (document.getElementById(`edit-${id}`) ?? document.getElementById(`view-${id}`))?.click(); };
  const stopSelecting = () => { setSelecting(false); setSelected(new Set()); setConfirmBulkDelete(false); setMergeOpen(false); setTaggingOpen(false); };
  /* Lo que se va a juntar, en el orden en que pasó: la ventana dice cuánto,
     de cuándo a cuándo, y propone la nota contada si todos se llaman igual. */
  const mergePicked = useMemo(() => shown.filter((tx) => selected.has(tx.id)).sort(porMomento), [shown, selected]);
  const openMerge = () => {
    const names = new Set(mergePicked.map((tx) => tx.description.trim()));
    setMergeNote(names.size === 1 ? `${[...names][0]} ×${mergePicked.length}` : "");
    setMergeOpen(true);
  };
  const expenseCategoryOptions = useMemo(() => categories.filter((c) => !c.isIncome).map((c) => ({ value: c.id, label: c.name, emoji: c.emoji })), [categories]);
  /* Lo elegido también dice cuánto suma: es lo que se quiere saber antes de juntarlo o borrarlo. */
  const picked = movementTotals(shown.filter((tx) => selected.has(tx.id)));
  const pickedSums = [picked.spent.length ? `gastos ${amountsLabel(picked.spent)}` : "", picked.earned.length ? `ingresos ${amountsLabel(picked.earned)}` : ""].filter(Boolean).join(", ");
  const pickedLabel = [`${selected.size} ${selected.size === 1 ? "elegido" : "elegidos"}`, pickedSums].filter(Boolean).join(", ");
  const canBulk = Boolean(onBulkRecategorize || onBulkDelete);
  /* Lo activo, dicho en palabras y quitable de a uno. */
  const categoryLabel = (() => {
    if (!categoryFilter) return "";
    if (categoryFilter.startsWith("g:")) return `Todo ${categoryGroups.find((group) => group.id === categoryFilter.slice(2))?.name ?? "la categoría"}`;
    return categories.find((category) => category.id === categoryFilter)?.name ?? (categoryFilter === HOUSE_SPEND_CATEGORY_ID ? "Para la casa" : "Categoría");
  })();
  const activeFilters = [
    phone && source && { key: "source", label: source, clear: () => setSource("") },
    categoryFilter && { key: "cat", label: categoryLabel, clear: () => setCategoryFilter("") },
    tagFilter && { key: "tag", label: `#${tagFilter}`, clear: () => setTagFilter("") },
    min != null && { key: "min", label: `Desde S/ ${min.toFixed(2)}`, clear: () => setMinAmount("") },
    max != null && { key: "max", label: `Hasta S/ ${max.toFixed(2)}`, clear: () => setMaxAmount("") },
    fromDate && { key: "from", label: `Del ${dayMonthLabel(fromDate)}`, clear: () => setFromDate("") },
    toDate && { key: "to", label: `Al ${dayMonthLabel(toDate)}`, clear: () => setToDate("") }
  ].filter((item): item is { key: string; label: string; clear: () => void } => Boolean(item));
  const clearAll = () => { setQuery(""); clearFine(); setSource(""); };
  const clearFine = () => { setCategoryFilter(""); setMinAmount(""); setMaxAmount(""); setFromDate(""); setToDate(""); setTagFilter(""); if (phone) setSource(""); };

  useEffect(() => {
    if (searchRequest <= searchServed) return;
    const frame = window.requestAnimationFrame(() => { searchServed = searchRequest; document.getElementById("transaction-search")?.focus(); });
    return () => window.cancelAnimationFrame(frame);
  }, [searchRequest]);
  useEffect(() => {
    if (!filterRequest || filterRequest.id <= filterServed) return;
    filterServed = filterRequest.id;
    setQuery(filterRequest.query ?? ""); setMinAmount(""); setMaxAmount(""); setFromDate(""); setToDate(""); setTagFilter("");
    setCategoryFilter(filterRequest.categoryId ?? "");
    setSource(filterRequest.source ?? "");
    setScope(filterRequest.history ? "todo" : "ciclo");
  }, [filterRequest]);

  /* Cuántos son y cuánto suman, también al buscar o filtrar: «¿cuánto llevo en
     taxis?» se responde justo ahí. Cada moneda dice la suya; antes un gasto en
     dólares estaba en la lista y no en la suma. */
  /* En «Reembolsos» lo que se suma es lo que volvió, en positivo. */
  const leidos = useMemo(() => (tab === "reembolsos" ? visible.map((tx) => ({ ...tx, refund: false })) : visible), [tab, visible]);
  const totals = movementTotals(leidos, inFilter);
  const wholeHouse = !history && !filtering && tab !== "ingresos" && tab !== "reembolsos" && houseTotal && houseTotal.totalMinor > 0 ? houseTotal : undefined;
  const summary = [
    filtering ? `${visible.length} de ${ofType.length}` : `${visible.length} ${visible.length === 1 ? "movimiento" : "movimientos"}`,
    wholeHouse ? `gasto total de la casa ${amountsLabel([{ currency: wholeHouse.currency, minor: wholeHouse.totalMinor }, ...totals.spent.filter((amount) => amount.currency !== wholeHouse.currency)])}` : tab !== "ingresos" && totals.spent.length ? `${tab === "reembolsos" ? "reembolsos" : "gastos"} ${amountsLabel(totals.spent)}` : "",
    !deGastos && totals.earned.length ? `ingresos ${amountsLabel(totals.earned)}` : ""
  ].filter(Boolean).join(" · ");
  const houseMinor = shared || tab === "ingresos" || tab === "reembolsos" || categoryFilter ? 0 : movementTotals(visible.filter((tx) => tx.currency === "PEN" && (tx.type === "household" || tx.householdLabel))).spent[0]?.minor ?? 0;
  const words = useMemo(() => highlightWords(q), [q]);
  const sourceOptions = [{ value: "all", label: "Todas las cuentas y tarjetas" }, ...sources.map((label) => ({ value: label, label }))];
  const filtersButton = (
    <button type="button" className={`chip movement-filter-open ${fineFilters ? "is-on" : ""}`.trim()} aria-haspopup="dialog" onClick={() => setFiltersOpen(true)}>
      <IconFilter size={16} aria-hidden="true" /> <span className={phone ? "sr-only" : undefined}>Filtros</span>{fineFilters ? <b>{fineFilters}</b> : null}
    </button>
  );
  const scopeSwitch = allTransactions && (
    <div className="movement-chips" role="radiogroup" aria-label="Alcance de la búsqueda">
      <button type="button" role="radio" aria-checked={!history} className={`chip ${!history ? "is-on" : ""}`.trim()} onClick={() => setScope("ciclo")}>Este ciclo</button>
      <button type="button" role="radio" aria-checked={history} className={`chip ${history ? "is-on" : ""}`.trim()} onClick={() => setScope("todo")}>Todo el historial</button>
    </div>
  );
  const selectButton = canBulk && shown.length > 0 && (
    <button type="button" className={`chip ${selecting ? "is-on" : ""}`.trim()} aria-pressed={selecting} title={phone && !selecting ? "Seleccionar" : undefined} onClick={() => (selecting ? stopSelecting() : setSelecting(true))}>
      {selecting ? "Listo" : phone ? <><IconSelectMany size={18} aria-hidden="true" /><span className="sr-only">Seleccionar</span></> : "Seleccionar"}
    </button>
  );
  /* En el teléfono la lista empieza antes: dónde buscar sólo se pregunta al
     buscar o filtrar (y está en Filtros), y elegir varios va junto a las sumas. */
  const showsTally = !selecting && (visible.length > 0 || filtering);
  const tally = (
    <MovementTally count={visible.length} of={filtering ? ofType.length : undefined}
      spent={tab !== "ingresos" ? totals.spent : undefined} spentLabel={tab === "reembolsos" ? "Reembolsos" : undefined} earned={!deGastos ? totals.earned : undefined} houseMinor={houseMinor} houseTotal={wholeHouse} />
  );
  const showsScope = !phone || filtering || history;
  /* Las acciones sobre los elegidos. En el teléfono la barra ocupa el sitio de
     la navegación: arriba de la lista se perdía al bajar, justo cuando ya había
     algo elegido. Etiquetar pide escribir, así que ahí abre su propio renglón. */
  const allPicked = selected.size === shown.length;
  const tagForm = onBulkTag && (
    <form className="bulk-bar-tag" onSubmit={(event) => { event.preventDefault(); if (selected.size && bulkTag.trim() && onBulkTag([...selected], bulkTag)) { setBulkTag(""); stopSelecting(); } }}>
      <input value={bulkTag} maxLength={24} placeholder="Etiqueta" aria-label="Etiqueta para los seleccionados" autoFocus={phone} onChange={(event) => setBulkTag(event.target.value)} />
      <button type="submit" className="button-secondary" disabled={!selected.size || !bulkTag.trim()}>Etiquetar</button>
    </form>
  );
  const phoneTagging = phone && taggingOpen && selected.size > 0;
  const bulkBar = (
    <div className={`bulk-bar ${phone ? "is-docked" : ""}`.trim()} role="group" aria-label="Acciones sobre los seleccionados">
      {phone
        ? <strong aria-live="polite">{selected.size === 0 ? "Ninguno elegido" : `${selected.size} ${selected.size === 1 ? "elegido" : "elegidos"}`}{pickedSums && <small>{pickedSums}</small>}</strong>
        : <strong aria-live="polite">{selected.size === 0 ? "Ninguno elegido" : pickedLabel}</strong>}
      <button type="button" className="button-secondary" onClick={() => setSelected(allPicked ? new Set() : new Set(shown.map((tx) => tx.id)))}>
        {allPicked ? "Ninguno" : phone ? "Todos" : `Seleccionar los ${shown.length}`}
      </button>
      {phone && <button type="button" className="button-secondary" onClick={stopSelecting}>Listo</button>}
      {phoneTagging && tagForm}
      {!phoneTagging && !(phone && confirmBulkDelete) && <>
        {onBulkRecategorize && tab !== "ingresos" && tab !== "reembolsos" && (
          <div className="bulk-bar-field">
            <Select value="" onChange={(categoryId) => { if (selected.size && onBulkRecategorize([...selected], categoryId)) stopSelecting(); }}
              ariaLabel="Cambiar la subcategoría de los seleccionados" placeholder={phone ? "Subcategoría" : "Cambiar subcategoría a"} options={expenseCategoryOptions} />
          </div>
        )}
        {phone
          ? onBulkTag && <button type="button" className="button-secondary" disabled={!selected.size} onClick={() => setTaggingOpen(true)}>Etiquetar</button>
          : tagForm}
        {onBulkMerge && tab !== "ingresos" && tab !== "reembolsos" && (
          <button type="button" className="button-secondary" disabled={selected.size < 2} onClick={openMerge}>Fusionar en uno</button>
        )}
      </>}
      {onBulkDelete && !phoneTagging && (confirmBulkDelete
        ? (
          <span className="bulk-bar-confirm">
            <button type="button" className="button-secondary" autoFocus onClick={() => setConfirmBulkDelete(false)}>Conservar</button>
            <button type="button" className="button-danger" onClick={() => { if (!esperaAlEliminar.lista()) return; if (onBulkDelete([...selected])) stopSelecting(); else setConfirmBulkDelete(false); }}>Eliminar {selected.size}</button>
          </span>
        )
        : <button type="button" className="button-danger" disabled={selected.size === 0} onClick={() => { esperaAlEliminar.pedir(); setConfirmBulkDelete(true); }}><IconDelete size={16} aria-hidden="true" /> Eliminar</button>)}
    </div>
  );
  const addType = tab === "ingresos" ? "income" : "expense";

  return (
    <div className={`domain-view movements-view ${selecting ? "is-selecting" : ""} ${desk ? "is-desk" : ""} ${aside ? "has-aside" : ""}`.replace(/\s+/g, " ").trim()} id="movements-panel" role="tabpanel" aria-label={`Movimientos, ${NAVIGATION.find((item) => item.id === "movimientos")?.tabs?.find((t) => t.id === tab)?.label ?? "Todos"}`}>
      <DomainPanel className="movements-panel">
        {/* La página ya dice «Movimientos» y el mes, y añadir está en la barra
            lateral o en el «+»: el título solo se anuncia (2026-12-23). */}
        <h2 className="sr-only">{history
          ? (tab === "ingresos" ? "Historial de ingresos" : tab === "reembolsos" ? "Historial de reembolsos" : tab === "gastos" ? (shared ? "Historial de gastos de la casa" : "Historial de gastos") : "Historial de movimientos")
          : tab === "ingresos" ? "Ingresos del ciclo mensual" : tab === "reembolsos" ? "Reembolsos del ciclo mensual" : tab === "gastos" ? (shared ? "Gastos de la casa" : "Gastos del ciclo mensual") : "Movimientos del ciclo mensual"}</h2>
        <div className="panel-body">
          <div className="movement-search">
          <FlowSearch id="transaction-search" value={query} onChange={setQuery} label={history ? "Buscar en todo el historial" : "Buscar en los movimientos del ciclo"}
            resultText={summary} summaryId="movements-search-summary" quietSummary placeholder={phone ? "Nombre, monto o fecha" : "Buscar por nombre, subcategoría, monto o fecha"} />
          {filtersButton}
          {!phone && selectButton}
          </div>
          {(showsScope || (!phone && showsTally)) && <div className="movement-scope">
            {scopeSwitch}
            {!phone && sources.length > 1 && (
              <div className="movement-source">
                <Select quiet value={source || "all"} onChange={(value) => setSource(value === "all" ? "" : value)} ariaLabel="Filtrar por cuenta o tarjeta" options={sourceOptions} />
              </div>
            )}
            {!phone && showsTally && tally}
          </div>}
          {/* Los filtros viven en su propia hoja (Gonzalo, 2026-09-26: «invasivo»):
              en la lista sólo queda lo activo, como fichas que se quitan. */}
          {activeFilters.length > 0 && (
            <div className="movement-chips movement-active-filters" role="group" aria-label="Filtros activos">
              {activeFilters.map((filter) => (
                <button type="button" key={filter.key} className="chip is-on is-removable" onClick={filter.clear} aria-label={`Quitar filtro: ${filter.label}`}>
                  {filter.label}<span aria-hidden="true">×</span>
                </button>
              ))}
              {activeFilters.length > 1 && <button type="button" className="button-secondary" onClick={clearFine}>Quitar todos</button>}
            </div>
          )}
          {phone && showsTally && (
            <div className="movement-summary">
              {tally}
              {selectButton}
            </div>
          )}
          {selecting && (phone ? createPortal(bulkBar, document.body) : bulkBar)}
          {desk && shown.length > 0 && <MovementsTableHead sort={sort} onSort={(key) => setSort((current) => ({ key, dir: current.key === key ? (current.dir === 1 ? -1 : 1) : key === "date" || key === "amount" ? -1 : 1 }))} selecting={selecting} />}
          <TransactionList
            table={desk}
            activeId={activeId}
            onActivate={wide ? (id) => setActiveId((current) => (current === id ? undefined : id)) : desk ? openRow : undefined}
            people={people}
            attachedIds={attachedIds}
            selectedIds={selecting ? selected : undefined}
            onToggleSelect={selecting ? toggle : undefined}
            transactions={drawn}
            highlight={words}
            categories={categories}
            /* Sin acción en el vacío: añadir está siempre a la vista en la barra
               lateral, o en el «+» del teléfono. */
            emptyKind={filtering ? "search" : addType === "income" ? "income" : "movements"}
            emptyLabel={filtering ? "Sin resultados" : `Sin ${VACIO[tab] ?? "movimientos"}${history ? "" : " en este ciclo"}`}
            emptyDetail={filtering ? (elsewhere > 0 ? "Hay resultados en otros ciclos." : "La búsqueda acepta nombres, fechas (20 dic) y montos (45.90).") : tab === "reembolsos" ? "Un reembolso se registra desde su gasto." : `Registra ${tab === "gastos" ? "un gasto" : tab === "ingresos" ? "un ingreso" : "un ingreso o un gasto"} para verlo aquí.`}
            onEdit={onEdit}
            onDelete={onDelete}
            showDate
            dayTotalsFrom={visible}
          />
          {(seeElsewhere || (filtering && visible.length === 0)) && (
            <div className="movement-elsewhere">
              {seeElsewhere && <button type="button" className="button-secondary" onClick={() => setScope("todo")}>{seeElsewhere}</button>}
              {visible.length === 0 && <button type="button" className="button-secondary" onClick={clearAll}>{q && !source && !fineFilters ? "Quitar búsqueda" : "Quitar filtros"}</button>}
            </div>
          )}
          {shown.length < visible.length && (
            <p className="household-empty">Se muestran {shown.length} de {visible.length}{desk && sort.key !== "date" ? "" : sort.dir === 1 && desk ? ", desde el más antiguo" : ", desde el más reciente"}. Los filtros permiten ver el resto.</p>
          )}
        </div>
      </DomainPanel>
      {/* Sin nada en la lista no hay qué elegir: la lista ocupa todo el ancho. */}
      {aside && <MovementAside tx={active} visible={leidos} counts={inFilter} kind={tab === "ingresos" ? "income" : tab === "reembolsos" ? "refund" : "expense"} shared={shared} houseTotal={wholeHouse} onPickCategory={(id) => setCategoryFilter((current) => (current === id ? "" : id))} pickedCategory={categoryFilter} categories={categories} attached={active ? attachedIds?.has(active.id) : false} onEdit={onEdit} onRepeat={active && canRepeat?.(active) ? onRepeat : undefined} onDelete={(id) => { const ok = onDelete(id); if (ok) setActiveId(undefined); return ok; }} onClose={() => setActiveId(undefined)} />}
      <DetailSheet open={mergeOpen && mergePicked.length >= 2} title="Fusionar en uno" onClose={() => setMergeOpen(false)}>
        {mergePicked.length >= 2 && (
          <form className="panel-form" onSubmit={(event) => { event.preventDefault(); if (onBulkMerge?.(mergePicked.map((tx) => tx.id), mergeNote)) stopSelecting(); }}>
            <p className="house-figure">
              {formatMoney(Math.round(mergePicked.reduce((sum, tx) => sum + effect(tx), 0) * 100), mergePicked[0]!.currency)}
              {" · "}{mergePicked.length} gastos
              {" · "}{mergePicked[0]!.date === mergePicked[mergePicked.length - 1]!.date
                ? dayMonthLabel(mergePicked[0]!.date)
                : `del ${dayMonthLabel(mergePicked[0]!.date)} al ${dayMonthLabel(mergePicked[mergePicked.length - 1]!.date)}`}
            </p>
            <label className="field">
              <span>Nota</span>
              <input value={mergeNote} maxLength={72} placeholder="Ej. pasajes de la semana" onChange={(event) => setMergeNote(event.target.value)} />
            </label>
            <p className="field-hint">Se conserva un solo gasto, con la fecha{new Set(mergePicked.map((tx) => tx.categoryId)).size > 1 ? ` y la subcategoría del último: ${mergePicked[mergePicked.length - 1]!.categoryName ?? "Sin categoría"}` : " del último"}. El saldo de la cuenta no cambia.</p>
            <HojaPie>
              <button type="submit" className="button-primary">Fusionar</button>
              <button type="button" className="button-secondary" onClick={() => setMergeOpen(false)}>Cancelar</button>
            </HojaPie>
          </form>
        )}
      </DetailSheet>
      <DetailSheet live open={filtersOpen} title="Filtros" onClose={() => setFiltersOpen(false)}>
        <div id={`${filterId}-filters`} className="panel-form movement-filter-sheet" role="group" aria-label="Filtros de movimientos">
              {phone && allTransactions && <div className="field movement-filter-scope"><span>Periodo</span>{scopeSwitch}</div>}
              {phone && sources.length > 1 && (
                <label className="field">
                  <span>Cuenta o tarjeta</span>
                  <Select value={source || "all"} onChange={(value) => setSource(value === "all" ? "" : value)} ariaLabel="Cuenta o tarjeta" options={sourceOptions} />
                </label>
              )}
              <label className="field">
                <span>Categoría</span>
                <Select value={categoryFilter || "all"} onChange={(value) => setCategoryFilter(value === "all" ? "" : value)} ariaLabel="Categoría" options={categoryOptions} groups={categorySelectGroups} />
              </label>
              {(tagOptions.length > 0 || tagFilter) && (
                <label className="field">
                  <span>Etiqueta</span>
                  <Select value={tagFilter || "all"} onChange={(value) => setTagFilter(value === "all" ? "" : value)} ariaLabel="Etiqueta" options={[{ value: "all", label: "Todas las etiquetas" }, ...tagOptions]} />
                </label>
              )}
              <label className="field">
                <span>Monto desde</span>
                <input inputMode="decimal" value={minAmount} placeholder="0.00" onChange={(event) => setMinAmount(event.target.value)} />
              </label>
              <label className="field">
                <span>Monto hasta</span>
                <input inputMode="decimal" value={maxAmount} placeholder="Sin tope" onChange={(event) => setMaxAmount(event.target.value)} />
              </label>
              <div className="field">
                <span>Desde</span>
                <DateField value={fromDate} onChange={setFromDate} ariaLabel="Fecha inicial" />
              </div>
              <div className="field">
                <span>Hasta</span>
                <DateField value={toDate} onChange={setToDate} ariaLabel="Fecha final" />
              </div>
          <HojaPie>
            {visible.length === 0 && elsewhere > 0
              ? <button type="button" className="button-primary" onClick={() => { setScope("todo"); setFiltersOpen(false); }}>{seeElsewhere}</button>
              : <button type="button" className="button-primary" onClick={() => setFiltersOpen(false)}>Ver {visible.length} {visible.length === 1 ? "movimiento" : "movimientos"}</button>}
            {fineFilters > 0 && <button type="button" className="button-secondary" onClick={clearFine}>Quitar filtros</button>}
          </HojaPie>
        </div>
      </DetailSheet>
    </div>
  );
}
