import { describe, expect, it } from "vitest";
import { ROUTE_TITLES, SHARED_ROUTE_TITLES, isMonthScoped } from "../navigation";

/* En el teléfono el título de la página comparte fila con el selector de mes,
   y a 390 px le quedan unos 180 px: entran 16 letras. «Movimientos de la casa»
   se cortaba en «Movimientos d…» (revisión del 12-dic). El selector ya dice el
   ciclo y las caras arriba dicen que es la casa; el título sólo nombra la vista. */
const MAX = 16;
const conMes = (Object.keys(ROUTE_TITLES) as Array<keyof typeof ROUTE_TITLES>)
  .filter((route) => ["presupuesto", "ciclo", "todos", ""].some((sub) => isMonthScoped(route, sub)));

describe("los títulos que van junto al selector de mes", () => {
  it("hay rutas con selector de mes", () => expect(conMes.length).toBeGreaterThan(3));
  for (const route of conMes) {
    it(`${route} cabe en el teléfono, en un perfil y en la casa`, () => {
      expect(ROUTE_TITLES[route].title.length).toBeLessThanOrEqual(MAX);
      const casa = SHARED_ROUTE_TITLES[route];
      if (casa) expect(casa.title.length).toBeLessThanOrEqual(MAX);
    });
  }
});
