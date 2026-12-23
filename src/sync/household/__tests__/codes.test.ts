/* Los dos códigos que se pasan de mano en mano. Lo que estas pruebas cuidan no
 * es el formato: es que no se puedan confundir uno con otro, y que lo que
 * viaja en el primero no lleve nunca un secreto. */
import { describe, expect, it } from "vitest";
import { createJoinRequest, grantHouseholdAccess } from "../invitation";
import { decodeGrantCode, decodeJoinCode, encodeGrantCode, encodeJoinCode, looksLikeGrantCode, looksLikeJoinCode } from "../pure";
import { generateWorkspaceKeyBytes, importWorkspaceKey, sealWithWorkspaceKey, openWithWorkspaceKey } from "../../../collaboration/crypto";
import { createHouseholdWorkspace, mintPersonIdentity } from "../../../collaboration/identity";
import type { CollaborationDirectory } from "../../../collaboration/model";

const NOW = 1_700_000_000_000;

const casaDe = async () => {
  const anfitrion = await mintPersonIdentity("Gonzalo", "Laptop", NOW);
  const directory: CollaborationDirectory = {
    people: [anfitrion.person],
    devices: [anfitrion.device],
    /* `createHouseholdWorkspace` nace en `provisioning` a propósito: la regla de
       `policy.ts:65` —una casa activa necesita DOS copropietarios— no puede
       cumplirse mientras sólo esté el anfitrión. Poner «active» a mano aquí
       hacía fallar la prueba por un defecto del fixture, no del producto. */
    workspaces: [createHouseholdWorkspace("La casa", "PEN", anfitrion.person.id, NOW, "ws-casa")]
  };
  return { anfitrion, directory };
};

describe("el código para entrar a la casa", () => {
  it("va y vuelve entero", async () => {
    const rocco = await createJoinRequest("Rocco", "iPhone", NOW);
    const code = await encodeJoinCode({ protocol: 1, request: rocco.request });

    expect(looksLikeJoinCode(code)).toBe(true);
    expect((await decodeJoinCode(code)).request.offer.person.displayName).toBe("Rocco");
  });

  /* La garantía que de verdad importa: la forma del `JoinOffer` sólo admite
     mitades públicas, así que ni queriendo se le mete la clave privada. */
  it("no lleva ningún secreto dentro", async () => {
    const rocco = await createJoinRequest("Rocco", "iPhone", NOW);
    const crudo = JSON.stringify((await decodeJoinCode(await encodeJoinCode({ protocol: 1, request: rocco.request }))));

    expect(crudo).not.toMatch(/"d"\s*:/);          // la componente privada de un JWK EC
    expect(crudo.toLowerCase()).not.toContain("private");
  });

  it("rechaza que le peguen la respuesta donde va la petición", async () => {
    const { anfitrion, directory } = await casaDe();
    const rocco = await createJoinRequest("Rocco", "iPhone", NOW + 1);
    const raw = generateWorkspaceKeyBytes();
    const grant = await grantHouseholdAccess({ request: rocco.request, directory, workspaceId: "ws-casa",
      workspaceName: "La casa", relayUrl: "https://relay.example", rawWorkspaceKey: raw, keyVersion: 1,
      hostPersonId: anfitrion.person.id, now: NOW + 2 });
    const key = await importWorkspaceKey(raw);
    const respuesta = await encodeGrantCode({ grant, sharedProfileId: "casa",
      sealedCapabilities: await sealWithWorkspaceKey(key, { workspaceId: "ws-casa" }, "relay-capabilities", "ws-casa", 1) });

    expect(looksLikeGrantCode(respuesta)).toBe(true);
    await expect(decodeJoinCode(respuesta)).rejects.toThrow(/código de acceso/i);
    await expect(decodeGrantCode(await encodeJoinCode({ protocol: 1, request: rocco.request }))).rejects.toThrow(/respuesta de la casa/i);
  });

  it("y un código a medio copiar se dice, no se traga", async () => {
    const rocco = await createJoinRequest("Rocco", "iPhone", NOW);
    const code = await encodeJoinCode({ protocol: 1, request: rocco.request });

    await expect(decodeJoinCode(code.slice(0, code.length - 12))).rejects.toThrow(/incompleto|cambió/i);
  });
});

describe("los tokens del relay viajan cifrados bajo la clave del espacio", () => {
  it("quien abre la clave abre los tokens", async () => {
    const raw = generateWorkspaceKeyBytes();
    const key = await importWorkspaceKey(raw);
    const capabilities = { workspaceId: "ws-casa", readToken: "r", writeToken: "w", adminToken: "a", capabilityEpoch: 1, currentKeyVersion: 1 };

    const sealed = await sealWithWorkspaceKey(key, capabilities, "relay-capabilities", "ws-casa", 1);

    expect(JSON.stringify(sealed)).not.toContain("readToken");
    await expect(openWithWorkspaceKey(key, sealed, "relay-capabilities", "ws-casa")).resolves.toMatchObject({ readToken: "r" });
  });

  it("y con otra clave, o con otro propósito, no se abre", async () => {
    const key = await importWorkspaceKey(generateWorkspaceKeyBytes());
    const otra = await importWorkspaceKey(generateWorkspaceKeyBytes());
    const sealed = await sealWithWorkspaceKey(key, { readToken: "r" }, "relay-capabilities", "ws-casa", 1);

    await expect(openWithWorkspaceKey(otra, sealed, "relay-capabilities", "ws-casa")).rejects.toThrow();
    await expect(openWithWorkspaceKey(key, sealed, "otra-cosa", "ws-casa")).rejects.toThrow(/no corresponde a este código/i);
    await expect(openWithWorkspaceKey(key, sealed, "relay-capabilities", "ws-otra")).rejects.toThrow();
  });
});
