import { useEffect, useState } from "react";
import { todayISO } from "../data/dates";

/** Sin tocar nada durante este tiempo, volver a mover el ratón o a escribir es volver a la app. */
const AUSENCIA_MS = 5 * 60_000;
const REINTENTO_MS = 700;

/** Hay algo a medio hacer: una hoja abierta o un campo con el cursor. */
const ocupado = (): boolean => Boolean(document.querySelector('[role="dialog"]'))
  || Boolean(document.activeElement?.matches('input, textarea, select, [contenteditable="true"]'));

/** El día de hoy, que avanza al volver a la app. En el iPhone, una app guardada
 *  en la pantalla de inicio sigue abierta por días, y todo se quedaba en el día
 *  en que se abrió. Con algo a medio hacer espera a que termine. */
export function useHoy(): string {
  const [hoy, setHoy] = useState(todayISO);
  useEffect(() => {
    let espera = 0;
    let ultimaSenal = Date.now();
    const revisar = () => {
      window.clearTimeout(espera);
      if (document.visibilityState !== "visible" || todayISO() === hoy) return;
      if (ocupado()) { espera = window.setTimeout(revisar, REINTENTO_MS); return; }
      setHoy(todayISO());
    };
    /* Una ventana de PC a la vista toda la noche no avisa que la persona volvió. */
    const alUsar = () => {
      const ahora = Date.now();
      if (ahora - ultimaSenal >= AUSENCIA_MS) revisar();
      ultimaSenal = ahora;
    };
    document.addEventListener("visibilitychange", revisar);
    window.addEventListener("focus", revisar);
    window.addEventListener("pageshow", revisar);
    window.addEventListener("pointermove", alUsar, { passive: true });
    window.addEventListener("keydown", alUsar);
    return () => {
      window.clearTimeout(espera);
      document.removeEventListener("visibilitychange", revisar);
      window.removeEventListener("focus", revisar);
      window.removeEventListener("pageshow", revisar);
      window.removeEventListener("pointermove", alUsar);
      window.removeEventListener("keydown", alUsar);
    };
  }, [hoy]);
  return hoy;
}
