import { describe, expect, it } from "vitest";
import { coincide } from "../components/CommandPalette";
import { destinosDelPerfil } from "../navigation";

describe("buscador de la app", () => {
  it("encuentra sin tildes, por comienzo de palabra y por sinónimos", () => {
    expect(coincide("analisis", "Análisis")).toBe(2);
    expect(coincide("ciclo", "Este ciclo")).toBe(1);
    expect(coincide("contraseña", "Cuenta", "contrasena clave")).toBe(1);
    expect(coincide("enta", "Cuenta")).toBe(0);
  });

  it("pide que coincidan todas las palabras escritas", () => {
    expect(coincide("tipo cambio", "Moneda y ciclo", "tipo de cambio")).toBe(1);
    expect(coincide("tipo tarjeta", "Moneda y ciclo", "tipo de cambio")).toBe(0);
  });

  it("ofrece Casa sólo a un perfil compartido y nunca la lista de Ajustes dos veces", () => {
    const personal = destinosDelPerfil(false);
    expect(personal.some((lugar) => lugar.route === "hogar")).toBe(false);
    expect(destinosDelPerfil(true).some((lugar) => lugar.route === "hogar")).toBe(true);
    expect(personal.some((lugar) => lugar.route === "settings" && lugar.tab === "menu")).toBe(false);
    const claves = personal.map((lugar) => `${lugar.route}/${lugar.tab ?? ""}`);
    expect(new Set(claves).size).toBe(claves.length);
  });
});
