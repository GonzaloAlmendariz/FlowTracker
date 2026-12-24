/* Reconocer un nombre como se escribe de prisa: sin las palabras de enlace, en
 * singular o plural y, si nada más coincide, con una letra equivocada. */
import { normalizeSearch } from "../state/movementSearch";

const ENLACE = new Set(["de", "del", "la", "el", "los", "las", "mi", "mis", "en", "que", "un", "una", "para", "por", "a", "y", "con", "como", "donde", "ver"]);
const enPalabras = (texto: string): string[] => normalizeSearch(texto).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const singular = (palabra: string): string =>
  palabra.length > 5 && palabra.endsWith("es") ? palabra.slice(0, -2) : palabra.length > 4 && palabra.endsWith("s") ? palabra.slice(0, -1) : palabra;

/** Iguales salvo una letra de más, de menos, cambiada o dos invertidas. */
export const difierenEnUna = (a: string, b: string): boolean => {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  return a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i + 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
};

/* La primera letra casi nunca es la equivocada, y en una palabra corta un cambio
   ya es otra palabra: «casa» no es «caja». Se compara contra el comienzo, que
   puede tener una letra más: «prestmo». */
const conUnError = (buscada: string, palabra: string): boolean => buscada.length >= 5 && palabra[0] === buscada[0]
  && [buscada.length, buscada.length + 1].some((largo) => difierenEnUna(buscada, palabra.slice(0, largo)));

/** Cuánto se parece lo escrito a un nombre o a sus otras formas de decirlo.
 *  Todas las palabras tienen que estar. 0 es que no coincide. */
export function parecido(escrito: string, nombre: string, claves = "", conErrores = false): number {
  const buscadas = enPalabras(escrito).filter((palabra) => !ENLACE.has(palabra));
  if (!buscadas.length) return 0;
  const palabras = enPalabras(`${nombre} ${claves}`);
  const empieza = (buscada: string) => (palabra: string) => palabra.startsWith(singular(buscada));
  let puntos = 0;
  for (const buscada of buscadas) {
    if (palabras.some(empieza(buscada))) puntos += 2;
    else if (conErrores && palabras.some((palabra) => conUnError(buscada, palabra))) puntos += 1;
    else return 0;
  }
  /* «sueldo»: primero el Sueldo y después la Cuenta sueldo. «trajeta»: primero
     Tarjetas y después Deudas, que sólo la tiene entre sus otras palabras. */
  const [primera = ""] = enPalabras(nombre);
  return puntos + (empieza(buscadas[0]!)(primera) || (conErrores && conUnError(buscadas[0]!, primera)) ? 1 : 0);
}
