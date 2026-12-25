// Que una capa se vaya por donde llegó. Muchas capas (avisos, diálogos) se
// montan con una animación de entrada y se desmontaban en el mismo cuadro en
// que se cerraban: entraban suaves y se cortaban de golpe. Este gancho
// guarda el último valor mostrado un momento más, marcado como «saliendo»,
// para que el CSS (`is-leaving`, 16-microinteracciones) lo baje y lo apague.
// Sin animación (sistema o Ajustes › Apariencia) se va en el acto.

import { useEffect, useLayoutEffect, useRef, useState } from "react";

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
export function useEsperaAlConfirmar(): { pedir: () => void; lista: () => boolean; /** Todavía no confirma: el botón se ve inactivo. */ esperando: boolean } {
  const [turno, setTurno] = useState(0);
  const [listo, setListo] = useState(-1);
  useEffect(() => {
    const timer = window.setTimeout(() => setListo(turno), ESPERA_AL_CONFIRMAR_MS);
    return () => window.clearTimeout(timer);
  }, [turno]);
  const [espera] = useState(() => {
    /* El tiempo transcurrido, no la hora: si el aparato corrige su reloj, la espera no cambia. */
    let desde = performance.now();
    return { pedir: () => { desde = performance.now(); setTurno((actual) => actual + 1); }, lista: () => performance.now() - desde >= ESPERA_AL_CONFIRMAR_MS };
  });
  return { ...espera, esperando: listo !== turno };
}

/** Cuándo apareció una hoja o su pie, y dónde estaba el toque que lo trajo. */
interface Aparicion { hora: number; x: number; y: number }
/** Cuándo apareció lo que muestra cada pie. Una hoja que cambia de paso sin cerrarse
 *  («Aportar» abre su formulario en la misma) deja «Guardar» donde estaba el botón
 *  que se acaba de tocar. Lo anota `HojaPie`. */
const pieDesde = new WeakMap<Element, Aparicion>();
/** Dónde se tocó por última vez: lo que abre una hoja o cambia su paso. */
let toque = { x: NaN, y: NaN };
if (typeof document !== "undefined") document.addEventListener?.("pointerdown", (e) => { toque = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });
const aparecio = (): Aparicion => ({ hora: performance.now(), ...toque });
export const anotarPieNuevo = (pie: Element): void => { pieDesde.set(pie, aparecio()); };
/** Un segundo toque cae casi donde el primero. En otro sitio, es otra orden. */
const CERCA_PX = 48;
const esRepetido = (de: Aparicion | undefined, x: number, y: number): boolean =>
  de != null && performance.now() - de.hora < ESPERA_AL_CONFIRMAR_MS && Math.hypot(x - de.x, y - de.y) < CERCA_PX;

/** Una hoja recién abierta no guarda ni se cierra con el segundo toque de quien
 *  la abrió, si cae en el mismo sitio, y mientras se va no vuelve a guardar: el
 *  botón sigue bajo el mismo dedo y un doble clic registraba dos veces. Los
 *  campos y el teclado (`detail` 0) responden desde que abre. */
export function useToquesDeLaHoja(abierta: boolean): (event: { type: string; target: EventTarget; currentTarget: EventTarget; detail?: number; clientX?: number; clientY?: number; preventDefault: () => void; stopPropagation: () => void }) => void {
  const desde = useRef<Aparicion>(undefined);
  const estaba = useRef(false);
  useLayoutEffect(() => {
    if (abierta && !estaba.current) desde.current = aparecio();
    estaba.current = abierta;
  }, [abierta]);
  return (event) => {
    if (estaba.current) {
      const tocado = event.target as Element;
      const pie = (event.currentTarget as Element).querySelector(".detail-foot");
      const { clientX = 0, clientY = 0 } = event;
      if (event.type === "submit" || event.detail === 0 || !(esRepetido(desde.current, clientX, clientY) || esRepetido(pie ? pieDesde.get(pie) : undefined, clientX, clientY))) return;
      if (!tocado.closest('button[type="submit"], .detail-foot button, .detail-scrim') && tocado !== event.currentTarget) return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
}
