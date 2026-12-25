import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/** Corre una vez, cuando la pieza se ve entera o casi: un recorrido que está más
 *  abajo no se anima donde nadie lo mira. */
export function usePlayInView(ref: RefObject<HTMLElement | null>, play: () => void) {
  const latest = useRef(play);
  useLayoutEffect(() => { latest.current = play; });
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      latest.current();
    }, { threshold: 0.6 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
}
