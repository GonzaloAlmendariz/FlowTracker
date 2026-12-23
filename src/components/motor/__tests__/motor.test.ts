import { describe, expect, it } from "vitest";
import { barPath, everyTicks, financialAxis, fittingTicks, linePath, linear, periodShift, segments } from "../escala";
import { mixGeometry, type Geometry } from "../useGeometry";

const geometry = (labels: string[], values: Array<number | null>): Geometry =>
  ({ labels, series: [values], presence: [1], domain: [0, 10], window: [0, labels.length - 1], reveal: 1 });

describe("las cuentas del motor de gráficos", () => {
  it("pone cifras a los dos lados del cero", () => {
    const axis = financialAxis([8000, -20000]);
    expect(axis.domain[0]).toBeLessThanOrEqual(-20000);
    expect(axis.ticks).toContain(0);
    expect(axis.ticks.some((tick) => tick < 0)).toBe(true);
  });

  it("un negativo menor que medio paso no gana marca propia", () => {
    const axis = financialAxis([2000, -30]);
    expect(axis.domain[0]).toBe(-30);
    expect(axis.ticks[0]).toBe(0);
  });

  it("lleva un valor a su píxel, y una escala sin alto no divide entre cero", () => {
    expect(linear([0, 100], [200, 0])(25)).toBe(150);
    expect(linear([5, 5], [200, 0])(5)).toBe(200);
  });

  it("un dato ausente corta la línea: no es un cero", () => {
    const point = { x: 1, y: 2 };
    expect(segments([point, point, null, point])).toEqual([[point, point], [point]]);
    expect(segments([null, null])).toEqual([]);
  });

  it("el escalón va primero de lado y después de alto", () => {
    expect(linePath([{ x: 0, y: 10 }, { x: 5, y: 4 }], "step")).toBe("M0,10H5V4");
  });

  it("una barra bajo cero redondea su extremo de abajo", () => {
    expect(barPath(0, 10, 50, 80, 4)).toContain("Q0,80");
    expect(barPath(0, 10, 50, 50, 4)).not.toContain("NaN");
  });

  it("los rótulos que no caben se saltan parejo y el último periodo se queda", () => {
    expect(fittingTicks(Array(12).fill(20), 100)).toHaveLength(12);
    const few = fittingTicks(Array(12).fill(20), 20);
    expect(few.at(-1)).toBe(11);
    expect(new Set(few.slice(1).map((tick, i) => tick - few[i])).size).toBe(1);
    expect(everyTicks(31, 5)).toEqual([0, 5, 10, 15, 20, 25, 30]);
  });

  it("reconoce que seis meses son el final de doce", () => {
    const year = ["ene", "feb", "mar", "abr"];
    expect(periodShift(["mar", "abr"], year)).toBe(2);
    expect(periodShift(year, ["mar", "abr"])).toBe(-2);
    expect(periodShift(["mar.", "abr."], ["ene 26", "feb 26", "mar 26", "abr 26"])).toBe(2);
    expect(periodShift(["ene"], ["jul"])).toBeNull();
  });
});

describe("la transición", () => {
  it("al ampliar el periodo, lo que ya se veía sigue en su sitio", () => {
    const from = geometry(["mar", "abr"], [3, 4]);
    const to = geometry(["ene", "feb", "mar", "abr"], [1, 2, 3, 4]);
    const start = mixGeometry(from, to, 0);
    expect(start.window).toEqual([2, 3]);
    expect(start.series[0]).toEqual([1, 2, 3, 4]);
    expect(mixGeometry(from, to, 1)).toBe(to);
  });

  it("nunca inventa un valor donde no hay dato", () => {
    const from = geometry(["ene", "feb"], [2, 4]);
    const to = geometry(["ene", "feb"], [null, 8]);
    expect(mixGeometry(from, to, 0.5).series[0]).toEqual([null, 6]);
  });
});
