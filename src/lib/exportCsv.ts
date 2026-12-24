/* El CSV del ciclo. Vivía como un cierre dentro de Análisis › Reportes; desde
 * el revamp F6 Exportar es un lugar propio del panel lateral, y los dos lo
 * escriben igual desde aquí. */
import { toMajor } from "../data/money";
import { descargarArchivo } from "./download";
import type { DisplayCategory, DisplayTx } from "../state/display";

export const expenseEffect = (transaction: DisplayTx): number => transaction.refund ? -transaction.amount : transaction.amount;

/** Lo que suma el archivo en una moneda. Lo pagado para la casa desde una
 *  cuenta sale como gasto, y como gasto se suma. */
export const exportedMinor = (transactions: readonly DisplayTx[], currency: string, type: "income" | "expense"): number => Math.round(transactions
  .filter((transaction) => transaction.currency === currency && (transaction.type === "income") === (type === "income"))
  .reduce((total, transaction) => total + (type === "expense" ? expenseEffect(transaction) : transaction.amount), 0) * 100);

export const nombreDelTipo = (transaction: { refund?: boolean; type: string }): string =>
  transaction.refund ? "Reembolso" : transaction.type === "income" ? "Ingreso" : "Gasto";

/* `fixed` habría salido en inglés en el CSV mientras la app dice «Fijo» en
   todas partes. */
export const nombreDelComportamiento = (behavior?: string): string =>
  behavior === "fixed" ? "Fijo" : behavior === "flexible" ? "Variable" : "";

/** `conArchivadas`: también las subcategorías archivadas, para nombrar cada parte de un gasto antiguo. */
export const movementsCsv = (transactions: readonly DisplayTx[], categories: readonly DisplayCategory[], conArchivadas = categories): string => {
  const header = ["fecha", "descripcion", "tipo", "categoria", "comportamiento", "moneda", "monto"];
  // The export carries the ORIGINAL amounts in their own currency — never the
  // combined-view estimate. A file that silently held converted figures would
  // lose the only record of what was actually spent.
  /* Un gasto repartido sale en una fila por subcategoría: entero en una sola,
     las sumas del archivo no coincidían con la app. */
  const partes = transactions.flatMap((transaction) => transaction.splits && transaction.splits.length >= 2
    ? transaction.splits.map((parte) => ({ ...transaction, splits: undefined, categoryId: parte.categoryId, categoryName: conArchivadas.find((category) => category.id === parte.categoryId)?.name, amount: toMajor(parte.amountMinor, transaction.currency) }))
    : [transaction]);
  const rows = partes.map((transaction) => [
    transaction.date,
    transaction.description,
    nombreDelTipo(transaction),
    categories.find((category) => category.id === transaction.categoryId)?.name ?? (transaction.householdLabel ? `Para la casa: ${transaction.householdLabel}` : transaction.categoryName ?? "Otros"),
    nombreDelComportamiento(transaction.behavior),
    transaction.currency,
    expenseEffect(transaction).toFixed(2)
  ]);
  return [header, ...rows].map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
};

export const downloadMovementsCsv = (transactions: readonly DisplayTx[], categories: readonly DisplayCategory[], monthKey: string, conArchivadas = categories): void => {
  descargarArchivo(`﻿${movementsCsv(transactions, categories, conArchivadas)}`, `flowtracker-reporte-${monthKey}.csv`, "text/csv;charset=utf-8");
};
