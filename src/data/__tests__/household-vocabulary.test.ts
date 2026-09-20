import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/* El vocabulario que la casa dejó de hablar.
 *
 * «Eso de que la casa me debe o Renzo me debe no me gusta ese concepto.» El
 * modelo cambió y las pantallas también, pero una palabra vuelve sola: basta un
 * copiar-pegar distraído para que reaparezca «adelantó» en una cadena nueva.
 * Esta prueba es barata y es lo único que lo impide.
 *
 * Mira SÓLO texto que se muestra —lo que va entre comillas o en JSX— y deja en
 * paz los comentarios, donde explicar de dónde viene el modelo viejo es útil y
 * necesario.
 */

const RETIRADAS = [
  { palabra: /adelant(ó|aste|aron|o\b)/i, enSuLugar: "puso / falta poner" },
  { palabra: /te deben|le deben/i, enSuLugar: "la casa tiene X pendiente en tu tarjeta" },
  { palabra: /por aportar/i, enSuLugar: "falta poner" },
  { palabra: /\bliquidar\b|liquidación/i, enSuLugar: "pagar la tarjeta desde la cuenta común" },
  { palabra: /me devolvieron/i, enSuLugar: "la casa pagó mi tarjeta" }
];

/** Quita comentarios de línea y de bloque; deja el resto del archivo. */
const sinComentarios = (source: string): string => source
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "")
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

const archivos = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
  .flatMap((entry) => entry.isDirectory()
    ? (entry.name === "__tests__" ? [] : archivos(join(dir, entry.name)))
    : entry.name.endsWith(".tsx") ? [join(dir, entry.name)] : []);

describe("la casa dejó de hablar de deudas entre personas", () => {
  it.each(RETIRADAS)("no dice $palabra en ninguna pantalla; se dice $enSuLugar", ({ palabra }) => {
    const culpables = archivos("src")
      .map((file) => ({ file, lineas: sinComentarios(readFileSync(file, "utf8")).split("\n") }))
      .flatMap(({ file, lineas }) => lineas
        .map((linea, index) => ({ file, numero: index + 1, linea: linea.trim() }))
        .filter(({ linea }) => palabra.test(linea)));

    expect(culpables).toEqual([]);
  });
});
