import { describe, expect, it } from "vitest";
import { cycleFigureNaming } from "../../state/display";

/* El objetivo del ciclo de la casa es `max(planeado, gastado)`, y la pantalla
 * lo titulaba SIEMPRE «Presupuesto del ciclo». Sin plan —el estado de hoy,
 * porque planear el ciclo todavía no existe— o con el ciclo pasado, quien fija
 * la cifra es el gasto: llamarla presupuesto nombra un plan que no la gobierna
 * y tapa justo lo que Gonzalo pidió y no tiene.
 *
 * Se prueba aquí y no en el navegador porque el gate del hogar resiembra
 * `localStorage` en cada carga: toda mutación se borraba sola y los tres
 * estados medían lo mismo. */
const soles = (minor: number) => `S/ ${(minor / 100).toFixed(2)}`;

describe("cycleFigureNaming", () => {
  it("con un plan que alcanza, la cifra es el presupuesto y no necesita nota", () => {
    expect(cycleFigureNaming(200000, 150000, soles)).toEqual({ title: "Presupuesto del ciclo" });
  });

  it("gastar exactamente el plan sigue siendo el presupuesto", () => {
    expect(cycleFigureNaming(200000, 200000, soles)).toEqual({ title: "Presupuesto del ciclo" });
  });

  it("pasarse del plan cambia quién fija la cifra, y lo dice", () => {
    expect(cycleFigureNaming(162000, 183400, soles)).toEqual({
      title: "Gasto del ciclo",
      note: "se pasó del plan de S/ 1620.00"
    });
  });

  it("sin plan no hay presupuesto que nombrar", () => {
    expect(cycleFigureNaming(0, 183400, soles)).toEqual({
      title: "Gasto del ciclo",
      note: "todavía sin plan: se reparte lo que costó"
    });
  });

  it("sin plan y sin gasto no se inventa una nota", () => {
    expect(cycleFigureNaming(0, 0, soles)).toEqual({ title: "Gasto del ciclo" });
  });
});
