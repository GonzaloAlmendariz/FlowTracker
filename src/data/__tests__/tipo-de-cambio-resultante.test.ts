import { describe, expect, it } from "vitest";
import { tipoDeCambioResultante } from "../money";

describe("tipo de cambio de una transferencia entre monedas", () => {
  const soles = { minor: 37500, currency: "PEN" };
  const dolares = { minor: 10000, currency: "USD" };

  it("dice soles por dólar en los dos sentidos", () => {
    expect(tipoDeCambioResultante(soles, dolares)).toBe("Tipo de cambio: S/ 3.750 por dólar");
    expect(tipoDeCambioResultante(dolares, soles)).toBe("Tipo de cambio: S/ 3.750 por dólar");
  });

  it("espera a que estén los dos montos", () => {
    expect(tipoDeCambioResultante(soles, { minor: null, currency: "USD" })).toBeUndefined();
    expect(tipoDeCambioResultante(soles, { minor: 0, currency: "USD" })).toBeUndefined();
  });
});
