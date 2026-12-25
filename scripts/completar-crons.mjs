#!/usr/bin/env node
/* El `wrangler.jsonc` que se publica es una copia guardada en un secreto, y las
 * tareas programadas las decide el código. Esto agrega a la copia las que estén
 * en la plantilla y le falten, sin quitar ninguna.
 * Uso: node scripts/completar-crons.mjs wrangler.jsonc */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseJsonc } from "./check-wrangler-config.mjs";

export function completarCrons(texto, plantilla) {
  const config = parseJsonc(texto);
  const actuales = config.triggers?.crons ?? [];
  const faltan = parseJsonc(plantilla).triggers.crons.filter((cron) => !actuales.includes(cron));
  if (!faltan.length) return { texto, faltan };
  return { texto: `${JSON.stringify({ ...config, triggers: { ...config.triggers, crons: [...actuales, ...faltan] } }, null, 2)}\n`, faltan };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const ruta = process.argv[2] ?? "wrangler.jsonc";
  const { texto, faltan } = completarCrons(readFileSync(ruta, "utf8"), readFileSync(new URL("../worker/wrangler.example.jsonc", import.meta.url), "utf8"));
  if (faltan.length) writeFileSync(ruta, texto);
  console.log(faltan.length ? `Tareas agregadas: ${faltan.join(", ")}` : "Las tareas programadas están completas.");
}
