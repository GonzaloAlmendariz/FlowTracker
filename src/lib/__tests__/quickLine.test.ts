import { describe, expect, it } from "vitest";
import { addDays, todayISO } from "../../data/dates";
import { parseQuickLine, type QuickLineContext } from "../quickLine";

const ctx: QuickLineContext = {
  categories: [
    { id: "c-comida", name: "Comida" },
    { id: "c-transporte", name: "Transporte" },
    { id: "c-tiempo", name: "Tiempo libre" },
    { id: "s-sueldo", name: "Sueldo", isIncome: true }
  ],
  instruments: [{ value: "i-yape", label: "Yape", accountId: "a-saldo" }, { value: "i-plin", label: "Plin" }],
  accounts: [{ id: "a-bcp", name: "Cuenta sueldo" }, { id: "a-saldo", name: "Saldo digital" }],
  cards: [{ id: "k-visa", name: "Visa Signature", currency: "PEN" }]
};

describe("parseQuickLine", () => {
  it("lee descripción, monto y medio, y el medio trae su cuenta", () => {
    expect(parseQuickLine("taxi 12.50 yape", ctx)).toEqual({ type: "expense", amount: "12.50", description: "Taxi", instrumentId: "i-yape", accountId: "a-saldo" });
  });
  it("salta las palabras de relleno y encuentra la categoría", () => {
    expect(parseQuickLine("nuevo gasto 25 comida", ctx)).toEqual({ type: "expense", amount: "25", description: "Comida", categoryId: "c-comida" });
  });
  it("con + es un ingreso, y la fuente se busca entre las de ingreso", () => {
    expect(parseQuickLine("+1500 sueldo", ctx)).toMatchObject({ type: "income", amount: "1500", categoryId: "s-sueldo" });
  });
  it("coma decimal y miles", () => {
    expect(parseQuickLine("almuerzo 18,90", ctx)?.amount).toBe("18.90");
    expect(parseQuickLine("laptop 1,500.00 visa", ctx)).toMatchObject({ amount: "1500.00", cardId: "k-visa", cardCurrency: "PEN" });
  });
  it("una tarjeta por su primera palabra y una categoría de dos palabras", () => {
    expect(parseQuickLine("cine 30 visa tiempo libre", ctx)).toMatchObject({ cardId: "k-visa", categoryId: "c-tiempo", description: "Cine" });
  });
  it("«ayer» y «anteayer» son la fecha, no la descripción", () => {
    expect(parseQuickLine("taxi 12 ayer", ctx)).toEqual({ type: "expense", amount: "12", description: "Taxi", date: addDays(todayISO(), -1) });
    expect(parseQuickLine("taxi 12 anteayer", ctx)?.date).toBe(addDays(todayISO(), -2));
    expect(parseQuickLine("taxi 12 hoy", ctx)).toEqual({ type: "expense", amount: "12", description: "Taxi" });
  });
  it("las palabras que unen el nombre se quedan; las que presentan el medio o la categoría, no", () => {
    expect(parseQuickLine("pan de yema 5", ctx)?.description).toBe("Pan de yema");
    expect(parseQuickLine("café con leche 8 con yape", ctx)).toMatchObject({ description: "Café con leche", instrumentId: "i-yape" });
    expect(parseQuickLine("taxi con yape 12", ctx)?.description).toBe("Taxi");
    expect(parseQuickLine("gasto de 25 en comida", ctx)?.description).toBe("Comida");
    expect(parseQuickLine("menú 18 en comida", ctx)).toMatchObject({ description: "Menú", categoryId: "c-comida" });
  });
  it("sin monto no hay registro", () => {
    expect(parseQuickLine("taxi yape", ctx)).toBeNull();
    expect(parseQuickLine("   ", ctx)).toBeNull();
  });
  it("tildes y mayúsculas no importan", () => {
    expect(parseQuickLine("Pasaje 3 TRANSPORTE", ctx)).toMatchObject({ categoryId: "c-transporte", description: "Pasaje" });
  });
});
