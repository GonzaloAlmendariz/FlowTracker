/* El CSV del ciclo. Vivía como un cierre dentro de Análisis › Reportes; desde
 * el revamp F6 Exportar es un lugar propio del panel lateral, y los dos lo
 * escriben igual desde aquí. */
import { descargarArchivo } from "./download";
import type { DisplayCategory, DisplayTx } from "../state/display";

export const expenseEffect = (transaction: DisplayTx): number => transaction.refund ? -transaction.amount : transaction.amount;

export const nombreDelTipo = (transaction: { refund?: boolean; type: string }): string =>
  transaction.refund ? "Reembolso" : transaction.type === "income" ? "Ingreso" : "Gasto";

/* `fixed` habría salido en inglés en el CSV mientras la app dice «Fijo» en
   todas partes. */
export const nombreDelComportamiento = (behavior?: string): string =>
  behavior === "fixed" ? "Fijo" : behavior === "flexible" ? "Variable" : "";

export const movementsCsv = (transactions: readonly DisplayTx[], categories: readonly DisplayCategory[]): string => {
  const header = ["fecha", "descripcion", "tipo", "categoria", "comportamiento", "moneda", "monto"];
  // The export carries the ORIGINAL amounts in their own currency — never the
  // combined-view estimate. A file that silently held converted figures would
  // lose the only record of what was actually spent.
  const rows = transactions.map((transaction) => [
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

export const downloadMovementsCsv = (transactions: readonly DisplayTx[], categories: readonly DisplayCategory[], monthKey: string): void => {
  descargarArchivo(`﻿${movementsCsv(transactions, categories)}`, `flowtracker-reporte-${monthKey}.csv`, "text/csv;charset=utf-8");
};
