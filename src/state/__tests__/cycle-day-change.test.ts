/* U8.6 · Cambiar el día en que abre el ciclo desde la casa (Hogar › Plan, el
 * reparto) escribía la preferencia directo en el store, sin pasar por el
 * camino de Ajustes que recalcula el mes visible: la pantalla seguía en el
 * ciclo viejo. Lo mismo si el cambio llegaba del otro teléfono. App recalcula
 * ahora siempre que el día cambia. */
import { describe, expect, it } from "vitest";
import { mesTrasCambioDeDia } from "../display";
import { financialMonthKeyOf } from "../../data/dates";

describe("el mes visible tras cambiar el día de inicio", () => {
  it("si el día cambió, pasa al ciclo de hoy con el día nuevo", () => {
    const hoy = "2026-09-27";
    expect(mesTrasCambioDeDia("2026-09", 1, 25, hoy)).toBe(financialMonthKeyOf(hoy, 25));
    expect(financialMonthKeyOf(hoy, 25)).toBe("2026-10"); // el 27 ya está en el ciclo que abrió el 25
  });
  it("si no cambió, se respeta el mes que se estaba viendo", () => {
    expect(mesTrasCambioDeDia("2026-05", 1, 1, "2026-09-27")).toBe("2026-05");
  });
});
