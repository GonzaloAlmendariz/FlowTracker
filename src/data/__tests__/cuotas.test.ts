import { describe, expect, it } from "vitest";
import { cuotaOptions, monthlyRateFromTea } from "../cuotas";

describe("¿en cuántas cuotas? (Gonzalo, 2026-12-12)", () => {
  it("convierte una TEA en su tasa mensual equivalente", () => {
    expect(monthlyRateFromTea(60)).toBeCloseTo(0.03994, 4);
    expect(Math.pow(1 + monthlyRateFromTea(60), 12)).toBeCloseTo(1.6, 10);
  });

  it("una sola cuota no paga intereses, aunque la tarjeta tenga TEA", () => {
    const [una] = cuotaOptions(100_000, 60, undefined, [1]);
    expect(una).toMatchObject({ count: 1, monthlyMinor: 100_000, interestMinor: 0, totalMinor: 100_000 });
  });

  it("con TEA, la cuota es la del método francés y los intereses crecen con el plazo", () => {
    const opciones = cuotaOptions(100_000, 60);
    const [, tres, seis, doce] = opciones;
    // 1 000 a TEA 60 % en 3: cuota ≈ 360.4
    expect(tres.monthlyMinor).toBeGreaterThan(36_000);
    expect(tres.monthlyMinor).toBeLessThan(36_100);
    expect(tres.interestMinor).toBeLessThan(seis.interestMinor);
    expect(seis.interestMinor).toBeLessThan(doce.interestMinor);
    for (const opcion of opciones) expect(opcion.totalMinor).toBe(100_000 + opcion.interestMinor);
  });

  it("sin TEA no inventa una tasa: reparte el precio", () => {
    const [, tres] = cuotaOptions(100_000, undefined);
    expect(tres).toMatchObject({ monthlyMinor: 33_334, interestMinor: 0, totalMinor: 100_000 });
  });

  it("dice qué parte del disponible se come la cuota", () => {
    const [, tres] = cuotaOptions(90_000, undefined, 60_000);
    expect(tres.shareOfFree).toBeCloseTo(0.5, 5);
  });

  it("no ofrece nada para un monto vacío", () => {
    expect(cuotaOptions(0, 60)).toEqual([]);
  });
});
