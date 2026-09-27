/* U8.8 · Las filas del reparto entre categorías usaban `key={index}`: al
 * quitar una del medio, React reusaba la de al lado y el foco y el estado del
 * selector saltaban de fila. Cada fila lleva un id estable. */
import { describe, expect, it } from "vitest";
import { filaDeReparto } from "../display";

describe("filas del reparto", () => {
  it("cada fila tiene su id, y quitar una del medio no cambia el de las demás", () => {
    const filas = [filaDeReparto("comida", "10"), filaDeReparto("casa", "20"), filaDeReparto("ocio", "30")];
    expect(new Set(filas.map((f) => f.key)).size).toBe(3);
    const sinLaDelMedio = filas.filter((_, i) => i !== 1);
    expect(sinLaDelMedio.map((f) => f.key)).toEqual([filas[0].key, filas[2].key]);
  });
});
