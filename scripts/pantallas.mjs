#!/usr/bin/env node
/* Las revisiones de pantalla que hoy valen, en una sola orden. Corre en cada PR
 * (.github/workflows/pruebas.yml) y en un hilo antes de entregar:
 *
 *     npm run build && npm run qa:pantallas
 *     RUTAS=plan/metas,categorias npm run qa:pantallas     sólo lo que cambió
 *
 * Sirve `dist/` y corre las revisiones a la vez, una por núcleo. Una revisión
 * entra aquí cuando pasa en `main` y termina en error si encuentra algo; las
 * demás `qa:*` de pantalla se quedaron atrás de la app y no prueban nada.
 *
 * El motor de Safari sólo corre donde está instalado: en GitHub sí, en la nube
 * no. Deja sus capturas en `qa-capturas/safari`. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { webkit } from "./lib/navegador.mjs";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const PUERTO = Number(process.env.PUERTO ?? 4199);
const URL_BASE = `http://127.0.0.1:${PUERTO}`;
const CENTRADO = "inicio,movimientos/todos,movimientos/gastos,plan/presupuesto,plan/proximos,plan/fijos,plan/metas,deudas/tarjetas,deudas/cuotas,deudas/prestamos,cuentas/resumen|cuentas/medios,categorias,analisis/gastos,analisis/flujo,analisis/patrimonio,analisis/informe,settings/cuenta,settings/moneda,settings/apariencia,settings/perfiles,settings/datos-respaldo".split("|");
const centrado = (nombre, SOLO, RUTAS) => ({ nombre: `Centrado en ${nombre}`, guion: "qa-centrado.mjs", env: { SOLO, OUT: path.join(os.tmpdir(), `centrado-${nombre.replace(/\W+/g, "-")}.json`), ...(RUTAS ? { RUTAS } : {}) } });

/* Las más largas primero: así la última no se queda corriendo sola. */
const TODAS = [
  centrado("PC, primera mitad", "desk", CENTRADO[0]),
  centrado("PC, segunda mitad", "desk", CENTRADO[1]),
  centrado("iPad", "ipad"),
  { nombre: "Contraste en claro y oscuro", guion: "contrast-qa.mjs" },
  { nombre: "Sin franjas a un lado", guion: "sin-franjas.mjs" },
  centrado("iPhone", "iphone"),
  { nombre: "Márgenes y espacios vacíos", guion: "margenes.mjs" },
  { nombre: "Mismo alto en cada fila", guion: "filas-parejas.mjs" },
  { nombre: "Ciclo de la casa", guion: "household-cycle-qa.mjs" }
];
const HAY_SAFARI = fs.existsSync(webkit.executablePath());
const safari = (PERFIL) => ({ nombre: `Motor de Safari, ${PERFIL === "casa" ? "la casa" : "libro personal"}`, guion: "capturas.mjs", args: [path.join(aqui, `../qa-capturas/safari/${PERFIL}`)], env: { NAVEGADOR: "webkit", APARATOS: "iphone,ipad", PERFIL } });
if (HAY_SAFARI) TODAS.unshift(safari("personal"), safari("casa"));
/* Con RUTAS, sólo las que saben mirar una ruta suelta. */
const revisiones = process.env.RUTAS
  ? [centrado("PC", "desk"), centrado("iPad", "ipad"), centrado("iPhone", "iphone"), ...TODAS.filter((r) => ["sin-franjas.mjs", "filas-parejas.mjs", "margenes.mjs"].includes(r.guion))]
  : TODAS;

const correr = (revision) => new Promise((listo) => {
  const inicio = Date.now();
  let salida = "";
  const hijo = spawn(process.execPath, [path.join(aqui, revision.guion), URL_BASE, ...(revision.args ?? [])], { env: { ...process.env, ...revision.env } });
  hijo.stdout.on("data", (d) => { salida += d; });
  hijo.stderr.on("data", (d) => { salida += d; });
  hijo.on("close", (codigo) => {
    console.log(`${codigo === 0 ? "✓" : "✗"} ${revision.nombre} (${Math.round((Date.now() - inicio) / 1000)} s)`);
    listo({ ...revision, codigo, salida });
  });
});

const servidor = spawn(process.execPath, [path.join(aqui, "../node_modules/vite/bin/vite.js"), "preview", "--host", "127.0.0.1", "--port", String(PUERTO), "--strictPort"], { cwd: path.join(aqui, ".."), stdio: ["ignore", "ignore", "inherit"] });
process.on("exit", () => servidor.kill());
let responde = false;
for (let i = 0; i < 60 && !responde && servidor.exitCode === null; i += 1) {
  responde = await fetch(URL_BASE).then((r) => r.ok, () => false);
  if (!responde) await new Promise((r) => setTimeout(r, 500));
}
if (!responde) { console.error(`La app no abrió en ${URL_BASE}. ¿Corriste npm run build?`); process.exit(2); }

const pendientes = [...revisiones];
const hechas = [];
await Promise.all(Array.from({ length: Math.min(4, os.availableParallelism()) }, async () => {
  while (pendientes.length) hechas.push(await correr(pendientes.shift()));
}));

const malas = hechas.filter((r) => r.codigo !== 0);
for (const r of malas) console.error(`\n── ${r.nombre} ──\n${r.salida.trim().split("\n").slice(-60).join("\n")}`);
if (!HAY_SAFARI) console.log("– Motor de Safari: no está instalado aquí; se revisa en el PR");
console.log(malas.length ? `\n${malas.length} de ${hechas.length} revisiones encontraron algo` : `\nLas ${hechas.length} revisiones pasan`);
process.exit(malas.length ? 1 : 0);
