/* U8.10 · «Simular un gasto» aceptaba un monto negativo: «-50» se leía como
 * un gasto de −S/ 50, lo disponible SUBÍA y la respuesta era «Cabe · Quedan
 * más de lo que tienes». Un gasto simulado es positivo o no es nada. */
import { describe, expect, it } from "vitest";
import { montoSimulado } from "../money";

describe("el monto de un gasto simulado", () => {
  it("un negativo no simula nada", () => {
    expect(montoSimulado("-50", "PEN")).toBe(0);
    expect(montoSimulado("−50", "PEN")).toBe(0);
  });
  it("uno positivo se lee en céntimos", () => {
    expect(montoSimulado("45,90", "PEN")).toBe(4590);
  });
  it("vacío o ilegible, nada", () => {
    expect(montoSimulado("", "PEN")).toBe(0);
    expect(montoSimulado("abc", "PEN")).toBe(0);
  });
});
