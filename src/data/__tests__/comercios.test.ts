import { describe, expect, it } from "vitest";
import { COMERCIOS_CONOCIDOS, categoriaParaTipo, comercioConocido, normalizar } from "../comercios";
import { proponerGasto, type CapturaDelAtajo } from "../captures";
import type { Category, PaymentInstrument } from "../model";
import { T0, account, emptyDoc, expense } from "./helpers";

const cat = (id: string, name: string, over: Partial<Category> = {}): Category =>
  ({ id, name, colorRole: "other", iconKey: "other", updatedAt: T0, ...over } as Category);

describe("comercioConocido", () => {
  it.each([
    ["TAMBO+ 0345 LARCO", "supermercado", "tambo"],
    ["PLAZA VEA SAN ISIDRO", "supermercado", "plaza vea"],
    ["Hipermercados Tottus", "supermercado", "hipermercados tottus"],
    ["UBER *TRIP", "transporte", "uber trip"],
    ["UBER EATS", "delivery", "uber eats"],
    ["Metro de Lima", "transporte", "metro de lima"],
    ["METRO LA MARINA", "supermercado", "metro"],
    ["APPLE.COM/BILL", "suscripcion", "apple com bill"],
    ["NETFLIX.COM", "suscripcion", "netflix"],
    ["INKAFARMA 123", "farmacia", "inkafarma"],
    ["PRIMAX AV. JAVIER PRADO", "combustible", "primax"],
    ["Luz del Sur", "servicios", "luz del sur"],
    ["Cineplanet Alcázar", "cine", "cineplanet"],
    ["Starbucks Larcomar", "cafe", "starbucks"],
    ["SMART FIT", "gimnasio", "smart fit"],
    ["H&M Jockey", "ropa", "h y m"]
  ])("«%s» es %s", (comercio, tipo, patron) => {
    expect(comercioConocido(comercio)).toEqual({ tipo, patron });
  });

  it("compara por palabras enteras", () => {
    expect(comercioConocido("Tambopata Tours")).toBeUndefined();
    expect(comercioConocido("Maximiliano")).toBeUndefined();
    expect(comercioConocido("")).toBeUndefined();
    expect(comercioConocido(undefined)).toBeUndefined();
  });

  it("la base tiene un tamaño útil y sin patrones vacíos", () => {
    expect(COMERCIOS_CONOCIDOS).toBeGreaterThan(200);
    expect(normalizar("  Café   Tostado! ")).toBe("cafe tostado");
  });
});

describe("categoriaParaTipo", () => {
  const categorias = [
    cat("comer", "Comer fuera", { iconKey: "food" }),
    cat("mercado", "Mercado", { iconKey: "food" }),
    cat("mov", "Moverme", { iconKey: "transport" }),
    cat("med", "Salud", { iconKey: "health" }),
    cat("subs", "Suscripciones", { iconKey: "services" }),
    cat("vieja", "Supermercado", { archived: true })
  ];

  it("busca por cómo suele llamarse la categoría", () => {
    expect(categoriaParaTipo(categorias, "supermercado")?.id).toBe("mercado");
    expect(categoriaParaTipo(categorias, "restaurante")?.id).toBe("comer");
    expect(categoriaParaTipo(categorias, "suscripcion")?.id).toBe("subs");
    expect(categoriaParaTipo(categorias, "farmacia")?.id).toBe("med");
  });

  it("cae en el icono sólo donde no hay confusión", () => {
    // «Moverme» no se llama como el transporte, pero su icono lo dice.
    expect(categoriaParaTipo(categorias, "combustible")?.id).toBe("mov");
    // El supermercado no cae en «Comer fuera» por compartir el icono de comida.
    expect(categoriaParaTipo([cat("comer", "Comer fuera", { iconKey: "food" })], "supermercado")).toBeUndefined();
  });

  it("no propone una categoría archivada", () => {
    expect(categoriaParaTipo([cat("vieja", "Supermercado", { archived: true })], "supermercado")).toBeUndefined();
  });
});

describe("la categoría que propone el buzón", () => {
  const yape = { id: "yape", name: "Yape", kind: "wallet", accountId: "bcp", colorRole: "other", iconKey: "wallet", updatedAt: T0 } as PaymentInstrument;
  const base = {
    accounts: [{ ...account("bcp"), name: "BCP" }],
    paymentInstruments: [yape],
    categories: [cat("comer", "Comer fuera", { iconKey: "food" }), cat("super", "Supermercado", { iconKey: "food" }), cat("antojos", "Antojos", { iconKey: "food" }), cat("corte", "Cuidado personal")]
  };
  const captura = (over: Partial<CapturaDelAtajo> = {}): CapturaDelAtajo => ({ id: "c", receivedAt: new Date(2026, 11, 20, 9, 0).getTime(), monto: "10", ...over });

  it("sin historial ni regla, la base de comercios sugiere", () => {
    const p = proponerGasto(emptyDoc(base), captura({ comercio: "TAMBO+ 0345 LARCO", tarjeta: "Visa" }));
    expect(p).toMatchObject({ categoryId: "super", categoriaPorque: "comercio" });
  });

  it("lo que la persona anotó antes en ese comercio pesa más que la base", () => {
    const doc = emptyDoc({ ...base, movements: [
      expense({ amountMinor: 1000, id: "m1", date: "2026-11-02", note: "Tambo Larco", categoryId: "antojos" }),
      expense({ amountMinor: 1000, id: "m2", date: "2026-12-01", note: "tambo · op. 1", categoryId: "antojos" }),
      expense({ amountMinor: 1000, id: "m3", date: "2026-10-01", note: "Tambo", categoryId: "super" })
    ] });
    expect(proponerGasto(doc, captura({ comercio: "TAMBO+ 0999 PARDO" }))).toMatchObject({ categoryId: "antojos", categoriaPorque: "historial" });
  });

  it("también recuerda a personas que no están en la base", () => {
    const doc = emptyDoc({ ...base, movements: [expense({ amountMinor: 1000, id: "m1", date: "2026-12-05", note: "Rosa Quispe", categoryId: "corte" })] });
    expect(proponerGasto(doc, captura({ comercio: "Rosa Quispe", medio: "Yape" }))).toMatchObject({ categoryId: "corte", categoriaPorque: "historial" });
  });

  it("lo anotado hace más de un año no cuenta", () => {
    const doc = emptyDoc({ ...base, movements: [expense({ amountMinor: 1000, id: "m1", date: "2025-11-01", note: "Tambo", categoryId: "antojos" })] });
    expect(proponerGasto(doc, captura({ comercio: "Tambo" })).categoriaPorque).toBe("comercio");
  });

  it("un apellido que coincide con un comercio, pagado por Yape, no se toma por el comercio", () => {
    const p = proponerGasto(emptyDoc(base), captura({ comercio: "Carlos Wong", medio: "Yape" }));
    expect(p.categoryId).toBeUndefined();
    expect(proponerGasto(emptyDoc(base), captura({ comercio: "Wong", medio: "Yape" })).categoryId).toBe("super");
  });

  it("la regla y lo elegido en el atajo siguen mandando", () => {
    const doc = emptyDoc({ ...base, categoryRules: [{ id: "r", match: "tambo", type: "expense", categoryId: "comer", updatedAt: T0 }] });
    expect(proponerGasto(doc, captura({ comercio: "Tambo" }))).toMatchObject({ categoryId: "comer", categoriaPorque: "regla" });
    expect(proponerGasto(doc, captura({ comercio: "Tambo", categoria: "Antojos" }))).toMatchObject({ categoryId: "antojos", categoriaPorque: "atajo" });
  });

  it("un comercio que nadie conoce llega sin categoría", () => {
    expect(proponerGasto(emptyDoc(base), captura({ comercio: "Inversiones Pérez SAC" })).categoryId).toBeUndefined();
  });
});
