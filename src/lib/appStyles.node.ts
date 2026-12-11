/* Lee la hoja de la app entera, con sus partes en orden (src/styles.css sólo
 * importa los archivos de src/styles/). Para las pruebas que vigilan el CSS
 * leyéndolo: sin esto verían sólo la lista de importaciones. Sólo Node. */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export const readAppStyles = (entry: string): string => {
  const base = dirname(entry);
  return readFileSync(entry, "utf8").replace(/^@import "([^"]+)";$/gm, (_, file: string) => readFileSync(resolve(base, file), "utf8"));
};
