/* El Chromium que haya en esta máquina.
 *
 * El contenedor de la nube trae uno en `/opt/pw-browsers/chromium`, de otra
 * versión que la del Playwright de este repo, y ahí no se puede instalar otro.
 * `chromium.launch()` a secas moría con «Executable doesn't exist», y los
 * guiones que llevaban la ruta escrita no abrían en la Mac ni en GitHub.
 *
 *     import { chromium } from "./lib/navegador.mjs";
 *
 * Donde esa ruta no existe manda el Chromium de Playwright. `CHROMIUM=/ruta`
 * usa otro. `webkit` es el motor de Safari: no está en la nube, sólo en GitHub y
 * en la Mac tras `npx playwright install webkit`. */
import { existsSync } from "node:fs";
import { chromium as delRepo } from "@playwright/test";

export { webkit } from "@playwright/test";

const DE_LA_NUBE = "/opt/pw-browsers/chromium";
const ruta = process.env.CHROMIUM ?? (existsSync(DE_LA_NUBE) ? DE_LA_NUBE : undefined);

export const chromium = {
  launch: (opciones = {}) => delRepo.launch({ ...(ruta ? { executablePath: ruta } : {}), ...opciones })
};
