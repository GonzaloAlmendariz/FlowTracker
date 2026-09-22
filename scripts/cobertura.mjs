#!/usr/bin/env node

/* Qué rutas mira cada gate, y cuáles no mira ninguno.
 *
 * La pregunta que más defectos ha destapado hoy no es «¿esto está bien?» sino
 * «¿quién NO está mirando esto?». Así salieron el contraste del tema oscuro,
 * el contraste del libro de la casa y —lo más incómodo— que `#hogar/plan`,
 * abierta esta misma mañana, no la visitaba NINGÚN gate.
 *
 * Encontrarlo de una en una es suerte. Esto lo hace visible: lee los destinos
 * y sus pestañas de `src/navigation.ts`, busca cada uno en los gates, y dice
 * cuáles no aparecen en ninguno.
 *
 * NO mide calidad: que un gate visite una ruta no significa que compruebe
 * nada útil en ella. Mide lo contrario, que es lo que se puede afirmar: dónde
 * NO hay nadie mirando.
 *
 *     node scripts/cobertura.mjs
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const nav = readFileSync(resolve(aqui, "../src/navigation.ts"), "utf8");

/* Los destinos con sus pestañas, tal como los declara la navegación. Se leen
   del archivo y no de una lista a mano, para que una ruta nueva entre aquí
   sola en vez de nacer sin vigilancia, que es exactamente lo que pasó. */
const destinos = [];
/* Un destino SIN pestañas —«Metas»— se declara en una línea suelta y el
   troceo por llaves lo arrastraba al bloque anterior: salía como
   `credito/metas`, una ruta que no existe. Se recogen aparte. */
for (const m of nav.matchAll(/^ {2}\{ id: "([a-z-]+)", label: "[^"]+"(?:, aliases:[^}]*)? \},?$/gm)) {
  destinos.push({ id: m[1], path: m[1], tabs: [] });
}
for (const bloque of nav.split(/\n\s*\{\s*\n/).slice(1)) {
  const id = bloque.match(/id:\s*"([a-z-]+)"/)?.[1];
  if (!id || !bloque.includes("tabs:")) continue;
  /* El `path` y no el `id`: la navegación llama `overview` a lo que en la
     barra de direcciones es `#inicio`, y `tarjetas` a lo que es `#credito`.
     Buscar por el id daba ocho rutas «sin gate» de las que seis eran ese
     desajuste de nombres, no un hueco. */
  const path = bloque.match(/path:\s*"([a-z-]+)"/)?.[1] ?? id;
  const tabs = [...bloque.matchAll(/\{\s*id:\s*"([a-z-]+)"/g)].map((m) => m[1])
    .filter((t) => t !== id && !destinos.some((d) => d.id === t));
  destinos.push({ id, path, tabs });
}
const rutas = destinos.flatMap(({ path, tabs }) => tabs.length ? tabs.map((t) => `${path}/${t}`) : [path]);

const gates = readdirSync(resolve(aqui))
  .filter((f) => f.endsWith(".mjs") && f !== "cobertura.mjs" && f !== "recorrido.mjs" && f !== "consistencia.mjs" && f !== "proximidad.mjs")
  .map((f) => ({ nombre: f.replace(/\.mjs$/, ""), texto: readFileSync(resolve(aqui, f), "utf8") }));

const informe = rutas.map((ruta) => ({
  ruta,
  gates: gates.filter((g) => g.texto.includes(`#${ruta}`)).map((g) => g.nombre)
}));
const huerfanas = informe.filter((r) => r.gates.length === 0);

console.log(JSON.stringify({
  result: huerfanas.length ? "failed" : "passed",
  rutasDeclaradas: rutas.length,
  gatesLeidos: gates.length,
  sinNingunGate: huerfanas.map((r) => r.ruta),
  cobertura: informe
}, null, 2));
if (huerfanas.length) process.exitCode = 1;
