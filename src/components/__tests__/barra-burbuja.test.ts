import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/* La barra del teléfono lleva la burbuja de vidrio que viaja entre pestañas,
 * como Apple Music en iOS 26 (Gonzalo, 2026-12-13). Antes solo corría con el
 * material «motor» del laboratorio, y en el iPhone (material «vidrio», el de
 * siempre) la barra no tenía burbuja. */

const leer = (ruta: string) => readFileSync(resolve(__dirname, "..", "..", "..", ruta), "utf8");
const sinComentarios = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

describe("burbuja de vidrio en la barra de abajo", () => {
  it("con «vidrio» monta el lente solo en la barra del teléfono", () => {
    const slot = leer("src/components/GlassAutoSlot.tsx");
    expect(slot).toMatch(/material === "vidrio" && <Suspense[^>]*><GlassLensAuto filas="\.bottom-nav\.touch-nav" \/>/);
  });

  it("el lente solo se apaga con «actual»", () => {
    const lente = leer("src/components/GlassLensAuto.tsx");
    expect(lente).toContain('if (material === "actual") return;');
    expect(lente).not.toContain('material !== "motor"');
  });

  it("los estilos del lente no dependen del material «motor»", () => {
    const css = sinComentarios(leer("src/styles/11-vidrio.css") + leer("src/styles/12-vistas.css"));
    const reglas = css.split("}").map((r) => r.split("{")[0]);
    const delLente = reglas.filter((s) => /\[data-lens\]|\.lens-mark|data-glass-moving|data-glass-traveling/.test(s));
    expect(delLente.length).toBeGreaterThan(0);
    for (const selector of delLente) expect(selector).not.toContain('data-material="motor"');
  });
});
