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

/* La forma de pago a la vista y elegida cada vez (Gonzalo, 2026-12-13). */
describe("la forma de pago", () => {
  const conPagos = {
    ...base,
    accounts: [{ id: "a1", name: "Efectivo", currency: "PEN" }, { id: "a2", name: "Cuenta sueldo", currency: "PEN" }],
    cards: [{ id: "v1", name: "Visa", currency: "PEN" }],
    instruments: [{ value: "yape", label: "Yape", accountId: "a2" }]
  } as unknown as Parameters<typeof TransactionDialog>[0];
  const fila = (html: string) => html.match(/<div class="payment-choice-row"[^]*?<\/div>/)?.[0] ?? "";

  it("está en el formulario corto de un gasto nuevo, sin ninguna marcada", () => {
    const html = renderToStaticMarkup(<TransactionDialog {...conPagos} initialType="expense" />);
    expect(html).toContain(">Pagado con</span>");
    const row = fila(html);
    for (const nombre of ["Efectivo", "Cuenta sueldo", "Yape", "Visa"]) expect(row).toContain(`<span>${nombre}</span>`);
    expect(row).not.toContain('aria-pressed="true"');
    expect(html).toContain("Cambiar fecha o más detalles");
    expect(html).not.toContain("Cambiar fecha, cuenta o más detalles");
    expect(html).not.toContain('aria-label="Pagado con"');
  });
  it("en un ingreso nuevo es la cuenta de destino, sin ninguna marcada y sin tarjetas", () => {
    const html = renderToStaticMarkup(<TransactionDialog {...conPagos} initialType="income" />);
    expect(html).toContain(">Cuenta de destino</span>");
    const row = fila(html);
    expect(row).toContain("<span>Cuenta sueldo</span>");
    expect(row).not.toContain("Visa");
    expect(row).not.toContain('aria-pressed="true"');
  });
  it("al editar sigue el selector con la cuenta del movimiento", () => {
    const editing = { id: "m1", type: "expense", amount: 10, description: "x", categoryId: "c1", date: "2026-12-01", paymentMethod: "debit", accountId: "a2", behavior: "flexible" };
    const html = renderToStaticMarkup(<TransactionDialog {...conPagos} initialType="expense" initialMovement={editing as never} />);
    expect(html).not.toContain("payment-choice-row");
    expect(html).toContain('aria-label="Pagado con"');
  });
});
