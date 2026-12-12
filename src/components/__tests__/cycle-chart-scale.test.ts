import { describe, expect, it } from "vitest";
import { cycleChartScale } from "../PersonalCycle";

describe("escala del gráfico del ciclo", () => {
  it("con todo el ciclo en negativo dibuja pocas rayas, no una por sol", () => {
    // Saldo de -S/ 625.41 que baja a -S/ 1,125.41 con el abono a la casa.
    const scale = cycleChartScale([-62541, -62541, -112541]);
    expect(scale.ticks.length).toBeGreaterThanOrEqual(3);
    expect(scale.ticks.length).toBeLessThanOrEqual(7);
    expect(scale.top).toBe(0);
    expect(scale.bottom).toBeLessThanOrEqual(-112541);
  });

  it("con saldo positivo conserva la escala de siempre", () => {
    const scale = cycleChartScale([350000, 120000, 410000]);
    expect(scale.bottom).toBe(0);
    expect(scale.top).toBeGreaterThanOrEqual(410000);
    expect(scale.ticks.length).toBeLessThanOrEqual(7);
  });

  it("cruzando el cero incluye la raya del cero", () => {
    const scale = cycleChartScale([80000, -30000]);
    expect(scale.ticks).toContain(0);
    expect(scale.ticks.length).toBeLessThanOrEqual(8);
  });

  it("todo en cero no divide entre cero", () => {
    const scale = cycleChartScale([0, 0]);
    expect(scale.top).toBeGreaterThan(scale.bottom);
  });
});
