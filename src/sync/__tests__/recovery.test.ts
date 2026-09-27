/* Y6 · La bóveda de recuperación: lo que un aparato NUEVO necesita para volver
 * a ser el escritorio, cerrado con el código. El relay la guarda sin poder
 * abrirla y la entrega a quien presente el `lookupId` derivado del código. */
import { describe, expect, it } from "vitest";
import { generateRecoveryCode } from "../../collaboration/crypto";
import { openRecoveryVault, recoveryLookupId, sealRecoveryVault, type RecoveryBundle } from "../recovery";

const bundle: RecoveryBundle = {
  protocol: 1,
  relayUrl: "https://flowtracker.example/api/sync/v1",
  logicalProfileId: "perfil-1",
  profileName: "Gonzalo",
  personId: "persona-1",
  deviceId: "aparato-escritorio",
  capabilities: { workspaceId: "workspace_1234567890", readToken: "leer-secreto", writeToken: "escribir-secreto", adminToken: "admin-secreto", capabilityEpoch: 1, currentKeyVersion: 1 } as RecoveryBundle["capabilities"],
  signingPrivateJwk: { kty: "EC", d: "privada-secreta" },
  signingPublicJwks: {},
  directory: { people: [], devices: [], workspaces: [] },
  deviceRoles: {}
};

describe("bóveda de recuperación", () => {
  it("con el código se abre y devuelve la clave del espacio y todo lo necesario", async () => {
    const code = generateRecoveryCode();
    const raw = crypto.getRandomValues(new Uint8Array(32));
    const vault = await sealRecoveryVault(code, raw, bundle);
    const abierta = await openRecoveryVault(vault, code);
    expect([...abierta.rawWorkspaceKey]).toEqual([...raw]);
    expect(abierta.bundle).toEqual(bundle);
  });

  it("no deja nada legible: ni tokens ni la clave privada", async () => {
    const vault = await sealRecoveryVault(generateRecoveryCode(), crypto.getRandomValues(new Uint8Array(32)), bundle);
    for (const secreto of ["leer-secreto", "escribir-secreto", "admin-secreto", "privada-secreta", "Gonzalo"]) expect(vault).not.toContain(secreto);
  });

  it("con otro código no abre", async () => {
    const vault = await sealRecoveryVault(generateRecoveryCode(), crypto.getRandomValues(new Uint8Array(32)), bundle);
    await expect(openRecoveryVault(vault, generateRecoveryCode())).rejects.toThrow(/código/i);
  });

  it("el lookupId es estable por código, distinto entre códigos y con forma de hash", async () => {
    const code = generateRecoveryCode();
    expect(await recoveryLookupId(code)).toBe(await recoveryLookupId(code));
    expect(await recoveryLookupId(code)).not.toBe(await recoveryLookupId(generateRecoveryCode()));
    expect(await recoveryLookupId(code)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await recoveryLookupId(code)).not.toContain(code.slice(6));
  });

  it("acepta el código con espacios o saltos de línea al pegarlo", async () => {
    const code = generateRecoveryCode();
    const vault = await sealRecoveryVault(code, crypto.getRandomValues(new Uint8Array(32)), bundle);
    await expect(openRecoveryVault(vault, `  ${code}\n`)).resolves.toBeTruthy();
    expect(await recoveryLookupId(` ${code} `)).toBe(await recoveryLookupId(code));
  });
});
