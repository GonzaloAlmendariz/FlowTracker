/* Movimientos: el registro único (identidad 4.1.0, ADR-0011).
 *
 * Ingresos y Gastos eran dos destinos con la misma forma —lista, categorías,
 * recurrentes— para dos tipos de un solo libro, que el modelo unifica desde
 * ADR-0003. Aquí vuelven a ser una lista: el tipo es una pestaña (con hash,
 * así sobrevive a recargar), y la cuenta o tarjeta y la búsqueda son filtros.
 * Categorías y recurrentes se fueron a Plan. */

import { useEffect, useMemo, useState } from "react";
import { formatMoney } from "../data/money";
import type { DisplayCategory, DisplayTx } from "../state/display";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { FlowSearch } from "./FlowSearch";
import { TransactionList } from "./TransactionList";
import { IconAdd } from "../visual-kit/icons";
import { NAVIGATION } from "../navigation";

export type MovementsTab = "todos" | "gastos" | "ingresos";

const normalize = (value: string): string => value
  .normalize("NFD")
  .replace(/\p{Diacritic}/gu, "")
  .toLocaleLowerCase("es-PE")
  .trim();

const effect = (tx: DisplayTx) => (tx.refund ? -tx.amount : tx.amount);

export function MovementsView({ tab, transactions, categories, onAdd, onEdit, onDelete, searchRequest = 0, shared = false }: {
  tab: string;
  /** Los del ciclo elegido. */
  transactions: DisplayTx[];
  categories: DisplayCategory[];
  onAdd: (type: "income" | "expense") => void;
  onEdit: (tx: DisplayTx) => void;
  onDelete: (id: string) => boolean;
  searchRequest?: number;
  shared?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const q = normalize(query);

  const ofType = useMemo(() => transactions.filter((tx) =>
    tab === "gastos" ? tx.type !== "income" : tab === "ingresos" ? tx.type === "income" : true), [transactions, tab]);

  /* Los filtros se ofrecen desde lo que HAY en el ciclo, no desde todas las
     cuentas del libro: un chip que no filtra nada es un control muerto. */
  const sources = useMemo(() => {
    const seen = new Map<string, number>();
    for (const tx of ofType) if (tx.paymentLabel) seen.set(tx.paymentLabel, (seen.get(tx.paymentLabel) ?? 0) + 1);
    return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([label]) => label);
  }, [ofType]);
  useEffect(() => { if (source && !sources.includes(source)) setSource(""); }, [source, sources]);

  const visible = useMemo(() => {
    const names = new Map(categories.map((c) => [c.id, c.name]));
    return ofType.filter((tx) => {
      if (source && tx.paymentLabel !== source) return false;
      if (!q) return true;
      return normalize([tx.description, names.get(tx.categoryId), tx.householdLabel, tx.paymentLabel, tx.mediumLabel, tx.date, tx.amount.toFixed(2)].filter(Boolean).join(" ")).includes(q);
    });
  }, [ofType, categories, source, q]);

  useEffect(() => {
    if (searchRequest <= 0) return;
    const frame = window.requestAnimationFrame(() => document.getElementById("transaction-search")?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [searchRequest]);

  const base = visible.filter((tx) => tx.currency === "PEN");
  const spent = base.filter((tx) => tx.type === "expense").reduce((s, tx) => s + effect(tx), 0);
  const earned = base.filter((tx) => tx.type === "income").reduce((s, tx) => s + tx.amount, 0);
  const summary = [
    `${visible.length} ${visible.length === 1 ? "movimiento" : "movimientos"}`,
    tab !== "ingresos" && spent !== 0 ? `gastos ${formatMoney(Math.round(spent * 100), "PEN")}` : "",
    tab !== "gastos" && earned !== 0 ? `ingresos ${formatMoney(Math.round(earned * 100), "PEN")}` : ""
  ].filter(Boolean).join(" · ");
  const addType = tab === "ingresos" ? "income" : "expense";

  return (
    <div className="domain-view movements-view" id="movements-panel" role="tabpanel" aria-label={`Movimientos · ${NAVIGATION.find((item) => item.id === "movimientos")?.tabs?.find((t) => t.id === tab)?.label ?? "Todos"}`}>
      <DomainPanel>
        <PanelHeading title={tab === "ingresos" ? "Ingresos del ciclo mensual" : tab === "gastos" ? (shared ? "Gastos de la casa" : "Gastos del ciclo mensual") : "Movimientos del ciclo mensual"}>
          <div className="panel-actions">
            <button className="pill-button primary" onClick={() => onAdd(addType)}><IconAdd size={15} aria-hidden="true" /> {addType === "income" ? "Añadir ingreso" : "Añadir gasto"}</button>
          </div>
        </PanelHeading>
        <div className="panel-body">
          <FlowSearch id="transaction-search" value={query} onChange={setQuery} label="Buscar en los movimientos del ciclo"
            resultText={q || source ? `${visible.length} de ${ofType.length}` : summary} summaryId="movements-search-summary" />
          {sources.length > 1 && (
            <div className="movement-chips" role="group" aria-label="Filtrar por cuenta o tarjeta">
              <button type="button" className={`chip ${source ? "" : "is-on"}`.trim()} aria-pressed={!source} onClick={() => setSource("")}>Todas</button>
              {sources.map((label) => (
                <button type="button" key={label} className={`chip ${source === label ? "is-on" : ""}`.trim()} aria-pressed={source === label} onClick={() => setSource(source === label ? "" : label)}>{label}</button>
              ))}
            </div>
          )}
          <TransactionList
            transactions={visible}
            categories={categories}
            /* Sin acción en el vacío: el botón de añadir ya está en la cabecera
               del panel, y dos botones con el mismo nombre en una pantalla son
               uno de más. */
            emptyKind={q || source ? "search" : addType === "income" ? "income" : "movements"}
            emptyLabel={q || source ? "No encontramos movimientos" : "Aún no hay movimientos en este ciclo"}
            emptyDetail={q || source ? "Prueba otra descripción, categoría, cuenta o importe." : "Lo que registres aparece aquí, y se corrige tocándolo."}
            onEdit={onEdit}
            onDelete={onDelete}
            showDate
          />
        </div>
      </DomainPanel>
    </div>
  );
}
