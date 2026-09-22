import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { VISUAL_KIT_CATALOG } from "../../visual-kit/catalog";

/* El conteo del catálogo del Kit está clavado en TRES gates de navegador, y
 * publicar un componente es subirlo en los tres. El 2026-09-22 subí dos y me
 * dejé el tercero: `qa:visual` se quedó en rojo cinco horas sin que nada lo
 * dijera, porque ese gate no se corre en cada tick.
 *
 * El candado es deliberado —un componente público sin ficha se cuela en
 * silencio— así que no se quita: se vigila que los tres digan el MISMO
 * número, y que ese número sea el del catálogo de verdad. Esto sí corre en
 * cada `npm test`. */
describe("el conteo del catálogo del Kit dice lo mismo en todas partes", () => {
  const lee = (ruta: string) => readFileSync(resolve(__dirname, "../../../scripts", ruta), "utf8");
  const numeroTras = (texto: string, patron: RegExp): number[] =>
    [...texto.matchAll(patron)].map((m) => Number(m[1]));

  it("los tres gates esperan tantas fichas como tiene el catálogo", () => {
    const real = VISUAL_KIT_CATALOG.length;
    const esperados = [
      ...numeroTras(lee("visual-qa.mjs"), /visualKitCatalog\.entries === (\d+)/g),
      ...numeroTras(lee("visual-kit-qa.mjs"), /entryIds\.length === (\d+)/g),
      ...numeroTras(lee("accessibility-smoke.mjs"), /visualKitMetrics\.entries === (\d+)/g)
    ];
    expect(esperados).toHaveLength(3);
    expect(esperados).toEqual([real, real, real]);
  });
});
