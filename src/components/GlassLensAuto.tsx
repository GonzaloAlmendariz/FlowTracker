// El lente que viaja (plan 2027, fase 2; Gonzalo aprobó el 2026-12-12 los
// pasos 1, 2 y 3 del informe «Liquid glass a fondo»). Es `GlassLens` de
// bilalgursen/liquid-glass, tal cual: al elegir otra pestaña u opción, la
// marca sale de la elegida, se hincha en vidrio claro que dobla las letras
// que cruza y se asienta en la nueva. Mantener y arrastrar también elige.
//
// Va en toda fila donde se elige UNA cosa: las subpestañas (riel de
// escritorio y teléfono), los selectores de cuenta y alcance, los rangos de
// los gráficos, «Partidas / Cuotas» de la casa y la barra del teléfono.
//
// Como GlassAuto, se monta desde afuera (un observador del DOM) para no tocar
// cada fila: el lienzo del lente pasa a ser el PRIMER hijo de la fila antes de
// que el motor lo lea, y la marca plana (`data-glass-highlight`, el contrato
// del lente) se mueve a la opción elegida antes de avisarle al lente. Sin
// WebGL2 o con movimiento reducido el lente no dibuja y la marca salta.
//
// El contrato del lente pide opciones con role="tab" o role="radio": una fila
// cuyas opciones no lo tienen se queda con SegmentGlide (la gota CSS). Los
// enlaces de la barra del teléfono no son pestañas (es navegación, con
// aria-current): llevan `data-glass-option`, que el lente acepta por el único
// cambio local de glass-lens.tsx.

import { useEffect, useLayoutEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useMaterial } from "../lib/material";
import "./glassTuning";
import GlassLens from "../vendor/liquid-glass/glass-lens";
import { SEGMENT_TRACKS } from "./SegmentGlide";

export const LENS_TRACKS = [SEGMENT_TRACKS, ".compact-subtabs", ".nav-subtabs", ".touch-nav"].join(", ");
const OPTION = ':scope > :is([role="tab"], [role="radio"], [data-glass-option])';
const PICKED = '[aria-selected="true"], [aria-checked="true"], [aria-current="page"]';

function Mover({ host, children }: { host: HTMLElement; children: React.ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const canvas = box.current?.querySelector("canvas");
    if (canvas && canvas.parentElement !== host) host.prepend(canvas);
  }, [host]);
  return <span ref={box} style={{ display: "none" }}>{children}</span>;
}

type Track = { root: Root; mark: HTMLSpanElement; value: number; vertical: boolean };

/* Con «vidrio» (el material por defecto) el lente va SOLO en la barra del
   teléfono: la burbuja de vidrio que viaja de una pestaña a otra, como la
   barra de Apple Music en iOS 26 (Gonzalo, 2026-12-13, con capturas). Con
   «motor» va en todas las filas de LENS_TRACKS. GlassAutoSlot elige. */

export function GlassLensAuto({ filas = LENS_TRACKS }: { filas?: string } = {}) {
  const material = useMaterial();
  useEffect(() => {
    if (material === "actual") return;
    const tracks = new Map<HTMLElement, Track>();
    let frame = 0;

    const render = (host: HTMLElement, t: Track) => {
      t.root.render(
        <Mover host={host}>
          <GlassLens value={t.value < 0 ? null : t.value} orientation={t.vertical ? "vertical" : "horizontal"} />
        </Mover>
      );
    };
    const unmount = (host: HTMLElement) => {
      const t = tracks.get(host);
      if (!t) return;
      tracks.delete(host);
      delete host.dataset.lens;
      delete host.dataset.glassHost;
      t.mark.remove();
      setTimeout(() => t.root.unmount());
    };

    const sync = () => {
      frame = 0;
      for (const host of [...tracks.keys()]) if (!host.isConnected) unmount(host);
      for (const host of document.querySelectorAll<HTMLElement>(filas)) {
        if (host.closest("[inert], .kit-touch-bar-preview, .kit-compact-subtabs")) continue;
        const options = [...host.querySelectorAll<HTMLElement>(OPTION)];
        if (options.length < 2) {
          if (tracks.has(host)) unmount(host);
          continue;
        }
        const value = options.findIndex((el) => el.matches(PICKED));
        let t = tracks.get(host);
        if (!t) {
          const mark = document.createElement("span");
          mark.dataset.glassHighlight = "";
          mark.setAttribute("aria-hidden", "true");
          mark.className = "lens-mark";
          host.dataset.lens = "";
          host.dataset.glassHost = "";
          const vertical = host.getAttribute("aria-orientation") === "vertical" || host.classList.contains("nav-subtabs");
          t = { root: createRoot(document.createElement("div")), mark, value: -2, vertical };
          tracks.set(host, t);
        }
        /* La marca va dentro de la elegida antes de que el lente lo sepa. */
        const picked = options[value];
        if (picked && t.mark.parentElement !== picked) picked.prepend(t.mark);
        if (!picked) t.mark.remove();
        if (t.value !== value) {
          t.value = value;
          render(host, t);
        }
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(sync); };
    sync();
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-selected", "aria-checked", "aria-current", "role"] });
    return () => {
      mo.disconnect();
      cancelAnimationFrame(frame);
      for (const host of [...tracks.keys()]) unmount(host);
    };
  }, [material, filas]);
  return null;
}
