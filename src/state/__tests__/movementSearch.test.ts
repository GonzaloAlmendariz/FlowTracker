import { describe, expect, it } from "vitest";
import { amountsLabel, categoryFilterMatcher, dayNet, highlightParts, highlightWords, movementMatcher, movementShares, movementTotals } from "../movementSearch";
import type { DisplayTx } from "../display";

const HOY = "2026-12-21";
let n = 0;
const tx = (over: Partial<DisplayTx>): DisplayTx => ({ id: `t${n++}`, description: "Movimiento", amount: 10, currency: "PEN", type: "expense", date: "2026-12-05", categoryId: "food", ...over });
const categories = [{ id: "food", name: "Alimentación" }, { id: "health", name: "Salud" }];

const lista = [
  tx({ id: "taxi-visa", description: "Taxi al aeropuerto", amount: 12.5, paymentLabel: "Visa Signature", paymentMethod: "credit", date: "2026-12-20" }),
  tx({ id: "taxi-yape", description: "Taxi vuelta", amount: 15.5, mediumLabel: "Yape", date: "2026-12-20" }),
  tx({ id: "monitor", description: "Monitor", amount: 1350, date: "2026-12-09" }),
  tx({ id: "ticket", description: "Ticket 4521", amount: 45.9, date: "2025-11-12" }),
  tx({ id: "libro", description: "Libro", amount: 20, currency: "USD", date: "2026-12-11" }),
  tx({ id: "dividida", description: "Compra", amount: 100, date: "2026-11-02", splits: [{ categoryId: "food", amountMinor: 7_000 }, { categoryId: "health", amountMinor: 3_000 }] }),
  tx({ id: "gas", description: "Gas", amount: 60, type: "household", householdLabel: "Servicios", date: "2026-10-10" })
];
const busca = (query: string) => { const pasa = movementMatcher(query, categories, HOY); return lista.filter(pasa).map((row) => row.id); };

describe("buscar un movimiento como se le recuerda", () => {
  it("un número es un monto o parte del nombre, nunca un pedazo de la fecha", () => {
    // Antes «12» encontraba todo diciembre: «2026-12-05» lo contiene.
    expect(busca("12")).toEqual(["taxi-visa"]);
    expect(busca("45")).toEqual(["ticket"]);
    expect(busca("4521")).toEqual(["ticket"]);
  });

  it("cada palabra se busca por su lado y todas tienen que estar", () => {
    expect(busca("taxi visa")).toEqual(["taxi-visa"]);
    expect(busca("yape taxi")).toEqual(["taxi-yape"]);
    expect(busca("taxi 15,50")).toEqual(["taxi-yape"]);
    expect(busca("taxi monitor")).toEqual([]);
  });

  it("el monto se escribe como sea: coma, miles o símbolo", () => {
    expect(busca("12,50")).toEqual(["taxi-visa"]);
    expect(busca("1,350")).toEqual(["monitor"]);
    expect(busca("S/ 1350")).toEqual(["monitor"]);
    expect(busca("$20")).toEqual(["libro"]);
    expect(busca("s/20")).toEqual([]);
  });

  it("las fechas, como se dicen", () => {
    for (const query of ["20 dic", "20 de diciembre", "20/12", "2026-12-20", "ayer"]) expect(busca(query), query).toEqual(["taxi-visa", "taxi-yape"]);
    expect(busca("noviembre")).toEqual(["ticket", "dividida"]);
    expect(busca("nov 2025")).toEqual(["ticket"]);
    expect(busca("hoy")).toEqual([]);
  });

  it("sin tildes, por categoría, por la parte de un gasto dividido y por lo de la casa", () => {
    expect(busca("alimentacion")).toContain("monitor");
    expect(busca("salud")).toEqual(["dividida"]);
    expect(busca("casa")).toEqual(["gas"]);
    expect(busca("servicios")).toEqual(["gas"]);
  });

  it("en la casa, también por quien pagó", () => {
    const pasa = movementMatcher("luz maria", categories, HOY, new Map([["p2", "María"]]));
    expect([tx({ id: "a", description: "Luz", paidBy: "p2" }), tx({ id: "b", description: "Luz", paidBy: "p1" })].filter(pasa).map((row) => row.id)).toEqual(["a"]);
  });

  it("vacía, no esconde nada", () => expect(busca("  ")).toHaveLength(lista.length));
});

describe("lo que suma una lista", () => {
  it("cada moneda por su lado, los soles primero, y lo devuelto resta", () => {
    const totals = movementTotals([...lista, tx({ amount: 5, refund: true }), tx({ type: "income", amount: 900 })]);
    expect(totals.count).toBe(9);
    expect(amountsLabel(totals.spent).replace(/\u00a0/g, " ")).toBe("S/ 1,578.90 y USD 20.00");
    expect(amountsLabel(totals.earned).replace(/\u00a0/g, " ")).toBe("S/ 900.00");
  });

  it("con una categoría elegida, lo dividido suma sólo su parte", () => {
    expect(movementTotals(lista.filter((row) => row.id === "dividida"), (id) => id === "health").spent).toEqual([{ currency: "PEN", minor: 3_000 }]);
  });

  it("un día suma entero, con lo de la casa; si mezcla monedas no inventa un total", () => {
    expect(dayNet(lista, "2026-12-20")).toEqual({ count: 2, currency: "PEN", minor: -2800 });
    expect(dayNet(lista, "2026-10-10")).toEqual({ count: 1, currency: "PEN", minor: -6000 });
    expect(dayNet([...lista, tx({ date: "2026-12-11" })], "2026-12-11")).toBeNull();
  });
});

describe("marcar lo que coincide", () => {
  const marcado = (text: string, query: string) => highlightParts(text, highlightWords(query)).filter((part) => part.hit).map((part) => part.text);

  it("marca el texto original aunque se busque sin tildes ni mayúsculas", () => {
    expect(marcado("Alimentación y café", "cafe")).toEqual(["café"]);
    expect(marcado("Taxi al aeropuerto", "TAXI")).toEqual(["Taxi"]);
  });

  it("nunca cambia el texto, sólo lo parte", () => {
    for (const text of ["Taxi al aeropuerto", "🍽️ Devolución", ""]) expect(highlightParts(text, ["a", "vuel"]).map((part) => part.text).join("")).toBe(text);
  });
});

describe("en qué se fue", () => {
  it("reparte los divididos, junta lo de la casa y suma lo mismo que el total de la lista", () => {
    const shares = movementShares(lista, "expense", "PEN");
    expect(shares.reduce((sum, row) => sum + row.minor, 0)).toBe(movementTotals(lista).spent.find((entry) => entry.currency === "PEN")?.minor);
    expect(shares.find((row) => row.id === "health")?.minor).toBe(3_000);
    expect(shares.map((row) => row.minor)).toEqual([...shares.map((row) => row.minor)].sort((a, b) => b - a));
    expect(shares.some((row) => row.minor === 6_000)).toBe(true);
  });

  it("una devolución resta de su categoría", () => {
    expect(movementShares([tx({ amount: 50 }), tx({ amount: 20, refund: true })], "expense", "PEN")).toEqual([{ id: "food", minor: 3_000 }]);
  });
});

describe("filtro de categoría", () => {
  // Plan y Análisis suman el gasto de una subcategoría archivada en su grupo; el filtro lo dejaba fuera.
  const todas = [{ id: "food", groupId: "g-comida" }, { id: "archivada", groupId: "g-comida" }, { id: "health", groupId: "g-salud" }];

  it("el grupo entero incluye sus subcategorías archivadas", () => {
    expect(["food", "archivada", "health", "otra"].filter(categoryFilterMatcher("g:g-comida", todas))).toEqual(["food", "archivada"]);
  });

  it("una sola subcategoría no trae las demás", () => {
    expect(["food", "archivada"].filter(categoryFilterMatcher("archivada", todas))).toEqual(["archivada"]);
  });
});
