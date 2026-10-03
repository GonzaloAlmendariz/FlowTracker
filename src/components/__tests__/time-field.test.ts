/* La hora se dice con a. m. y p. m. y se guarda en 24 h. Con 00–23, «04»
 * para las 4 de la tarde dejó el helado de las 4:30 p. m. a las 04:30. */
import { describe, expect, it } from "vitest";
import { aDoce, aVeinticuatro, horaLegible } from "../TimeField";

describe("la hora en 12 y en 24", () => {
  it("lee lo guardado como se dice", () => {
    expect(aDoce("00")).toEqual({ hora: 12, periodo: "am" });
    expect(aDoce("04")).toEqual({ hora: 4, periodo: "am" });
    expect(aDoce("12")).toEqual({ hora: 12, periodo: "pm" });
    expect(aDoce("16")).toEqual({ hora: 4, periodo: "pm" });
    expect(aDoce("23")).toEqual({ hora: 11, periodo: "pm" });
  });

  it("guarda en 24 h lo que se eligió", () => {
    expect(aVeinticuatro(4, "pm")).toBe("16");
    expect(aVeinticuatro(4, "am")).toBe("04");
    expect(aVeinticuatro(12, "am")).toBe("00");
    expect(aVeinticuatro(12, "pm")).toBe("12");
  });

  it("ida y vuelta para las 24 horas", () => {
    for (let h = 0; h < 24; h += 1) {
      const hh = String(h).padStart(2, "0");
      const { hora, periodo } = aDoce(hh);
      expect(aVeinticuatro(hora, periodo)).toBe(hh);
    }
  });

  it("la dice entera", () => {
    expect(horaLegible("16:30")).toBe("4:30 p. m.");
    expect(horaLegible("00:05")).toBe("12:05 a. m.");
  });
});
