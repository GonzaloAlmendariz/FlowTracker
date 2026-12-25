import { describe, expect, it, vi } from "vitest";
import { crearAtras, type Navegador } from "./atras";

/** Un historial como el del navegador: las vueltas llegan después y avisan. */
function historial() {
  const entradas: { hash: string; state: unknown }[] = [{ hash: "#inicio", state: null }, { hash: "#plan/fijos", state: null }];
  let i = 1;
  let oyente = () => {};
  const pendientes: (() => void)[] = [];
  const ir = (paso: number) => { pendientes.push(() => { if (!entradas[i + paso]) return; i += paso; oyente(); }); };
  const nav: Navegador = {
    history: {
      get state() { return entradas[i].state; },
      pushState: (state) => { entradas.splice(i + 1, Infinity, { hash: entradas[i].hash, state }); i += 1; },
      back: () => ir(-1), forward: () => ir(1)
    },
    location: { get hash() { return entradas[i].hash; } },
    addEventListener: (_, f) => { oyente = f; },
    setTimeout: (f) => { pendientes.push(f); }
  };
  const asentar = () => { while (pendientes.length) pendientes.shift()!(); };
  return {
    nav, asentar,
    atras: () => { ir(-1); asentar(); },
    /** Un botón que cambia de pantalla: entrada nueva y el mismo aviso. */
    navegar: (hash: string) => { entradas.splice(i + 1, Infinity, { hash, state: null }); i += 1; oyente(); asentar(); },
    pantalla: () => entradas[i].hash, largo: () => entradas.length
  };
}

describe("«Atrás» con una hoja abierta", () => {
  it("cierra la hoja y deja la pantalla; el siguiente ya cambia de pantalla", () => {
    const h = historial(); const anotar = crearAtras(h.nav);
    const quitar = anotar(() => quitar());
    h.atras(); expect(h.pantalla()).toBe("#plan/fijos");
    h.atras(); expect(h.pantalla()).toBe("#inicio");
  });

  it("si la hoja pregunta en vez de cerrarse, el siguiente «atrás» también es para ella", () => {
    const h = historial(); const anotar = crearAtras(h.nav); const pedir = vi.fn();
    anotar(pedir);
    h.atras(); h.atras(); h.atras();
    expect(pedir).toHaveBeenCalledTimes(3); expect(h.pantalla()).toBe("#plan/fijos");
  });

  it("con dos hojas cierra primero la de arriba", () => {
    const h = historial(); const anotar = crearAtras(h.nav); const orden: string[] = [];
    const abajo = anotar(() => { orden.push("abajo"); abajo(); });
    const arriba = anotar(() => { orden.push("arriba"); arriba(); });
    h.atras(); expect(orden).toEqual(["arriba"]);
    h.atras(); expect(orden).toEqual(["arriba", "abajo"]); expect(h.pantalla()).toBe("#plan/fijos");
  });

  it("cerrada con un botón, un solo «atrás» cambia de pantalla", () => {
    const h = historial(); const anotar = crearAtras(h.nav);
    anotar(() => {})(); h.atras();
    expect(h.pantalla()).toBe("#inicio");
  });

  it("abrir y cerrar muchas veces no alarga el historial", () => {
    const h = historial(); const anotar = crearAtras(h.nav);
    for (let n = 0; n < 5; n += 1) anotar(() => {})();
    expect(h.largo()).toBe(3);
  });

  it("un botón que cambia de pantalla no cierra otra hoja, y volver cuesta un «atrás» por pantalla", () => {
    const h = historial(); const anotar = crearAtras(h.nav); const pedir = vi.fn();
    const quitar = anotar(pedir); h.navegar("#movimientos/todos"); quitar();
    expect(pedir).not.toHaveBeenCalled(); expect(h.pantalla()).toBe("#movimientos/todos");
    h.atras(); expect(h.pantalla()).toBe("#plan/fijos");
    h.atras(); expect(h.pantalla()).toBe("#inicio");
  });
});
