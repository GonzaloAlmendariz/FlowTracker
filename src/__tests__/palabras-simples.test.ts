/* Palabras que alguien que no sabe de apps ni de contabilidad no entiende
 * (Gonzalo, 2026-12-20: "la app la usa alguien que no tiene idea de cómo manejar
 * algunas herramientas"). Las que ya se cambiaron no vuelven a la pantalla, y
 * una casa nueva no nace con nombres de otra. */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { seedDocument, seedHouseholdDocument } from "../data/model";

const raiz = resolve(__dirname, "..");
const pantallas = ["components", "account", "routes"].flatMap((carpeta) => readdirSync(join(raiz, carpeta)).filter((f) => f.endsWith(".tsx") && f !== "Gallery.tsx").map((f) => join(raiz, carpeta, f)));
const CAMBIADAS = ["Retomar desde hoy", "Última sincronización"];
/* «Dinero», no «plata», y del dinero se dispone, no se tiene (Gonzalo, 2026-12-22). */
const DINERO = /(?<![\p{L}-])plata(?!\p{L})|cuánto (?:tienes|tengo)|tienes en tus cuentas|(?:tienes|tiene|tenías) \$\{/iu;
/* «Sigo sin entender el término Meta en sí»: se llama Ahorro (Gonzalo, 2026-12-23). */
const META = /(?<!\p{L})(?:[Uu]na|[Ll]as?|[Ee]sta|[Tt]us?|[Ss]in|[Nn]ueva|[Cc]ada|en|de) metas?(?!\p{L})|[">]Metas?["<]/u;
/* «Día a día» es una categoría y «Comer fuera», una subcategoría; nada se llama
 * grupo (Gonzalo, 2026-12-23). No mira clases ni nombres del código. */
const GRUPO = /(?<!\p{L})(?:[Uu]n|[Ee]l|[Dd]el|[Aa]l|[Ll]os|[Tt]us?|[Oo]tro|[Ee]s[et]e|[Ss]in|[Nn]uevo|[Cc]ada|[Pp]or|[Ss]u|en) grupos?(?!\p{L})|[">]Grupos?["<]/u;
const sinComentar = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
export const quedan = (codigo: string) => {
  const sinComentarios = sinComentar(codigo);
  return [...CAMBIADAS.filter((palabra) => sinComentarios.includes(palabra)), ...(DINERO.exec(sinComentarios) ?? []), ...(META.exec(sinComentarios) ?? []), ...(GRUPO.exec(sinComentarios) ?? [])];
};

/* Un monto no «queda», no «falta», no «alcanza» ni «cabe», y nadie «se pasa»: es
 * saldo, pendiente, exceso (Gonzalo, 2026-12-23; .claude/rules/textos.md). Lo que
 * ya estaba vive en palabras-simples.lineaBase.json y la cuenta sólo baja:
 * ACTUALIZAR_LINEA_BASE=1 npx vitest run palabras-simples */
const COLOQUIAL = /(?<!\p{L})(?:quedan? (?:por (?:pagar|gastar|devolver)|\$\{|S\/)|que quedó|lo que queda|faltan? (?:\$\{|S\/|aportar|pagar|cobrar)|(?:no )?alcanza[.`"<]|caben? en tu (?:tarjeta|sueldo|presupuesto)|te pasas(?:te)?)/giu;
export const coloquiales = (codigo: string) => (sinComentar(codigo).match(COLOQUIAL) ?? []).length;
const rutaLineaBase = resolve(__dirname, "palabras-simples.lineaBase.json");
const cuentas = Object.fromEntries(pantallas.map((ruta) => [basename(ruta), coloquiales(readFileSync(ruta, "utf8"))] as const).filter(([, n]) => n > 0).sort());
if (process.env.ACTUALIZAR_LINEA_BASE === "1") writeFileSync(rutaLineaBase, `${JSON.stringify(cuentas, null, 2)}\n`);
const lineaBase: Record<string, number> = JSON.parse(readFileSync(rutaLineaBase, "utf8"));

/* Criterio de redacción (Gonzalo, 2026-12-23): el aporte a la casa no es un
 * «abono», en pantalla se dice «perfil» y no «libro», los avisos no empiezan con
 * «Listo:» y no se usan comillas angulares ni títulos en mayúsculas. */
const RETIRADAS = /(?<!\p{L})(?:[Aa]bono (?:a|de) la casa|(?:[Tt]u|[Ee]l) libro(?!\p{L})|sólo(?!\p{L}))|["`>]Listo:|(?<==\{?["`]|>)[^"`<>{}]*[«»“”]|eyebrow="[A-ZÁÉÍÓÚ ]{4,}"/u;
const SIN_USO = ["AnalysisPrimitives.tsx", "OverviewPrimitives.tsx", "HouseholdHome.tsx", "HouseholdPlan.tsx", "PlanBudget.tsx", "Planner.tsx", "VidrioLab.tsx", "LabDataTools.tsx"];

/* Una palabra para cada acción (.claude/rules/textos.md): Eliminar, Retirar,
 * Quitar y Descartar. «Borrar» es solo de la cuenta y sus copias, en src/account. */
const archivosDeAviso = ["App.tsx", "state/store.ts", "state/storeRules.ts", "data/validate.ts", "sync/household/avisos.ts", "sync/personal/controller.ts"].map((ruta) => join(raiz, ruta));
const REGISTRO = "(?:gasto|ingreso|movimiento|devolución|reembolso|aporte|comentario|transferencia)(?!s? fijo)";
// Un préstamo sin pagos se elimina y uno pagado se retira: no entra en la lista.
const CONSERVADO = "(?:cuenta|tarjeta|categoría|subcategoría|partida|fuente|regla|acuerdo|(?:gasto|ingreso) fijo)";
const ACCIONES = new RegExp([
  "¿Borrar|[\"`>]Borrar(?!\\p{L})|[Ss]e borr(?:a|ó|an)(?!\\p{L})|pud(?:o|ieron) borrar|(?<!\\p{L})[Bb]órral[oa]s?|borraron [\"$]",
  `(?:Retirar|Quitar|retirar|quitar) (?:(?:este|esta|el|un) )?${REGISTRO}(?!\\p{L})`,
  `(?:Eliminar|eliminar|eliminación de) (?:(?:este|esta|el|la) )?${CONSERVADO}(?!\\p{L})`
].join("|"), "u");
/* La pregunta y su botón llevan el mismo verbo. */
export const verbosDistintos = (codigo: string) => [...sinComentar(codigo).matchAll(/<InlineDeleteConfirmation[\s\S]*?confirmLabel=\{?["`](\p{L}+)/gu)]
  .flatMap(([bloque, boton]) => [...bloque.matchAll(/¿(\p{L}+)/gu)].map(([, pregunta]) => pregunta).filter((pregunta) => pregunta !== boton).map((pregunta) => `¿${pregunta}…? / ${boton}`));

describe("una palabra para cada acción", () => {
  it("ve las cruzadas y deja pasar las correctas", () => {
    for (const mala of ['"Borrar gasto"', "<b>Borrar</b>", '"¿Retirar este gasto de la casa?"', '"No se pudo quitar el gasto."', '"Eliminar tarjeta"', "`Bórralo y regístralo`"]) expect(ACCIONES.test(mala), mala).toBe(true);
    for (const buena of ['"Eliminar gasto"', '"¿Retirar este gasto fijo?"', '"Retirar tarjeta"', '"Quitar límite"', '"Descartar"', "if (borrado) borrar();"]) expect(ACCIONES.test(buena), buena).toBe(false);
    expect(verbosDistintos('<InlineDeleteConfirmation title="¿Retirar esto?" confirmLabel="Eliminar" />')).toEqual(["¿Retirar…? / Eliminar"]);
  });
  it("ninguna pantalla ni aviso las cruza", () => {
    const rutas = [...pantallas.filter((ruta) => !ruta.startsWith(join(raiz, "account"))), ...archivosDeAviso];
    expect(rutas.flatMap((ruta) => sinComentar(readFileSync(ruta, "utf8")).split("\n").filter((linea) => ACCIONES.test(linea)).map((linea) => `${basename(ruta)}: ${linea.trim().slice(0, 160)}`)), "Tabla de acciones en .claude/rules/textos.md").toEqual([]);
  });
  it("la pregunta y su botón dicen lo mismo", () => {
    expect([...pantallas, join(raiz, "App.tsx")].filter((ruta) => !SIN_USO.includes(basename(ruta))).flatMap((ruta) => verbosDistintos(readFileSync(ruta, "utf8")).map((par) => `${basename(ruta)}: ${par}`))).toEqual([]);
  });
});

describe("tono de banco en los montos", () => {
  it("cuenta las coloquiales y deja pasar las que hablan de otra cosa", () => {
    expect(coloquiales("`Quedan ${m(1)} por gastar`")).toBe(1);
    expect(coloquiales("<span>Falta S/ 20.00</span><b>+ Falta aportar</b>")).toBe(2);
    expect(coloquiales("`la cuenta común dispone de ${m(2)}: no alcanza.`")).toBe(1);
    expect(coloquiales(`<p>Falta la categoría. El dinero se queda en tu cuenta.</p> /* te pasas */`)).toBe(0);
  });
  it("ninguna pantalla suma palabras coloquiales", () => {
    const suben = Object.entries(cuentas).filter(([archivo, n]) => n > (lineaBase[archivo] ?? 0));
    expect(suben, "Usa saldo, pendiente o exceso (.claude/rules/textos.md)").toEqual([]);
  });
  it("la línea base está al día cuando la cuenta baja", () => {
    const bajan = Object.entries(lineaBase).filter(([archivo, n]) => (cuentas[archivo] ?? 0) < n);
    expect(bajan, "Actualízala: ACTUALIZAR_LINEA_BASE=1 npx vitest run palabras-simples").toEqual([]);
  });
});

describe("palabras simples en pantalla", () => {
  it("ve la que hay que ver y no mira los comentarios", () => {
    expect(quedan(`<dt>Última sincronización</dt>`)).toEqual(["Última sincronización"]);
    expect(quedan(`<b>Tu plata de hoy</b>`)).toEqual(["plata"]);
    expect(quedan("`Tienes ${monto}`")).toEqual(["Tienes ${"]);
    expect(quedan("`Aporte de tus metas`")).toEqual(["tus metas"]);
    expect(quedan(`<b>Nuevo grupo</b>`)).toEqual(["Nuevo grupo"]);
    expect(quedan(`<div className="hoja-grupo">`)).toEqual([]);
    expect(quedan(`/* Retomar desde hoy */ <b>Hola</b>`)).toEqual([]);
  });
  it("ninguna pantalla usa las que se cambiaron", () => {
    expect(pantallas.flatMap((ruta) => quedan(readFileSync(ruta, "utf8")).map((palabra) => `${ruta}: ${palabra}`))).toEqual([]);
  });
  it("sigue el criterio de redacción en palabras y signos", () => {
    const malas = pantallas.filter((ruta) => !SIN_USO.includes(basename(ruta)))
      .flatMap((ruta) => sinComentar(readFileSync(ruta, "utf8")).split("\n").filter((linea) => RETIRADAS.test(linea)).map((linea) => `${basename(ruta)}: ${linea.trim().slice(0, 160)}`));
    expect(malas).toEqual([]);
    expect(RETIRADAS.test('<b>Abono a la casa</b>') && RETIRADAS.test("mensaje: `Listo: guardado`") && RETIRADAS.test('title="Mis «datos»"')).toBe(true);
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
