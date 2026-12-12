// El interruptor con el material «motor» (paso 3 del informe «Liquid glass a
// fondo»): el `Switch` de bilalgursen/liquid-glass, tal cual. La perilla se
// hincha en vidrio claro al cruzar la pista y se puede arrastrar o lanzar.
// La pista encendida es grafito (la acción de la app), no el azul de la
// librería: el color en FlowTracker es para los datos.
//
// El Switch de la librería sólo se nombra con un rótulo visible; aquí el
// rótulo ya está en la fila de ajustes, así que el nombre va como aria-label
// en el control que el Switch dibuja.

import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { Switch } from "../vendor/liquid-glass/controls/Switch";
import "../vendor/liquid-glass/kit.css";
import "./glassTuning";

const theme = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
function onTheme(listener: () => void) {
  const mo = new MutationObserver(listener);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => mo.disconnect();
}

export default function ToggleVidrio({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  const box = useRef<HTMLSpanElement>(null);
  const mode = useSyncExternalStore(onTheme, theme, () => "light");
  useLayoutEffect(() => {
    box.current?.querySelector('[role="switch"]')?.setAttribute("aria-label", label);
  });
  return (
    <span ref={box} className="toggle-vidrio">
      <Switch label="" checked={checked} onChange={onChange} disabled={disabled} size="md" color={mode === "dark" ? "#8E8D86" : "#262624"} />
    </span>
  );
}
