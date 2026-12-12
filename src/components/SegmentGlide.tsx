// Los selectores con movimiento (plan 2027, fase 2; Gonzalo, 2026-12-11:
// «mejora todas las vistas», y antes «el selector de cuenta se ve flat»).
//
// Toda fila de opciones donde se elige UNA —el selector de cuenta de Inicio,
// «Este ciclo / Todo el historial», las cuentas de Movimientos, las pestañas
// del teléfono, los rangos de los gráficos— es ahora un riel hundido con UNA
// gota clara adentro. Al elegir otra opción la gota viaja hasta ella con un
// resorte, en vez de que una se apague y otra se encienda en su sitio. Es el
// mismo gesto que la píldora del riel de escritorio (RailGlide).
//
// Se hace desde afuera (un observador del DOM) para no tocar cada selector.
// Sin JavaScript, o antes de que esto corra, la opción elegida pinta su propia
// gota (11-vidrio.css), así que nunca falta la marca de la elegida.

import { useEffect } from "react";
import { useMaterial } from "../lib/material";

export const SEGMENT_TRACKS = [
  ".scope-chips",
  ".movement-chips:not(.movement-active-filters)",
  ".main-content > .compact-subtabs",
  ".trend-range",
  ".house-seg",
  ".segmented-control"
].join(", ");

const PICKED = ":scope > :is([aria-checked='true'], [aria-selected='true'], [aria-pressed='true'], .is-on, .current, .selected)";

export function SegmentGlide() {
  const material = useMaterial();
  useEffect(() => {
    if (material === "actual") return;
    const glides = new Map<HTMLElement, HTMLSpanElement>();
    let frame = 0;
    let disposed = false;

    const place = (track: HTMLElement, glide: HTMLSpanElement, instant: boolean) => {
      const picked = track.querySelector<HTMLElement>(PICKED);
      if (!picked || !picked.offsetWidth) { glide.dataset.on = "false"; return; }
      const x = picked.offsetLeft, y = picked.offsetTop, w = picked.offsetWidth, h = picked.offsetHeight;
      const key = `${x},${y},${w},${h}`;
      if (glide.dataset.at === key && glide.dataset.on === "true") return;
      if (instant || glide.dataset.on !== "true") glide.style.transition = "none";
      glide.style.transform = `translate(${x}px, ${y}px)`;
      glide.style.width = `${w}px`;
      glide.style.height = `${h}px`;
      glide.dataset.at = key;
      void glide.offsetWidth;
      glide.style.transition = "";
      glide.dataset.on = "true";
    };

    const sync = (instant = false) => {
      frame = 0;
      if (disposed) return;
      for (const [track, glide] of glides) {
        if (!track.isConnected) { glide.remove(); glides.delete(track); }
      }
      for (const track of document.querySelectorAll<HTMLElement>(SEGMENT_TRACKS)) {
        /* Con el motor, la fila que tiene el lente de la librería no lleva gota. */
        if (track.dataset.lens !== undefined) { glides.get(track)?.remove(); glides.delete(track); continue; }
        /* Una sola gota por riel, aunque otra copia de este efecto (el doble
           montaje de desarrollo) ya haya puesto la suya. */
        let glide = glides.get(track) ?? track.querySelector<HTMLSpanElement>(":scope > .segment-glide") ?? undefined;
        const fresh = !glides.has(track);
        if (glide) glides.set(track, glide);
        if (!glide) {
          glide = document.createElement("span");
          glide.className = "segment-glide";
          glide.setAttribute("aria-hidden", "true");
          glides.set(track, glide);
        }
        if (glide.parentElement !== track) track.prepend(glide);
        place(track, glide, instant || fresh);
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(() => sync()); };
    const resize = () => { cancelAnimationFrame(frame); frame = 0; sync(true); };

    sync(true);
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "aria-checked", "aria-selected", "aria-pressed", "data-lens"] });
    window.addEventListener("resize", resize);
    /* La letra del sistema llega después del primer dibujo y cambia anchos. */
    void document.fonts?.ready.then(() => sync(true));
    return () => {
      disposed = true;
      mo.disconnect();
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(frame);
      for (const glide of glides.values()) glide.remove();
      glides.clear();
    };
  }, [material]);
  return null;
}
