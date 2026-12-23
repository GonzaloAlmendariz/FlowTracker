import { describe, expect, it } from "vitest";
import { BAR_DESTINATIONS, DRAWER_DESTINATIONS, SHARED_BAR, defaultTabForRoute, isMonthScoped, parseNavigationHash, serializeNavigation } from "./navigation";

describe("navigation contract (identidad 4.1.0)", () => {
  it("la barra lleva cuatro destinos diarios, en los dos perfiles", () => {
    expect(BAR_DESTINATIONS).toEqual(["overview", "movimientos", "plan", "tarjetas"]);
    expect(SHARED_BAR.map((entry) => entry.label)).toEqual(["Ciclo", "Movimientos", "Presupuesto", "Aportes"]);
  });

  it("Análisis sale de la barra pero conserva camino: panel lateral y riel (Gonzalo, 2026-12-13)", () => {
    expect(BAR_DESTINATIONS).not.toContain("analisis");
    expect(DRAWER_DESTINATIONS).toContain("analisis");
  });

  it.each([
    ["", "overview", "resumen", "#inicio/resumen"],
    ["#inicio", "overview", "resumen", "#inicio/resumen"],
    // Inicio de una sola página (2026-12-12): las pestañas viejas tienen destino.
    ["#inicio/gasto", "overview", "resumen", "#inicio/resumen"],
    ["#inicio/ingreso", "movimientos", "ingresos", "#movimientos/ingresos"],
    ["#inicio/calendario", "plan", "proximos", "#plan/proximos"],
    ["#movimientos", "movimientos", "todos", "#movimientos/todos"],
    ["#plan", "plan", "presupuesto", "#plan/presupuesto"],
    ["#plan/metas", "plan", "metas", "#plan/metas"],
    ["#deudas", "tarjetas", "tarjetas", "#deudas/tarjetas"],
    ["#deudas/cuotas", "tarjetas", "cuotas", "#deudas/cuotas"],
    ["#cuentas", "cuentas", "resumen", "#cuentas/resumen"],
    ["#cuentas/instrumentos", "cuentas", "medios", "#cuentas/medios"],
    ["#casa", "hogar", "resumen", "#casa/resumen"],
    ["#settings", "settings", "cuenta", "#settings/cuenta"],
    ["#settings/respaldo", "settings", "datos-respaldo", "#settings/datos-respaldo"],
    // Análisis vuelve a ser destino: los ids viejos son alias de sus pestañas.
    ["#analisis/lectura", "analisis", "patrimonio", "#analisis/patrimonio"],
    ["#analisis/credito-metas", "analisis", "deudas", "#analisis/deudas"],
    ["#analisis/patrones-gasto", "analisis", "gastos", "#analisis/gastos"],
    ["#analisis/reportes", "analisis", "flujo", "#analisis/flujo"],
    ["#deudas/evolucion", "analisis", "deudas", "#analisis/deudas"],
    ["#desconocido/lo-que-sea", "overview", "resumen", "#inicio/resumen"]
  ])("resuelve %s a su destino canónico", (hash, route, subTab, canonicalHash) => {
    expect(parseNavigationHash(hash)).toMatchObject({ route, subTab, canonicalHash });
  });

  /* La condición de la identidad: todo hash anterior sigue llevando a su tarea
     nueva al menos una versión mayor. Un enlace guardado no puede aterrizar en
     Inicio sin decir por qué. */
  it.each([
    ["#inicio/tarjetas", "overview", "resumen"],
    ["#overview", "overview", "resumen"],
    ["#gastos", "movimientos", "gastos"],
    ["#gastos/movimientos", "movimientos", "gastos"],
    ["#ingresos", "movimientos", "ingresos"],
    ["#ingresos/movimientos", "movimientos", "ingresos"],
    ["#cuentas/movimientos", "movimientos", "todos"],
    ["#gastos/categorias", "categorias", ""],
    ["#gastos/categorias-planes", "categorias", ""],
    ["#ingresos/categorias", "categorias", ""],
    ["#gastos/presupuesto", "plan", "presupuesto"],
    ["#gastos/recurrentes", "plan", "fijos"],
    ["#gastos/recurrencias", "plan", "fijos"],
    ["#ingresos/recurrentes", "plan", "fijos"],
    ["#metas", "plan", "metas"],
    ["#ahorros", "plan", "metas"],
    ["#credito", "tarjetas", "tarjetas"],
    ["#credito/resumen", "tarjetas", "tarjetas"],
    ["#credito/compromisos", "tarjetas", "cuotas"],
    ["#credito/cuotas", "tarjetas", "cuotas"],
    ["#credito/prestamos", "tarjetas", "prestamos"],
    ["#tarjetas", "tarjetas", "tarjetas"],
    ["#hogar/aportes", "hogar", "aportes"],
    ["#plan/categorias", "categorias", ""],
    ["#settings/categorias", "categorias", ""]
  ])("el hash viejo %s lleva a su tarea nueva", (hash, route, subTab) => {
    const location = parseNavigationHash(hash);
    expect(location).toMatchObject({ route, subTab, isAlias: true });
  });

  it("serializa las pestañas canónicas y cae en la de la ruta", () => {
    expect(serializeNavigation("categorias")).toBe("#categorias");
    expect(serializeNavigation("overview", "calendario")).toBe("#inicio/resumen");
    expect(serializeNavigation("tarjetas")).toBe("#deudas/tarjetas");
    expect(serializeNavigation("tarjetas", "compromisos")).toBe("#deudas/cuotas");
    expect(serializeNavigation("analisis", "inexistente")).toBe("#analisis/resumen");
    expect(defaultTabForRoute("settings")).toBe("cuenta");
  });

  it("acota el ciclo por tarea, no por destino", () => {
    expect(isMonthScoped("overview", "gasto")).toBe(true);
    expect(isMonthScoped("movimientos", "todos")).toBe(true);
    // Lo que espera del iPhone no es de un ciclo.
    expect(isMonthScoped("movimientos", "por-anotar")).toBe(false);
    expect(isMonthScoped("plan", "presupuesto")).toBe(true);
    expect(isMonthScoped("plan", "proximos")).toBe(true);
    expect(isMonthScoped("categorias", "")).toBe(false);
    expect(isMonthScoped("plan", "metas")).toBe(false);
    expect(isMonthScoped("analisis", "reportes")).toBe(true);
    // Deudas lee desde hoy hacia adelante, no desde el ciclo elegido.
    expect(isMonthScoped("tarjetas", "tarjetas")).toBe(false);
    expect(isMonthScoped("tarjetas", "cuotas")).toBe(false);
  });
});
