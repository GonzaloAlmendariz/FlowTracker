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
    expect(cycleFigureNaming(200000, 150000, soles)).toEqual({ title: "Presupuesto del ciclo mensual" });
  });

  it("gastar exactamente el plan sigue siendo el presupuesto", () => {
    expect(cycleFigureNaming(200000, 200000, soles)).toEqual({ title: "Presupuesto del ciclo mensual" });
  });

  /* Pasarse del plan NO cambia quién fija la cifra. El plan se pone en la
     cuenta al iniciar el ciclo y el exceso sale de la reserva: «puede ser que
     algunos terminen costando más o menos pero eso se queda en la cuenta como
     reserva o sirve para pagar algo adicional» (2026-09-22). Antes esta rama
     rebautizaba la cifra «Gasto del ciclo» porque el objetivo pasaba a ser el
     real, y con eso se le volvía a pedir la diferencia a quien no tiene tope
     a media carrera. */
  it("pasarse del plan no cambia la cifra, y el exceso se nombra", () => {
    expect(cycleFigureNaming(162000, 183400, soles)).toEqual({
      title: "Presupuesto del ciclo mensual",
      note: "el ciclo se pasó en S/ 214.00, que sale de la reserva"
    });
  });

  /* Y la nota no afirma lo que no sabe: con la reserva por debajo del exceso,
     decir «sale de la reserva» es dar por resuelto lo que no lo está. */
  it("si la reserva no llega, la nota dice hasta dónde llega", () => {
    expect(cycleFigureNaming(12000, 183400, soles, 40000)).toEqual({
      title: "Presupuesto del ciclo mensual",
      note: "el ciclo se pasó en S/ 1714.00 y la reserva llega a S/ 400.00"
    });
  });

  it("con la reserva de sobra, el exceso sale de ahí", () => {
    expect(cycleFigureNaming(162000, 183400, soles, 500000)).toEqual({
      title: "Presupuesto del ciclo mensual",
      note: "el ciclo se pasó en S/ 214.00, que sale de la reserva"
    });
  });

  it("sin plan no hay presupuesto que nombrar", () => {
    expect(cycleFigureNaming(0, 183400, soles)).toEqual({
      title: "Gasto del ciclo mensual",
      note: "todavía sin plan: se reparte lo que costó"
    });
  });

  it("sin plan y sin gasto no se inventa una nota", () => {
    expect(cycleFigureNaming(0, 0, soles)).toEqual({ title: "Gasto del ciclo mensual" });
  });
});
