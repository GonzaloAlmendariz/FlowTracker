import { describe, expect, it } from "vitest";
import { mergeById } from "../merge";

/* La pantalla recalcula lo que cambió de identidad: si al llegar un gasto del otro
   aparato cambiara el libro entero, recalcularía todo. */
const fila = (id: string, nota: string, updatedAt = 1) => ({ id, nota, updatedAt, createdAt: 1, deletedAt: null });

describe("fundir conserva lo que no cambió", () => {
  it("la lista entera, si del otro aparato llega lo mismo", () => {
    const local = [fila("a", "Pan"), fila("b", "Taxi")];
    expect(mergeById(local, structuredClone(local))).toBe(local);
  });

  it("cada fila igual, cuando llega una nueva", () => {
    const local = [fila("a", "Pan"), fila("b", "Taxi")];
    const fundido = mergeById(local, [...structuredClone(local), fila("c", "Luz")]);
    expect(fundido.map((f) => f.id)).toEqual(["a", "b", "c"]);
    expect(fundido[0]).toBe(local[0]);
    expect(fundido[1]).toBe(local[1]);
  });

  it("y toma la corregida", () => {
    const local = [fila("a", "Pan"), fila("b", "Taxi")];
    const fundido = mergeById(local, [fila("a", "Pan integral", 2), structuredClone(local[1])]);
    expect(fundido[0].nota).toBe("Pan integral");
    expect(fundido[1]).toBe(local[1]);
  });
});
