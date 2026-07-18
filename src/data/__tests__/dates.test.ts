import { describe, expect, it } from "vitest";
import { addMonths, dayInMonthOf, isValidISODate, localNoon, monthKeyOf, toISODate } from "../dates";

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
