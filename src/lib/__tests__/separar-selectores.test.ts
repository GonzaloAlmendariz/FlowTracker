import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readAppStyles } from "../appStyles.node";
// @ts-expect-error guion sin tipos
import { partir, prioridad, separar, separarHoja } from "../../../scripts/lib/separar-selectores.mjs";

describe("separar :is() al compilar", () => {
  it("saca cada opción y conserva la prioridad de la más fuerte", () => {
    expect(separar(":root[data-material] :is(.a, .b)")).toEqual([":root[data-material] .a", ":root[data-material] .b"]);
    expect(separar(".x>:is(.a, .b.c):hover")).toEqual([".x>.a:not(.z-z):hover", ".x>.b.c:hover"]);
    // La etiqueta pesa algo que las clases no tienen: no se puede igualar y no se separa.
    expect(separar(".x>:is(.a, p):hover")).toEqual([".x>:is(.a, p):hover"]);
  });

  it("deja junto lo que cambiaría de sentido", () => {
    // «.x :is(.a .b)» acepta un .a por fuera de .x.
    expect(separar(".x :is(.a .b, .c)")).toEqual([".x .c:not(.z-z)", ".x :is(.a .b)"]);
    expect(separar(".x:is(.a, .b)")).toEqual([".x:is(.a, .b)"]);
    expect(separar(":root :is(.a .b, .c.d)")).toEqual([":root .a .b", ":root .c.d"]);
  });

  it("no toca comentarios, textos ni cuadros de animación", () => {
    const hoja = "@keyframes k{0%,50%{opacity:0}to{opacity:1}}@media (width>1px){.a:before{content:\"} :is(.a,.b){\"}}";
    expect(separarHoja(hoja)).toBe(hoja);
  });

  it("en la hoja de la app ningún selector separado cambia de prioridad", () => {
    const hoja = readAppStyles(resolve(__dirname, "../../styles.css")).replace(/\/\*[\s\S]*?\*\//g, "");
    let separados = 0;
    for (const [, cabeza] of hoja.matchAll(/([^{};]+)\{/g)) {
      if (cabeza.trim().startsWith("@")) continue;
      for (const selector of partir(cabeza, ",")) {
        const nuevos: string[] = separar(selector.trim());
        if (nuevos.length < 2) continue;
        separados += 1;
        for (const nuevo of nuevos) expect(prioridad(nuevo), nuevo).toEqual(prioridad(selector));
      }
    }
    expect(separados).toBeGreaterThan(100);
  });
});
