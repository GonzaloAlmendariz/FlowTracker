import { describe, expect, it } from "vitest";
import { defaultTabForRoute, isMonthScoped, parseNavigationHash, serializeNavigation } from "./navigation";

describe("navigation contract", () => {
  it.each([
    ["", "overview", "tarjetas", "#inicio/tarjetas"],
    ["#inicio", "overview", "tarjetas", "#inicio/tarjetas"],
    ["#inicio/calendario", "overview", "calendario", "#inicio/calendario"],
    ["#overview", "overview", "tarjetas", "#inicio/tarjetas"],
    ["#gastos", "gastos", "movimientos", "#gastos/movimientos"],
    ["#ingresos", "ingresos", "movimientos", "#ingresos/movimientos"],
    ["#ingresos/categorias", "ingresos", "categorias", "#ingresos/categorias"],
    ["#gastos/categorias", "gastos", "categorias", "#gastos/categorias"],
    ["#gastos/categorias-planes", "gastos", "categorias", "#gastos/categorias"],
    ["#gastos/presupuesto", "gastos", "presupuesto", "#gastos/presupuesto"],
    ["#gastos/recurrentes", "gastos", "recurrentes", "#gastos/recurrentes"],
    ["#gastos/recurrencias", "gastos", "recurrentes", "#gastos/recurrentes"],
    ["#ingresos/recurrentes", "ingresos", "recurrentes", "#ingresos/recurrentes"],
    ["#cuentas", "cuentas", "resumen", "#cuentas/resumen"],
    ["#cuentas/movimientos", "cuentas", "movimientos", "#cuentas/movimientos"],
    ["#cuentas/medios", "cuentas", "medios", "#cuentas/medios"],
    ["#cuentas/instrumentos", "cuentas", "medios", "#cuentas/medios"],
    ["#credito", "tarjetas", "resumen", "#credito/resumen"],
    ["#tarjetas", "tarjetas", "resumen", "#credito/resumen"],
    ["#credito/compromisos", "tarjetas", "compromisos", "#credito/compromisos"],
    ["#credito/cuotas", "tarjetas", "compromisos", "#credito/compromisos"],
    ["#credito/prestamos", "tarjetas", "prestamos", "#credito/prestamos"],
    ["#credito/deudas", "tarjetas", "prestamos", "#credito/prestamos"],
    ["#ahorros", "metas", "", "#metas"],
    ["#analisis/lectura", "analisis", "indicadores", "#analisis/indicadores"],
    ["#analisis/flujo", "analisis", "tendencias", "#analisis/tendencias"],
    ["#analisis/ingresos", "analisis", "ingresos-margen", "#analisis/ingresos-margen"],
    ["#analisis/presupuesto", "analisis", "plan", "#analisis/plan"],
    ["#analisis/patrones", "analisis", "patrones-gasto", "#analisis/patrones-gasto"],
    ["#analisis/compras", "analisis", "actividad-compras", "#analisis/actividad-compras"],
    ["#analisis/ritmo", "analisis", "ritmo-fechas", "#analisis/ritmo-fechas"],
    ["#analisis/credito", "analisis", "credito-metas", "#analisis/credito-metas"],
    ["#analisis/reportes", "analisis", "reportes", "#analisis/reportes"],
    ["#settings", "settings", "apariencia", "#settings/apariencia"],
    ["#settings/respaldo", "settings", "datos-respaldo", "#settings/datos-respaldo"],
    ["#desconocido/lo-que-sea", "overview", "tarjetas", "#inicio/tarjetas"]
  ])("parses %s to its canonical destination", (hash, route, subTab, canonicalHash) => {
    expect(parseNavigationHash(hash)).toMatchObject({ route, subTab, canonicalHash });
  });

  it("serializes canonical tabs and falls back to the route default", () => {
    expect(serializeNavigation("gastos", "categorias-planes")).toBe("#gastos/categorias");
    expect(serializeNavigation("overview", "calendario")).toBe("#inicio/calendario");
    expect(serializeNavigation("cuentas", "movimientos")).toBe("#cuentas/movimientos");
    expect(serializeNavigation("tarjetas")).toBe("#credito/resumen");
    expect(serializeNavigation("tarjetas", "compromisos")).toBe("#credito/compromisos");
    expect(serializeNavigation("analisis", "inexistente")).toBe("#analisis/indicadores");
    expect(defaultTabForRoute("settings")).toBe("apariencia");
  });

  it("scopes the month by task rather than by top-level route", () => {
    expect(isMonthScoped("gastos", "movimientos")).toBe(true);
    expect(isMonthScoped("ingresos", "movimientos")).toBe(true);
    expect(isMonthScoped("ingresos", "categorias")).toBe(false);
    expect(isMonthScoped("gastos", "categorias")).toBe(false);
    expect(isMonthScoped("gastos", "presupuesto")).toBe(true);
    expect(isMonthScoped("analisis", "reportes")).toBe(true);
    // Crédito reads from today forward, not from the selected month.
    expect(isMonthScoped("tarjetas", "resumen")).toBe(false);
    expect(isMonthScoped("tarjetas", "compromisos")).toBe(false);
  });
});
