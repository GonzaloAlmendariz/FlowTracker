import type { RelayCapabilities } from "../../collaboration/capabilities";
import type { RecoveryEnvelope } from "../../collaboration/crypto";
import type { CollaborationDirectory, EncryptedWorkspaceEvent, LogicalStamp } from "../../collaboration/model";
import type { SerializedEventLogCheckpoint } from "../../collaboration/eventLog";
import type { RelayEvent } from "../../collaboration/transport";
import type { ProfileDocument } from "../../data/model";

export type PersonalDeviceRole = "desktop" | "phone-capture";

export interface PersonalSnapshotPayload {
  protocol: 1;
  profileId: string;
  document: ProfileDocument;
}

export interface PersonalPairingBundle {
  protocol: 1;
  relayUrl: string;
  logicalProfileId: string;
  profileName: string;
  personId: string;
  phoneDeviceId: string;
  capabilities: RelayCapabilities;
  rawWorkspaceKey: string;
  signingPrivateJwk: JsonWebKey;
  signingPublicJwks: Record<string, JsonWebKey>;
  directory: CollaborationDirectory;
  deviceRoles: Record<string, PersonalDeviceRole>;
}

export interface PersonalSyncConfig {
  id: "active";
  protocol: 1;
  relayUrl: string;
  logicalProfileId: string;
  profileName: string;
  personId: string;
  deviceId: string;
  role: PersonalDeviceRole;
  capabilities: RelayCapabilities;
  workspaceKey: CryptoKey;
  signingPrivateKey: CryptoKey;
  signingPublicJwks: Record<string, JsonWebKey>;
  directory: CollaborationDirectory;
  deviceRoles: Record<string, PersonalDeviceRole>;
  /** La clave del espacio cifrada bajo el código de recuperación. Guardarla aquí es
   *  seguro y es el punto: sin el código —que no se persiste en ningún sitio— este
   *  sobre no abre nada, y con él se recupera un espacio desde un equipo nuevo. */
  recoveryEnvelope?: RecoveryEnvelope;
  /** Si la bóveda del código quedó en el relay (Y6). Ausente en las activaciones de
   *  antes de Y6: su código sólo abre el sobre de ESTE equipo, no recupera desde otro (F4). */
  recoveryVaultDeposited?: boolean;
  /** Retained only until the first signed phone event proves that pairing completed. */
  pairingBundle?: string;
  /** Un escritorio restaurado con el código vive en un perfil local nuevo, cuyo id
   *  no es el lógico del espacio (Y6). Sin él, manda `logicalProfileId`. */
  localProfileId?: string;
}

export interface PersonalReplicaRecord {
  id: string;
  workspaceId: string;
  cursor: number;
  checkpoint: SerializedEventLogCheckpoint;
  outbox: EncryptedWorkspaceEvent[];
  /** Eventos de otro aparato guardados para reintentar (reloj adelantado, eslabón que falta). */
  retry?: RelayEvent[];
  clock: LogicalStamp;
  nextDeviceSequence: number;
  previousDeviceEventId?: string;
  lastQueuedUpdatedAt: number;
  hydrated: boolean;
  lastSyncedAt?: number;
  /** Mientras se restaura con el código: se aplican también los eventos propios
   *  (los del escritorio perdido) y no se encola nada hasta ponerse al día (Y6). */
  restoring?: boolean;
}

export type PersonalSyncPhase = "disabled" | "pairing" | "ready" | "syncing" | "offline" | "error";

export interface PersonalSyncSnapshot {
  phase: PersonalSyncPhase;
  configured: boolean;
  role?: PersonalDeviceRole;
  profileName?: string;
  pending: number;
  hydrated: boolean;
  lastSyncedAt?: number;
  message?: string;
  pairingLink?: string;
  /** Sólo en el escritorio: si su código de recuperación sirve desde otro equipo. */
  recoveryOnServer?: boolean;
}
