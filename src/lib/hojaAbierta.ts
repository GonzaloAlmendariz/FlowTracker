/* Qué hoja está abierta, para que los avisos no la tapen (EST-07).
 *
 * Cada hoja se anota al abrirse con el sitio donde admite un aviso, encima de su
 * pie. Con dos abiertas manda la última. Una hoja que ya se está yendo no cuenta. */
import { useEffect, useSyncExternalStore } from "react";

/** `turno` crece con cada hoja que se abre: dice si algo pasó antes o después. */
export interface HojaAbierta { id: string; turno: number; sitio: HTMLElement | null }

let turno = 0;
let abiertas: HojaAbierta[] = [];
const oyentes = new Set<() => void>();
const avisar = () => { for (const oyente of oyentes) oyente(); };
const suscribir = (oyente: () => void) => { oyentes.add(oyente); return () => { oyentes.delete(oyente); }; };

export const turnoDeHojas = (): number => turno;
export const hojaDeArriba = (): HojaAbierta | undefined => abiertas[abiertas.length - 1];
export const useHojaDeArriba = (): HojaAbierta | undefined => useSyncExternalStore(suscribir, hojaDeArriba, () => undefined);

/** ¿Se muestra ya? Un aviso espera si encima hay una hoja abierta después de él.
 *  Un error no espera nunca. */
export const avisoALaVista = (nacido: number, hoja: Pick<HojaAbierta, "turno"> | undefined, error: boolean): boolean =>
  error || !hoja || hoja.turno <= nacido;

export function anotarHoja(id: string): () => void {
  turno += 1;
  abiertas = [...abiertas, { id, turno, sitio: null }];
  avisar();
  return () => { abiertas = abiertas.filter((hoja) => hoja.id !== id); avisar(); };
}

export function useAnotarHoja(id: string, abierta: boolean, sitio: HTMLElement | null) {
  useEffect(() => (abierta ? anotarHoja(id) : undefined), [id, abierta]);
  useEffect(() => {
    if (!abierta) return;
    abiertas = abiertas.map((hoja) => (hoja.id === id ? { ...hoja, sitio } : hoja));
    avisar();
  }, [id, abierta, sitio]);
}
