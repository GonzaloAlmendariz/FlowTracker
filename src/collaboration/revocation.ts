// V5: someone stops having access, and the key changes so that it means something.
//
// Revocation without rotation is a note in a file. What actually removes access is that
// everything written afterwards is encrypted with a key the revoked device was never
// given. So the two happen together here, and a rotation that could not be completed
// leaves the revocation unwritten rather than leaving a directory that claims a
// protection it does not have.
//
// What it cannot do, and what the interface has to say out loud (ADR-0005): revoking
// stops FUTURE data. It does not retract what was already downloaded. Somebody who had
// the old key keeps whatever they had, and no amount of key rotation changes that.
//
// The wording matters here for a reason beyond correctness. This is a house of two
// people who describe their arrangement as calm; the vocabulary is "leaving the house"
// and "stops receiving", not accusation. A tool should not put words in their mouth
// that they would not use with each other.
import type { CollaborationDirectory, DeviceIdentity, WorkspaceDescriptor } from "./model";
import { activeMembershipAt, roleCanPerform, workspacePolicyErrors } from "./policy";
import { mintWorkspaceKey, reshareWorkspaceKey, withSealedKeys, type ReshareRequest } from "./workspaceKeys";
import type { SealedWorkspaceKeyForDevice } from "./crypto";

export interface RevocationResult {
  directory: CollaborationDirectory;
  sealed: SealedWorkspaceKeyForDevice[];
  /** What honestly changed, for the interface to say without dressing it up. */
  notice: string;
  errors: string[];
}

const devicesOfPerson = (directory: CollaborationDirectory, personId: string): DeviceIdentity[] =>
  directory.devices.filter((device) => device.personId === personId && device.revokedAt == null);

/** Everyone who should still be able to read the house after the change. */
const remainingDevices = (directory: CollaborationDirectory, workspace: WorkspaceDescriptor, at: number): DeviceIdentity[] =>
  directory.devices.filter((device) =>
    device.revokedAt == null && activeMembershipAt(workspace, device.personId, at) != null);

export interface RevokeRequest {
  directory: CollaborationDirectory;
  workspaceId: string;
  /** Who is leaving, or being asked to leave. */
  personId: string;
  byPersonId: string;
  at: number;
  sealed: SealedWorkspaceKeyForDevice[];
  ownDeviceId: string;
  ownAgreementPrivateKey: CryptoKey;
}

const refuse = (request: RevokeRequest, message: string): RevocationResult =>
  ({ directory: request.directory, sealed: request.sealed, notice: "", errors: [message] });

/** Take someone out of a house and rotate the key so it takes effect.
 *
 *  Nothing is written unless everything succeeds. A directory that records a revocation
 *  whose rotation failed is worse than one that records neither, because from then on it
 *  looks protected. */
export async function revokeMembership(request: RevokeRequest): Promise<RevocationResult> {
  const { directory, workspaceId, personId, byPersonId, at } = request;
  const workspace = directory.workspaces.find((candidate) => candidate.id === workspaceId);
  if (!workspace) return refuse(request, "Esa casa no existe en este directorio.");

  const granting = activeMembershipAt(workspace, byPersonId, at);
  if (!granting || !roleCanPerform(granting.role, "membership.revoke")) {
    return refuse(request, "Sólo un propietario de la casa puede cambiar quién pertenece a ella.");
  }
  if (!activeMembershipAt(workspace, personId, at)) {
    return refuse(request, "Esa persona ya no pertenece a la casa.");
  }
  if (personId === byPersonId && devicesOfPerson(directory, personId).length) {
    // Leaving your own house is a different act with different consequences, and doing
    // it through the same door as removing somebody else would hide that.
    return refuse(request, "Para salir de la casa tú mismo hace falta otra decisión; esto es para retirar a otra persona.");
  }

  const memberships = workspace.memberships.map((membership) =>
    membership.personId === personId && membership.revokedAt == null ? { ...membership, revokedAt: at } : membership);
  const owners = memberships.filter((membership) => membership.revokedAt == null && membership.role === "owner").length;
  const rotated: WorkspaceDescriptor = {
    ...workspace,
    memberships,
    keyVersion: workspace.keyVersion + 1,
    // A shared house needs two co-owners to be active (ADR-0005 G3). With one left it
    // is not an active shared house any more, and saying so is more honest than
    // keeping a label that the policy itself refuses.
    lifecycle: workspace.kind === "shared" && owners < 2 ? "closing" : workspace.lifecycle,
    updatedAt: at
  };
  const errors = workspacePolicyErrors(rotated);
  if (errors.length) return { directory, sealed: request.sealed, notice: "", errors };

  const staying = remainingDevices({ ...directory, workspaces: [rotated] }, rotated, at);
  if (!staying.length) return refuse(request, "No queda ningún equipo que pueda seguir leyendo la casa.");

  const reshare: ReshareRequest = {
    sealed: request.sealed,
    workspaceId,
    keyVersion: workspace.keyVersion,
    ownDeviceId: request.ownDeviceId,
    ownAgreementPrivateKey: request.ownAgreementPrivateKey
  };
  let fresh: SealedWorkspaceKeyForDevice[];
  try {
    fresh = await rotateFrom(reshare, rotated.keyVersion, staying);
  } catch (error) {
    return refuse(request, error instanceof Error ? error.message : "No se pudo rotar la clave de la casa.");
  }

  return {
    directory: {
      ...directory,
      workspaces: directory.workspaces.map((candidate) => (candidate.id === workspaceId ? rotated : candidate))
    },
    sealed: withSealedKeys(request.sealed, fresh),
    notice: leavingNotice(rotated),
    errors: []
  };
}

/** Seal a NEW key version for the devices that stay.
 *
 *  A fresh key, not the old bytes under a new number: renumbering would leave anybody
 *  holding the old key reading the new events anyway, which is the entire thing
 *  revocation is for.
 *
 *  It first proves this device can read the CURRENT key. Without that check an owner
 *  who never had access could rotate the house and lock everybody out of it — a way to
 *  destroy a shared ledger that needs no stolen key at all. */
async function rotateFrom(
  reshare: ReshareRequest,
  nextVersion: number,
  staying: DeviceIdentity[]
): Promise<SealedWorkspaceKeyForDevice[]> {
  await reshareWorkspaceKey(reshare, [staying[0]!]);
  return mintWorkspaceKey(reshare.workspaceId, nextVersion, staying);
}

const leavingNotice = (workspace: WorkspaceDescriptor): string =>
  `Desde ahora lo que se registre en ${workspace.name} deja de llegarle. Lo que ya se descargó en su equipo sigue ahí: retirarlo no está en manos de esta app, y decir lo contrario sería falso.`;

/** What the interface must be able to say before anybody confirms. Written here, next
 *  to the code that makes it true, so the two cannot drift apart. */
export const revocationDisclosure = (personName: string, workspaceName: string): string[] => [
  `${personName} deja de recibir lo nuevo de ${workspaceName} en cuanto confirmes.`,
  "La clave de la casa cambia, así que nada de lo que se registre después se puede abrir con la anterior.",
  "Lo que ya estaba descargado en su equipo se queda ahí. Ninguna app puede retirarlo, y esta no va a decir que puede.",
  "Lo que registró hasta hoy sigue en el libro de la casa: retirar a alguien no borra lo que aportó."
];
