import { describe, expect, it } from "vitest";
import { partidaTimelineLayout } from "../HouseCycle";

/* La línea del ciclo en la hoja de una partida (Gonzalo, 2026-12-12: «17 oct.»
   encima de «25 nov.» en la hoja de la cama). */
const ciclo = { start: "2026-11-25", end: "2026-12-24", today: "2026-12-12" };

describe("la línea del ciclo de una partida", () => {
  it("una fecha fuera del ciclo no se dibuja ni tapa el inicio", () => {
    const line = partidaTimelineLayout({ ...ciclo, mark: "2026-10-17" });
    expect(line.markPct).toBeUndefined();
    expect(line.showStart).toBe(true);
    expect(line.showEnd).toBe(true);
  });

  it("una fecha pegada al inicio calla el rótulo del inicio, no se le encima", () => {
    const line = partidaTimelineLayout({ ...ciclo, mark: "2026-11-27" });
    expect(line.markPct).toBeCloseTo((2 / 29) * 100);
    expect(line.showStart).toBe(false);
    expect(line.showEnd).toBe(true);
  });

  it("una fecha pegada al cierre calla el rótulo del cierre", () => {
    const line = partidaTimelineLayout({ ...ciclo, mark: "2026-12-22" });
    expect(line.showStart).toBe(true);
    expect(line.showEnd).toBe(false);
  });

  it("hoy en el primer día calla el inicio, como antes", () => {
    const line = partidaTimelineLayout({ ...ciclo, today: "2026-11-25" });
    expect(line.todayPct).toBe(0);
    expect(line.showStart).toBe(false);
  });

  it("sin fecha marcada muestra los dos extremos a mitad de ciclo", () => {
    expect(partidaTimelineLayout(ciclo)).toMatchObject({ markPct: undefined, showStart: true, showEnd: true });
  });
});
