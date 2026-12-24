import { capabilityHashes, generateRelayCapabilities } from "../../collaboration/capabilities";
import { tickStamp } from "../../collaboration/clock";
import {
  createRecoveryEnvelope,
  encryptWorkspaceEvent,
  generateRecoveryCode,
  importSigningPublicKey,
  importWorkspaceKey,
  verifyAndDecryptWorkspaceEvent
} from "../../collaboration/crypto";
import { base64UrlToBytes, bytesToBase64Url, randomBase64Url } from "../../collaboration/encoding";
import type { CollaborationDirectory, EncryptedWorkspaceEvent, VerifiedWorkspaceEvent } from "../../collaboration/model";
import { CloudflareD1Transport, RelayHttpError, fetchRecoveryVault } from "../../collaboration/cloudflareTransport";
import type { RemoteCommit, SyncReplicaPersistence, SyncReplicaState } from "../../collaboration/syncEngine";
import { CollaborationSyncEngine } from "../../collaboration/syncEngine";
import { mensajeAlDia, motivoDeRechazo } from "../pushOutcome";
import { conCerrojo, encolarEncadenado, posicionEnCadena } from "../chain";
import { revisarEsquema } from "../schemaGate";
import { openRecoveryVault, recoveryLookupId, sealRecoveryVault } from "../recovery";
import { aplicarRestauracion, type InstantaneaRemota } from "./restore";
import { marcaDeEncolado, vigilarVentana } from "../remoteWindow";
import { enlaceConocido, perfilParaEmparejar } from "./pairTarget";
import type { Profile, ProfileDocument } from "../../data/model";
import { mergeDocuments } from "../merge";
import { store } from "../../state/useStore";
import {
  clearPersonalSync,
  loadPersonalConfig,
  loadPersonalReplica,
  savePersonalConfig,
  savePersonalReplica,
  updatePersonalReplica
} from "./persistence";
import {
  createPairingLink,
  decodePairingBundle,
  encodePairingBundle,
  pairingTokenFromHash,
  projectPhoneDocument,
  recuperacionEnServidor,
  resolveRelayUrl
} from "./pure";
import type {
  PersonalDeviceRole,
  PersonalPairingBundle,
  PersonalReplicaRecord,
  PersonalSnapshotPayload,
  PersonalSyncConfig,
  PersonalSyncSnapshot
} from "./types";

const INITIAL_SNAPSHOT: PersonalSyncSnapshot = {
  phase: "disabled",
  configured: false,
  pending: 0,
  hydrated: false
};

interface SerializableSigningKeys {
  privateKey: CryptoKey;
  privateJwk: JsonWebKey;
  publicJwk: JsonWebKey;
}

async function generateSerializableSigningKeys(): Promise<SerializableSigningKeys> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  ) as CryptoKeyPair;
  const [privateJwk, publicJwk] = await Promise.all([
    crypto.subtle.exportKey("jwk", pair.privateKey),
    crypto.subtle.exportKey("jwk", pair.publicKey)
  ]);
  const privateKey = await crypto.subtle.importKey(
    "jwk",
    privateJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
  return { privateKey, privateJwk, publicJwk };
}

async function importSigningPrivateKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
}

function emptyReplica(config: Pick<PersonalSyncConfig, "capabilities" | "deviceId">, hydrated: boolean): PersonalReplicaRecord {
  return {
    id: config.capabilities.workspaceId,
    workspaceId: config.capabilities.workspaceId,
    cursor: 0,
    checkpoint: { acceptedEventIds: [], deviceHeads: {} },
    outbox: [],
    clock: { wallTime: 0, counter: 0, deviceId: config.deviceId },
    nextDeviceSequence: 1,
    lastQueuedUpdatedAt: 0,
    hydrated
  };
}

function safeRelayUrl(value: string): string {
  return resolveRelayUrl(value, {
    pageOrigin: window.location.origin,
    pageHref: window.location.href,
    desktop: window.flowTrackerDesktop?.isElectron === true,
    configuredSyncOrigin: __FLOWTRACKER_SYNC_ORIGIN__
  });
}

function comparableDocument(document: ProfileDocument): string {
  return JSON.stringify({ ...document, meta: { ...document.meta, updatedAt: 0 } });
}

class PersonalReplicaPersistence implements SyncReplicaPersistence {
  constructor(
    private readonly config: PersonalSyncConfig,
    private readonly applyRemote: (events: VerifiedWorkspaceEvent[]) => Promise<{ changed: boolean; sawPhone: boolean; limpio: boolean; hasta: number }>
  ) {}

  async load(workspaceId: string): Promise<SyncReplicaState> {
    const record = await loadPersonalReplica(workspaceId);
    if (!record) throw new Error("Este perfil no está conectado en este aparato.");
    return record;
  }

  async removeOutbox(workspaceId: string, eventIds: string[]): Promise<void> {
    await updatePersonalReplica(workspaceId, (record) => ({
      ...record,
      outbox: record.outbox.filter((event) => !eventIds.includes(event.eventId))
    }));
  }

  async commitRemote(commit: RemoteCommit): Promise<void> {
    const beforeRecord = await loadPersonalReplica(commit.workspaceId);
    if (!beforeRecord || beforeRecord.cursor !== commit.expectedCursor) throw new Error("Los datos cambiaron durante la sincronización. Inténtalo de nuevo.");
    const beforeDocumentUpdatedAt = store.getSnapshot().document.meta.updatedAt;
    const hadUnqueuedLocalChange = beforeDocumentUpdatedAt > beforeRecord.lastQueuedUpdatedAt;
    const applied = await this.applyRemote(commit.accepted);

    await updatePersonalReplica(commit.workspaceId, (record) => {
      if (record.cursor !== commit.expectedCursor) throw new Error("Los datos cambiaron durante la sincronización. Inténtalo de nuevo.");
      return {
        ...record,
        cursor: commit.cursor,
        checkpoint: commit.checkpoint,
        retry: commit.retry,
        hydrated: record.hydrated || ((this.config.role === "phone-capture" || record.restoring === true) && applied.changed),
        // Y10: sólo lo que escribió lo remoto, y sólo si nadie editó en medio.
        lastQueuedUpdatedAt: marcaDeEncolado(record.lastQueuedUpdatedAt, { ...applied, huboCambioSinEncolar: hadUnqueuedLocalChange })
      };
    });

    if (applied.sawPhone && this.config.role === "desktop" && this.config.pairingBundle) {
      this.config.pairingBundle = undefined;
      await savePersonalConfig(this.config);
    }
  }
}

export class PersonalSyncController {
  private snapshot: PersonalSyncSnapshot = INITIAL_SNAPSHOT;
  private listeners = new Set<() => void>();
  private initialized = false;
  private initialization: Promise<void> | null = null;
  private activeSync: Promise<void> | null = null;
  private setupInProgress = false;
  private interval?: number;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): PersonalSyncSnapshot => this.snapshot;

  private setSnapshot(next: PersonalSyncSnapshot) {
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }

  private async refresh(phase?: PersonalSyncSnapshot["phase"], message?: string) {
    if (this.setupInProgress) {
      this.setSnapshot({
        phase: phase ?? "pairing",
        configured: false,
        pending: 0,
        hydrated: false,
        message
      });
      return;
    }
    const config = await loadPersonalConfig();
    if (config?.pairingBundle && !config.pairingBundle.startsWith("z")) {
      try {
        config.pairingBundle = await encodePairingBundle(await decodePairingBundle(config.pairingBundle));
        await savePersonalConfig(config);
      } catch {
        // Keep the prior private link available as a copyable fallback if a
        // legacy bundle cannot be compacted on this runtime.
      }
    }
    const replica = config ? await loadPersonalReplica(config.capabilities.workspaceId) : undefined;
    this.setSnapshot(config ? {
      phase: phase ?? (navigator.onLine === false ? "offline" : "ready"),
      configured: true,
      role: config.role,
      profileName: config.profileName,
      pending: replica?.outbox.length ?? 0,
      hydrated: replica?.hydrated ?? false,
      lastSyncedAt: replica?.lastSyncedAt,
      message,
      pairingLink: config.pairingBundle ? createPairingLink(config.relayUrl, config.pairingBundle) : undefined,
      recoveryOnServer: recuperacionEnServidor(config)
    } : INITIAL_SNAPSHOT);
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initialization) return this.initialization;
    const initialize = (async () => {
      await this.refresh();
      window.addEventListener("online", this.handleOnline);
      document.addEventListener("visibilitychange", this.handleVisibility);
      this.interval = window.setInterval(() => {
        if (document.visibilityState === "visible" && navigator.onLine !== false) void this.syncNow().catch(() => {});
      }, 30_000);
      this.initialized = true;
      if (await loadPersonalConfig()) void this.syncNow().catch(() => {});
    })();
    this.initialization = initialize;
    try {
      await initialize;
    } finally {
      if (this.initialization === initialize) this.initialization = null;
    }
  }

  dispose(): void {
    window.removeEventListener("online", this.handleOnline);
    document.removeEventListener("visibilitychange", this.handleVisibility);
    if (this.interval) window.clearInterval(this.interval);
    this.initialized = false;
    this.initialization = null;
  }

  private handleOnline = () => { void this.syncNow().catch(() => {}); };
  private handleVisibility = () => {
    if (document.visibilityState === "visible" && navigator.onLine !== false) void this.syncNow().catch(() => {});
  };

  /** Devuelve el código de recuperación, UNA vez y sólo aquí.
   *
   *  La clave del espacio se importa no exportable, así que en cuanto nace no hay
   *  forma de volver a leerla: perder el equipo sin este código es perder todo lo
   *  que el relay guarda, para siempre (docs/sync/02-recuperacion.md). El código
   *  no se persiste en ninguna parte —si viviera junto al sobre, el sobre no
   *  protegería nada—: quien lo guarda es su dueño, fuera de la máquina. */
  async setupDesktop(profile: Profile, document: ProfileDocument, relayInput: string, provisioningSecret = ""): Promise<string> {
    if (profile.kind !== "personal") throw new Error("El registro desde el teléfono solo se activa en un perfil personal.");
    const relayUrl = safeRelayUrl(relayInput);
    this.setupInProgress = true;
    try {
      await this.refresh("pairing", "Preparando la conexión");

      const createdAt = Date.now();
      const personId = randomBase64Url(24);
      const desktopDeviceId = randomBase64Url(24);
      const phoneDeviceId = randomBase64Url(24);
      const [desktopKeys, phoneKeys] = await Promise.all([
        generateSerializableSigningKeys(),
        generateSerializableSigningKeys()
      ]);
      const rawWorkspaceKey = crypto.getRandomValues(new Uint8Array(32));
      const workspaceKey = await importWorkspaceKey(rawWorkspaceKey);
      const capabilities = generateRelayCapabilities();
      // Nace con la clave, no después: un espacio que ya tiene eventos no se puede
      // dotar de recuperación retroactivamente.
      const recoveryCode = generateRecoveryCode();
      const recoveryEnvelope = await createRecoveryEnvelope(rawWorkspaceKey, recoveryCode, capabilities.workspaceId, 1);
      const phoneCapabilities = { ...capabilities, adminToken: randomBase64Url(32) };
      const directory: CollaborationDirectory = {
        people: [{
          id: personId,
          displayName: profile.name,
          signingPublicKey: JSON.stringify(desktopKeys.publicJwk),
          createdAt
        }],
        devices: [
          {
            id: desktopDeviceId,
            personId,
            label: "Laptop personal",
            signingPublicKey: JSON.stringify(desktopKeys.publicJwk),
            encryptionPublicKey: "personal-sync-v1",
            authorizedAt: createdAt
          },
          {
            id: phoneDeviceId,
            personId,
            label: "Teléfono",
            signingPublicKey: JSON.stringify(phoneKeys.publicJwk),
            encryptionPublicKey: "personal-sync-v1",
            authorizedAt: createdAt
          }
        ],
        workspaces: [{
          id: capabilities.workspaceId,
          name: profile.name,
          kind: "personal",
          lifecycle: "active",
          currency: profile.currency,
          keyVersion: 1,
          createdAt,
          updatedAt: createdAt,
          memberships: [{ personId, role: "owner", addedAt: createdAt, addedByPersonId: personId }]
        }]
      };
      const signingPublicJwks = {
        [desktopDeviceId]: desktopKeys.publicJwk,
        [phoneDeviceId]: phoneKeys.publicJwk
      };
      const deviceRoles: Record<string, PersonalDeviceRole> = {
        [desktopDeviceId]: "desktop",
        [phoneDeviceId]: "phone-capture"
      };
      const bundle: PersonalPairingBundle = {
        protocol: 1,
        relayUrl,
        logicalProfileId: document.profileId,
        profileName: profile.name,
        personId,
        phoneDeviceId,
        capabilities: phoneCapabilities,
        rawWorkspaceKey: bytesToBase64Url(rawWorkspaceKey),
        signingPrivateJwk: phoneKeys.privateJwk,
        signingPublicJwks,
        directory,
        deviceRoles
      };
      const config: PersonalSyncConfig = {
        id: "active",
        protocol: 1,
        relayUrl,
        logicalProfileId: document.profileId,
        profileName: profile.name,
        personId,
        deviceId: desktopDeviceId,
        role: "desktop",
        capabilities,
        workspaceKey,
        signingPrivateKey: desktopKeys.privateKey,
        signingPublicJwks,
        directory,
        deviceRoles,
        recoveryEnvelope,
        pairingBundle: await encodePairingBundle(bundle)
      };

      const transport = new CloudflareD1Transport(relayUrl, capabilities);
      const hashes = await capabilityHashes(capabilities);
      const desktopProvision = window.flowTrackerDesktop?.provisionPersonalSync;
      if (desktopProvision) {
        const result = await desktopProvision({ relayUrl, workspace: hashes });
        if (!result.ok) throw new RelayHttpError(result.status, result.code, result.message);
      } else {
        if (!provisioningSecret.trim()) throw new Error("Ingresa el código de activación avanzada.");
        await transport.provision(hashes, provisioningSecret.trim());
      }
      /* El sobre también en el relay (Y6): perder esta laptop ya no es perder el
         sobre. Va cerrado con el código; el relay no lo puede abrir. Si el
         relay no lo acepta, la activación sigue y se dice. */
      let respaldoEnServidor = true;
      try {
        const vault = await sealRecoveryVault(recoveryCode, rawWorkspaceKey, {
          protocol: 1,
          relayUrl,
          logicalProfileId: document.profileId,
          profileName: profile.name,
          personId,
          deviceId: desktopDeviceId,
          capabilities,
          signingPrivateJwk: desktopKeys.privateJwk,
          signingPublicJwks,
          directory,
          deviceRoles
        });
        await transport.depositRecoveryVault(await recoveryLookupId(recoveryCode), vault);
      } catch {
        respaldoEnServidor = false;
      }
      config.recoveryVaultDeposited = respaldoEnServidor;
      await savePersonalConfig(config);
      await savePersonalReplica(emptyReplica(config, true));
      await this.queueCurrentDocument(config, true);
      await this.runSync(config);
      this.setupInProgress = false;
      await this.refresh("ready", respaldoEnServidor
        ? "Sincronización móvil activada."
        : "Sincronización móvil activada. El respaldo del código no se guardó en el servidor. Guarda el código.");
      return recoveryCode;
    } catch (error) {
      this.setupInProgress = false;
      throw error;
    }
  }

  /** Vuelve a ser el escritorio en un aparato nuevo, sólo con el código (Y6).
   *
   *  Pide la bóveda al relay por el hash del código, la abre, crea un perfil
   *  local para el libro y baja todo: los eventos del escritorio perdido son
   *  ahora los de este aparato, y la cadena sigue tras el último. */
  async restoreWithCode(code: string, relayInput = ""): Promise<void> {
    if (await loadPersonalConfig()) throw new Error("Este aparato ya tiene una sincronización activa. Desactívala antes de restaurar.");
    const relayUrl = safeRelayUrl(relayInput);
    await this.refresh("pairing", "Buscando el respaldo");
    try {
      const hallado = await fetchRecoveryVault(relayUrl, await recoveryLookupId(code));
      if (!hallado) throw new Error("No hay un respaldo para ese código. Revisa que esté completo. Si la conexión es de una versión anterior, exporta un respaldo desde el teléfono, en Ajustes › Respaldo.");
      const { rawWorkspaceKey, bundle } = await openRecoveryVault(hallado.vault, code);
      const perfil = store.createProfile(bundle.profileName, "personal");
      if (!perfil) throw new Error(store.getSnapshot().notice?.message ?? "No se pudo crear el perfil restaurado.");
      store.switchProfile(perfil.id);
      const config: PersonalSyncConfig = {
        id: "active",
        protocol: 1,
        relayUrl,
        logicalProfileId: bundle.logicalProfileId,
        localProfileId: perfil.id,
        profileName: bundle.profileName,
        personId: bundle.personId,
        deviceId: bundle.deviceId,
        role: "desktop",
        capabilities: bundle.capabilities,
        workspaceKey: await importWorkspaceKey(rawWorkspaceKey),
        signingPrivateKey: await importSigningPrivateKey(bundle.signingPrivateJwk),
        signingPublicJwks: bundle.signingPublicJwks,
        directory: bundle.directory,
        deviceRoles: bundle.deviceRoles as Record<string, PersonalDeviceRole>,
        recoveryEnvelope: await createRecoveryEnvelope(rawWorkspaceKey, code.trim(), bundle.capabilities.workspaceId, bundle.capabilities.currentKeyVersion),
        // La bóveda de la que se acaba de restaurar sigue en el relay: el mismo código vuelve a servir.
        recoveryVaultDeposited: true
      };
      await savePersonalConfig(config);
      await savePersonalReplica({ ...emptyReplica(config, false), restoring: true });
    } catch (error) {
      await this.refresh("error", error instanceof Error ? error.message : "No se pudo restaurar.");
      throw error;
    }
    await this.syncNow();
  }

  async acceptPairingHash(hash = window.location.hash): Promise<boolean> {
    const token = pairingTokenFromHash(hash);
    if (!token) return false;
    await this.refresh("pairing", "Conectando este teléfono");
    const bundle = await decodePairingBundle(token);
    const previa = await loadPersonalConfig();
    const limpiarEnlace = () => window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#captura`);
    const conocido = enlaceConocido(previa, await loadPersonalReplica(bundle.capabilities.workspaceId), bundle.capabilities.workspaceId);
    if (conocido === "computadora") {
      await this.refresh();
      throw new Error("Este enlace es para el teléfono. Esta computadora ya está conectada.");
    }
    if (conocido === "conectado") {
      limpiarEnlace();
      await this.syncNow();
      return true;
    }
    const relayUrl = safeRelayUrl(bundle.relayUrl);
    const workspaceKey = await importWorkspaceKey(base64UrlToBytes(bundle.rawWorkspaceKey));
    const signingPrivateKey = await importSigningPrivateKey(bundle.signingPrivateJwk);
    /* Y12: el libro no pisa en silencio lo que el teléfono ya tenía. Re-abrir
       el mismo enlace sigue en el perfil que ya lo recibió. */
    const localProfileId = previa?.capabilities.workspaceId === bundle.capabilities.workspaceId && previa.localProfileId
      ? previa.localProfileId
      : perfilParaEmparejar(store, bundle.profileName);
    if (store.getSnapshot().document.profileId !== localProfileId) store.switchProfile(localProfileId);
    const config: PersonalSyncConfig = {
      id: "active",
      protocol: 1,
      relayUrl,
      logicalProfileId: bundle.logicalProfileId,
      localProfileId,
      profileName: bundle.profileName,
      personId: bundle.personId,
      deviceId: bundle.phoneDeviceId,
      role: "phone-capture",
      capabilities: bundle.capabilities,
      workspaceKey,
      signingPrivateKey,
      signingPublicJwks: bundle.signingPublicJwks,
      directory: bundle.directory,
      deviceRoles: bundle.deviceRoles
    };
    await savePersonalConfig(config);
    await savePersonalReplica(emptyReplica(config, false));
    limpiarEnlace();
    await this.syncNow();
    return true;
  }

  async syncNow(): Promise<void> {
    if (this.activeSync) return this.activeSync;
    const run = this.executeSync().finally(() => {
      if (this.activeSync === run) this.activeSync = null;
    });
    this.activeSync = run;
    return run;
  }

  private async executeSync(): Promise<void> {
    const config = await loadPersonalConfig();
    if (!config) {
      await this.refresh();
      return;
    }
    let replica = await loadPersonalReplica(config.capabilities.workspaceId);
    if (!replica) throw new Error("Este perfil no está conectado en este aparato.");
    /* Lo que baja se funde en el perfil ABIERTO: con otro abierto, el libro
       caería en el equivocado (Y12). Antes del encolado, que un teléfono sin
       hidratar se salta. */
    if (config.localProfileId && store.getSnapshot().document.profileId !== config.localProfileId) {
      throw new Error(`Abre el perfil ${config.profileName} para sincronizarlo.`);
    }
    // Queue first, even offline. This makes a phone save visibly pending and protects it
    // in the encrypted outbox before any network retry is attempted.
    if (config.role === "desktop" || replica.hydrated) await this.queueCurrentDocument(config);
    if (navigator.onLine === false) {
      await this.refresh("offline", "Sin conexión. Los cambios quedan pendientes en este teléfono.");
      return;
    }
    await this.refresh("syncing", "Sincronizando cambios");
    try {
      await this.runSync(config);
      /* La restauración termina cuando el motor se puso al día: desde aquí el
         escritorio vuelve al camino normal y encadena tras su último evento. */
      if (replica.restoring) await updatePersonalReplica(config.capabilities.workspaceId, (record) => ({ ...record, restoring: false, hydrated: true }));
      replica = await loadPersonalReplica(config.capabilities.workspaceId);
      if (config.role === "phone-capture" && replica?.hydrated && replica.nextDeviceSequence === 1) {
        await this.queueCurrentDocument(config, true);
        await this.runSync(config);
      }
      const synced = await updatePersonalReplica(config.capabilities.workspaceId, (record) => ({ ...record, lastSyncedAt: Date.now() }));
      await this.refresh("ready", mensajeAlDia("Cambios al día.", synced.retry?.length ?? 0));
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo sincronizar.";
      await this.refresh("error", message);
      throw error;
    }
  }

  private async queueCurrentDocument(config: PersonalSyncConfig, force = false): Promise<void> {
    const current = store.getSnapshot();
    const activeProfile = current.registry.profiles.find((profile) => profile.id === current.registry.activeProfileId);
    /* El libro vive en un perfil concreto; sincronizar desde otro fundiría y
       subiría el equivocado. El teléfono no lo comprobaba (Y12). */
    const perfilDelLibro = config.localProfileId ?? (config.role === "desktop" ? config.logicalProfileId : undefined);
    if (perfilDelLibro && current.document.profileId !== perfilDelLibro) {
      throw new Error(`Abre el perfil ${config.profileName} para sincronizarlo.`);
    }
    if (activeProfile?.kind === "shared") throw new Error("El registro desde el teléfono no sincroniza perfiles compartidos.");
    const workspaceId = config.capabilities.workspaceId;
    const document: ProfileDocument = { ...current.document, profileId: config.logicalProfileId };
    const updatedAt = current.document.meta.updatedAt;
    // Y3: la posición en la cadena se toma y se avanza sin que otro encolado se cruce.
    await conCerrojo(`flowtracker-sync-${workspaceId}`, () => encolarEncadenado({
      leer: async () => {
        const replica = await loadPersonalReplica(workspaceId);
        if (!replica) throw new Error("Este perfil no está conectado en este aparato.");
        return replica;
      },
      posicion: (replica) => posicionEnCadena(replica, config.deviceId),
      preparar: async (replica, posicion) => {
        // Restaurando: lo de este aparato todavía es el perfil vacío; subirlo no.
        if (replica.restoring) return null;
        if (!force && updatedAt <= replica.lastQueuedUpdatedAt) return null;
        const stamp = tickStamp(replica.clock, Date.now());
        const eventId = randomBase64Url(24);
        const payload: PersonalSnapshotPayload = { protocol: 1, profileId: config.logicalProfileId, document };
        const encrypted = await encryptWorkspaceEvent({
          eventId,
          workspaceId,
          deviceId: config.deviceId,
          stamp,
          deviceSequence: posicion.nextDeviceSequence,
          ...(posicion.previousDeviceEventId ? { previousDeviceEventId: posicion.previousDeviceEventId } : {}),
          keyVersion: config.capabilities.currentKeyVersion,
          actorPersonId: config.personId,
          type: "entity.amend",
          payload
        }, config.workspaceKey, config.signingPrivateKey);
        return { encrypted, stamp, eventId };
      },
      aplicar: (record, { encrypted, stamp, eventId }) => ({
        ...record,
        outbox: [...record.outbox, encrypted],
        clock: stamp,
        nextDeviceSequence: encrypted.deviceSequence + 1,
        previousDeviceEventId: eventId,
        lastQueuedUpdatedAt: Math.max(record.lastQueuedUpdatedAt, updatedAt)
      }),
      guardar: (cambio) => updatePersonalReplica(workspaceId, cambio)
    }));
    await this.refresh(this.snapshot.phase);
  }

  private async runSync(config: PersonalSyncConfig): Promise<void> {
    const transport = new CloudflareD1Transport(config.relayUrl, config.capabilities);
    const publicKeys = new Map<string, CryptoKey>();
    const signingKey = async (deviceId: string): Promise<CryptoKey | null> => {
      const cached = publicKeys.get(deviceId);
      if (cached) return cached;
      const jwk = config.signingPublicJwks[deviceId];
      if (!jwk) return null;
      const imported = await importSigningPublicKey(jwk);
      publicKeys.set(deviceId, imported);
      return imported;
    };
    const persistence = new PersonalReplicaPersistence(config, (events) => this.applyRemoteEvents(config, events));
    const engine = new CollaborationSyncEngine(
      config.capabilities.workspaceId,
      config.deviceId,
      transport,
      persistence,
      () => config.directory,
      {
        signingKey,
        workspaceKey: async (keyVersion) => keyVersion === config.capabilities.currentKeyVersion ? config.workspaceKey : null
      }
    );
    /* Lo que el relay rechazó se dice como error: antes el libro dejaba de
       subir y la pantalla seguía «al día» (Y1). */
    const motivo = motivoDeRechazo(await engine.run());
    if (motivo) throw new Error(motivo);
  }

  private async applyRemoteEvents(
    config: PersonalSyncConfig,
    events: VerifiedWorkspaceEvent[]
  ): Promise<{ changed: boolean; sawPhone: boolean; limpio: boolean; hasta: number }> {
    let changed = false;
    let sawPhone = false;
    const ventana = vigilarVentana(() => store.getSnapshot().document.meta.updatedAt);
    /* El esquema (zod) llega con el primer lote remoto, no con la app: validar lo
       que viene de otro aparato es su único uso aquí. */
    const { isValidDocumentShape } = await import("../../data/schema");
    const alEntrar = await loadPersonalReplica(config.capabilities.workspaceId);
    if (config.role === "desktop" && alEntrar?.restoring) {
      const lote: InstantaneaRemota[] = [];
      for (const event of events) {
        if (event.type !== "entity.amend") continue;
        const role = event.deviceId === config.deviceId ? "desktop" : config.deviceRoles[event.deviceId];
        const payload = event.payload as Partial<PersonalSnapshotPayload>;
        if (!role || payload.protocol !== 1 || payload.profileId !== config.logicalProfileId || !revisarEsquema(payload.document, isValidDocumentShape)) continue;
        if (role === "phone-capture") sawPhone = true;
        lote.push({ deviceId: event.deviceId, role, stamp: event.stamp, document: payload.document as ProfileDocument });
      }
      ventana.antes();
      const restaurado = aplicarRestauracion(store, lote, alEntrar.hydrated);
      ventana.despues();
      return { changed: restaurado, sawPhone, ...ventana.cerrar() };
    }
    for (const event of events) {
      if (event.deviceId === config.deviceId || event.type !== "entity.amend") continue;
      const role = config.deviceRoles[event.deviceId];
      if (!role) continue;
      if (role === "phone-capture") sawPhone = true;
      const payload = event.payload as Partial<PersonalSnapshotPayload>;
      if (payload.protocol !== 1 || payload.profileId !== config.logicalProfileId || !revisarEsquema(payload.document, isValidDocumentShape)) continue;

      // La réplica se lee ANTES que el documento: tras un `await` el local puede haber cambiado (Y10).
      const replica = await loadPersonalReplica(config.capabilities.workspaceId);
      const local = store.getSnapshot().document;
      let remote = { ...payload.document, profileId: local.profileId };
      if (role === "phone-capture") remote = projectPhoneDocument(local, remote);
      if (config.role === "phone-capture" && !replica?.hydrated && role === "desktop") {
        ventana.antes();
        const reemplazado = store.replaceActive(remote);
        ventana.despues();
        if (!reemplazado) throw new Error(store.getSnapshot().notice?.message ?? "No se pudo preparar el perfil en el teléfono.");
        changed = true;
        continue;
      }
      const merged = mergeDocuments(local, remote);
      if (comparableDocument(merged) === comparableDocument(local)) continue;
      ventana.antes();
      const applied = role === "phone-capture" ? store.mergeRemoteMovements(remote) : store.mergeRemote(remote);
      ventana.despues();
      if (!applied) throw new Error(store.getSnapshot().notice?.message ?? "No se pudo aplicar un cambio de otro aparato.");
      changed = true;
    }
    return { changed, sawPhone, ...ventana.cerrar() };
  }

  async revokeRemoteAndDisable(): Promise<void> {
    const config = await loadPersonalConfig();
    if (!config) {
      await this.refresh();
      return;
    }
    if (config.role !== "desktop") throw new Error("La sincronización se retira desde la computadora que la creó.");
    if (navigator.onLine === false) {
      throw new Error("Conéctate a Internet para eliminar la copia del servidor.");
    }

    await this.refresh("syncing", "Desconectando el teléfono");
    try {
      await new CloudflareD1Transport(config.relayUrl, config.capabilities).deleteRemote();
    } catch (error) {
      if (!(error instanceof RelayHttpError && error.status === 404)) {
        const message = error instanceof Error ? error.message : "No se pudo eliminar la copia del servidor.";
        await this.refresh("error", `${message} La conexión se conserva.`);
        throw error;
      }
    }

    await clearPersonalSync();
    await this.refresh();
  }

  /** Test-only helper for authenticated envelopes without exposing stored secrets. */
  async inspectEnvelope(event: EncryptedWorkspaceEvent): Promise<PersonalSnapshotPayload | null> {
    const config = await loadPersonalConfig();
    if (!config) return null;
    const jwk = config.signingPublicJwks[event.deviceId];
    if (!jwk) return null;
    const verified = await verifyAndDecryptWorkspaceEvent<PersonalSnapshotPayload>(
      event,
      config.workspaceKey,
      await importSigningPublicKey(jwk)
    );
    return verified.payload;
  }
}

export const personalSync = new PersonalSyncController();
