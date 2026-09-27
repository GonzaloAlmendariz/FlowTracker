/* U8.9 · Un clic en el fondo cerraba el diálogo de un movimiento sin
 * preguntar, aunque hubiera un monto y una descripción escritos: en el
 * teléfono basta rozar fuera de la hoja para perderlo. Con algo escrito, el
 * fondo ya no cierra: pregunta. */
import { describe, expect, it } from "vitest";
import { hayAlgoEscrito } from "../display";

describe("¿hay algo escrito que se perdería?", () => {
  it("un movimiento nuevo con monto o descripción, sí", () => {
    expect(hayAlgoEscrito(null, { description: "", amount: "45" })).toBe(true);
    expect(hayAlgoEscrito(null, { description: "Cena", amount: "" })).toBe(true);
  });
  it("un movimiento nuevo vacío, no", () => {
    expect(hayAlgoEscrito(null, { description: "  ", amount: "" })).toBe(false);
  });
  it("una edición sin tocar, no; con el monto cambiado, sí", () => {
    const inicial = { description: "Cena", amount: 45 };
    expect(hayAlgoEscrito(inicial, { description: "Cena", amount: "45" })).toBe(false);
    expect(hayAlgoEscrito(inicial, { description: "Cena", amount: "46" })).toBe(true);
  });
});
