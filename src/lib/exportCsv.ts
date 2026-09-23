/* El CSV del ciclo. Vivía como un cierre dentro de Análisis › Reportes; desde
 * el revamp F6 Exportar es un lugar propio del panel lateral, y los dos lo
 * escriben igual desde aquí. */
import type { DisplayCategory, DisplayTx } from "../state/display";

export const expenseEffect = (transaction: DisplayTx): number => transaction.refund ? -transaction.amount : transaction.amount;

export const nombreDelTipo = (transaction: { refund?: boolean; type: string }): string =>
  transaction.refund ? "Reembolso" : transaction.type === "income" ? "Ingreso" : "Gasto";

/* `fixed` habría salido en inglés en el CSV mientras la app dice «Fijo» en
   todas partes. */
export const nombreDelComportamiento = (behavior?: string): string =>
  behavior === "fixed" ? "Fijo" : behavior === "flexible" ? "Flexible" : "";

export const movementsCsv = (transactions: readonly DisplayTx[], categories: readonly DisplayCategory[]): string => {
  const header = ["fecha", "descripcion", "tipo", "categoria", "comportamiento", "moneda", "monto"];
  // The export carries the ORIGINAL amounts in their own currency — never the
  // combined-view estimate. A file that silently held converted figures would
  // lose the only record of what was actually spent.
  const rows = transactions.map((transaction) => [
    transaction.date,
    transaction.description,
    nombreDelTipo(transaction),
    categories.find((category) => category.id === transaction.categoryId)?.name ?? "Otros",
    nombreDelComportamiento(transaction.behavior),
    transaction.currency,
    (transaction.type === "expense" ? expenseEffect(transaction) : transaction.amount).toFixed(2)
  ]);
  return [header, ...rows].map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
};

export const downloadMovementsCsv = (transactions: readonly DisplayTx[], categories: readonly DisplayCategory[], monthKey: string): void => {
  const url = URL.createObjectURL(new Blob([`﻿${movementsCsv(transactions, categories)}`], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `flowtracker-reporte-${monthKey}.csv`;
  link.click();
  URL.revokeObjectURL(url);
};
