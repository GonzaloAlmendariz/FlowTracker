import { base64UrlToBytes, bytesToBase64Url, text, utf8 } from "../../collaboration/encoding";
import type { ProfileDocument } from "../../data/model";
import type { PersonalPairingBundle, PersonalSyncConfig } from "./types";

export interface RelayUrlPolicy {
  pageOrigin: string;
  pageHref: string;
  desktop: boolean;
  configuredSyncOrigin: string;
}

function isLocalHttpOrigin(url: URL): boolean {
  return url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
}

export function defaultRelayUrl(policy: RelayUrlPolicy): string {
  return policy.desktop ? policy.configuredSyncOrigin : policy.pageOrigin;
}

export function resolveRelayUrl(value: string, policy: RelayUrlPolicy): string {
  const candidate = value.trim() || defaultRelayUrl(policy);
  if (!candidate) {
    throw new Error("Esta compilación de escritorio no tiene configurado un relay de sincronización.");
  }

  let url: URL;
  try {
    url = new URL(candidate, policy.pageHref);
  } catch {
    throw new Error("La dirección del relay no es válida.");
  }

  if (url.protocol !== "https:" && !isLocalHttpOrigin(url)) {
    throw new Error("La sincronización necesita HTTPS; en desarrollo se permite localhost.");
  }

  if (policy.desktop) {
    if (!policy.configuredSyncOrigin) {
      throw new Error("Esta compilación de escritorio no tiene configurado un relay de sincronización.");
    }
    if (url.origin !== policy.configuredSyncOrigin) {
      throw new Error("La app de escritorio solo puede conectarse a su relay configurado.");
    }
  } else if (url.origin !== policy.pageOrigin && !isLocalHttpOrigin(url)) {
    throw new Error("La versión web requiere que la app y el relay compartan el mismo origen.");
  }

  return url.origin;
}

export function createPairingLink(relayUrl: string, token: string): string {
  const url = new URL("/", relayUrl);
  url.hash = `captura/pair/${token}`;
  return url.toString();
}

async function compressPairingBytes(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function decompressPairingBytes(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encodePairingBundle(bundle: PersonalPairingBundle): Promise<string> {
  const compressed = await compressPairingBytes(utf8(JSON.stringify(bundle)));
  return `z${bytesToBase64Url(compressed)}`;
}

export async function decodePairingBundle(value: string): Promise<PersonalPairingBundle> {
  let parsed: unknown;
  try {
    const bytes = base64UrlToBytes(value.startsWith("z") ? value.slice(1) : value);
    const payload = value.startsWith("z") ? await decompressPairingBytes(bytes) : bytes;
    parsed = JSON.parse(text(payload));
  } catch {
    throw new Error("El enlace de emparejamiento no es válido.");
  }
  const bundle = parsed as Partial<PersonalPairingBundle>;
  if (
    bundle.protocol !== 1
    || typeof bundle.relayUrl !== "string"
    || typeof bundle.logicalProfileId !== "string"
    || typeof bundle.profileName !== "string"
    || typeof bundle.personId !== "string"
    || typeof bundle.phoneDeviceId !== "string"
    || typeof bundle.rawWorkspaceKey !== "string"
    || !bundle.capabilities?.workspaceId
    || !bundle.signingPrivateJwk
    || !bundle.signingPublicJwks
    || !bundle.directory
    || !bundle.deviceRoles
  ) throw new Error("El enlace de emparejamiento está incompleto.");
  return bundle as PersonalPairingBundle;
}

/** A phone may change only the ledger. Desktop-owned entities remain byte-for-byte local. */
export function projectPhoneDocument(local: ProfileDocument, phone: ProfileDocument): ProfileDocument {
  return {
    ...local,
    movements: phone.movements,
    meta: { ...local.meta, updatedAt: phone.meta.updatedAt }
  };
}

export function pairingTokenFromHash(hash: string): string | null {
  const match = /^#captura\/pair\/([A-Za-z0-9_-]+)$/.exec(hash);
  return match?.[1] ?? null;
}

/** ¿El código de recuperación de este escritorio recupera desde OTRO equipo? Sólo si
 *  su bóveda quedó en el relay (F4). Una activación de antes de Y6 no la tiene y no
 *  se le puede agregar después —la llave de firma del escritorio no es exportable—,
 *  así que la pantalla tiene que decirlo en vez de prometer. El teléfono no tiene código. */
export function recuperacionEnServidor(config: Pick<PersonalSyncConfig, "role" | "recoveryVaultDeposited">): boolean | undefined {
  if (config.role !== "desktop") return undefined;
  return config.recoveryVaultDeposited === true;
}
