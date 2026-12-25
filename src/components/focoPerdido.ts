import { useEffect, type RefObject } from "react";

/** Un paso que quita o desactiva el control con el foco lo manda al `<body>`: el Tab
 *  siguiente salta fuera de lugar y un lector de pantalla no anuncia nada. Aquí vuelve al
 *  título. Solo si se perdió por eso: al tocar con el dedo, el iPhone suelta el foco a propósito. */
export const useFocoPerdido = (active: boolean, root: () => HTMLElement | null | undefined, heading: RefObject<HTMLElement | null>): void => {
  useEffect(() => {
    const panel = active ? root() : null;
    if (!panel) return;
    let last: HTMLElement | null = panel.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    const remember = (event: FocusEvent) => { last = event.target as HTMLElement; };
    const release = () => { last = null; };
    let frame = 0;
    const check = () => {
      const lost = last && (!last.isConnected || last.matches(":disabled"));
      if (!lost || (document.activeElement && document.activeElement !== document.body && document.activeElement !== last)) return;
      last = null;
      heading.current?.focus({ preventScroll: true });
    };
    const observer = new MutationObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { frame = requestAnimationFrame(check); }); });
    observer.observe(panel, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled"] });
    panel.addEventListener("focusin", remember);
    /* Un toque en un lugar sin control suelta el foco: ya no hay nada que devolver. */
    panel.addEventListener("pointerdown", release);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); panel.removeEventListener("focusin", remember); panel.removeEventListener("pointerdown", release); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
};
