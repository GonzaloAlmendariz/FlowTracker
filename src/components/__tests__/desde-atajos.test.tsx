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
    expect(html).toContain("Tambo Larco");
    expect(html).toContain("BCP Visa");
    expect(html).toMatch(/12[.,]50/);
    // La regla puso Comida: su emoji encabeza la fila.
    expect(html).toContain("🍔");
    expect(html).toContain("Anotar</button>");
    expect(html).toContain("Descartar</button>");
    // La regla ya dice Comida: no hace falta ofrecer «Siempre…».
    expect(html).not.toContain("Siempre Comida");
  });

  it("ofrece recordar la categoría cuando no hay regla para el comercio", () => {
    const html = pintar([captura({ comercio: "Oxxo", categoria: "🚕 Taxi" })]);
    expect(html).toContain("Siempre Taxi para «Oxxo»");
  });

  it("avisa si el libro ya tiene un gasto igual, y entonces no ofrece anotar todos", () => {
    const conGasto = { ...doc, movements: [expense({ amountMinor: 1250, date: "2026-12-20", accountId: "bcp", note: "Tambo Larco", categoryId: "comida" })] };
    const html = pintar([captura({ comercio: "Tambo Larco" }), captura({ id: "c2", monto: "7", comercio: "Tambo Larco" })], conGasto);
    expect(html).toContain("Ya hay un gasto igual");
    expect(html).not.toContain("Anotar todos");
  });

  it("con dos o más completos ofrece anotarlos de un toque", () => {
    const html = pintar([captura({ comercio: "Tambo" }), captura({ id: "c2", monto: "8", categoria: "Taxi" })]);
    expect(html).toContain("Anotar todos");
  });
});

describe("Ajustes › Cuenta › Atajos del iPhone", () => {
  const conVentana = <T,>(fn: () => T): T => {
    const g = globalThis as unknown as { window?: unknown };
    const antes = g.window;
    g.window = { location: { origin: "https://flowtracker.example", protocol: "https:" } };
    try { return fn(); } finally { g.window = antes; }
  };

  it("recién creada, muestra la dirección y la clave una vez, con la guía", () => {
    const html = conVentana(() => renderToStaticMarkup(<AtajosSettings inicial={{ estado: { active: true, createdAt: llegada, lastUsedAt: null }, clave: "fta_prueba" }} />));
    expect(html).toContain("https://flowtracker.example/api/sync/v1/capture/fta_prueba");
    expect(html).toContain("no se vuelve a mostrar");
    expect(html).toContain("node scripts/atajos/armar-atajos.mjs &quot;https://flowtracker.example/api/sync/v1/capture/fta_prueba&quot;");
    expect(html).toContain("Cómo armar los atajos");
    expect(html).toContain("Todavía no llega ningún gasto.");
  });

  it("en uso, no vuelve a mostrar la clave y ofrece cambiarla o apagarla", () => {
    const html = conVentana(() => renderToStaticMarkup(<AtajosSettings inicial={{ estado: { active: true, createdAt: llegada, lastUsedAt: llegada } }} />));
    expect(html).not.toContain("fta_");
    expect(html).toContain("Último gasto recibido");
    expect(html).toContain("Crear otra clave");
    expect(html).toContain("Apagar el buzón");
  });

  it("sin clave, ofrece crearla", () => {
    const html = conVentana(() => renderToStaticMarkup(<AtajosSettings inicial={{ estado: { active: false } }} />));
    expect(html).toContain("Crear clave para Atajos");
    expect(html).not.toContain("Cómo armar los atajos");
  });
});
