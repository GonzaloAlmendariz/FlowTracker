/* Recorrer un gráfico: tocar, arrastrar, pasar el puntero o usar las flechas, Inicio y Fin.
 *
 * El gesto se decide en los primeros píxeles: si va hacia arriba o abajo, es la
 * página la que se desplaza (Gonzalo, 2026-12-22: «día por día en celular es
 * bien difícil»). El puntero sólo muestra; tocar o arrastrar escoge. */
import { useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

export interface ScrubOptions {
  count: number;
  /** El punto desde el que avanzan las flechas. */
  index: number;
  /** El punto bajo el dedo; al tocar (`snap`) puede atraer a uno marcado cerca. */
  at: (clientX: number, rect: DOMRect, snap: boolean) => number;
  onPick: (index: number) => void;
  onHover?: (index: number | null) => void;
  onClear?: () => void;
}

export function useScrub<E extends Element = SVGSVGElement>({ count, index, at, onPick, onHover, onClear }: ScrubOptions) {
  const drag = useRef<{ id: number; x: number; y: number; moving: boolean } | null>(null);
  const dragged = useRef(false);
  const [dragging, setDragging] = useState(false);
  const keep = (value: number) => Math.max(0, Math.min(count - 1, value));
  const read = (event: MouseEvent<E>, snap: boolean) => keep(at(event.clientX, event.currentTarget.getBoundingClientRect(), snap));
  const end = () => { drag.current = null; setDragging(false); };
  return {
    dragging,
    props: {
      onPointerDown: (event: PointerEvent<E>) => {
        dragged.current = false;
        if (!event.isPrimary || event.button !== 0) return;
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moving: false };
      },
      onPointerMove: (event: PointerEvent<E>) => {
        const from = drag.current;
        if (!from || from.id !== event.pointerId) {
          if (event.pointerType === "mouse") onHover?.(read(event, true));
          return;
        }
        if (!from.moving) {
          const dx = Math.abs(event.clientX - from.x), dy = Math.abs(event.clientY - from.y);
          if (dx < 5 || dx < dy) return;
          from.moving = true;
          dragged.current = true;
          setDragging(true);
          onHover?.(null);
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        onPick(read(event, false));
      },
      onPointerUp: end,
      onPointerCancel: end,
      onPointerLeave: () => onHover?.(null),
      onClick: (event: MouseEvent<E>) => {
        // El clic que cierra un arrastre no escoge otro punto.
        if (dragged.current) { dragged.current = false; return; }
        onPick(read(event, true));
      },
      onKeyDown: (event: KeyboardEvent<E>) => {
        const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (step) { event.preventDefault(); onHover?.(null); onPick(keep(index + step)); }
        else if (event.key === "Home" || event.key === "End") { event.preventDefault(); onHover?.(null); onPick(event.key === "Home" ? 0 : keep(count - 1)); }
        else if (event.key === "Escape") onClear?.();
      }
    }
  };
}
