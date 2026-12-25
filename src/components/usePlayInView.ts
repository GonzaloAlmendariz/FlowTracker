import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

const VISIBLE = 0.6;
const PASOS = Array.from({ length: 21 }, (_, index) => index / 20);

/** Corre una vez, cuando la pieza se ve entera o casi: un recorrido que está más
 *  abajo no se anima donde nadie lo mira. */
export function usePlayInView(ref: RefObject<HTMLElement | null>, play: () => void) {
  const latest = useRef(play);
  useLayoutEffect(() => { latest.current = play; });
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      /* `isIntersecting` ya es cierto con un borde a la vista. Se mide lo visible, y
         una pieza más alta que la pantalla cuenta por lo que la pantalla muestra. */
      if (!entries.some((entry) => entry.isIntersecting && entry.intersectionRect.height >= VISIBLE * Math.min(entry.boundingClientRect.height, entry.rootBounds?.height ?? window.innerHeight))) return;
      observer.disconnect();
      latest.current();
    }, { threshold: PASOS });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
}
