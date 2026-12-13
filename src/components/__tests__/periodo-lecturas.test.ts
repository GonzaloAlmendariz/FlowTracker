import { describe, expect, it } from "vitest";
import type { ProfileDocument } from "../../data/model";
import { todayISO } from "../../data/dates";
import { periodoDe, ventanaDeCiclos } from "../Readings";

/* Gonzalo, 2026-12-13: con diciembre sin gastos, «Concentración del gasto»
 * mostraba seis ciclos sin decir cuáles y parecía el análisis de otro mes.
 * Cada tarjeta de Análisis dice ahora qué ciclos lee. */

const año = todayISO().slice(0, 4);
const siguiente = String(Number(año) + 1);

const libro = (primeraFecha: string) => ({
  preferences: { startDayOfMonth: 1 },
  movements: [{ date: primeraFecha, deletedAt: null }],
  accounts: []
}) as unknown as ProfileDocument;

describe("qué ciclos lee una tarjeta", () => {
  it("un solo ciclo se nombra como ciclo", () => {
    expect(periodoDe(`${año}-12`, `${año}-12`)).toBe("Ciclo de diciembre");
  });

  it("varios ciclos del mismo año van de un mes a otro", () => {
    expect(periodoDe(`${año}-07`, `${año}-12`)).toBe("De julio a diciembre");
  });

  it("si el tramo cruza el año, los dos meses llevan el suyo", () => {
    expect(periodoDe(`${año}-08`, `${siguiente}-01`)).toBe(`De agosto ${año} a enero ${siguiente}`);
  });

  it("la ventana empieza en el primer registro, no antes", () => {
    const v = ventanaDeCiclos(libro(`${año}-10-05`), `${año}-12`, 6);
    expect(v).toMatchObject({ desde: `${año}-10`, hasta: `${año}-12`, ciclos: 3, periodo: "De octubre a diciembre" });
  });

  it("con registros de sobra, la ventana tiene los ciclos pedidos", () => {
    const v = ventanaDeCiclos(libro(`${Number(año) - 2}-01-10`), `${año}-12`, 6);
    expect(v).toMatchObject({ desde: `${año}-07`, ciclos: 6, periodo: "De julio a diciembre" });
  });
});
