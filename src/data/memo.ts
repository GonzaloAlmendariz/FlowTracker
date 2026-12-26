/* Memoria por documento para las lecturas caras.
 *
 * El documento es inmutable: cada cambio del store produce un objeto nuevo. Así,
 * mientras sea el MISMO objeto, una lectura con los mismos argumentos da el mismo
 * resultado, y se puede guardar colgada de él (WeakMap: se va con el documento).
 * Medido con 5 000 movimientos: Inicio pedía `cardViews` una vez por cada pago de
 * la lista y otra para los filtros —~40 ms cada una, ~200 ms por dibujo— y el
 * menú lateral recalculaba cuentas y deuda en cada dibujo aunque estuviera
 * cerrado. Con esto se calculan una vez por versión del documento.
 *
 * La fecha de hoy entra en la llave aunque no se pase: casi todas estas lecturas
 * la toman por defecto, y una app abierta a medianoche no debe quedarse con ayer.
 *
 * Lo devuelto se comparte entre quienes lo pidan: no se muta. */
import { todayISO } from "./dates";
import type { ProfileDocument } from "./model";

export const memoByDoc = <A extends unknown[], R>(read: (doc: ProfileDocument, ...args: A) => R) => {
  const cache = new WeakMap<ProfileDocument, Map<string, R>>();
  return (doc: ProfileDocument, ...args: A): R => {
    const key = `${todayISO()}|${JSON.stringify(args)}`;
    let byArgs = cache.get(doc);
    if (!byArgs) { byArgs = new Map(); cache.set(doc, byArgs); }
    if (byArgs.has(key)) return byArgs.get(key)!;
    const value = read(doc, ...args);
    byArgs.set(key, value);
    return value;
  };
};

/** Lo mismo que `memoByDoc`, sin perder los argumentos opcionales ni su tipo. */
export const memoLibro = <F extends (doc: ProfileDocument, ...args: never[]) => unknown>(read: F): F =>
  memoByDoc(read as unknown as (doc: ProfileDocument, ...args: unknown[]) => unknown) as unknown as F;

/** Más textos distintos que un libro de muchos años; pasado ese número se empieza de cero. */
const TEXTOS_GUARDADOS = 20_000;

/** Una lectura que solo depende de un texto. Los nombres se repiten («Pan», «Yape») y
 *  quitarles las tildes uno por uno, con 5 000 movimientos, detenía cada letra de la búsqueda. */
export const memoPorTexto = <R>(read: (texto: string) => R): ((texto: string) => R) => {
  const hechos = new Map<string, R>();
  return (texto) => {
    if (hechos.has(texto)) return hechos.get(texto)!;
    const value = read(texto);
    if (hechos.size >= TEXTOS_GUARDADOS) hechos.clear();
    hechos.set(texto, value);
    return value;
  };
};
