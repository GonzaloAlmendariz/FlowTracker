import { describe, expect, it } from "vitest";
import { COMERCIOS_CONOCIDOS, categoriaParaTipo, claveDeRegla, comercioConocido, nombreDeComercio, normalizar } from "../comercios";
import { gastoDesdeCaptura, proponerGasto, type CapturaDelAtajo } from "../captures";
import { confirmedRecurrenceDates } from "../selectors";
import type { RecurringRule } from "../model";
import type { Category, PaymentInstrument } from "../model";
import { T0, account, emptyDoc, expense } from "./helpers";

const cat = (id: string, name: string, over: Partial<Category> = {}): Category =>
  ({ id, name, colorRole: "other", iconKey: "other", updatedAt: T0, ...over } as Category);

describe("comercioConocido", () => {
  it.each([
    ["TAMBO+ 0345 LARCO", "bodega", "tambo"],
    ["PLAZA VEA SAN ISIDRO", "supermercado", "plaza vea"],
    ["Hipermercados Tottus", "supermercado", "hipermercados tottus"],
    ["UBER *TRIP", "taxi", "uber trip"],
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

describe("nombreDeComercio", () => {
  it.each([
    ["TAMBO+ 0345 LARCO LIMA PE", "Tambo"],
    ["UBER *TRIP", "Uber"],
    ["APPLE.COM/BILL", "Apple"],
    ["NETFLIX.COM", "Netflix"],
    ["PLAZA VEA SAN ISIDRO", "Plaza Vea"],
    ["LUZ DEL SUR", "Luz del Sur"],
    ["KFC JOCKEY PLAZA", "KFC"],
    ["INVERSIONES ANDINAS 2024 SAC LIMA PE", "Inversiones Andinas Sac"],
    ["PANADERIA SANTA ROSA 12 LIMA", "Panaderia Santa Rosa"],
    ["Rosa Quispe", "Rosa Quispe"],
    ["Tambo Larco", "Tambo Larco"],
    ["Panadería Santa Rosa", "Panadería Santa Rosa"]
  ])("«%s» se muestra «%s»", (crudo, limpio) => {
    expect(nombreDeComercio(crudo)).toBe(limpio);
  });

  it("vacío no inventa nada", () => {
    expect(nombreDeComercio("  ")).toBeUndefined();
    expect(nombreDeComercio(undefined)).toBeUndefined();
    expect(nombreDeComercio("1234")).toBe("1234");
  });

  it("la regla guarda la marca, que vale para todas las sucursales", () => {
    expect(claveDeRegla("TAMBO+ 0345 LARCO LIMA PE")).toBe("tambo");
    expect(claveDeRegla("Tambo Larco")).toBe("tambo");
    expect(claveDeRegla("INVERSIONES ANDINAS 2024 LIMA PE")).toBe("Inversiones Andinas");
    expect(claveDeRegla("Rosa Quispe")).toBe("Rosa Quispe");
  });
});

describe("un gasto que paga un fijo de Plan", () => {
  const netflix: RecurringRule = { id: "netflix", label: "Netflix", type: "expense", amountMinor: 4_490, cadence: "monthly", dueDay: 18, startDate: "2026-01-01", categoryId: "subs", paymentMethod: "debit", accountId: "bcp", updatedAt: T0 } as RecurringRule;
  const gym: RecurringRule = { id: "gym", label: "Gimnasio", type: "expense", amountMinor: 14_900, cadence: "monthly", dueDay: 22, startDate: "2026-01-01", categoryId: "salud", paymentMethod: "debit", accountId: "bcp", updatedAt: T0 } as RecurringRule;
  const doc = emptyDoc({
    accounts: [{ ...account("bcp"), name: "BCP" }],
    categories: [cat("subs", "Suscripciones"), cat("salud", "Salud", { iconKey: "health" }), cat("otros", "Otros")],
    recurringRules: [netflix, gym]
  });
  const captura = (over: Partial<CapturaDelAtajo> = {}): CapturaDelAtajo => ({ id: "c", receivedAt: new Date(2026, 11, 20, 9, 0).getTime(), monto: "44.90", ...over });

  it("lo reconoce por el nombre y el monto, y pone la categoría del fijo", () => {
    const p = proponerGasto(doc, captura({ comercio: "NETFLIX.COM", tarjeta: "BCP" }));
    expect(p.fijo).toEqual({ ruleId: "netflix", label: "Netflix", dueOn: "2026-12-18" });
    expect(p).toMatchObject({ categoryId: "subs", categoriaPorque: "fijo" });
  });

  it("al anotarlo, la fecha del fijo queda confirmada", () => {
    const gasto = gastoDesdeCaptura(doc, captura({ comercio: "NETFLIX.COM" }), { pagoKey: "acc:bcp", categoryId: "subs" }, T0);
    expect(gasto).toMatchObject({ recurringRuleId: "netflix", behavior: "fixed" });
    const anotado = { ...(gasto as object), id: "nuevo", updatedAt: T0, createdAt: T0 } as never;
    const despues = emptyDoc({ ...doc, movements: [anotado] });
    expect(confirmedRecurrenceDates(despues, netflix, ["2026-12-18"]).has("2026-12-18")).toBe(true);
  });

  it("si la persona dice que no es ése, no se ata", () => {
    const gasto = gastoDesdeCaptura(doc, captura({ comercio: "NETFLIX.COM" }), { pagoKey: "acc:bcp", categoryId: "subs", fijo: false }, T0);
    expect(gasto).toMatchObject({ behavior: "flexible", recurringRuleId: undefined });
  });

  it("con Gasto rápido, por la categoría elegida", () => {
    expect(proponerGasto(doc, captura({ monto: "149", categoria: "Salud" })).fijo?.ruleId).toBe("gym");
  });

  it("un gasto en soles no paga un fijo del mismo número en dólares", () => {
    const chat = { ...netflix, id: "chat", label: "ChatGPT", amountMinor: 2_000, dueDay: 20, accountId: "dolares" } as RecurringRule;
    const conDolares = emptyDoc({ ...doc, accounts: [...doc.accounts, { ...account("dolares", "USD"), name: "BCP dólares" }], recurringRules: [chat] });
    const enSubs = captura({ monto: "20", categoria: "Suscripciones" });
    expect(proponerGasto(conDolares, { ...enSubs, moneda: "PEN" }).fijo).toBeUndefined();
    expect(proponerGasto(conDolares, { ...enSubs, moneda: "USD" }).fijo?.ruleId).toBe("chat");
    // Sin moneda en el aviso, decide la cuenta elegida.
    expect(gastoDesdeCaptura(conDolares, enSubs, { pagoKey: "acc:bcp", categoryId: "subs" }, T0)).toMatchObject({ recurringRuleId: undefined });
    expect(gastoDesdeCaptura(conDolares, enSubs, { pagoKey: "acc:dolares", categoryId: "subs" }, T0)).toMatchObject({ recurringRuleId: "chat" });
  });

  it("un monto muy distinto, o un nombre que no se parece, no es el fijo", () => {
    expect(proponerGasto(doc, captura({ comercio: "NETFLIX.COM", monto: "90" })).fijo).toBeUndefined();
    expect(proponerGasto(doc, captura({ comercio: "Tambo", monto: "44.90" })).fijo).toBeUndefined();
    expect(proponerGasto(doc, captura({ monto: "44.90", categoria: "Otros" })).fijo).toBeUndefined();
  });
});
