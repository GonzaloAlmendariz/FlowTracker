import { describe, expect, it } from "vitest";
import { dayMonthMaybeYear } from "../format";

/* Una fecha corta sólo basta dentro del mismo año.
 *
 * «Próxima: 1 feb.» para una regla ANUAL cuya siguiente fecha cae en 2027 se
 * lee como el febrero que ya pasó: le falta el dato que la ubica. Dentro del
 * año en curso el año sobra y sólo hace ruido. */
describe("dayMonthMaybeYear", () => {
  it("dentro del año en curso, sin año", () => {
    expect(dayMonthMaybeYear("2026-10-10", "2026-09-22")).toBe("10 oct.");
  });

  it("en otro año, CON año", () => {
    expect(dayMonthMaybeYear("2027-02-01", "2026-09-22")).toBe("1 feb. 2027");
  });

  it("también hacia atrás: una fecha de un año anterior lo dice", () => {
    expect(dayMonthMaybeYear("2025-12-31", "2026-09-22")).toBe("31 dic. 2025");
  });

  it("el 31 de diciembre del año en curso sigue sin año, y el 1 de enero siguiente sí", () => {
    expect(dayMonthMaybeYear("2026-12-31", "2026-09-22")).toBe("31 dic.");
    expect(dayMonthMaybeYear("2027-01-01", "2026-09-22")).toBe("1 ene. 2027");
  });
});
