import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DesdeAtajos } from "../DesdeAtajos";
import { AtajosSettings } from "../../account/AtajosSettings";
import type { Category } from "../../data/model";
import type { DisplayCategory } from "../../state/display";
import type { CapturaDelAtajo } from "../../data/captures";
import { T0, account, card, emptyDoc, expense } from "../../data/__tests__/helpers";

/* «Llegó del iPhone» (ADR-0012): lo que la persona ve antes de anotar. */
const cat = (id: string, name: string, emoji: string) => ({ id, name, emoji, colorRole: "other", iconKey: "other", updatedAt: T0 } as Category);
const doc = emptyDoc({
  accounts: [{ ...account("bcp"), name: "BCP Ahorros" }],
  creditCards: [{ ...card("visa"), name: "Visa BCP" }],
  categories: [cat("comida", "Comida", "🍔"), cat("taxi", "Taxi", "🚕")],
  categoryRules: [{ id: "r1", match: "tambo", type: "expense", categoryId: "comida", updatedAt: T0 }]
});
const categories = [
  { id: "comida", name: "Comida", emoji: "🍔", color: "olive", icon: () => null, isIncome: false },
  { id: "taxi", name: "Taxi", emoji: "🚕", color: "olive", icon: () => null, isIncome: false }
] as unknown as DisplayCategory[];
const llegada = new Date(2026, 11, 20, 9, 41).getTime();
const captura = (over: Partial<CapturaDelAtajo>): CapturaDelAtajo => ({ id: "c1", receivedAt: llegada, monto: "12.50", ...over });
const pintar = (items: CapturaDelAtajo[], d = doc) =>
  renderToStaticMarkup(<DesdeAtajos doc={d} categories={categories} estado={{ items, ocupados: new Set() }} />);

describe("Llegó del iPhone", () => {
  it("sin nada en el buzón no dibuja nada", () => {
    expect(pintar([])).toBe("");
  });

  it("muestra el comercio, el monto, la tarjeta de Wallet y lo propuesto", () => {
    const html = pintar([captura({ comercio: "Tambo Larco", tarjeta: "BCP Visa" })]);
    expect(html).toContain("Llegó del iPhone · 1");
    // El monto es un botón para corregirlo si se leyó mal.
    expect(html).toMatch(/aria-label="Corregir el monto, S\/\s12[.,]50"/);
    expect(html).toContain("hoy, 09:41 · Apple Pay, BCP Visa");
    expect(html).toContain("Tambo Larco");
    expect(html).toContain("BCP Visa");
    expect(html).toMatch(/12[.,]50/);
    // La regla puso Comida: su emoji encabeza la fila.
    expect(html).toContain("🍔");
    expect(html).toContain("Anotar</button>");
    expect(html).toContain("Descartar</button>");
    // La regla ya dice Comida: no hace falta ofrecer «Siempre…».
    expect(html).not.toContain("siempre Comida");
  });

  it("limpia el nombre que manda Wallet y reconoce un fijo de Plan", () => {
    const conFijo = emptyDoc({ ...doc, recurringRules: [{ id: "nf", label: "Netflix", type: "expense", amountMinor: 4_490, cadence: "monthly", dueDay: 18, startDate: "2026-01-01", categoryId: "taxi", updatedAt: T0 } as never] });
    const html = pintar([captura({ comercio: "NETFLIX.COM", monto: "44.90", tarjeta: "Visa BCP" })], conFijo);
    expect(html).toContain("<strong>Netflix</strong>");
    expect(html).toContain("Es mi fijo «Netflix» (venció el 18 dic.)");
    expect(html).toMatch(/<input type="checkbox" checked=""/);
  });

  it("avisa cuando la categoría es sólo la sugerencia de la base de comercios", () => {
    const conMercado = emptyDoc({ ...doc, categories: [...doc.categories, cat("super", "Supermercado", "🛒")] });
    const html = pintar([captura({ comercio: "PLAZA VEA SAN ISIDRO", tarjeta: "Visa BCP" })], conMercado);
    expect(html).toContain("<strong>Plaza Vea</strong>");
    expect(html).toContain("Categoría sugerida por el tipo de comercio");
  });

  it("ofrece recordar la categoría cuando no hay regla para el comercio", () => {
    const html = pintar([captura({ comercio: "Oxxo", categoria: "🚕 Taxi" })]);
    expect(html).toContain("Usar siempre Taxi para «Oxxo»");
  });

  it("avisa si el libro ya tiene un gasto igual, y entonces no ofrece anotar todos", () => {
    const conGasto = { ...doc, movements: [expense({ amountMinor: 1250, date: "2026-12-20", accountId: "bcp", note: "Tambo Larco", categoryId: "comida" })] };
    const html = pintar([captura({ comercio: "Tambo Larco" }), captura({ id: "c2", monto: "7", comercio: "Tambo Larco" })], conGasto);
    expect(html).toContain("Ya hay un gasto igual");
    expect(html).not.toContain("Anotar todos");
    // Una sola vez el punto, aunque la fecha ya termine en punto.
    expect(html).not.toMatch(/\.\. Si es el mismo/);
    const ayer = pintar([captura({ comercio: "Tambo Larco" })], { ...doc, movements: [expense({ amountMinor: 1250, date: "2026-12-19", accountId: "bcp", note: "Tambo Larco", categoryId: "comida" })] });
    expect(ayer).toMatch(/del 19 dic\. Si es el mismo, descártalo\./);
  });

  it("con dos o más completos ofrece anotarlos de un toque", () => {
    const html = pintar([captura({ comercio: "Tambo" }), captura({ id: "c2", monto: "8", categoria: "Taxi" })]);
    expect(html).toContain("Anotar todos");
  });
});

describe("Ajustes › Cuenta › Anotar gastos desde el iPhone", () => {
  const conVentana = <T,>(fn: () => T): T => {
    const g = globalThis as unknown as { window?: unknown };
    const antes = g.window;
    g.window = { location: { origin: "https://flowtracker.example", protocol: "https:" } };
    try { return fn(); } finally { g.window = antes; }
  };
  const pintarAjustes = (inicial: NonNullable<Parameters<typeof AtajosSettings>[0]>["inicial"]) => conVentana(() => renderToStaticMarkup(<AtajosSettings inicial={inicial} />));

  it("sin activar, un solo botón: Activar", () => {
    const html = pintarAjustes({ estado: { active: false } });
    expect(html).toContain("Activar</button>");
    expect(html).not.toContain("Copiar mi enlace");
  });

  it("recién activado, pasos simples con el enlace para copiar", () => {
    const html = pintarAjustes({ estado: { active: true, createdAt: llegada, lastUsedAt: null }, clave: "fta_prueba" });
    expect(html).toContain("Copiar mi enlace");
    // El enlace largo no se muestra de entrada: basta el botón; se ve si se pide.
    expect(html).not.toContain("fta_prueba");
    expect(html).toContain("Ver el enlace");
    expect(html).toContain("Ponlo en tu pantalla de inicio");
    expect(html).toContain("Activo, todavía sin gastos");
    // Sin enlaces de iCloud configurados, lo dice en palabras simples.
    expect(html).toContain("todavía no están listos para agregar con un toque");
    // Lo técnico queda plegado en «Más opciones».
    expect(html).toMatch(/<details[^>]*><summary><span>Más opciones<\/span>/);
  });

  it("en otro aparato no muestra el enlace y explica cómo conseguir uno", () => {
    const html = pintarAjustes({ estado: { active: true, createdAt: llegada, lastUsedAt: llegada } });
    expect(html).not.toContain("fta_");
    expect(html).toContain("solo se puede copiar en el aparato donde lo activaste");
    expect(html).toContain("Funcionando, el último llegó el");
    // Con un gasto ya llegado, el paso de agregar los atajos se ve hecho.
    expect(html).toContain('<li class="is-hecho"><strong>Agrega los atajos</strong>');
  });

  it("el camino principal no usa palabras técnicas", () => {
    const html = pintarAjustes({ estado: { active: true, createdAt: llegada, lastUsedAt: null }, clave: "fta_prueba" });
    const principal = html.slice(0, html.indexOf("<details"));
    for (const palabra of ["buzón", "clave", "JSON", "POST", "URL", "terminal", "npm"]) expect(principal, palabra).not.toContain(palabra);
  });
});
