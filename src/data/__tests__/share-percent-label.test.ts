import { describe, expect, it } from "vitest";
import { sharePercentLabel } from "../format";

/* Redondear una parte a «0%» o a «100%» no es redondear: es afirmar que una
 * categoría no tuvo nada, o que se llevó todo. La composición del año en el
 * libro de Gonzalo imprimía «Transporte · S/ 6.70 · 0%», con el monto al lado
 * desmintiendo el porcentaje, y las cuatro partes sumaban 99 %. */
describe("la parte de un total no afirma un absoluto que no se cumple", () => {
  it("una parte con monto nunca se imprime como cero", () => {
    // S/ 6.70 de S/ 19 676,70 — la cifra medida en Análisis › Tendencias › Año.
    expect(sharePercentLabel((6.7 / 19_676.7) * 100)).toBe("<1%");
    expect(sharePercentLabel(0.49)).toBe("<1%");
  });

  it("el cero que sí es cero se imprime cero", () => {
    expect(sharePercentLabel(0)).toBe("0%");
  });

  it("una parte que no es el total nunca se imprime como el total", () => {
    expect(sharePercentLabel(99.6)).toBe(">99%");
    expect(sharePercentLabel(100)).toBe("100%");
    expect(sharePercentLabel(100.4)).toBe("100%");
  });

  it("los dos bordes valen igual cuando la cifra es negativa", () => {
    expect(sharePercentLabel(-0.3)).toBe(">-1%");
    expect(sharePercentLabel(-99.7)).toBe("<-99%");
    expect(sharePercentLabel(-100)).toBe("-100%");
  });

  it("en el resto del recorrido redondea", () => {
    expect(sharePercentLabel(55.497)).toBe("55%");
    expect(sharePercentLabel(28.46)).toBe("28%");
    expect(sharePercentLabel(16.008)).toBe("16%");
    expect(sharePercentLabel(112.8)).toBe("113%");
  });

  it("sin base no hay cifra", () => {
    expect(sharePercentLabel(Number.NaN)).toBe("—");
    expect(sharePercentLabel(Number.POSITIVE_INFINITY)).toBe("—");
  });
});
