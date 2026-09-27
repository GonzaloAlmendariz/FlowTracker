/* Un enlace de invitación abierto con la sesión iniciada no puede sumar a
 * nadie a un espacio sin que lo diga: al aceptar, quien invitó recibe el
 * correo, el nombre y la foto de quien entra, y la casa aparece en su lista.
 * Antes se aceptaba solo. */
import { describe, expect, it, vi } from "vitest";
import { canjearInvitacion, type PasosInvitacion } from "../invitationFlow";

const vista = { label: "La casa", inviterName: "Gonzalo", inviteeEmail: null, inviteeName: null, expiresAt: 0 };
const pasos = (confirma: boolean, extra: Partial<PasosInvitacion> = {}) => ({
  ver: vi.fn(async () => vista),
  confirmar: vi.fn(async () => confirma),
  aceptar: vi.fn(async () => "La casa"),
  avisar: vi.fn(),
  fallo: vi.fn(() => "No se pudo."),
  limpiar: vi.fn(),
  ...extra
});

describe("canjear una invitación con la sesión abierta", () => {
  it("pregunta antes, mostrando quién invita y a qué", async () => {
    const p = pasos(true);
    const r = await canjearInvitacion("codigo", p);

    expect(p.confirmar).toHaveBeenCalledWith(vista);
    expect(vi.mocked(p.confirmar).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(p.aceptar).mock.invocationCallOrder[0]);
    expect(r).toBe("aceptada");
    expect(p.limpiar).toHaveBeenCalled();
  });

  it("si dice que no, no acepta ni avisa como error", async () => {
    const p = pasos(false);
    const r = await canjearInvitacion("codigo", p);

    expect(p.aceptar).not.toHaveBeenCalled();
    expect(r).toBe("rechazada");
    expect(p.avisar).not.toHaveBeenCalledWith(expect.anything(), "error");
    expect(p.limpiar).toHaveBeenCalled();
  });

  it("una invitación vencida se explica sin preguntar nada", async () => {
    const p = pasos(true, { ver: vi.fn(async () => { throw new Error("vencida"); }) });
    const r = await canjearInvitacion("codigo", p);

    expect(p.confirmar).not.toHaveBeenCalled();
    expect(p.aceptar).not.toHaveBeenCalled();
    expect(r).toBe("fallida");
    expect(p.avisar).toHaveBeenCalledWith("No se pudo.", "error");
  });
});
