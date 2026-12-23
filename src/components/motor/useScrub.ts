import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

/* Recorrer un gráfico con el dedo, el ratón o las flechas.
   - Con el dedo, arrastrar de lado pasa punto por punto y arrastrar hacia
     abajo sigue moviendo la página (`touch-action: pan-y` en `.plot`).
   - Un toque elige; el mismo punto otra vez, o tocar afuera, lo suelta.
   - Con el ratón basta pasar por encima. */
export function useScrub(root: RefObject<HTMLElement | null>, count: number, indexAt: (x: number) => number) {
  const [picked, setPicked] = useState<number | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; moving: boolean } | null>(null);
  const index = picked == null || count === 0 ? null : Math.min(picked, count - 1);

  useEffect(() => {
    if (index == null) return;
    const outside = (event: globalThis.PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setPicked(null);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [index, root]);

  const at = (event: PointerEvent<HTMLElement>) => indexAt(event.clientX - event.currentTarget.getBoundingClientRect().left);
  const step = (next: number) => setPicked(Math.max(0, Math.min(count - 1, next)));

  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!event.isPrimary || event.button !== 0 || event.pointerType === "mouse") return;
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moving: false };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === "mouse") { setPicked(at(event)); return; }
      const from = drag.current;
      if (!from || from.id !== event.pointerId) return;
      if (!from.moving) {
        const dx = Math.abs(event.clientX - from.x);
        if (dx < 5 || dx < Math.abs(event.clientY - from.y)) return;
        from.moving = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      setPicked(at(event));
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const from = drag.current;
      drag.current = null;
      if (!from || from.moving || from.id !== event.pointerId) return;
      const next = at(event);
      setPicked((current) => current === next ? null : next);
    },
    onPointerCancel: () => { drag.current = null; },
    onPointerLeave: (event: PointerEvent<HTMLElement>) => { if (event.pointerType === "mouse") setPicked(null); },
    onBlur: () => setPicked(null),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const here = index ?? count;
      const move: Record<string, () => void> = {
        ArrowRight: () => step(index == null ? 0 : here + 1),
        ArrowUp: () => step(index == null ? 0 : here + 1),
        ArrowLeft: () => step(here - 1),
        ArrowDown: () => step(here - 1),
        Home: () => step(0),
        End: () => step(count - 1)
      };
      if (event.key === "Escape" && index != null) { event.stopPropagation(); setPicked(null); return; }
      if (!move[event.key]) return;
      event.preventDefault();
      move[event.key]();
    }
  };
  return { index, handlers };
}
