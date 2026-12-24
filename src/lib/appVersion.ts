/* La versión nueva, desde el lado de la página.
 *
 * El service worker abre siempre la copia completa que ya está en el aparato y
 * baja la versión nueva por detrás. Cuando termina, toma el control; aquí se
 * decide cuándo se cambia a ella.
 *
 * - Recién abierta la app, o recién vuelta a primer plano, y sin que nadie
 *   haya tocado nada: se cambia sola.
 * - Si la persona ya está usándola: Inicio muestra «Actualizar» y entra sola la
 *   próxima vez que vuelva. Con un formulario abierto nunca se recarga.
 *
 * La app instalada en el iPhone casi nunca se ABRE: iOS la deja en memoria y al
 * volver sigue la versión con que arrancó (Gonzalo, 2026-09-26: «estoy en la app
 * desde mi teléfono y estos datos no los veo»). Por eso se busca al volver. */

export const UPDATE_READY_EVENT = "flowtracker:update-ready";

/** Cuánto después de abrir o volver se puede recargar sin interrumpir. */
const RECIEN_LLEGADO = 6_000;

const GUION = /src="(\/assets\/index-[^"]+\.js)"/;

let lista = false;
/** ¿Hay una versión nueva completa, esperando para entrar? */
export const hayVersionLista = (): boolean => lista;

/** Un diálogo abierto o alguien escribiendo en un campo en línea (Ajustes, la
 *  puerta): recargar se llevaba lo tecleado (E11). */
function ocupado(): boolean {
  const escribiendo = document.activeElement?.matches?.("input, textarea, select, [contenteditable='true']") ?? false;
  return escribiendo || [...document.querySelectorAll('[role="dialog"]')].some((nodo) => !nodo.closest('[aria-hidden="true"]'));
}

export function vigilarVersion(): void {
  const sw = typeof navigator !== "undefined" && "serviceWorker" in navigator ? navigator.serviceWorker : undefined;
  const enCurso = document.querySelector('script[type="module"][src*="/assets/index-"]')?.getAttribute("src");
  if (!sw || !enCurso) return;

  let llegada = Date.now();
  let tocado = false;
  const tocar = () => { tocado = true; };
  for (const evento of ["pointerdown", "keydown", "wheel"]) window.addEventListener(evento, tocar, { capture: true, passive: true });

  /* Se compara con la página que entregaría una recarga, no con la publicada:
     recargar antes de que la copia esté completa volvería a abrir la misma. */
  const revisar = async () => {
    if (!sw.controller || document.visibilityState !== "visible") return;
    let guardada: string | undefined;
    try {
      guardada = (await (await fetch("/index.html")).text()).match(GUION)?.[1];
    } catch {
      return;
    }
    if (!guardada || guardada === enCurso) return;
    if (!ocupado() && !tocado && Date.now() - llegada < RECIEN_LLEGADO) { location.reload(); return; }
    lista = true;
    window.dispatchEvent(new Event(UPDATE_READY_EVENT));
  };

  const alVolver = () => {
    if (document.visibilityState !== "visible") return;
    llegada = Date.now();
    tocado = false;
    void revisar();
    // Sin red no hay versión nueva que traer: sigue la que hay.
    void sw.getRegistration().then((registro) => registro?.update()).catch(() => {});
  };
  document.addEventListener("visibilitychange", alVolver);
  window.addEventListener("pageshow", (evento) => { if (evento.persisted) alVolver(); });
  sw.addEventListener("controllerchange", () => { void revisar(); });
}
