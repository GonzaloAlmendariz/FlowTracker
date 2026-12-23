/* Del ingreso al ahorro, tramo por tramo: cada gasto empieza donde terminó el
 * anterior. Los tramos siempre suman el ingreso menos el ahorro. */
import type { Minor } from "./money";

export interface RouteStep {
  id: string;
  kind: "income" | "category" | "rest" | "expected" | "saved";
  minor: Minor;
  /** De dónde a dónde va la barra, sobre la misma escala que el ingreso. */
  from: Minor;
  to: Minor;
}

export const ROUTE_CATEGORIES = 7;

export const savingsRoute = (incomeMinor: Minor, expenseMinor: Minor, categories: readonly { id: string; minor: Minor }[], limit = ROUTE_CATEGORIES): RouteStep[] => {
  const spentMinor = categories.reduce((sum, row) => sum + row.minor, 0);
  const ranked = categories.filter((row) => row.minor > 0).sort((a, b) => b.minor - a.minor || a.id.localeCompare(b.id));
  // Una sola de sobra se muestra con su nombre: «Otras» no la resume.
  const shown = ranked.length > limit + 1 ? ranked.slice(0, limit) : ranked;
  // Lo demás incluye las devoluciones que superan al gasto de su categoría.
  const others = spentMinor - shown.reduce((sum, row) => sum + row.minor, 0);
  let left = incomeMinor;
  const spend = (id: string, kind: RouteStep["kind"], minor: Minor): RouteStep => { const from = left; left -= minor; return { id, kind, minor, from, to: left }; };
  return [
    { id: "income", kind: "income", minor: incomeMinor, from: 0, to: incomeMinor },
    ...shown.map((row) => spend(row.id, "category", row.minor)),
    ...(others !== 0 ? [spend("others", "rest", others)] : []),
    ...(expenseMinor !== spentMinor ? [spend("expected", "expected", expenseMinor - spentMinor)] : []),
    { id: "saved", kind: "saved", minor: left, from: 0, to: left }
  ];
};
