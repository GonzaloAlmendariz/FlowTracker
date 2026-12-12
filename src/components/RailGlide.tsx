// El riel de escritorio con movimiento (plan 2027, fase 2; Gonzalo,
// 2026-12-11, comentario en «Medios de pago»: «cuando paso de un botón a otro
// no se ve animado ni dinámico»). Una sola píldora de vidrio sigue al puntero
// de destino en destino con un resorte, en vez de que cada botón se encienda
// y se apague en su sitio. Sólo con los materiales del laboratorio: con
// «actual» no se monta nada.

import { useEffect } from "react";
import { useMaterial } from "../lib/material";

/* Las subpestañas del riel llevan el lente (GlassLensAuto) con el motor. */
const ITEMS = "a, .nav-subtab:not([data-lens] > *)";

export function RailGlide() {
  const material = useMaterial();
  useEffect(() => {
    if (material === "actual") return;
    let nav: HTMLElement | null = null;
    let glide: HTMLSpanElement | null = null;
    let target: HTMLElement | null = null;

    const place = (el: HTMLElement | null, instant = false) => {
      if (!nav || !glide) return;
      target = el;
      if (!el) { glide.dataset.on = "false"; return; }
      const n = nav.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      if (instant || glide.dataset.on !== "true") glide.style.transition = "none";
      glide.style.transform = `translate(${r.left - n.left + nav.scrollLeft}px, ${r.top - n.top + nav.scrollTop}px)`;
      glide.style.width = `${r.width}px`;
      glide.style.height = `${r.height}px`;
      void glide.offsetWidth;
      glide.style.transition = "";
      glide.dataset.on = "true";
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = (e.target as Element).closest<HTMLElement>(ITEMS);
      if (el && nav?.contains(el) && el !== target) place(el);
    };
    const leave = () => place(null);

    const attach = () => {
      const found = document.querySelector<HTMLElement>(".sidebar-primary-nav");
      if (found === nav) return;
      detach();
      nav = found;
      if (!nav) return;
      glide = document.createElement("span");
      glide.className = "rail-glide";
      glide.setAttribute("aria-hidden", "true");
      nav.prepend(glide);
      nav.addEventListener("pointerover", over);
      nav.addEventListener("pointerleave", leave);
    };
    const detach = () => {
      nav?.removeEventListener("pointerover", over);
      nav?.removeEventListener("pointerleave", leave);
      glide?.remove();
      nav = null; glide = null; target = null;
    };
    attach();
    /* El riel se rehace al plegarlo o al cambiar de perfil. */
    const mo = new MutationObserver(() => {
      if (!nav || !nav.isConnected) attach();
      else if (target && !target.isConnected) place(null);
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { mo.disconnect(); detach(); };
  }, [material]);
  return null;
}
