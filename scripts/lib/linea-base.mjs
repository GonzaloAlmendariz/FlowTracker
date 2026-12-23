/* Línea base que sólo baja (docs/guia-diseno.md, sección 9).
 *
 * Lo que una revisión ya encontraba se deja pasar, contado por lugar; un lugar
 * nuevo, o uno que suma, falla. Sin esto una revisión con diez pendientes viejos
 * vive en rojo, nadie la mira y deja de avisar lo nuevo.
 *
 * Cuando un arreglo baja la cuenta, se actualiza en el mismo cambio con la
 * corrida completa (sin RUTAS ni SOLO):
 *
 *     ACTUALIZAR_LINEA_BASE=1 npm run qa:centrado -- http://127.0.0.1:4173 */
import fs from "node:fs";

export const contar = (lugares) => {
  const cuenta = {};
  for (const lugar of [...lugares].sort()) cuenta[lugar] = (cuenta[lugar] ?? 0) + 1;
  return cuenta;
};

/** Los lugares que pasan de lo que la línea base acepta. */
export const sobreLaBase = (lugares, base) =>
  Object.entries(contar(lugares)).filter(([lugar, n]) => n > (base[lugar] ?? 0)).map(([lugar, n]) => `${lugar}: ${n} (la línea base acepta ${base[lugar] ?? 0})`);

export const contraLineaBase = (nombre, lugares) => {
  const archivo = new URL(`../lineas-base/${nombre}.json`, import.meta.url);
  if (process.env.ACTUALIZAR_LINEA_BASE === "1") fs.writeFileSync(archivo, `${JSON.stringify(contar(lugares), null, 2)}\n`);
  return sobreLaBase(lugares, JSON.parse(fs.readFileSync(archivo, "utf8")));
};
