/* ¿Hay algo escrito en esta hoja que se perdería al cerrarla? (EST-16)
 *
 * Cada campo recuerda con qué valor lo encontró la persona. Se compara sólo lo
 * que sigue en pantalla: escribir y borrar no deja nada pendiente, y pasar a
 * otro paso de la misma hoja es decisión suya. El buscador no cuenta. */

type Campo = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const CAMPO = 'input:not([type="search"], [type="file"], [type="button"], [type="submit"], [type="checkbox"], [type="radio"], [type="range"], [readonly]), textarea:not([readonly]), select';
const esCampo = (nodo: unknown): nodo is Campo => nodo instanceof Element && nodo.matches(CAMPO) && !nodo.closest('[role="search"], .flow-searchbar');

export function crearBorrador() {
  const alEncontrarlo = new Map<Campo, string>();
  return {
    /** Al entrar a un campo, antes de escribir en él. */
    entrar(nodo: unknown) { if (esCampo(nodo) && !alEncontrarlo.has(nodo)) alEncontrarlo.set(nodo, nodo.value); },
    pendiente(): boolean { return [...alEncontrarlo].some(([campo, valor]) => campo.isConnected && campo.value !== valor); },
    /** Lo escrito ya se guardó (o la hoja se cerró): se empieza de nuevo. */
    olvidar() { alEncontrarlo.clear(); }
  };
}
