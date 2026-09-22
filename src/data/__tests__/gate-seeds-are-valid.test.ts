import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { documentSchema } from "../schema";

/* Las semillas de los gates tienen que pasar el MISMO esquema que un
 * documento real.
 *
 * Entran por `localStorage`, saltándose toda validación, así que nada les
 * impedía escribir lo que el producto rechazaría. Pasó: el gate del hogar
 * sembraba `paymentMedium: "debit"`, un valor que no existe en el enum, y la
 * lista de gastos lo imprimía tal cual —«Comida · Caja de la casa · debit»—.
 * Una semilla inválida inventa defectos que el producto no tiene y esconde
 * los que sí.
 *
 * Se leen los `seed` de los scripts ejecutándolos contra un `localStorage`
 * de mentira, que es exactamente lo que hacen en el navegador. */
const almacenDeMentira = () => {
  const datos = new Map<string, string>();
  return {
    guardados: datos,
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => { datos.set(k, v); },
    removeItem: (k: string) => { datos.delete(k); }
  };
};

/* `corrupt-data-qa` siembra un documento ROTO a propósito: su gate existe
   para comprobar que la app sobrevive a datos que no cumplen el esquema. Es
   la única exclusión y se nombra aquí para que añadir otra cueste una
   decisión. */
const SEMBRADO_ROTO_A_PROPOSITO = ["corrupt-data-qa.mjs"];

const seedsDeLosGates = (): { script: string; seed: string }[] =>
  readdirSync("scripts")
    .filter((f) => f.endsWith(".mjs") && !SEMBRADO_ROTO_A_PROPOSITO.includes(f))
    .map((f) => ({ script: f, fuente: readFileSync(`scripts/${f}`, "utf8") }))
    .map(({ script, fuente }) => ({ script, seed: (fuente.match(/const seed = \(\) => \{[\s\S]*?\n\};\n/) ?? [])[0] ?? "" }))
    .filter((s) => s.seed);

describe("las semillas de los gates pasan el esquema del producto", () => {
  const seeds = seedsDeLosGates();

  it("hay semillas que revisar", () => {
    expect(seeds.length).toBeGreaterThan(0);
  });

  for (const { script, seed } of seeds) {
    it(`${script} siembra documentos válidos`, () => {
      const almacen = almacenDeMentira();
      // eslint-disable-next-line @typescript-eslint/no-implied-eval
      const ejecutar = new Function("localStorage", `${seed}; return seed();`);
      ejecutar(almacen);
      const documentos = [...almacen.guardados.entries()]
        .filter(([clave]) => clave.startsWith("flowtracker.v3.profile."));
      expect(documentos.length).toBeGreaterThan(0);
      for (const [clave, crudo] of documentos) {
        const resultado = documentSchema.safeParse(JSON.parse(crudo));
        expect(resultado.success ? null : `${clave}: ${JSON.stringify(resultado.error.issues.slice(0, 2))}`).toBeNull();
      }
    });
  }
});
