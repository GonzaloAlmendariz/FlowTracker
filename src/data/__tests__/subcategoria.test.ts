/* Una sola respuesta para el formulario, «Por anotar» y los pagos fijos (INT-01). */
import { describe, expect, it } from "vitest";
import { proponerGasto } from "../captures";
import type { Movement, ProfileDocument } from "../model";
import { proponerSubcategoria, recurringTargetFor } from "../subcategoria";
import { emptyDoc } from "./helpers";

const HOY = "2026-12-22";
const cat = (id: string, name: string, over = {}) => ({ id, name, colorRole: "other", iconKey: "other", updatedAt: 1, ...over });
let n = 0;
const g = (note: string, categoryId: string, date: string, over = {}): Movement => ({ kind: "expense", id: `m${n++}`, amountMinor: 1_000, date, note, categoryId, behavior: "flexible", paymentMethod: "debit", accountId: "a", createdAt: n, updatedAt: 1, ...over }) as Movement;
const libro = (movements: Movement[], over = {}): ProfileDocument => emptyDoc({
  categories: [cat("mercado", "Mercado"), cat("cafe", "Cafetería"), cat("salidas", "Salidas"), cat("taxi", "Taxi")], movements, ...over
} as unknown as Partial<ProfileDocument>);
const propone = (doc: ProfileDocument, texto: string) => proponerSubcategoria(doc, texto, HOY)?.categoryId;

describe("la subcategoría que se propone", () => {
  const rosita = libro([
    ...["01", "02", "03", "04", "05"].map((dia) => g("Bodega Rosita", "mercado", `2026-11-${dia}`)),
    g("Bodega Rosita", "cafe", "2026-12-01"), g("Bodega Rosita", "cafe", "2026-12-02")
  ]);
  it("es la misma en el formulario, lo que llega del iPhone y un pago fijo", () => {
    expect(propone(rosita, "bodega rosita")).toBe("cafe");
    expect(proponerGasto(rosita, { id: "c", receivedAt: new Date(2026, 11, 22, 9, 0).getTime(), monto: "10", comercio: "BODEGA ROSITA 0345" }).categoryId).toBe("cafe");
    expect(recurringTargetFor(rosita, "Bodega Rosita", "expense", HOY)).toBe("cafe");
  });
  it("una excepción no cambia la costumbre, y tres distintas no proponen nada", () => {
    const tres = (a: string, b: string, c: string) => libro([g("Quiosco Ana", a, "2026-12-03"), g("Quiosco Ana", b, "2026-12-02"), g("Quiosco Ana", c, "2026-12-01")]);
    expect(propone(tres("cafe", "mercado", "mercado"), "Quiosco Ana")).toBe("mercado");
    expect(propone(tres("cafe", "mercado", "salidas"), "Quiosco Ana")).toBeUndefined();
  });
  it("sigue con el nombre cuando se agrega algo, y no mezcla dos bodegas", () => {
    expect(propone(rosita, "Bodega Rosita con Rocco")).toBe("cafe");
    expect(propone(libro([g("Bodega Sur", "salidas", "2026-12-01")]), "Bodega Rosita")).not.toBe("salidas");
  });
  it("una palabra común vale sola, y no se busca dentro de otros nombres", () => {
    const doc = libro([g("Taxi", "salidas", "2026-12-01")]);
    expect(propone(doc, "taxi")).toBe("salidas");
    expect(propone(libro([g("Cena con Rocco", "salidas", "2026-12-01")]), "Rocco")).toBeUndefined();
  });
  it("sin registros, la lista de comercios, pero no por el apellido de una persona", () => {
    expect(proponerSubcategoria(libro([]), "Wong", HOY)).toEqual({ categoryId: "mercado", porque: "comercio" });
    expect(propone(libro([]), "Carlos Wong")).toBeUndefined();
  });
  it("si los registros de un comercio conocido no coinciden, la lista tampoco propone", () => {
    const distintos = [g("Wong", "cafe", "2026-12-03"), g("Wong", "salidas", "2026-12-02"), g("Wong", "taxi", "2026-12-01")];
    expect(propone(libro(distintos), "Wong")).toBeUndefined();
    expect(propone(libro(distintos.slice(0, 2)), "Wong Óvalo")).toBeUndefined();
  });
  it("la regla escrita manda, y una subcategoría archivada no se propone", () => {
    expect(proponerSubcategoria({ ...rosita, categoryRules: [{ id: "r", match: "rosita", type: "expense", categoryId: "salidas", updatedAt: 1 }] } as ProfileDocument, "Bodega Rosita", HOY)).toEqual({ categoryId: "salidas", porque: "regla", regla: "rosita" });
    expect(propone(libro([g("Quiosco Ana", "vieja", "2026-12-01")], { categories: [cat("vieja", "Vieja", { archived: true })] }), "Quiosco Ana")).toBeUndefined();
  });
  it("lo repartido, lo de la casa y las devoluciones no enseñan", () => {
    for (const over of [{ advanceFor: "casa" }, { refundOf: "x" }, { splits: [{ categoryId: "cafe", amountMinor: 1_000 }] }]) {
      expect(propone(libro([g("Quiosco Ana", "salidas", "2026-12-01", over)]), "Quiosco Ana")).toBeUndefined();
    }
  });
});
