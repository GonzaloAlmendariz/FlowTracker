import { describe, expect, it } from "vitest";
import { rateInput } from "../routes/SettingsView";

describe("editor del tipo de cambio", () => {
  it("devuelve la tasa guardada sin recortarla", () => {
    for (const rate of [3.7, 3.75, 3.754, 3.7548, 3.7508, 4]) expect(Number(rateInput(rate))).toBe(rate);
  });
  it("muestra siempre al menos dos decimales", () => {
    expect([4, 3.7, 3.754].map(rateInput)).toEqual(["4.00", "3.70", "3.754"]);
  });
});
