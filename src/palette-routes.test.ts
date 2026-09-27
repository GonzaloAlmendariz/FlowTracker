/* U8.4 · La paleta ⌘K ofrecía TODAS las rutas: «Hogar» en un perfil personal
 * sin casa, «Tarjetas» o «Inicio» dentro de la casa. Ofrece las del perfil. */
import { describe, expect, it } from "vitest";
import { rutasDelPerfil } from "./navigation";

describe("las rutas que ofrece la paleta", () => {
  it("un perfil personal no tiene Hogar, pero sí Análisis (se llega por aquí)", () => {
    const rutas = rutasDelPerfil(false);
    expect(rutas).not.toContain("hogar");
    expect(rutas).toContain("analisis");
    expect(rutas).toContain("tarjetas");
  });
  it("la casa tiene Hogar y Ajustes, y no las rutas del libro personal", () => {
    const rutas = rutasDelPerfil(true);
    expect(rutas).toContain("hogar");
    expect(rutas).toContain("settings");
    expect(rutas).not.toContain("tarjetas");
    expect(rutas).not.toContain("overview");
  });
});
