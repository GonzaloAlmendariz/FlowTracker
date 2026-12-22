/* Cómo se guardan los documentos de una cuenta: en trozos si no caben en una
 * fila, y con una copia de cómo terminó cada día en que hubo cambios.
 * Lo usan las dos versiones del almacén (D1 y memoria). */

/** Lo que va en una fila de D1, en caracteres. El tope de D1 es de 2 MB y un
 *  carácter ocupa hasta 3 bytes en UTF-8 (los emojis, 4 cada dos). */
export const PART_CHARS = 600_000;
/** Días de copias seguidas; después, una por semana hasta COPY_DAYS. */
export const COPY_DAILY_DAYS = 7;
export const COPY_DAYS = 35;

const DIA_MS = 86_400_000;
/** El día en Lima, que no cambia de hora: con el día UTC, dos copias seguidas
 *  podían ser las dos «del 20» para quien las lee. */
const LIMA_MS = 5 * 3_600_000;
export const diaDe = (ms) => new Date(ms - LIMA_MS).toISOString().slice(0, 10);
/** Cuándo empezó ese día. Sólo se copia lo que quedó de un día anterior. */
export const inicioDelDia = (ms) => Math.floor((ms - LIMA_MS) / DIA_MS) * DIA_MS + LIMA_MS;
export const diaValido = (valor) => typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor);
/** Los dos cortes de la limpieza: antes del primero no queda nada; antes del
 *  segundo, una por semana. */
export const cortesDeCopias = (now) => ({ fin: diaDe(now - COPY_DAYS * DIA_MS), diarias: diaDe(now - COPY_DAILY_DAYS * DIA_MS) });

/** Parte el texto sin cortar un emoji por la mitad: medio emoji no se puede
 *  escribir en UTF-8 y volvería cambiado. */
export function trocear(texto, tamano = PART_CHARS) {
  const trozos = [];
  let desde = 0;
  while (desde < texto.length) {
    let hasta = Math.min(desde + tamano, texto.length);
    const ultimo = texto.charCodeAt(hasta - 1);
    if (hasta < texto.length && ultimo >= 0xd800 && ultimo <= 0xdbff) hasta -= 1;
    trozos.push(texto.slice(desde, hasta));
    desde = hasta;
  }
  return trozos;
}

/** Qué copias se quedan, de una lista de días de UN perfil. La misma regla que
 *  la consulta de D1: todas las recientes, la primera de cada semana hasta el
 *  corte, y siempre la última. */
export function copiasQueQuedan(dias, now) {
  const { fin, diarias } = cortesDeCopias(now);
  const orden = [...dias].sort();
  const semana = (dia) => Math.floor((Date.parse(dia) / DIA_MS + 3) / 7);
  return orden.filter((dia, i) => i === orden.length - 1 || dia >= diarias || (dia >= fin && orden.findIndex((d) => semana(d) === semana(dia)) === i));
}
