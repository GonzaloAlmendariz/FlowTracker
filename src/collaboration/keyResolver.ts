// Which key verifies an event, and which key opens it.
//
// One correction to what the plan said this would be. The note handed to V3 said
// `signingKey(deviceId)` would need "the others' public keys, and my own private one
// from `identityStore`". Half of that is wrong, and it matters: `SyncKeyResolver.signingKey`
// is only ever called from `inspectRelayEvent`, to VERIFY an arriving event. A verify key
// is public — including for this device's own events, which the relay echoes back. The
// private signing key is used to SIGN outgoing events, which happens in the queueing path
// and is not part of this interface. So no private signing key is reachable from here at
// all, and that is the correct shape: the thing that reads other people's events has no
// way to produce one in their name.
//
// The private key that IS needed here is the AGREEMENT key, to unseal the workspace
// content key — a different key, for a different job, and non-extractable too.
//
// Revocation is deliberately not decided here. `ingestVerifiedEvents` already refuses an
// event from a device that was not authorised at the event's own wall time
// (`unknown-or-revoked-device`), which is the right test, because revoking somebody today
// must not retroactively unsign what they wrote last month. If this resolver also withheld
// the key of a revoked device, every past event of theirs would come back as
// `crypto-invalid` — a lie about the signature — instead of a membership decision.
import { importSigningPublicKey, importWorkspaceKey, openWorkspaceKeyForDevice, type SealedWorkspaceKeyForDevice } from "./crypto";
import type { CollaborationDirectory } from "./model";
import type { SyncKeyResolver } from "./syncEngine";

const parseJwk = (value: string): JsonWebKey | null => {
  try {
    const parsed = JSON.parse(value) as JsonWebKey;
    return parsed && typeof parsed === "object" && typeof parsed.kty === "string" ? parsed : null;
  } catch {
    return null;
  }
};

export interface WorkspaceKeySource {
  /** This device's id, so a key sealed for somebody else is refused rather than tried. */
  deviceId: string;
  agreementPrivateKey: CryptoKey;
  sealed: () => SealedWorkspaceKeyForDevice[];
}

export class DirectoryKeyResolver implements SyncKeyResolver {
  private readonly verifyKeys = new Map<string, CryptoKey | null>();
  private readonly contentKeys = new Map<number, CryptoKey | null>();

  constructor(
    private readonly workspaceId: string,
    /** Read through a function, not captured: the directory changes when somebody joins,
     *  and a resolver holding a stale copy would refuse the newcomer's first event. */
    private readonly directory: () => CollaborationDirectory,
    private readonly source: WorkspaceKeySource
  ) {}

  async signingKey(deviceId: string): Promise<CryptoKey | null> {
    const cached = this.verifyKeys.get(deviceId);
    if (cached !== undefined) return cached;
    const device = this.directory().devices.find((candidate) => candidate.id === deviceId);
    const jwk = device ? parseJwk(device.signingPublicKey) : null;
    if (!jwk) {
      // A device nobody declared, or one whose stored key is unreadable. Not cached as a
      // miss: the same device may arrive in the directory a second later, when the person
      // who invited them finishes writing it.
      return null;
    }
    let imported: CryptoKey | null = null;
    try {
      imported = await importSigningPublicKey(jwk);
    } catch {
      imported = null;
    }
    if (imported) this.verifyKeys.set(deviceId, imported);
    return imported;
  }

  async workspaceKey(keyVersion: number): Promise<CryptoKey | null> {
    const cached = this.contentKeys.get(keyVersion);
    if (cached !== undefined) return cached;
    const sealed = this.source.sealed().find(
      (candidate) => candidate.keyVersion === keyVersion
        && candidate.workspaceId === this.workspaceId
        && candidate.recipientDeviceId === this.source.deviceId
    );
    if (!sealed) return null;
    try {
      const raw = await openWorkspaceKeyForDevice(sealed, this.source.deviceId, this.source.agreementPrivateKey);
      const key = await importWorkspaceKey(raw);
      raw.fill(0);
      this.contentKeys.set(keyVersion, key);
      return key;
    } catch {
      // An unopenable sealed key is a real condition — a key sealed with the wrong
      // agreement key, or a rotated one this device was never given. The engine turns
      // the null into `missing-workspace-key`, which says exactly that.
      return null;
    }
  }

  /** After a rotation the old version stays valid for old events, so only the entry for
   *  the rotated version is discarded. */
  forgetContentKey(keyVersion: number): void {
    this.contentKeys.delete(keyVersion);
  }
}
