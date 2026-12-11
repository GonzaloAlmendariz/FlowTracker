#!/usr/bin/env node
/* Construye la VISTA PREVIA: la app sin cuenta ni sincronización, con la demo
 * completa (src/lib/preview.ts), con rutas relativas para que funcione servida
 * desde cualquier carpeta (una página de claude.ai, una URL de prueba).
 * Uso: npm run build:vista-previa -- "rótulo" → dist-vista-previa/
 * Nunca se publica en la app de la casa: esa sale de `npm run build`. */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = "dist-vista-previa";
const rotulo = process.argv[2] ?? "";
rmSync(out, { recursive: true, force: true });
execFileSync("npx", ["vite", "build", "--base", "./", "--outDir", out], {
  stdio: "inherit",
  env: { ...process.env, VITE_VISTA_PREVIA: "1", VITE_VISTA_PREVIA_RAMA: rotulo }
});
/* La fuente se declara con ruta absoluta (/fonts/…) y Vite la deja así; desde
 * una subcarpeta no se encontraría. El CSS vive en assets/, así que sube uno. */
for (const file of readdirSync(join(out, "assets")).filter((name) => name.endsWith(".css"))) {
  const path = join(out, "assets", file);
  writeFileSync(path, readFileSync(path, "utf8").replaceAll("url(/fonts/", "url(../fonts/"));
}
/* Sin service worker ni cabeceras de Cloudflare: la vista previa cambia con
 * cada versión y una copia guardada enseñaría la anterior. */
for (const extra of ["sw.js", "_headers"]) rmSync(join(out, extra), { force: true });
console.log(`Vista previa lista en ${out}/`);
