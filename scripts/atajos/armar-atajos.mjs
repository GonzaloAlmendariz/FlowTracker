#!/usr/bin/env node
/* Arma y firma los atajos de FlowTracker, en la Mac. Lo corre UNA vez quien
 * configura FlowTracker; quien lo usa después sólo toca botones en el iPhone.
 *
 *     npm run atajos:armar                 # versión para compartir (pregunta el enlace)
 *     npm run atajos:armar -- "<enlace>"   # versión personal, con un enlace ya puesto
 *
 * Deja los archivos firmados en iCloud Drive › «Atajos de FlowTracker» (o en
 * el Escritorio si no hay iCloud Drive) y abre la carpeta.
 *
 * Para que otra persona los agregue con un toque hacen falta sus enlaces de
 * iCloud en `src/account/atajosEnlaces.ts` (cómo sacarlos sin compartir tu
 * enlace personal: docs/atajos-ios.md).
 *
 * Necesita macOS 27 o más nuevo: uno anterior firma, pero quita la
 * automatización de "Pago con Apple Pay".
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { ATAJOS, plist, validarDireccion } from "./atajos.mjs";

const [, , entrada] = process.argv;
let direccion;
if (entrada) {
  try { direccion = validarDireccion(entrada.trim()); } catch (error) { console.error(error.message); process.exit(1); }
}
if (process.platform !== "darwin") {
  console.error("Firmar los atajos sólo se puede en una Mac (usa `shortcuts sign`).");
  process.exit(1);
}

const icloud = path.join(homedir(), "Library", "Mobile Documents", "com~apple~CloudDocs");
const base = existsSync(icloud) ? icloud : path.join(homedir(), "Desktop");
const destino = path.join(base, direccion ? "Atajos de FlowTracker (personales)" : "Atajos de FlowTracker");
mkdirSync(destino, { recursive: true });
/* `shortcuts sign` sólo reconoce el archivo si termina en .shortcut, así que lo
   sin firmar va aparte, con su mismo nombre. */
const taller = mkdtempSync(path.join(tmpdir(), "atajos-"));
for (const { archivo, armar } of ATAJOS) {
  const sinFirmar = path.join(taller, archivo);
  const firmado = path.join(destino, archivo);
  writeFileSync(sinFirmar, plist(armar(direccion)));
  execFileSync("plutil", ["-convert", "binary1", sinFirmar]);
  execFileSync("shortcuts", ["sign", "--mode", "anyone", "--input", sinFirmar, "--output", firmado], { stdio: "inherit" });
  console.log(`Listo: ${firmado}`);
}
rmSync(taller, { recursive: true });
console.log(direccion
  ? "\nEstos llevan tu enlace: no los compartas. Ábrelos en el iPhone desde Archivos para agregarlos."
  : "\nVersión para compartir: ábrelos en tu iPhone desde Archivos y pega tu enlace. Para publicarlos, mira docs/atajos-ios.md.");
try { execFileSync("open", [destino]); } catch { /* sin Finder: la ruta ya quedó escrita arriba */ }
