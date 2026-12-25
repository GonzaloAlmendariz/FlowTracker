#!/usr/bin/env node
/* F2 · Lo que el deploy publica sale del secreto WRANGLER_JSONC, no del repo
 * (wrangler.jsonc está fuera de Git). Si esa copia no trae el cron, el
 * `scheduled` del Worker (worker/index.js → purgeExpired) nunca corre y la base
 * crece para siempre sin que nadie se entere; si no trae la base D1, las
 * migraciones y el relay no tienen dónde escribir. Esto lo dice antes de
 * publicar. Uso: node scripts/check-wrangler-config.mjs wrangler.jsonc */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CRON_DE_AVISOS } from "../worker/relay/avisos.js";

/** Quita comentarios // y /* *\/ y comas finales, respetando las cadenas. */
export function parseJsonc(text) {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 2;
    } else {
      out += c;
      i++;
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

/** Lo que le falta a la config para que el Worker funcione entero. Vacío = lista. */
export function problemasDeLaConfig(text) {
  let config;
  try {
    config = parseJsonc(text);
  } catch (error) {
    return [`wrangler.jsonc no se puede leer: ${error.message}`];
  }
  const problemas = [];
  const crons = config?.triggers?.crons;
  if (!Array.isArray(crons) || crons.length === 0) {
    problemas.push('Falta "triggers": { "crons": [...] }: sin él la limpieza diaria (purgeExpired) nunca corre. Copia el de worker/wrangler.example.jsonc.');
  }
  else if (!crons.includes(CRON_DE_AVISOS)) problemas.push(`Falta "${CRON_DE_AVISOS}" en "crons": sin él no sale el aviso diario de pagos. Corre "node scripts/completar-crons.mjs wrangler.jsonc".`);
  const d1 = (config?.d1_databases ?? []).find((db) => db?.binding === "SYNC_DB");
  if (!d1) problemas.push('Falta la base D1 con "binding": "SYNC_DB".');
  else {
    if (!d1.database_id || d1.database_id === "REPLACE_WITH_D1_DATABASE_ID") problemas.push("La base D1 todavía trae el database_id de la plantilla.");
    if (d1.migrations_dir !== "worker/migrations") problemas.push('La base D1 debe declarar "migrations_dir": "worker/migrations", o las migraciones no se aplican.');
  }
  return problemas;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const ruta = process.argv[2] ?? "wrangler.jsonc";
  const problemas = problemasDeLaConfig(readFileSync(ruta, "utf8"));
  for (const problema of problemas) console.error(`::error::${problema}`);
  process.exit(problemas.length ? 1 : 0);
}
