/* Entrar por primera vez desde el iPhone: instalar antes de crear la cuenta,
 * no perder la pantalla del código y encontrar la invitación dentro de la app. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { abiertaComoApp, aparatoConocido, guardarVerificacion, marcarAparatoConocido, olvidarVerificacion, puedeInstalarEnIphone, verificacionPendiente } from "../device";
import { clavesLocales } from "../localWipe";
import { dejarParaLuego, invitacionPorPreguntar, invitacionesParaLuego } from "../received";
import { responderRecibida } from "../invitationFlow";
import { InstallSteps } from "../InstallSteps";
import { InvitationPrompt } from "../InvitationPrompt";
import { ReceivedList } from "../ReceivedInvitations";
import type { InvitacionRecibida } from "../session";

class Almacen {
  [clave: string]: unknown;
  getItem(k: string) { return Object.hasOwn(this, k) ? String(this[k]) : null; }
  setItem(k: string, v: string) { this[k] = String(v); }
  removeItem(k: string) { delete this[k]; }
}
beforeEach(() => { vi.stubGlobal("localStorage", new Almacen()); vi.stubGlobal("sessionStorage", new Almacen()); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const inv = (id: string, extra: Partial<InvitacionRecibida> = {}): InvitacionRecibida => ({ id, label: "Casita", inviterName: "Gonzalo", inviterEmail: "g@ejemplo.pe", inviteeName: null, expiresAt: Date.now() + 1e6, ...extra });

const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const CHROME_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36";

describe("ofrecer la instalación", () => {
  it("sólo en Safari de iPhone o iPad y sin instalar", () => {
    expect(puedeInstalarEnIphone({ userAgent: SAFARI })).toBe(true);
    expect(puedeInstalarEnIphone({ userAgent: MAC, platform: "MacIntel", maxTouchPoints: 5 })).toBe(true);
    expect(puedeInstalarEnIphone({ userAgent: SAFARI, standalone: true })).toBe(false);
    expect(puedeInstalarEnIphone({ userAgent: MAC, platform: "MacIntel", maxTouchPoints: 0 })).toBe(false);
    expect(puedeInstalarEnIphone({ userAgent: CHROME_IOS })).toBe(false);
    expect(puedeInstalarEnIphone({ userAgent: ANDROID, maxTouchPoints: 5 })).toBe(false);
    expect(abiertaComoApp({ userAgent: SAFARI, standalone: true })).toBe(true);
  });

  it("dice con qué correo entrar después y siempre deja seguir en Safari", () => {
    const conCorreo = renderToStaticMarkup(createElement(InstallSteps, { email: "rocco@ejemplo.pe", onUseHere: () => {} }));
    expect(texto(conCorreo)).toContain("rocco@ejemplo.pe");
    expect(texto(conCorreo)).toContain("Agregar a pantalla de inicio");
    expect(texto(conCorreo)).toContain("Prefiero usarla en Safari");
    expect(texto(renderToStaticMarkup(createElement(InstallSteps, { onUseHere: () => {} })))).not.toContain("invitación");
  });
});

describe("el aparato donde ya entró alguien", () => {
  it("se recuerda aunque se cierre la sesión, y un libro de antes también cuenta", () => {
    expect(aparatoConocido()).toBe(false);
    localStorage.setItem("flowtracker.v3.owner", "g@ejemplo.pe");
    expect(aparatoConocido()).toBe(true);
    marcarAparatoConocido();
    for (const clave of clavesLocales(localStorage)) localStorage.removeItem(clave);
    expect(localStorage.getItem("flowtracker.v3.owner")).toBeNull();
    expect(aparatoConocido()).toBe(true);
  });
});

describe("la pantalla del código sobrevive a que iOS cierre la app", () => {
  it("vuelve con el correo mientras el código sirva, sin guardar la contraseña", () => {
    guardarVerificacion({ email: " rocco@ejemplo.pe ", remember: false }, 1_000);
    expect(verificacionPendiente(1_000 + 14 * 60_000)).toEqual({ email: "rocco@ejemplo.pe", remember: false });
    expect(Object.keys(JSON.parse(localStorage.getItem("flowtracker.v3.account.verifying")!)).sort()).toEqual(["email", "expiresAt", "remember"]);
    expect(verificacionPendiente(1_000 + 15 * 60_000)).toBeNull();
    expect(localStorage.getItem("flowtracker.v3.account.verifying")).toBeNull();
  });

  it("se olvida al terminar o al usar otro correo, y un dato dañado no la rompe", () => {
    guardarVerificacion({ email: "rocco@ejemplo.pe", remember: true });
    olvidarVerificacion();
    expect(verificacionPendiente()).toBeNull();
    localStorage.setItem("flowtracker.v3.account.verifying", "{roto");
    expect(verificacionPendiente()).toBeNull();
  });

  it("la puerta se abre en el código, no en la entrada", async () => {
    guardarVerificacion({ email: "rocco@ejemplo.pe", remember: true });
    const { AccountGate } = await import("../AccountGate");
    const html = renderToStaticMarkup(createElement(AccountGate));
    expect(texto(html)).toContain("Confirma tu correo");
    expect(texto(html)).toContain("rocco@ejemplo.pe");
  });
});

describe("la puerta según de dónde se abre", () => {
  const puerta = async (userAgent: string, standalone: boolean) => {
    vi.stubGlobal("navigator", { userAgent, standalone });
    const { AccountGate } = await import("../AccountGate");
    return renderToStaticMarkup(createElement(AccountGate));
  };
  it("recién instalada y sin que nadie haya entrado, empieza por crear la cuenta", async () => {
    expect(texto(await puerta(SAFARI, true))).toContain("Crear una cuenta");
    marcarAparatoConocido();
    expect(texto(await puerta(SAFARI, true))).toContain("Iniciar sesión");
  });
  it("en Safari del iPhone ofrece ponerla en la pantalla de inicio; en la laptop no", async () => {
    expect(texto(await puerta(SAFARI, false))).toContain("Ponerla en mi pantalla de inicio");
    expect(texto(await puerta(MAC, false))).not.toContain("Ponerla en mi pantalla de inicio");
  });
  it("ningún botón parece un enlace", async () => {
    expect(await puerta(SAFARI, false)).not.toMatch(/class="[^"]*(gate-link|text-button|text-link)/);
  });
});

describe("la invitación que espera dentro de la app", () => {
  it("pregunta por la primera vigente que no se dejó para luego", () => {
    const lista = [inv("vencida", { expiresAt: 1 }), inv("a"), inv("b")];
    expect(invitacionPorPreguntar(lista, invitacionesParaLuego())?.id).toBe("a");
    dejarParaLuego("a");
    expect(invitacionPorPreguntar(lista, invitacionesParaLuego())?.id).toBe("b");
    dejarParaLuego("b");
    expect(invitacionPorPreguntar(lista, invitacionesParaLuego())).toBeUndefined();
  });

  it("sólo se acepta con un sí; el no la deja para luego y un fallo no", async () => {
    const pasos = (si: boolean, aceptar = vi.fn(async () => "Casita")) => ({ confirmar: vi.fn(async () => si), aceptar, luego: vi.fn(), avisar: vi.fn(), fallo: () => "No se pudo." });
    const si = pasos(true);
    expect(await responderRecibida(inv("a"), si)).toBe("aceptada");
    expect(si.avisar).toHaveBeenCalledWith("Ya formas parte de Casita.", undefined, true);
    const no = pasos(false);
    expect(await responderRecibida(inv("a"), no)).toBe("rechazada");
    expect(no.aceptar).not.toHaveBeenCalled();
    expect(no.luego).toHaveBeenCalled();
    const falla = pasos(true, vi.fn(async () => { throw new Error("x"); }));
    expect(await responderRecibida(inv("a"), falla)).toBe("fallida");
    expect(falla.luego).not.toHaveBeenCalled();
    expect(falla.avisar).toHaveBeenCalledWith("No se pudo.", "error");
  });

  it("enseña la cuenta de quien invita, que no se puede fingir como el nombre", () => {
    expect(texto(renderToStaticMarkup(createElement(InvitationPrompt, { vista: inv("a"), onAnswer: () => {} })))).toContain("La envía la cuenta g@ejemplo.pe");
    const lista = texto(renderToStaticMarkup(createElement(ReceivedList, { recibidas: [inv("a")], ocupada: null, onJoin: () => {} })));
    expect(lista).toContain("g@ejemplo.pe");
    expect(lista).toContain("Unirme a Casita");
    expect(renderToStaticMarkup(createElement(ReceivedList, { recibidas: [], ocupada: null, onJoin: () => {} }))).toBe("");
  });
});
