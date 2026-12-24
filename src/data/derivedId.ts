/* El id de lo que nace de otros registros: el gasto que reemplaza a varios
 * fusionados, o el de la casa que reemplaza a uno personal. Sale de los
 * originales, así que dos aparatos sin conexión que hacen lo mismo escriben el
 * mismo registro y, al sincronizar, el dinero cuenta una sola vez. */

/** Una huella corta y estable de los ids, en cualquier orden (FNV-1a de 32 bits, dos pasadas). */
const huella = (ids: readonly string[]): string => {
  const texto = [...ids].sort().join("|");
  const pasada = (semilla: number) => {
    let h = semilla;
    for (let i = 0; i < texto.length; i += 1) h = Math.imul(h ^ texto.charCodeAt(i), 0x01000193) >>> 0;
    return h.toString(36);
  };
  return `${pasada(0x811c9dc5)}${pasada(0x9e3779b9)}`;
};

/** `usado` dice si el id ya está en el libro, también borrado: lo que se deshizo
 *  y se hace otra vez lleva `~2`, `~3`… porque el primero quedó como eliminado. */
export function idDerivado(prefijo: string, ids: readonly string[], usado: (id: string) => boolean): string {
  const base = `${prefijo}-${huella(ids)}`;
  if (!usado(base)) return base;
  let n = 2;
  while (usado(`${base}~${n}`)) n += 1;
  return `${base}~${n}`;
}
