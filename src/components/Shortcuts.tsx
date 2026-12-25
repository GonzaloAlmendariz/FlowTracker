/* Atajos de teclado (plan 2027, fase 3). Para el escritorio: N registra un
 * gasto, I un ingreso, / busca, G y una letra van a una sección, ? muestra
 * esta hoja. Ninguno actúa mientras se escribe en un campo o hay un diálogo
 * abierto: el teclado es del campo. */

import { useEffect, useRef } from "react";
import type { RouteId } from "../navigation";
import { DetailSheet } from "./TaskPrimitives";

export const GO_KEYS: Record<string, RouteId> = { i: "overview", m: "movimientos", p: "plan", t: "tarjetas", c: "cuentas", a: "settings", k: "categorias" };

/** Se escribe en un campo o hay una hoja, un diálogo o el buscador encima. */
export const tecladoOcupado = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  if (el?.closest("input, textarea, select, [contenteditable='true']")) return true;
  return Boolean(document.querySelector(".dialog-backdrop:not(.is-leaving), .detail-sheet, .cmdk-overlay:not([data-state='closed']), [role='alertdialog']:not([aria-hidden='true'])"));
};

export function useGlobalShortcuts({ onExpense, onIncome, onSearch, onHelp, onGo, routes }: {
  onExpense: () => void;
  onIncome: () => void;
  onSearch: () => void;
  onHelp: () => void;
  onGo: (route: RouteId) => void;
  routes: readonly RouteId[];
}) {
  const handlers = useRef({ onExpense, onIncome, onSearch, onHelp, onGo, routes });
  handlers.current = { onExpense, onIncome, onSearch, onHelp, onGo, routes };
  useEffect(() => {
    let pendingG = 0;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
      if (tecladoOcupado(event.target)) return;
      const h = handlers.current;
      const key = event.key;
      if (pendingG && Date.now() - pendingG < 1200) {
        pendingG = 0;
        const route = GO_KEYS[key.toLowerCase()];
        if (route && h.routes.includes(route)) { event.preventDefault(); h.onGo(route); }
        return;
      }
      if (key === "g" || key === "G") { pendingG = Date.now(); return; }
      if (key === "n" || key === "N") { event.preventDefault(); h.onExpense(); }
      else if (key === "i" || key === "I") { event.preventDefault(); h.onIncome(); }
      else if (key === "/") { event.preventDefault(); h.onSearch(); }
      else if (key === "?") { event.preventDefault(); h.onHelp(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

const GROUPS: Array<{ title: string; rows: Array<[string[], string]> }> = [
  { title: "Registrar", rows: [[["N"], "Nuevo gasto"], [["I"], "Nuevo ingreso"], [["⌘", "K"], "Buscador, con registro directo: \"taxi 12.50 yape\""], [["⌘", "Z"], "Deshacer el último cambio"]] },
  { title: "Navegación", rows: [[["G", "I"], "Inicio"], [["G", "M"], "Movimientos"], [["G", "P"], "Plan"], [["G", "T"], "Tarjetas"], [["G", "C"], "Cuentas y medios"], [["G", "K"], "Categorías"], [["G", "A"], "Ajustes"], [["/"], "Buscar movimientos"]] },
  { title: "En Movimientos", rows: [[["J"], "Siguiente movimiento"], [["K"], "Anterior"], [["E"], "Editar el movimiento abierto"], [["Esc"], "Cerrar el detalle"], [["Mayús", "clic"], "Seleccionar varios seguidos"]] }
];

export function ShortcutsHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <DetailSheet open={open} title="Atajos de teclado" onClose={onClose}>
      <div className="shortcuts-help">
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <dl>
              {group.rows.map(([keys, label]) => (
                <div key={label}><dt>{keys.map((k, i) => <kbd key={i}>{k}</kbd>)}</dt><dd>{label}</dd></div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </DetailSheet>
  );
}
