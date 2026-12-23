import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/* Guía de diseño (docs/guia-diseno.md, sección 1): cada valor sale de un token.
 *
 * Cuenta, por hoja de src/styles/, dos cosas que deberían venir de un token:
 *   - letra: un tamaño de letra escrito en px (`font-size: 13px` o el atajo
 *     `font: 600 13px/1.2 ...`) en lugar de la escala `--text-*`;
 *   - hex: un color escrito en hex fuera de la definición de una variable.
 * Definir una variable (`--algo: #fff`) no cuenta: así es como entra un token.
 *
 * Lo que ya existe queda en diseno.lineaBase.json y la cuenta solo puede bajar.
 * Un archivo nuevo empieza en cero. Cuando un cambio la baja, la línea base se
 * actualiza en el mismo commit: ACTUALIZAR_LINEA_BASE=1 npx vitest run diseno */

type Cuenta = { letra: number; hex: number };

const raiz = resolve(__dirname, "..");
const carpeta = resolve(raiz, "styles");
const rutaLineaBase = resolve(__dirname, "diseno.lineaBase.json");

const LETRA_EN_PX = /(?:^|\s)\d+(?:\.\d+)?px(?:\s|\/|$)/;
const HEX = /#[0-9a-fA-F]{3,8}\b/g;

export function contar(css: string): Cuenta {
  const sinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const cuenta: Cuenta = { letra: 0, hex: 0 };
  // Cada trozo entre llaves es un bloque de declaraciones o un selector que
  // abre otro bloque; lo que va justo antes de "{" es selector y se descarta.
  const trozos = sinComentarios.split(/([{}])/);
  for (let i = 0; i < trozos.length; i += 1) {
    const partes = trozos[i].split(";");
    if (trozos[i + 1] === "{") partes.pop();
    for (const parte of partes) {
      const m = parte.match(/^\s*([-a-zA-Z]+)\s*:\s*([\s\S]+)$/);
      if (!m) continue;
      const [, propiedad, valor] = m;
      if (propiedad.startsWith("--")) continue;
      if ((propiedad === "font-size" || propiedad === "font") && LETRA_EN_PX.test(valor.replace(/var\([^)]*\)/g, ""))) cuenta.letra += 1;
      cuenta.hex += (valor.match(HEX) ?? []).length;
    }
  }
  return cuenta;
}

const hojas = readdirSync(carpeta).filter((nombre) => nombre.endsWith(".css")).sort();
const actual: Record<string, Cuenta> = Object.fromEntries(
  hojas.map((nombre) => [nombre, contar(readFileSync(resolve(carpeta, nombre), "utf8"))])
);

if (process.env.ACTUALIZAR_LINEA_BASE === "1") {
  const conAlgo = Object.fromEntries(Object.entries(actual).filter(([, c]) => c.letra + c.hex > 0));
  writeFileSync(rutaLineaBase, `${JSON.stringify(conAlgo, null, 2)}\n`);
}

const lineaBase: Record<string, Cuenta> = JSON.parse(readFileSync(rutaLineaBase, "utf8"));

describe("cada valor sale de un token (guía de diseño, sección 1)", () => {
  it("cuenta lo que debe y deja pasar los tokens", () => {
    const css = `
      :root { --tinta: #1c1c1a; --letra: 13px; }
      .a { font-size: 13px; color: #fff; }
      @media (max-width: 500px) { .b { font: 600 12px/1.2 var(--font-body); border: 1px solid #000000; } }
      .c { font-size: var(--text-note); color: var(--tinta); width: 13px; }
      /* .d { font-size: 9px; color: #f00; } */
    `;
    expect(contar(css)).toEqual({ letra: 2, hex: 2 });
  });

  it.each(hojas)("%s no suma tamaños de letra en px ni colores hex", (nombre) => {
    const base = lineaBase[nombre] ?? { letra: 0, hex: 0 };
    const ahora = actual[nombre];
    expect(ahora.letra, `${nombre}: tamaños de letra en px. Usa la escala --text-*`).toBeLessThanOrEqual(base.letra);
    expect(ahora.hex, `${nombre}: colores hex. Usa un token o define uno nuevo`).toBeLessThanOrEqual(base.hex);
  });

  it("la línea base está al día cuando la cuenta baja", () => {
    const desactualizadas = Object.entries(lineaBase)
      .filter(([nombre, base]) => {
        const ahora = actual[nombre] ?? { letra: 0, hex: 0 };
        return ahora.letra < base.letra || ahora.hex < base.hex;
      })
      .map(([nombre]) => nombre);
    expect(desactualizadas, "Baja la línea base: ACTUALIZAR_LINEA_BASE=1 npx vitest run diseno").toEqual([]);
  });
});

/* Sección 2: sin casillas. Quedan fuera las dos pantallas internas de muestra. */
describe("las opciones de sí o no usan el interruptor (guía de diseño, sección 2)", () => {
  it("ninguna pantalla dibuja una casilla", () => {
    const conCasilla = readdirSync(raiz, { recursive: true, encoding: "utf8" })
      .filter((ruta) => ruta.endsWith(".tsx") && !/__tests__|Gallery\.tsx|VidrioLab\.tsx/.test(ruta))
      .filter((ruta) => /<input(?![^>]*\bswitch\b)[^>]*type="checkbox"/.test(readFileSync(resolve(raiz, ruta), "utf8")));
    expect(conCasilla).toEqual([]);
  });
});
