import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DesdeAtajos } from "../DesdeAtajos";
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
