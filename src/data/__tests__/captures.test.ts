import { describe, expect, it } from "vitest";
import { categoriasParaElAtajo, gastoDesdeCaptura, leerCapturas, proponerGasto, type CapturaDelAtajo } from "../captures";
import { validateMovement } from "../validate";
import type { Category, PaymentInstrument } from "../model";
import { T0, account, card, emptyDoc } from "./helpers";

const cat = (id: string, name: string, emoji?: string, over: Partial<Category> = {}): Category =>
  ({ id, name, emoji, colorRole: "other", iconKey: "other", updatedAt: T0, ...over } as Category);

const yape: PaymentInstrument = { id: "yape", name: "Yape", kind: "wallet", accountId: "bcp", colorRole: "other", iconKey: "wallet", updatedAt: T0 } as PaymentInstrument;

const doc = emptyDoc({
  accounts: [{ ...account("bcp"), name: "BCP Ahorros" }, { ...account("ibk"), name: "Interbank" }, { ...account("usd", "USD"), name: "Cuenta dólares" }],
  creditCards: [{ ...card("visa"), name: "Visa BCP Signature", currencies: ["PEN", "USD"] }],
  paymentInstruments: [yape],
  categories: [cat("comida", "Comida", "🍔"), cat("taxi", "Taxi", "🚕"), cat("vieja", "Vieja", undefined, { archived: true })],
  categoryRules: [{ id: "r1", match: "tambo", type: "expense", categoryId: "comida", updatedAt: T0 }]
});

const captura = (over: Partial<CapturaDelAtajo> = {}): CapturaDelAtajo => ({ id: "c1", receivedAt: new Date(2026, 11, 20, 9, 41).getTime(), monto: "12.50", ...over });

describe("leerCapturas", () => {
  it("deja fuera lo que no tiene la forma esperada y ordena lo más nuevo primero", () => {
    const lista = leerCapturas({ items: [
      { id: "a", receivedAt: 1, monto: "5" },
      { id: "b", receivedAt: 2, monto: "6", moneda: "pen", fecha: "ayer" },
      { id: "", receivedAt: 3, monto: "7" },
      { id: "c", receivedAt: 4 },
      null,
      "texto"
    ] });
    expect(lista.map((c) => c.id)).toEqual(["b", "a"]);
    expect(lista[0]).toMatchObject({ moneda: "PEN", fecha: undefined });
    expect(leerCapturas(null)).toEqual([]);
  });
});

describe("proponerGasto", () => {
  it("la tarjeta que dijo Wallet, aunque las palabras vengan en otro orden", () => {
    const p = proponerGasto(doc, captura({ tarjeta: "BCP Visa", comercio: "Tambo Larco" }));
    expect(p.pago).toEqual({ key: "card:visa", method: "credit", cardId: "visa" });
    expect(p.pagoPorque).toBe("tarjeta");
    // La regla «tambo» pone la categoría.
    expect(p.categoryId).toBe("comida");
    expect(p).toMatchObject({ date: "2026-12-20", time: "09:41", note: "Tambo Larco" });
  });

  it("Yape sale de la cuenta que la app ya sabe", () => {
    const p = proponerGasto(doc, captura({ medio: "yape", categoria: "🚕 Taxi" }));
    expect(p.pago).toEqual({ key: "acc:bcp", method: "debit", accountId: "bcp", instrumentId: "yape" });
    expect(p.categoryId).toBe("taxi");
  });

  it("la categoría elegida en el atajo se encuentra con o sin emoji", () => {
    expect(proponerGasto(doc, captura({ categoria: "comida" })).categoryId).toBe("comida");
    expect(proponerGasto(doc, captura({ categoria: "Vieja" })).categoryId).toBeUndefined();
  });

  it("sin pista, la primera cuenta en la moneda del gasto", () => {
    expect(proponerGasto(doc, captura({ moneda: "USD" })).pago).toMatchObject({ accountId: "usd" });
    expect(proponerGasto(doc, captura()).pago).toMatchObject({ accountId: "bcp" });
  });

  it("la fecha que mandó el atajo gana a la de llegada, y entonces no hay hora", () => {
    expect(proponerGasto(doc, captura({ fecha: "2026-12-18" }))).toMatchObject({ date: "2026-12-18", time: undefined });
  });
});

describe("gastoDesdeCaptura", () => {
  it("arma un gasto válido para el libro, ya revisado", () => {
    const gasto = gastoDesdeCaptura(doc, captura({ medio: "Yape" }), { pagoKey: "acc:bcp", categoryId: "comida" }, 123);
    expect("error" in gasto).toBe(false);
    expect(gasto).toMatchObject({ amountMinor: 1250, paymentMethod: "debit", accountId: "bcp", instrumentId: "yape", reviewedAt: 123 });
    expect(validateMovement(gasto as never, doc).ok).toBe(true);
  });

  it("si la persona cambia la cuenta, el Yape propuesto ya no va", () => {
    const gasto = gastoDesdeCaptura(doc, captura({ medio: "Yape" }), { pagoKey: "acc:ibk", categoryId: "comida" });
    expect(gasto).toMatchObject({ accountId: "ibk", instrumentId: undefined });
  });

  it("en una tarjeta de dos monedas, anota en la del gasto", () => {
    const gasto = gastoDesdeCaptura(doc, captura({ monto: "8.99", moneda: "USD" }), { pagoKey: "card:visa", categoryId: "comida" });
    expect(gasto).toMatchObject({ amountMinor: 899, paymentMethod: "credit", cardId: "visa", cardCurrency: "USD" });
    expect(validateMovement(gasto as never, doc).ok).toBe(true);
  });

  it("no mezcla monedas ni anota sin categoría o con un monto raro", () => {
    expect(gastoDesdeCaptura(doc, captura({ moneda: "USD" }), { pagoKey: "acc:bcp", categoryId: "comida" })).toHaveProperty("error");
    expect(gastoDesdeCaptura(doc, captura(), { pagoKey: "acc:bcp", categoryId: "" })).toHaveProperty("error");
    expect(gastoDesdeCaptura(doc, captura({ monto: "12.5.0" }), { pagoKey: "acc:bcp", categoryId: "comida" })).toHaveProperty("error");
    expect(gastoDesdeCaptura(doc, captura(), { pagoKey: "acc:nadie", categoryId: "comida" })).toHaveProperty("error");
  });

  it("lee el monto como se escribe en Perú", () => {
    expect(gastoDesdeCaptura(doc, captura({ monto: "1,234.90" }), { pagoKey: "acc:bcp", categoryId: "comida" })).toMatchObject({ amountMinor: 123_490 });
    expect(gastoDesdeCaptura(doc, captura({ monto: "25,90" }), { pagoKey: "acc:bcp", categoryId: "comida" })).toMatchObject({ amountMinor: 2_590 });
  });
});

describe("categoriasParaElAtajo", () => {
  it("las frecuentes primero, sin archivadas ni repetidas", () => {
    expect(categoriasParaElAtajo(doc, ["taxi", "vieja", "taxi"])).toEqual(["🚕 Taxi", "🍔 Comida"]);
    expect(categoriasParaElAtajo(doc, [], 1)).toEqual(["🍔 Comida"]);
  });
});
