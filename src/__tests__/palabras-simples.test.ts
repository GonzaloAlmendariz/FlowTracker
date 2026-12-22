/* Palabras que alguien que no sabe de apps ni de contabilidad no entiende
 * (Gonzalo, 2026-12-20: "la app la usa alguien que no tiene idea de cómo manejar
 * algunas herramientas"). Las que ya se cambiaron no vuelven a la pantalla, y
 * una casa nueva no nace con nombres de otra. */
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { seedDocument, seedHouseholdDocument } from "../data/model";

const raiz = resolve(__dirname, "..");
const pantallas = ["components", "account", "routes"].flatMap((carpeta) => readdirSync(join(raiz, carpeta)).filter((f) => f.endsWith(".tsx") && f !== "Gallery.tsx").map((f) => join(raiz, carpeta, f)));
const CAMBIADAS = ["Retomar desde hoy", "Última sincronización"];
/* «Dinero», no «plata», y del dinero se dispone, no se tiene (Gonzalo, 2026-12-22). */
const DINERO = /(?<![\p{L}-])plata(?!\p{L})|cuánto (?:tienes|tengo)|tienes en tus cuentas|(?:tienes|tiene|tenías) \$\{/iu;
export const quedan = (codigo: string) => {
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  return [...CAMBIADAS.filter((palabra) => sinComentarios.includes(palabra)), ...(DINERO.exec(sinComentarios) ?? [])];
};

describe("palabras simples en pantalla", () => {
  it("ve la que hay que ver y no mira los comentarios", () => {
    expect(quedan(`<dt>Última sincronización</dt>`)).toEqual(["Última sincronización"]);
    expect(quedan(`<b>Tu plata de hoy</b>`)).toEqual(["plata"]);
    expect(quedan("`Tienes ${monto}`")).toEqual(["Tienes ${"]);
    expect(quedan(`/* Retomar desde hoy */ <b>Hola</b>`)).toEqual([]);
  });
  it("ninguna pantalla usa las que se cambiaron", () => {
    expect(pantallas.flatMap((ruta) => quedan(readFileSync(ruta, "utf8")).map((palabra) => `${ruta}: ${palabra}`))).toEqual([]);
  });
  it("un perfil nuevo tampoco dice «plata»", () => {
    const libro = seedDocument("p", 1, "2026-12-22");
    expect([...libro.categories, ...libro.categoryGroups].map((c) => c.name).join(" ")).not.toMatch(/plata/i);
  });
  it("una casa nueva no trae el nombre de la mascota de nadie", () => {
    const casa = seedHouseholdDocument("c", 1, "2026-12-21");
    expect(JSON.stringify([casa.categories, casa.categoryGroups])).not.toContain("Antonia");
  });
});
