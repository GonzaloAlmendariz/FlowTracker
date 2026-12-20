#!/usr/bin/env node
/* Arma y firma los atajos de FlowTracker, en la Mac.
 *
 *     node scripts/atajos/armar-atajos.mjs "https://…/api/sync/v1/capture/fta_…"
 *
 * La dirección se copia de FlowTracker › Ajustes › Cuenta › Atajos del iPhone.
 * Deja en el Escritorio, en «Atajos de FlowTracker», un archivo por atajo, ya
 * firmado. Pásalos al iPhone por AirDrop o iCloud Drive y tócalos para
 * importarlos. Llevan tu dirección personal: no los compartas.
 *
 * Necesita macOS 12 o más nuevo, que trae `shortcuts sign` y `plutil`.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { ATAJOS, plist, validarDireccion } from "./atajos.mjs";

const [, , entrada] = process.argv;
if (!entrada) {
  console.error("Falta la dirección personal del buzón. Cópiala de Ajustes › Cuenta › Atajos del iPhone.");
  process.exit(1);
}
let direccion;
try { direccion = validarDireccion(entrada.trim()); } catch (error) { console.error(error.message); process.exit(1); }
if (process.platform !== "darwin") {
  console.error("Firmar los atajos sólo se puede en una Mac (usa `shortcuts sign`).");
  process.exit(1);
}

const destino = path.join(homedir(), "Desktop", "Atajos de FlowTracker");
mkdirSync(destino, { recursive: true });
for (const { archivo, armar } of ATAJOS) {
  const sinFirmar = path.join(destino, `.${archivo}.sinfirmar`);
  const firmado = path.join(destino, archivo);
  writeFileSync(sinFirmar, plist(armar(direccion)));
  execFileSync("plutil", ["-convert", "binary1", sinFirmar]);
  execFileSync("shortcuts", ["sign", "--mode", "anyone", "--input", sinFirmar, "--output", firmado], { stdio: "inherit" });
  rmSync(sinFirmar);
  console.log(`Listo: ${firmado}`);
}
console.log("\nPásalos al iPhone (AirDrop o iCloud Drive) y tócalos para importarlos.");
