/* Cada categoría se reconoce por su color, en claro, en oscuro y con daltonismo.
 *
 * La distancia se mide en OKLab (×100) y el daltonismo se simula con las matrices
 * de Machado, Oliveira y Fernandes (2009). Con la paleta anterior, dos categorías
 * quedaban a 5 de distancia y, con deuteranopía, a 1. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ROLES = ["food", "housing", "transport", "leisure", "health", "education", "services", "custom", "people"];
const css = readFileSync("src/styles/12-vistas.css", "utf8");
const darkAt = css.indexOf('[data-material][data-material][data-theme="dark"] {');
const read = (block: string) => ROLES.map((role) => block.match(new RegExp(`--cat-${role}: (#[0-9A-Fa-f]{6});`))?.[1] ?? "");
const THEMES = { claro: { colors: read(css.slice(0, darkAt)), card: "#FCFCFB" }, oscuro: { colors: read(css.slice(darkAt)), card: "#1F1F1E" } };

type Rgb = [number, number, number];
const SIGHT: Record<string, Rgb[]> = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protanopía: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopía: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]]
};
const linear = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as Rgb;
const oklab = (hex: string, sight: string): Rgb => {
  const own = linear(hex);
  const [r, g, b] = SIGHT[sight].map((row) => Math.max(0, Math.min(1, row[0] * own[0] + row[1] * own[1] + row[2] * own[2])));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const distance = (a: string, b: string, sight: string) => { const [p, q] = [oklab(a, sight), oklab(b, sight)]; return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
const luminance = (hex: string) => { const [r, g, b] = linear(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [dark, light] = [luminance(a), luminance(b)].sort((p, q) => p - q); return (light + 0.05) / (dark + 0.05); };

describe.each(Object.entries(THEMES))("los colores de categoría en %s", (_theme, { colors, card }) => {
  const closest = (sight: string) => Math.min(...colors.flatMap((a, index) => colors.slice(index + 1).map((b) => distance(a, b, sight))));

  it("existen todos", () => expect(colors.every(Boolean)).toBe(true));
  it("se ven contra la tarjeta (3:1)", () => expect(Math.min(...colors.map((color) => contrast(color, card)))).toBeGreaterThanOrEqual(3));
  it("no se confunden entre sí", () => expect(closest("normal")).toBeGreaterThanOrEqual(15));
  it.each(["protanopía", "deuteranopía"])("ni con %s", (sight) => expect(closest(sight)).toBeGreaterThanOrEqual(8));
});
