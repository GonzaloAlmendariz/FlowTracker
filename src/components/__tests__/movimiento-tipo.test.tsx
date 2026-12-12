import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TransactionDialog } from "../TransactionDialog";

/* El «+» registra gastos e ingresos. El formulario corto (un gasto nuevo)
   escondía el selector, así que desde el «+» no había forma de elegir. */
const base = {
  open: true,
  categories: [{ id: "c1", name: "Mercado", groupId: "g1", color: "olive", emoji: "🥕", icon: () => null, isIncome: false }, { id: "s1", name: "Sueldo", color: "olive", emoji: "💼", icon: () => null, isIncome: true }],
  categoryGroups: [{ id: "g1", name: "Alimentación", color: "olive" }],
  frequentCategoryIds: ["c1"],
  accounts: [{ value: "a1", label: "Caja" }],
  cards: [],
  instruments: [],
  onClose: () => {},
  onSubmit: () => null,
} as unknown as Parameters<typeof TransactionDialog>[0];

const selector = (html: string) => /role="radiogroup" aria-label="Tipo de movimiento"/.test(html);

describe("el selector de gasto o ingreso", () => {
  it("está en el formulario corto de un gasto nuevo", () => {
    const html = renderToStaticMarkup(<TransactionDialog {...base} initialType="expense" />);
    expect(html).toContain("Nuevo gasto");
    expect(selector(html)).toBe(true);
    expect(html).toMatch(/>\s*(<svg[^]*?<\/svg>)?\s*Ingreso<\/button>/);
  });
  it("está en un ingreso nuevo", () => {
    const html = renderToStaticMarkup(<TransactionDialog {...base} initialType="income" />);
    expect(selector(html)).toBe(true);
    expect(html).toContain("Gasto</button>");
  });
});
