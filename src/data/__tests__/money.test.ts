import { describe, expect, it } from "vitest";
import { NO_FIGURE, formatMoney, isPositiveMinor, parseMoneyToMinor, sumMinor, toMajor, toMinor } from "../money";

describe("integer money", () => {
  it("converts major to integer minor without float drift", () => {
    expect(toMinor(12.34, "PEN")).toBe(1234);
    expect(toMinor(0.1, "PEN") + toMinor(0.2, "PEN")).toBe(30);
  });

  it("round-trips minor → major", () => {
    expect(toMajor(123_450, "PEN")).toBeCloseTo(1234.5);
  });

  it("parses messy strings, truncating extra fractional digits", () => {
    expect(parseMoneyToMinor("12.34", "PEN")).toBe(1234);
    expect(parseMoneyToMinor("1 234,50", "PEN")).toBe(123_450);
    expect(parseMoneyToMinor("S/ 45", "PEN")).toBe(4_500);
    expect(parseMoneyToMinor("0.1", "PEN")).toBe(10);
    expect(parseMoneyToMinor("abc", "PEN")).toBeNull();
  });

  it("validates positivity + integrality", () => {
    expect(isPositiveMinor(100)).toBe(true);
    expect(isPositiveMinor(0)).toBe(false);
    expect(isPositiveMinor(-5)).toBe(false);
    expect(isPositiveMinor(1.5)).toBe(false);
    expect(isPositiveMinor(NaN)).toBe(false);
  });

  it("sums as integers", () => {
    expect(sumMinor([10, 20, 30])).toBe(60);
  });

  it("formats to a currency string", () => {
    const s = formatMoney(123_450, "PEN");
    expect(typeof s).toBe("string");
    expect(s).toMatch(/1.?234/); // grouping separator is locale-dependent
  });
});

/* Un registro sin moneda hacía reventar a `Intl.NumberFormat` DURANTE el
 * render, y React desmonta el árbol entero: una sola meta a medio escribir
 * dejaba las nueve rutas en blanco, sin vuelta atrás salvo borrar el
 * almacenamiento. La causa se ataja en el esquema; esto es la segunda capa. */
describe("una moneda que no lo es no puede apagar la aplicación", () => {
  it("devuelve el guión en vez de lanzar", () => {
    expect(formatMoney(150_000, undefined as unknown as string)).toBe(NO_FIGURE);
    expect(formatMoney(150_000, "")).toBe(NO_FIGURE);
    expect(formatMoney(150_000, "soles")).toBe(NO_FIGURE);
    expect(formatMoney(150_000, 3 as unknown as string)).toBe(NO_FIGURE);
  });

  it("y sigue formateando lo que sí es una moneda", () => {
    expect(formatMoney(150_000, "PEN")).toContain("1,500.00");
    expect(formatMoney(150_000, "USD")).toContain("1,500.00");
  });
});
