// Que una capa se vaya por donde llegó. Muchas capas (avisos, diálogos) se
// montan con una animación de entrada y se desmontaban en el mismo cuadro en
// que se cerraban: entraban suaves y se cortaban de golpe. Este gancho
// guarda el último valor mostrado un momento más, marcado como «saliendo»,
// para que el CSS (`is-leaving`, 16-microinteracciones) lo baje y lo apague.
// Sin animación (sistema o Ajustes › Apariencia) se va en el acto.

import { useEffect, useRef, useState } from "react";

/** Duración de las salidas: más cortas que las entradas (base 220). */
export const SALIDA_MS = 200;

export function sinMovimiento(): boolean {
  if (typeof window === "undefined") return true;
  if (document.documentElement.dataset.motion === "off") return true;
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

/**
 * Devuelve lo que hay que pintar: el valor actual mientras exista y, al
 * vaciarse, el último durante `ms` con `leaving: true`.
 */
export function useSalida<T>(value: T | null | undefined | false, ms = SALIDA_MS): { shown: T | null; leaving: boolean } {
  const present = value != null && value !== false;
  const last = useRef<T | null>(present ? (value as T) : null);
  if (present) last.current = value as T;
  const [wasPresent, setWasPresent] = useState(present);
  const [leaving, setLeaving] = useState(false);
  if (wasPresent !== present) {
    setWasPresent(present);
    setLeaving(!present && last.current != null && !sinMovimiento());
  }
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLeaving(false), ms);
    return () => window.clearTimeout(timer);
  }, [leaving, ms]);
  if (present) return { shown: value as T, leaving: false };
  return { shown: leaving ? last.current : null, leaving };
}

/** «Confirmar» aparece donde estaba «Eliminar»: hasta que pase este tiempo, el
 *  segundo toque de un doble toque no confirma. */
export const ESPERA_AL_CONFIRMAR_MS = 700;

/** Dice si ya se puede confirmar. Cuenta desde que se pidió: al montar el aviso
 *  o, si el botón cambia en su sitio, desde `pedir`. */
export function useEsperaAlConfirmar(): { pedir: () => void; lista: () => boolean } {
  const [espera] = useState(() => {
    /* El tiempo transcurrido, no la hora: si el aparato corrige su reloj, la espera no cambia. */
    let desde = performance.now();
    return { pedir: () => { desde = performance.now(); }, lista: () => performance.now() - desde >= ESPERA_AL_CONFIRMAR_MS };
  });
  return espera;
}
