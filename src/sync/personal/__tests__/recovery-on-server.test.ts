/* F4 · Una sincronización activada antes de Y6 no tiene su bóveda en el relay: su
 * código sólo abre el sobre local. La pantalla prometía «recupera con tu código» igual. */
import { describe, expect, it } from "vitest";
import { recuperacionEnServidor } from "../pure";

describe("¿el código de este escritorio recupera desde otro equipo?", () => {
  it("una activación de antes de Y6 (sin la marca) dice que no", () => {
    expect(recuperacionEnServidor({ role: "desktop" })).toBe(false);
  });

  it("si la bóveda no se pudo dejar al activar, tampoco", () => {
    expect(recuperacionEnServidor({ role: "desktop", recoveryVaultDeposited: false })).toBe(false);
  });

  it("con la bóveda en el relay, sí", () => {
    expect(recuperacionEnServidor({ role: "desktop", recoveryVaultDeposited: true })).toBe(true);
  });

  it("el teléfono no tiene código: no se le dice nada", () => {
    expect(recuperacionEnServidor({ role: "phone-capture" })).toBeUndefined();
  });
});
