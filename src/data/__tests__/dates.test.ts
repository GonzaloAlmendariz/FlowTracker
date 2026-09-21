import { describe, expect, it } from "vitest";
import { statementMonthForDue, addMonths, dayInMonthOf, isValidISODate, localNoon, monthKeyOf, toISODate } from "../dates";

describe("dates at local noon", () => {
  it("does not slip a day under a negative UTC offset", () => {
    const d = localNoon("2026-07-18");
    expect(toISODate(d)).toBe("2026-07-18");
    expect(d.getDate()).toBe(18);
  });

  it("rejects impossible or malformed calendar dates", () => {
    expect(isValidISODate("2026-02-31")).toBe(false);
    expect(isValidISODate("2026-13-01")).toBe(false);
    expect(isValidISODate("2026/07/18")).toBe(false);
    expect(isValidISODate("2026-07-18")).toBe(true);
  });

  it("clamps the day when adding months", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(dayInMonthOf("2026-02-01", 31)).toBe("2026-02-28");
  });

  it("derives the month key", () => {
    expect(monthKeyOf("2026-07-18")).toBe("2026-07");
  });
});

describe("statementMonthForDue", () => {
  /* La gente sabe cuándo PAGA, no qué estado lo cobra. Con la Platinum de
     Gonzalo —cierra 4, paga 1— una cuota que se paga el 1 de noviembre la
     cobra el estado que cierra el 4 de octubre. */
  it("devuelve el mes del cierre que cobra ese pago", () => {
    expect(statementMonthForDue("2026-11-01", 4)).toBe("2026-10");
    expect(statementMonthForDue("2026-10-01", 4)).toBe("2026-09");
  });

  it("con el pago después del cierre, el estado es del mismo mes", () => {
    // Interbank: cierra 21, paga 15 del mes siguiente… pero si alguien paga
    // el 25 y cierra el 21, lo cobra el cierre de ese mismo mes.
    expect(statementMonthForDue("2026-10-25", 21)).toBe("2026-10");
    expect(statementMonthForDue("2026-10-15", 21)).toBe("2026-09");
  });
});
