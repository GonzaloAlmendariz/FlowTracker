/* Elementos visuales (Gonzalo, 2026-12-23): los cuatro acuerdos que una captura
 * no avisa cuando se rompen. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Glifo } from "../../components/Glifo";
import { Medidor } from "../../components/Medidor";
import { readFileSync } from "node:fs";
import { categoryColor, categoryShades } from "../categoryVisual";
import { glyphOf } from "../categoryGlyphs";
import { PHOSPHOR_DUOTONE } from "../phosphorDuotone";

const seeds = readFileSync("src/data/categorySeeds.ts", "utf8");
const widths = (html: string) => [...html.matchAll(/width:([\d.]+)%/g)].map((match) => Number(match[1]));

describe("dibujos de dos tonos", () => {
  it("cubre cada emoji con que nace una categoría", () => {
    const emojis = [...new Set(seeds.match(/\p{Extended_Pictographic}\uFE0F?/gu) ?? [])];
    expect(emojis.length).toBeGreaterThan(30);
    expect(emojis.filter((emoji) => !glyphOf(emoji))).toEqual([]);
  });
  it("todo dibujo trae sus dos trazos", () => {
    for (const [name, paths] of Object.entries(PHOSPHOR_DUOTONE)) expect(paths.filter(Boolean), name).toHaveLength(2);
  });
  it("lee igual el emoji con y sin selector de variante", () => {
    expect(glyphOf("🍽️")).toEqual(glyphOf("🍽"));
  });
  it("respeta un emoji escogido a mano", () => {
    expect(renderToStaticMarkup(<Glifo emoji="🦖" />)).toBe("🦖");
    expect(renderToStaticMarkup(<Glifo emoji="🛒" />)).toContain("<svg");
  });
});

describe("color de la categoría", () => {
  it("Regalos y Mascotas tienen color propio, no el gris de otros", () => {
    const people = categoryColor({ emoji: "👪", colorRole: "other" });
    expect(categoryColor({ emoji: "🎁", colorRole: "other" })).toBe(people);
    expect(categoryColor({ emoji: "🐾", colorRole: "other" })).toBe(people);
    expect(people).not.toContain("--cat-other");
  });
  it("un color guardado manda sobre el del dibujo", () => {
    expect(categoryColor({ emoji: "🛒", colorRole: "housing" })).toContain("--cat-housing");
  });
  it("dos del mismo color en un gráfico salen en tonos distintos del mismo color", () => {
    const shades = categoryShades([{ id: "a", colorRole: "food" }, { id: "b", colorRole: "food" }]);
    expect(shades.get("a")).not.toBe(shades.get("b"));
    expect(shades.get("b")).toContain("--cat-food");
  });
});

describe("barra única", () => {
  it("lo lleno es lo gastado y lo claro, lo pendiente", () => {
    expect(widths(renderToStaticMarkup(<Medidor spent={30} pending={20} total={100} />))).toEqual([30, 20]);
  });
  it("el exceso va después de la marca del límite y todo suma 100", () => {
    const html = renderToStaticMarkup(<Medidor spent={420} total={400} pending={80} />);
    expect(widths(html).reduce((sum, width) => sum + width, 0)).toBeCloseTo(100);
    expect(html).toContain("inset-inline-start:80%");
  });
  it("una devolución o un límite en cero no la rompen", () => {
    expect(widths(renderToStaticMarkup(<Medidor spent={-50} total={100} />))).toEqual([0]);
    expect(renderToStaticMarkup(<Medidor spent={0} total={0} />)).not.toContain("NaN");
  });
});
