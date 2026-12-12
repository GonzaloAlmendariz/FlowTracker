// El motor de vidrio en TODOS los botones (plan 2027, fase 2; Gonzalo,
// 2026-12-11: «siento que no estás usando todas las animaciones que la
// librería te da»). Antes sólo el + y la barra de abajo tenían el motor; los
// ~250 botones de la app eran vidrio CSS, quieto.
//
// Con el material «motor», este componente busca los botones cápsula de la
// app (principal, secundario, píldoras, chips, flechas del mes…) y le monta a
// cada uno una capa del motor (bilalgursen/liquid-glass, MIT): se hincha con
// resortes al pasar el puntero, crece al presionar, se estira como gel si lo
// arrastras y se suelta rebotando, y el destello de la presión. Todas las
// capas comparten UN contexto WebGL2, así que muchas cuestan poco.
//
// Se hace desde afuera (un observador del DOM) para no tocar los ~250 sitios
// donde se dibuja un botón. La capa vive en su propia raíz de React: su lienzo
// se pasa al botón ANTES de que el motor lo lea (`parentElement` = el botón).
// Si React rehace el botón y se lleva el lienzo, el observador lo vuelve a
// poner. Sin WebGL2 el motor no hace nada y queda el vidrio CSS.

import { useEffect, useLayoutEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useMaterial } from "../lib/material";
import { GLASS_OPTICS, GLASS_OPTICS_ACCION } from "./GlassSlot";
import "./glassTuning";
import GlassLayer from "../vendor/liquid-glass/glass-layer";

const NO_MOTOR = "[data-lens] *, .scope-chips > *, .movement-chips > *, .compact-subtabs *, .trend-range *, .house-seg *, .account-settings > .panel-actions > *";

/** Lo que lleva motor: los controles cápsula. No lo que va dentro del riel ni lo deshabilitado. */
export const GLASS_AUTO_SELECTOR = [
  ".button-primary", ".button-secondary", ".pill-button", ".icon-button", ".month-step", ".month-label",
  ".scope-chip", ".chip", ".select-button", ".house-chip", ".carousel-arrow", ".plan-step"
]
  /* Las opciones de un selector no llevan motor cada una: el selector entero
     es un riel con una gota que viaja (SegmentGlide). Tampoco los botones que
     en el teléfono son filas de una lista agrupada (Ajustes › Cuenta). */
  .map((s) => `button${s}:not([data-glass-host]):not(:disabled):not(:is(${NO_MOTOR}))`).join(", ");

/* El estirón de gel (arrastrar y que rebote) sólo en botones que están
   solos. En una fila de chips o en las flechas del mes el botón estirado
   tapaba al vecino. */
const ACCION = ".button-primary, .pill-button.primary, [class*='primary']";
const STANDALONE = ".button-primary, .button-secondary, .pill-button.primary";

/* Un botón con otro control a menos de ROOM px no se hincha: al crecer al
   presionarlo tapaba al vecino (la flecha del mes sobre el calendario, el +
   junto a la barra). Conserva la luz de la presión, sin crecer. */
const ROOM = 12;
function hasRoom(host: HTMLElement) {
  const r = host.getBoundingClientRect();
  if (!r.width) return false;
  const cy = r.top + r.height / 2, cx = r.left + r.width / 2;
  const probes: [number, number][] = [[r.left - ROOM, cy], [r.right + ROOM, cy], [cx, r.top - ROOM], [cx, r.bottom + ROOM]];
  for (const [x, y] of probes) {
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
    for (const el of document.elementsFromPoint(x, y)) {
      const control = el.closest("button, a[href], input, select, textarea, [role='tab'], .touch-nav");
      if (control && control !== host && !host.contains(control) && !control.contains(host)) return false;
    }
  }
  return true;
}

function Mover({ host, onMoved, children }: { host: HTMLElement; onMoved: (canvas: HTMLCanvasElement) => void; children: React.ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  /* Antes de los efectos del motor (que leen `canvas.parentElement`), el
     lienzo pasa de esta caja al botón. */
  useLayoutEffect(() => {
    const canvas = box.current?.querySelector("canvas");
    if (canvas) {
      host.prepend(canvas);
      onMoved(canvas);
    }
  }, [host, onMoved]);
  return <span ref={box} style={{ display: "none" }}>{children}</span>;
}

type Mounted = { root: Root; canvas?: HTMLCanvasElement };

export function GlassAuto() {
  const material = useMaterial();
  useEffect(() => {
    if (material !== "motor") return;
    const mounted = new Map<HTMLElement, Mounted>();

    const unmount = (host: HTMLElement) => {
      const m = mounted.get(host);
      if (!m) return;
      mounted.delete(host);
      delete host.dataset.glassHost;
      delete host.dataset.glassAuto;
      /* Fuera del render en curso: desmontar una raíz en medio de otro
         render de React es una carrera. El lienzo es el que esta raíz movió. */
      setTimeout(() => {
        m.root.unmount();
        m.canvas?.remove();
      });
    };

    const mount = (host: HTMLElement) => {
      host.dataset.glassHost = "";
      host.dataset.glassAuto = "";
      const roomy = hasRoom(host);
      const record: Mounted = { root: createRoot(document.createElement("div")) };
      record.root.render(
        <Mover host={host} onMoved={(canvas) => { record.canvas = canvas; }}>
          <GlassLayer material="tinted" optics={host.matches(ACCION) ? GLASS_OPTICS_ACCION : GLASS_OPTICS} swell={roomy} pull={roomy && host.matches(STANDALONE)} />
        </Mover>
      );
      mounted.set(host, record);
    };

    let queued = false;
    const scan = () => {
      queued = false;
      for (const [host] of mounted) {
        const gone = !host.isConnected || host.matches(":disabled");
        const m = mounted.get(host);
        const lost = !gone && !!m?.canvas && m.canvas.parentElement !== host;
        if (gone || lost) unmount(host);
      }
      for (const el of document.querySelectorAll<HTMLElement>(GLASS_AUTO_SELECTOR)) {
        if (el.closest(".sidebar, .touch-nav, .kit-touch-bar-preview, [inert]")) continue;
        mount(el);
      }
    };
    const queue = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(scan);
    };
    scan();
    const mo = new MutationObserver(queue);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "class"] });
    return () => {
      mo.disconnect();
      for (const [host] of [...mounted]) unmount(host);
    };
  }, [material]);
  return null;
}
