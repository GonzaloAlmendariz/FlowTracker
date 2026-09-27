import type { RelayCapabilities } from "../../collaboration/capabilities";
import type { RecoveryEnvelope, WorkspaceSealedPayload } from "../../collaboration/crypto";
import type { CollaborationDirectory, EncryptedWorkspaceEvent, LogicalStamp } from "../../collaboration/model";
import type { SerializedEventLogCheckpoint } from "../../collaboration/eventLog";
import type { RelayEvent } from "../../collaboration/transport";
import type { ProfileDocument } from "../../data/model";
import type { HouseholdInvitationGrant, HouseholdJoinRequest } from "./invitation";
import type { PersonMap } from "./people";
import type { ClaveEnReposo } from "./keyAtRest";

/** Quién eres en la casa para efectos del sync.
 *
 *  `host` es quien creó el espacio y es el único que puede admitir a alguien
 *  (`acceptJoin` exige ser propietario). `member` entró por invitación. No es
 *  una jerarquía de lectura: los dos leen y escriben el mismo libro. */
export type HouseholdSyncRole = "host" | "member";

export interface HouseholdSnapshotPayload {
  protocol: 1;
  profileId: string;
  document: ProfileDocument;
}

/** Lo que este aparato guarda para poder sincronizar la casa.
 *
 *  Las claves privadas son `CryptoKey` NO exportables: IndexedDB las guarda
 *  como objetos estructurados y nunca vuelven a ser bytes, ni para nosotros.
 *  Por eso aquí no hay ningún `signingPrivateJwk`, que es justo lo que hace
 *  inaceptable reutilizar el emparejamiento personal entre dos personas. */
export interface HouseholdSyncConfig {
  id: "active";
  protocol: 1;
  relayUrl: string;
  /** El perfil COMPARTIDO local que este espacio sincroniza. */
  sharedProfileId: string;
  workspaceName: string;
  personId: string;
  deviceId: string;
  role: HouseholdSyncRole;
  capabilities: RelayCapabilities;
  workspaceKey: CryptoKey;
  signingPrivateKey: CryptoKey;
  agreementPrivateKey: CryptoKey;
  directory: CollaborationDirectory;
  /** Perfil local → persona de la casa. Sin esto, los identificadores de un
   *  aparato llegan al otro sin significar nada (ver `people.ts`). */
  personMap: PersonMap;
  /** Personas de la casa que ningún perfil local reconoce: se preguntan. */
  unmatchedPeople?: { id: string; displayName: string }[];
  /** Sólo el anfitrión: sin esto no puede sellarle la clave a nadie más.
   *  LEGADO: en claro; `saveHouseholdConfig` la cambia por `workspaceKeyAtRest` (Y12). */
  rawWorkspaceKey?: string;
  /** La misma clave, sellada con una llave no exportable (ver `keyAtRest.ts`). */
  workspaceKeyAtRest?: ClaveEnReposo;
  recoveryEnvelope?: RecoveryEnvelope;
  createdAt: number;
}

export interface HouseholdReplicaRecord {
  id: string;
  workspaceId: string;
  clock: LogicalStamp;
  cursor: number;
  checkpoint: SerializedEventLogCheckpoint;
  outbox: EncryptedWorkspaceEvent[];
  /** Eventos ajenos guardados para reintentar (reloj adelantado, eslabón que falta). */
  retry?: RelayEvent[];
  nextDeviceSequence: number;
  previousDeviceEventId?: string;
  lastQueuedUpdatedAt: number;
  lastSyncedAt?: number;
}

/** Lo que el anfitrión devuelve, con los tokens del relay dentro y cifrados
 *  bajo la clave del espacio: quien no pueda abrir la clave tampoco los abre. */
export interface HouseholdGrantEnvelope {
  grant: HouseholdInvitationGrant;
  sealedCapabilities: WorkspaceSealedPayload;
  sharedProfileId: string;
}

export type HouseholdJoinCode = { protocol: 1; request: HouseholdJoinRequest };

export type HouseholdSyncPhase = "disabled" | "inviting" | "joining" | "ready" | "syncing" | "offline" | "error";

export interface HouseholdSyncSnapshot {
  phase: HouseholdSyncPhase;
  message?: string;
  role?: HouseholdSyncRole;
  workspaceName?: string;
  members?: { personId: string; displayName: string; role: string }[];
  lastSyncedAt?: number;
  /** El código que hay que entregarle a la otra persona, cuando toca. */
  code?: string;
  /** Si hay alguien a quien este aparato no sabe asociar a un perfil suyo. */
  unmatchedPeople?: { id: string; displayName: string }[];
}
