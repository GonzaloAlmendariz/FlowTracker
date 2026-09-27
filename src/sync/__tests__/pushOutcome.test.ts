import { describe, expect, it } from "vitest";
import { motivoDeRechazo } from "../pushOutcome";

/* Y1 · Un rechazo del relay no puede terminar en «Cambios al día». */
describe("lo que el relay rechazó", () => {
  it("se dice, con un motivo que se entiende", () => {
    const motivo = motivoDeRechazo({ pushRejected: [{ eventId: "e1", code: "payload-too-large" }, { eventId: "e2", code: "sequence-gap" }] });
    expect(motivo).toMatch(/demasiado grande/);
    expect(motivo).toMatch(/incompleta/);
  });

  it("sin rechazos no hay nada que decir", () => {
    expect(motivoDeRechazo({ pushRejected: [] })).toBeNull();
  });
});
