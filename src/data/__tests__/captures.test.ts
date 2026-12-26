import { describe, expect, it } from "vitest";
import { DIAS_EN_EL_BUZON, categoriasParaElAtajo, gastoDesdeCaptura, leerCapturas, movimientoDesdeCaptura, posibleRepetido, proponerGasto, seBorraPronto, type CapturaDelAtajo } from "../captures";
// @ts-expect-error: el Worker es JavaScript sin tipos.
import { CAPTURE_RETENTION_DAYS } from "../../../worker/relay/capture.js";
import { validateMovement } from "../validate";
import type { Category, PaymentInstrument } from "../model";
import { T0, account, card, emptyDoc, expense } from "./helpers";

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

const captura = (over: Partial<CapturaDelAtajo> = {}): CapturaDelAtajo => ({ id: "c1", receivedAt: Date.UTC(2026, 11, 20, 14, 41), monto: "12.50", ...over });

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

describe("lo que no es un gasto", () => {
  const conFuente = emptyDoc({ ...doc, incomeSources: [{ id: "extra", name: "Extra", updatedAt: T0 } as never] });
  const ingreso = captura({ medio: "Yape", tipo: "ingreso", monto: "50" });
  const traslado = captura({ medio: "Yape", tipo: "traslado", monto: "80" });

  it("un tipo desconocido no pasa la frontera", () => {
    const [a, b] = leerCapturas({ items: [{ id: "a", receivedAt: 2, monto: "5", tipo: "ingreso" }, { id: "b", receivedAt: 1, monto: "5", tipo: "otro" }] });
    expect(a.tipo).toBe("ingreso");
    expect(b.tipo).toBeUndefined();
  });

  it("un ingreso propone la cuenta de Yape y pide la fuente", () => {
    const p = proponerGasto(conFuente, ingreso);
    expect(p.pago?.key).toBe("acc:bcp");
    expect(p.categoryId).toBeUndefined();
    expect(movimientoDesdeCaptura(conFuente, ingreso, { pagoKey: "acc:bcp" })).toEqual({ error: "Elige la fuente." });
    const m = movimientoDesdeCaptura(conFuente, ingreso, { pagoKey: "acc:bcp", sourceId: "extra" });
    expect(m).toMatchObject({ kind: "income", amountMinor: 5000, accountId: "bcp", sourceId: "extra", instrumentId: "yape" });
    expect(validateMovement(m as never, conFuente).errors).toEqual([]);
  });

  it("un traslado pasa entre dos cuentas de la misma moneda", () => {
    const m = movimientoDesdeCaptura(doc, traslado, { pagoKey: "acc:bcp", destinoKey: "acc:ibk" });
    expect(m).toMatchObject({ kind: "transfer", amountMinor: 8000, from: { kind: "account", id: "bcp" }, to: { kind: "account", id: "ibk" } });
    expect(movimientoDesdeCaptura(doc, traslado, { pagoKey: "acc:bcp", destinoKey: "acc:bcp" })).toEqual({ error: "Elige dos cuentas distintas." });
    expect(movimientoDesdeCaptura(doc, traslado, { pagoKey: "acc:bcp", destinoKey: "acc:usd" })).toHaveProperty("error");
  });

  it("avisa del repetido sólo entre los de su tipo", () => {
    const gasto = { ...expense({ id: "g", amountMinor: 5000, date: "2026-12-20" }), accountId: "bcp" };
    expect(posibleRepetido({ ...conFuente, movements: [gasto] } as never, ingreso)).toBeUndefined();
    const previo = { ...gasto, id: "i", kind: "income", sourceId: "extra" };
    expect(posibleRepetido({ ...conFuente, movements: [previo] } as never, ingreso)?.id).toBe("i");
  });
});

describe("proponerGasto", () => {
  it("un gasto que llega con el aparato en otro país lleva la fecha y la hora de Lima", () => {
    // 1:00 a. m. del 25 en UTC son las 8:00 p. m. del 24 en Lima.
    expect(proponerGasto(doc, captura({ receivedAt: Date.UTC(2026, 11, 25, 1) }))).toMatchObject({ date: "2026-12-24", time: "20:00" });
  });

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

  it("una tarjeta o un medio que no reconoce no se carga a otra cuenta: se pregunta", () => {
    for (const over of [{ tarjeta: "Interbank Amex" }, { tarjeta: "Diners" }, { tarjeta: "Visa Débito Scotiabank" }, { medio: "Apple Cash" }, { medio: "Plin" }, { moneda: "USD" }, {}]) {
      expect([over, proponerGasto(doc, captura(over)).pago?.key]).toEqual([over, undefined]);
    }
    expect(proponerGasto(doc, captura({ tarjeta: "Interbank Débito" })).pago?.key).toBe("acc:ibk");
  });

  it("sin pista, propone sólo si hay una única forma de pagar", () => {
    const unaSola = emptyDoc({ accounts: [{ ...account("bcp"), name: "BCP Ahorros" }] });
    expect(proponerGasto(unaSola, captura())).toMatchObject({ pagoPorque: "unica", pago: { accountId: "bcp" } });
    expect(proponerGasto(unaSola, captura({ tarjeta: "Diners" })).pago).toBeUndefined();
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

  it("la cuenta puesta en el medio gana a lo último elegido, y sin cuenta no se adivina", () => {
    expect(proponerGasto(doc, captura({ medio: "Yape" }), { yape: "acc:ibk" }).pago?.key).toBe("acc:bcp");
    const sinCuenta = { ...doc, paymentInstruments: [{ ...yape, accountId: undefined }] };
    expect(proponerGasto(sinCuenta, captura({ medio: "Yape" })).pago).toBeUndefined();
    expect(proponerGasto(sinCuenta, captura({ medio: "Yape" }), { yape: "acc:ibk" }).pago?.key).toBe("acc:ibk");
    const dosPlin = { ...doc, paymentInstruments: [{ ...yape, id: "p1", name: "Plin Interbank", accountId: "ibk" }, { ...yape, id: "p2", name: "Plin BCP", accountId: "bcp" }] };
    expect(proponerGasto(dosPlin, captura({ medio: "Plin" }), { plin: "acc:bcp" }).pago?.key).toBe("acc:bcp");
    expect(proponerGasto(dosPlin, captura({ medio: "Plin Interbank" })).pago?.key).toBe("acc:ibk");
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

describe("lo que la persona eligió antes", () => {
  it("gana al parecido de nombres, si sigue vivo", () => {
    const p = proponerGasto(doc, captura({ tarjeta: "BCP Visa" }), { "bcp visa": "acc:ibk" });
    expect(p.pago).toMatchObject({ key: "acc:ibk", method: "debit", accountId: "ibk" });
    expect(p.pagoPorque).toBe("recordado");
    // Una cuenta que ya no existe no cuenta.
    expect(proponerGasto(doc, captura({ tarjeta: "BCP Visa" }), { "bcp visa": "acc:borrada" }).pago).toMatchObject({ key: "card:visa" });
  });

  it("con Yape recordado en su cuenta, conserva el medio", () => {
    const p = proponerGasto(doc, captura({ medio: "Yape" }), { yape: "acc:bcp" });
    expect(p.pago).toMatchObject({ accountId: "bcp", instrumentId: "yape" });
  });
});

describe("posibleRepetido", () => {
  const conGasto = (over = {}) => ({ ...doc, movements: [expense({ id: "m1", amountMinor: 1250, date: "2026-12-19", accountId: "bcp", note: "Tambo Larco", ...over })] });

  it("avisa de un gasto igual de la víspera con el mismo pago o el mismo comercio", () => {
    expect(posibleRepetido(conGasto(), captura(), { pagoKey: "acc:bcp" })?.id).toBe("m1");
    expect(posibleRepetido(conGasto({ accountId: "ibk" }), captura({ comercio: "tambo larco" }), { pagoKey: "acc:bcp" })?.id).toBe("m1");
  });

  it("no avisa con otro monto, otro día lejano o nada en común", () => {
    expect(posibleRepetido(conGasto({ amountMinor: 1300 }), captura(), { pagoKey: "acc:bcp" })).toBeUndefined();
    expect(posibleRepetido(conGasto({ date: "2026-12-10" }), captura(), { pagoKey: "acc:bcp" })).toBeUndefined();
    expect(posibleRepetido(conGasto({ accountId: "ibk", note: "Otra cosa" }), captura({ comercio: "Tambo" }), { pagoKey: "acc:bcp" })).toBeUndefined();
    expect(posibleRepetido(conGasto({ deletedAt: T0 }), captura(), { pagoKey: "acc:bcp" })).toBeUndefined();
  });
});

describe("constancias con número de operación", () => {
  it("la operación va en la nota y delata la misma constancia ya anotada", () => {
    const c = captura({ comercio: "Juan Pérez", medio: "Yape", operacion: "03512345" });
    expect(proponerGasto(doc, c).note).toBe("Juan Pérez · op. 03512345");
    const anotado = { ...doc, movements: [expense({ id: "m9", amountMinor: 999, date: "2026-11-01", accountId: "ibk", note: "Juan Pérez · op. 03512345" })] };
    expect(posibleRepetido(anotado, c)?.id).toBe("m9");
    // Una operación más corta que empieza igual es otra.
    expect(posibleRepetido(anotado, { ...c, operacion: "0351234", monto: "1" })).toBeUndefined();
  });
});

describe("lo que se borra solo del buzón", () => {
  it("la app y el servidor cuentan los mismos días", () => {
    expect(DIAS_EN_EL_BUZON).toBe(CAPTURE_RETENTION_DAYS);
  });

  it("avisa sólo cuando faltan 15 días o menos", () => {
    const llego = new Date(2026, 9, 1, 12).getTime();
    expect(seBorraPronto({ receivedAt: llego }, new Date(2026, 10, 1, 12).getTime())).toBeUndefined();
    expect(seBorraPronto({ receivedAt: llego }, new Date(2026, 10, 20, 12).getTime())).toBe("2026-11-30");
    // Pasada la fecha (la limpieza aún no corrió), dice hoy.
    expect(seBorraPronto({ receivedAt: llego }, new Date(2026, 11, 2, 9).getTime())).toBe("2026-12-02");
  });
});

describe("lo que va del mes para el total del atajo", () => {
  it("cuenta el gasto del periodo por moneda, con sus fechas", async () => {
    const { resumenDelMes } = await import("../captures");
    const { emptyDoc, account, expense } = await import("./helpers");
    const d = emptyDoc({ accounts: [account("bcp")], movements: [
      expense({ id: "a", amountMinor: 1_250, date: "2026-12-03", accountId: "bcp" } as never),
      expense({ id: "b", amountMinor: 999, date: "2026-11-28", accountId: "bcp" } as never),
      expense({ id: "atajo-c9", amountMinor: 500, date: "2026-12-10", accountId: "bcp" } as never),
      expense({ id: "atajo-viejo", amountMinor: 500, date: "2026-11-10", accountId: "bcp" } as never)
    ] });
    const r = resumenDelMes(d, "PEN", "2026-12-20", "America/Lima");
    expect(r).toMatchObject({ desde: "2026-12-01", hasta: "2026-12-31", diaDeInicio: 1, base: "PEN", zona: "America/Lima" });
    expect(r.gastado.PEN).toBe(1_750);
  });
});

describe("el total del mes del atajo y la casa", () => {
  it("cuenta lo que pusiste para la casa, como Inicio", async () => {
    const { resumenDelMes } = await import("../captures");
    const { emptyDoc, account, expense, transfer } = await import("./helpers");
    const d = emptyDoc({ accounts: [account("bcp")], movements: [
      expense({ id: "a", amountMinor: 2_000, date: "2026-12-03", accountId: "bcp" } as never),
      // Plin a la caja de la casa: transferencia en el libro, gasto tuyo para Inicio.
      transfer({ id: "casa", amountMinor: 980_50, date: "2026-12-05", from: { kind: "account", id: "bcp" }, to: { kind: "account", id: "caja", profileId: "la-casa" } } as never)
    ] });
    expect(resumenDelMes(d, "PEN", "2026-12-20").gastado.PEN).toBe(2_000 + 980_50);
  });
});
