import { describe, expect, it } from "vitest";
import { isMonthScoped } from "../../navigation";

/* Las cuatro pestañas del hogar hablan del MISMO ciclo, así que las cuatro
 * lo dicen y las cuatro dejan cambiarlo.
 *
 * Aportes estaba fuera «porque su propia pantalla ya la acota», y no la
 * acotaba: mostraba «S/ 1,700.00» sin decir de cuándo, mientras el dato sí
 * seguía al mes elegido en las otras pestañas. La cifra cambiaba al moverse
 * de mes en Reparto y en Aportes no había ni fecha ni selector. */
describe("el ciclo de la casa se ve en sus cuatro pestañas", () => {
  it("las cuatro están acotadas al mes", () => {
    for (const tab of ["resumen", "reparto", "aportes", "acuerdos"]) {
      expect(isMonthScoped("hogar", tab)).toBe(true);
    }
  });

  it("y las rutas que NO son mensuales siguen sin serlo", () => {
    expect(isMonthScoped("cuentas", "resumen")).toBe(false);
    expect(isMonthScoped("plan", "metas")).toBe(false);
    expect(isMonthScoped("plan", "categorias")).toBe(false);
  });
});
