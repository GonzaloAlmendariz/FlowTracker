/* El mes corto lleva su punto («3 dic.»). Cerrando una oración con él salía
 * «Retira primero su devolución, del 3 dic..»: ahí va `sinPuntoFinal`. */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { dayMonthLabel, sinPuntoFinal } from "../data/format";

const raiz = resolve(__dirname, "..");
const archivos = (readdirSync(raiz, { recursive: true }) as string[]).filter((ruta) => /\.tsx?$/.test(ruta) && !ruta.includes("__tests__"));

describe("una fecha corta al final de una oración", () => {
  it("lleva un solo punto", () => {
    expect(dayMonthLabel("2026-12-03")).toMatch(/dic\.$/);
    expect(`Vence el ${sinPuntoFinal(dayMonthLabel("2026-12-03"))}.`).toMatch(/dic\.$/);
    expect(`Vence el ${sinPuntoFinal(dayMonthLabel("2026-12-03"))}.`).not.toMatch(/\.\.$/);
  });

  it("ningún texto le pone otro punto detrás", () => {
    const malas = archivos.flatMap((ruta) => readFileSync(resolve(raiz, ruta), "utf8").split("\n")
      .flatMap((linea, i) => (/\{(?:dayMonthLabel|dayMonthMaybeYear|monthLabelShort)\((?:[^(){}]|\([^(){}]*\))*\)\}\.(?=[\s`"<]|$)/.test(linea) ? [`${ruta}:${i + 1}`] : [])));
    expect(malas).toEqual([]);
  });
});
