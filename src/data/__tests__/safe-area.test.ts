import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { readAppStyles } from "../../lib/appStyles.node";

/* El borde de la pantalla, en la app añadida a la pantalla de inicio.
 *
 * `index.html` pide `viewport-fit=cover` y el manifiesto declara
 * `display: standalone`: las dos cosas juntas significan que, instalada, la
 * página ocupa TODA la pantalla y la barra de estado y el indicador de inicio
 * se superponen a sus bordes. Lo que toca un borde tiene que reservar su
 * franja con `env(safe-area-inset-*)`, o queda debajo del reloj.
 *
 * SE VIGILA LEYENDO EL CSS porque ningún gate de navegador puede verlo: en
 * Chromium de pruebas —y en cualquier pantalla sin muesca— todos los
 * `env(safe-area-inset-*)` valen 0, así que la pantalla mide exactamente lo
 * mismo con el arreglo y sin él. La única prueba posible es que la regla esté
 * escrita. */
describe("lo que toca un borde reserva su franja", () => {
  const css = readAppStyles(resolve(__dirname, "../../styles.css"));
  const html = readFileSync(resolve(__dirname, "../../../index.html"), "utf8");
  const manifest = JSON.parse(readFileSync(resolve(__dirname, "../../../public/manifest.webmanifest"), "utf8"));

  /* Si alguna de estas dos cambiara, la regla de abajo dejaría de hacer falta
     y esta prueba lo diría en vez de quedarse pidiendo algo sin motivo. */
  it("la premisa sigue en pie: pantalla completa e instalable", () => {
    expect(html).toMatch(/viewport-fit=cover/);
    expect(manifest.display).toBe("standalone");
  });

  /* El selector aparece en varias reglas —tema oscuro, teclado abierto, una
     por dominio— así que se buscan TODAS y basta con que la que coloca la
     barra reserve su franja. Quedarse con la primera medía el tema oscuro. */
  const reglasDe = (selector: string): string[] => {
    const out: string[] = [];
    let desde = css.indexOf(selector);
    while (desde > -1) {
      out.push(css.slice(desde, css.indexOf("}", desde)));
      desde = css.indexOf(selector, desde + 1);
    }
    expect(out.length, `no se encontró ${selector}`).toBeGreaterThan(0);
    return out;
  };

  it("la barra superior del teléfono reserva la franja de arriba", () => {
    // La regla del teléfono, la que gana: `display: grid` la distingue de la
    // base de escritorio, que es `position: sticky` y no toca el borde.
    expect(reglasDe(".topbar {\n    display: grid;").some((regla) => /env\(safe-area-inset-top\)/.test(regla))).toBe(true);
  });

  it("las subpestañas del teléfono reservan la de abajo", () => {
    expect(reglasDe(".main-content > .compact-subtabs").some((regla) => /env\(safe-area-inset-bottom\)/.test(regla))).toBe(true);
  });

  /* Y el texto no lo agranda el navegador por su cuenta. Safari de iPhone
     INFLA el texto al girar a apaisado —su «text autosizing»— y el resultado
     se ve igual que un zoom que nadie pidió. El manifiesto permite
     `orientation: any`, así que girar es un uso normal. Invisible en Chromium:
     ese motor no hace autosizing, así que ningún gate puede verlo. */
  it("el texto no lo infla el navegador al girar el teléfono", () => {
    expect(manifest.orientation).toBe("any");
    expect(reglasDe("html {").some((regla) => /-webkit-text-size-adjust:\s*100%/.test(regla))).toBe(true);
    expect(reglasDe("html {").some((regla) => /[^-]text-size-adjust:\s*100%/.test(regla))).toBe(true);
  });
});
