/* Y12 · La casa guardaba la clave del espacio EN CLARO (base64) en IndexedDB:
 * el anfitrión la necesita para sellar invitaciones, pero cualquier volcado de
 * IndexedDB (devtools, una extensión, un respaldo) la entregaba. Ahora queda
 * sellada con una llave AES no exportable guardada como CryptoKey. */
import { describe, expect, it } from "vitest";
import { bytesToBase64Url } from "../../../collaboration/encoding";
import { claveParaInvitar, protegerClaveGuardada } from "../keyAtRest";

describe("la clave de la casa en reposo", () => {
  it("una config con la clave en claro queda sin ella, y se puede seguir invitando", async () => {
    const raw = crypto.getRandomValues(new Uint8Array(32));
    const vieja = { id: "active", rawWorkspaceKey: bytesToBase64Url(raw) };

    const protegida = await protegerClaveGuardada(vieja);

    expect(JSON.stringify(protegida)).not.toContain(bytesToBase64Url(raw));
    expect("rawWorkspaceKey" in protegida).toBe(false);
    expect([...(await claveParaInvitar(protegida))!]).toEqual([...raw]);
  });

  it("la llave de reposo no se puede exportar", async () => {
    const protegida = await protegerClaveGuardada({ rawWorkspaceKey: bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32))) });
    expect(protegida.workspaceKeyAtRest?.llave.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", protegida.workspaceKeyAtRest!.llave)).rejects.toThrow();
  });

  it("sin clave guardada (quien entró por invitación) no hay con qué invitar", async () => {
    expect(await claveParaInvitar({})).toBeNull();
  });
});
