import { describe, expect, it } from "vitest";
import { NO_FIGURE, formatMoney, isPositiveMinor, parseMoneyToMinor, parsePercent, sumMinor, toMajor, toMinor } from "../money";

describe("integer money", () => {
  it("converts major to integer minor without float drift", () => {
    expect(toMinor(12.34, "PEN")).toBe(1234);
    expect(toMinor(0.1, "PEN") + toMinor(0.2, "PEN")).toBe(30);
  });

  it("round-trips minor → major", () => {
    expect(toMajor(123_450, "PEN")).toBeCloseTo(1234.5);
  });

  /* En Perú se escribe «1,500» para mil quinientos: el parser tomaba el
     último separador como decimal y lo guardaba como S/ 15.00 —un error de
     100× que entraba al libro sin aviso—, y «1,234» como S/ 1.23 perdiendo
     el 4. Tampoco puede «limpiar» basura en silencio: «1e3» no son 1 300. */
  it("lee los miles como los escribe la gente en es-PE", () => {
    const casos: Array<[string, number | null]> = [
      ["1,500", 150_000], ["12,000", 1_200_000], ["1,234", 123_400], ["S/ 1,500", 150_000],
      ["1.500", 150_000], ["1,234,567", 123_456_700], ["1.234.567", 123_456_700],
      ["1,234.56", 123_456], ["1.234,56", 123_456], ["1 234,50", 123_450],
      ["12.5", 1_250], ["12,50", 1_250], ["0,5", 50], [".5", 50], ["1500", 150_000], ["-12.50", -1_250],
      ["1e3", null], ["5-3", null], ["5-", null], ["12.345.67", null], ["1,23,4", null],
      ["0,500", null], ["12.345,678", null], ["", null], ["S/", null]
    ];
    for (const [texto, esperado] of casos) expect([texto, parseMoneyToMinor(texto, "PEN")]).toEqual([texto, esperado]);
  });

  it("parses messy strings", () => {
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

describe("un porcentaje escrito a mano", () => {
  it("se guarda con el decimal que se muestra, para que la parte del otro complete 100", () => {
    expect(["33.33", "33,33 %", "40%", "0", "100"].map(parsePercent)).toEqual([33.3, 33.3, 40, 0, 100]);
  });

  it("vacío, con letras o fuera de 0 a 100 no vale", () => {
    expect(["", " ", "%", "abc", "-5", "100.5"].map(parsePercent)).toEqual([null, null, null, null, null, null]);
  });
});
