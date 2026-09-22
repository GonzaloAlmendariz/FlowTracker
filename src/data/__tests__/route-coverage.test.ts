import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

/* Ninguna ruta nace sin que nadie la mire.
 *
 * `#hogar/plan` se abrió el 2026-09-22 y pasó la mañana entera sin que un
 * solo gate la visitara. Encontrarlo fue suerte; que no vuelva a pasar es
 * esto. `scripts/cobertura.mjs` lee los destinos de `src/navigation.ts` —no
 * una lista a mano— y busca cada uno en los gates.
 *
 * Corre en `npm test`, que se ejecuta siempre, y no en un gate lento: un
 * candado que sólo se comprueba de vez en cuando se rompe sin ruido, que es
 * lo que ya pasó con el conteo del catálogo del Kit.
 *
 * NO mide calidad. Que un gate visite una ruta no dice que compruebe nada
 * útil en ella; dice sólo dónde NO hay nadie mirando, que es lo que se puede
 * afirmar leyendo archivos. */
describe("toda ruta declarada la visita algún gate", () => {
  it("no queda ninguna huérfana", () => {
    const salida = execFileSync("node", [resolve(__dirname, "../../../scripts/cobertura.mjs")], { encoding: "utf8" });
    const informe = JSON.parse(salida);

    expect(informe.rutasDeclaradas).toBeGreaterThan(20);
    expect(informe.gatesLeidos).toBeGreaterThan(10);
    expect(informe.sinNingunGate).toEqual([]);
  });
});
