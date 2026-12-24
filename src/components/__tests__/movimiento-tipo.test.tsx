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
  accounts: [{ id: "a1", name: "Caja" }],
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
    expect(html).toContain("Más detalles");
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

/* El recorrido del 2026-12-21: menos toques para lo que pasa todos los días. */
describe("el formulario corto, a un toque", () => {
  const cat = (id: string, groupId: string) => ({ id, name: `Cat ${id}`, groupId, color: "olive", icon: () => null, isIncome: false });
  const varias = {
    ...base,
    categories: [cat("a", "g1"), cat("b", "g1"), cat("c", "g2"), cat("d", "g2")],
    categoryGroups: [{ id: "g1", name: "Uno", color: "olive" }, { id: "g2", name: "Dos", color: "olive" }],
    frequentCategoryIds: [],
    accounts: [{ id: "a1", name: "Efectivo", currency: "PEN" }]
  } as unknown as Parameters<typeof TransactionDialog>[0];

  it("con el libro recién abierto ya hay categorías a la vista, sin pasar por el grupo", () => {
    const html = renderToStaticMarkup(<TransactionDialog {...varias} initialType="expense" />);
    for (const id of ["a", "b", "c", "d"]) expect(html).toContain(`<span>Cat ${id}</span>`);
    expect(html).not.toContain("Clasificación");
    expect(html).not.toContain("Tus categorías de siempre");
  });
  it("ayer está a un toque, y hoy viene puesto", () => {
    const html = renderToStaticMarkup(<TransactionDialog {...varias} initialType="expense" />);
    expect(html).toMatch(/aria-pressed="true"[^>]*><span>Hoy<\/span>/);
    expect(html).toMatch(/aria-pressed="false"[^>]*><span>Ayer<\/span>/);
    expect(html).toContain("<span>Otro día</span>");
  });
  it("con una sola cuenta ya está elegida; en la casa se sigue preguntando", () => {
    const sola = renderToStaticMarkup(<TransactionDialog {...varias} initialType="expense" />);
    expect(sola).toMatch(/aria-pressed="true"[^>]*><span>Efectivo<\/span>/);
    const propios = { accounts: [{ id: "mio:a1", name: "Cuenta sueldo · De Ana, BCP", currency: "PEN" }], cards: [{ id: "mio:v", name: "Visa · De Ana, crédito", currency: "PEN" }], instruments: [], frequent: ["card:mio:v"], members: [] };
    const casa = renderToStaticMarkup(<TransactionDialog {...varias} initialType="expense" ownSources={propios} />);
    expect(casa).toMatch(/title="Efectivo" aria-pressed="false"/);
    // La cuenta de la casa primero, y las propias dicen de quién son.
    expect(casa).toMatch(/Efectivo<\/span><small>De la casa<\/small>.*<span>Visa<\/span><small>De Ana, crédito<\/small>.*<span>Cuenta sueldo<\/span><small>De Ana, BCP<\/small>/);
  });
});

/* Un solo control dice de quién es el gasto (REG-97). */
describe("Personal, La casa, A medias", () => {
  const conCasa = { ...base, profileId: "yo", household: { id: "casa", name: "La casa", members: [{ id: "yo", name: "Ana" }, { id: "rocco", name: "Rocco" }] } } as unknown as Parameters<typeof TransactionDialog>[0];
  const opciones = (html: string) => [...html.matchAll(/role="radio" aria-checked="(true|false)"[^>]*><span>([^<]+)<\/span>/g)].map(([, on, nombre]) => `${nombre}${on === "true" ? "*" : ""}`);

  it("abre en Personal, con las tres opciones y sin el interruptor de antes", () => {
    const html = renderToStaticMarkup(<TransactionDialog {...conCasa} initialType="expense" />);
    expect(opciones(html)).toEqual(["Personal*", "La casa", "A medias"]);
    expect(html).not.toContain("Gasto de la casa");
  });
  it("sin casa, en un ingreso o en una devolución no sale", () => {
    expect(opciones(renderToStaticMarkup(<TransactionDialog {...base} initialType="expense" />))).toEqual([]);
    expect(opciones(renderToStaticMarkup(<TransactionDialog {...conCasa} initialType="income" />))).toEqual([]);
  });
  it("con tres integrantes no se ofrece A medias", () => {
    const tres = { ...conCasa, household: { ...conCasa.household!, members: [...conCasa.household!.members, { id: "luz", name: "Luz" }] } };
    expect(opciones(renderToStaticMarkup(<TransactionDialog {...tres} initialType="expense" />))).toEqual(["Personal*", "La casa"]);
  });
});

/* Primero la categoría, después sus subcategorías (Gonzalo, 2026-12-24). */
describe("la categoría antes que la subcategoría", () => {
  const cat = (id: string, groupId: string) => ({ id, name: `Cat ${id}`, groupId, color: "olive", icon: () => null, isIncome: false });
  const dos = {
    ...base, categories: [cat("a", "g1"), cat("b", "g2")],
    categoryGroups: [{ id: "g1", name: "Uno", color: "olive" }, { id: "g2", name: "Dos", color: "olive" }]
  } as unknown as Parameters<typeof TransactionDialog>[0];
  it("sin elegir la categoría no salen subcategorías, y ninguna viene marcada", () => {
    const html = renderToStaticMarkup(<TransactionDialog {...dos} initialType="expense" />);
    const lista = html.match(/<div class="category-group-grid[^]*?<\/div>/)?.[0] ?? "";
    expect(lista).toContain("<span>Uno</span>");
    expect(lista).not.toContain('aria-checked="true"');
    expect(lista.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html).not.toContain("Cat a");
  });
});
