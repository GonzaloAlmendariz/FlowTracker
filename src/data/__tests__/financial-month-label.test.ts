import { describe, expect, it } from "vitest";
import { financialMonthLabel } from "../format";

describe("cómo se nombra un ciclo que no empieza el 1", () => {
  it("con inicio el 1 no hay nada que aclarar", () => {
    expect(financialMonthLabel("2026-10", 1)).toBe("octubre 2026");
  });

  /* «Octubre» a secas para algo que empieza el 26 de setiembre es cierto y
     engañoso a la vez. El rango no deja lugar a duda. */
  it("con inicio el 26 dice el rango de verdad", () => {
    // «set.» y no «sep»: es la abreviatura que escribe `es-PE`, y desde
    // `9a4…` es la única de la app. La de España venía de `date-fns`.
    expect(financialMonthLabel("2026-10", 26)).toBe("26 set. – 25 oct.");
  });

  it("un día que febrero no tiene se apoya en su último día real", () => {
    expect(financialMonthLabel("2026-03", 31)).toBe("28 feb. – 30 mar.");
  });
});
