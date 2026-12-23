import { describe, expect, it } from "vitest";
import { mensajeAlDia, motivoDeRechazo } from "../pushOutcome";

/* Y1 · Un rechazo del relay no puede terminar en «Cambios al día». */
describe("lo que el relay rechazó", () => {
  it("se dice, con un motivo que se entiende", () => {
    const motivo = motivoDeRechazo({ pushRejected: [{ eventId: "e1", code: "payload-too-large" }, { eventId: "e2", code: "sequence-gap" }] });
    expect(motivo).toMatch(/demasiado grande/);
    expect(motivo).toMatch(/incompletos/);
  });

  it("sin rechazos no hay nada que decir", () => {
    expect(motivoDeRechazo({ pushRejected: [] })).toBeNull();
  });
});

describe("mensajeAlDia (Y2)", () => {
  it("sin nada en espera, el mensaje de siempre", () => {
    expect(mensajeAlDia("Cambios al día.", 0)).toBe("Cambios al día.");
  });
  it("nombra lo que espera para entrar", () => {
    expect(mensajeAlDia("Cambios al día.", 3)).toMatch(/3 cambios de otro aparato esperan/);
  });
});
