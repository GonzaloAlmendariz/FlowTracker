/* El libro de la casa, en los dos teléfonos.
 *
 * El motor no se escribe aquí: `CollaborationSyncEngine` ya es genérico y esta
 * clase sólo lo cablea, igual que hace `PersonalSyncController`. Lo que cambia
 * es CÓMO se entra al espacio, y por eso existe este archivo en vez de una
 * bandera en el otro.
 *
 * El emparejamiento personal entrega un sobre con `rawWorkspaceKey` Y
 * `signingPrivateJwk`: la clave del espacio en claro y una clave privada de
 * firma. Está bien para que alguien empareje su propio teléfono consigo mismo.
 * Dárselo a otra persona la vuelve indistinguible de ti, firmando como tú, sin
 * revocación posible. Aquí cada quien nace con SU par de claves, la privada es
 * un `CryptoKey` no exportable que no sale de su aparato, y lo único que viaja
 * sellado —contra la clave pública de ESE dispositivo— es la clave del espacio.
 *
 * Límite conocido de esta primera versión: la sincronización actúa sobre el
 * documento ACTIVO, así que el libro de la casa se pone al día cuando estás
 * mirando la casa. Es el mismo límite que ya tiene el sync personal y se dice
 * en pantalla en vez de disimularlo.
 */

import { CollaborationSyncEngine, type RemoteCommit, type SyncReplicaPersistence, type SyncReplicaState } from "../../collaboration/syncEngine";
import { mensajeAlDia, motivoDeRechazo } from "../pushOutcome";
import { conCerrojo, encolarEncadenado, posicionEnCadena } from "../chain";
import { revisarEsquema } from "../schemaGate";
import { aplicarALaCasa } from "./applyHouse";
import { claveParaInvitar } from "./keyAtRest";
import { marcaDeEncolado, vigilarVentana } from "../remoteWindow";
import { CloudflareD1Transport } from "../../collaboration/cloudflareTransport";
import { capabilityHashes, generateRelayCapabilities, type RelayCapabilities } from "../../collaboration/capabilities";
import {
  createRecoveryEnvelope,
  encryptWorkspaceEvent,
  generateRecoveryCode,
  generateWorkspaceKeyBytes,
  importSigningPublicKey,
  importWorkspaceKey,
  openWithWorkspaceKey
} from "../../collaboration/crypto";
import { bytesToBase64Url, randomBase64Url } from "../../collaboration/encoding";
import { createHouseholdWorkspace, mintPersonIdentity } from "../../collaboration/identity";
import { tickStamp } from "../../collaboration/clock";
import type { CollaborationDirectory, VerifiedWorkspaceEvent } from "../../collaboration/model";
import type { Profile, ProfileDocument } from "../../data/model";
import { store } from "../../state/useStore";
import { HOUSEHOLD_CAPABILITIES_PURPOSE, createJoinRequest, grantHouseholdAccess, openHouseholdGrant, sealCapabilitiesForGuest } from "./invitation";
import { decodeGrantCode, decodeJoinCode, encodeGrantCode, encodeJoinCode } from "./pure";
import { matchPeopleByName, toLocalProfiles, toPeople, type PersonMap } from "./people";
import {
  loadHouseholdConfig,
  loadHouseholdReplica,
  saveHouseholdConfig,
  saveHouseholdReplica,
  updateHouseholdReplica
} from "./persistence";
import type { HouseholdSnapshotPayload, HouseholdSyncConfig, HouseholdSyncSnapshot } from "./types";


const emptyReplica = (workspaceId: string, deviceId: string) => ({
  id: workspaceId,
  workspaceId,
  cursor: 0,
  checkpoint: { acceptedEventIds: [], deviceHeads: {} },
  outbox: [],
  clock: { wallTime: 0, counter: 0, deviceId },
  nextDeviceSequence: 1,
  lastQueuedUpdatedAt: 0
});

class HouseholdReplicaPersistence implements SyncReplicaPersistence {
  constructor(
    private readonly applyRemote: (events: VerifiedWorkspaceEvent[]) => Promise<{ changed: boolean; limpio: boolean; hasta: number }>,
    /** La marca del documento de la CASA (no del perfil abierto). */
    private readonly marcaDeLaCasa: () => number
  ) {}

  async load(workspaceId: string): Promise<SyncReplicaState> {
    const record = await loadHouseholdReplica(workspaceId);
    if (!record) throw new Error("No existe una réplica local de la casa.");
    return record;
  }

  async removeOutbox(workspaceId: string, eventIds: string[]): Promise<void> {
    await updateHouseholdReplica(workspaceId, (record) => ({
      ...record,
      outbox: record.outbox.filter((event) => !eventIds.includes(event.eventId))
    }));
  }

  async commitRemote(commit: RemoteCommit): Promise<void> {
    const before = await loadHouseholdReplica(commit.workspaceId);
    if (!before || before.cursor !== commit.expectedCursor) throw new Error("La réplica de la casa cambió durante la sincronización.");
    const huboCambioSinEncolar = this.marcaDeLaCasa() > before.lastQueuedUpdatedAt;
    const applied = await this.applyRemote(commit.accepted);
    await updateHouseholdReplica(commit.workspaceId, (record) => {
      if (record.cursor !== commit.expectedCursor) throw new Error("La réplica de la casa cambió durante la sincronización.");
      /* Y12: lo que llegó de la pareja no se reenvía como si fuera propio
         (eco), salvo que alguien haya editado en medio (Y10). */
      return {
        ...record,
        cursor: commit.cursor,
        checkpoint: commit.checkpoint,
        retry: commit.retry,
        lastQueuedUpdatedAt: marcaDeEncolado(record.lastQueuedUpdatedAt, { ...applied, huboCambioSinEncolar })
      };
    });
  }
}

export class HouseholdSyncController {
  private listeners = new Set<(snapshot: HouseholdSyncSnapshot) => void>();
  private snapshot: HouseholdSyncSnapshot = { phase: "disabled" };
  /** Las claves de quien está entrando, entre que pide y le contestan. */
  private pendingJoin?: Awaited<ReturnType<typeof createJoinRequest>>;
  private activeSync: Promise<void> | null = null;

  subscribe(listener: (snapshot: HouseholdSyncSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  getSnapshot(): HouseholdSyncSnapshot { return this.snapshot; }

  private emit(next: Partial<HouseholdSyncSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...next };
    for (const listener of this.listeners) listener(this.snapshot);
  }

  /** Empareja a las personas de la casa con los perfiles de ESTE aparato.
   *
   *  Los perfiles candidatos son los que la casa local enlaza, que son
   *  exactamente las personas que la comparten. Se rehace cada vez que el
   *  directorio cambia —al admitir a alguien, al entrar— porque un mapa viejo
   *  es peor que ninguno: atribuye. */
  /** Le da cuerpo local a las personas de la casa que este aparato no conoce.
   *
   *  Sin esto, un gasto que Gonzalo pagó llega al teléfono de Rocco nombrando
   *  a una persona que allí no existe, y la casa lo cuenta como si nadie lo
   *  hubiera pagado. El perfil que se crea está marcado `remote`: es el cuerpo
   *  que el libro necesita, no un libro que se pueda abrir, y los
   *  conmutadores de espacio lo saltan. */
  private adoptPeople(unmatched: { id: string; displayName: string }[], sharedProfileId: string): PersonMap {
    const añadido: PersonMap = {};
    for (const person of unmatched) {
      const creado = store.createRemotePerson(person.displayName, sharedProfileId);
      if (creado) añadido[creado] = person.id;
    }
    return añadido;
  }

  private buildPersonMap(directory: CollaborationDirectory, sharedProfileId: string) {
    const registry = store.getSnapshot().registry;
    const casa = registry.profiles.find((profile) => profile.id === sharedProfileId);
    const locales = (casa?.linkedProfileIds ?? [])
      .map((id) => registry.profiles.find((profile) => profile.id === id))
      .filter((profile): profile is NonNullable<typeof profile> => Boolean(profile))
      .map((profile) => ({ id: profile.id, name: profile.name }));
    return matchPeopleByName(directory.people.map((person) => ({ id: person.id, displayName: person.displayName })), locales);
  }

  private membersOf(directory: CollaborationDirectory, workspaceId: string) {
    const workspace = directory.workspaces.find((w) => w.id === workspaceId);
    return (workspace?.memberships ?? [])
      .filter((membership) => membership.revokedAt == null)
      .map((membership) => ({
        personId: membership.personId,
        displayName: directory.people.find((person) => person.id === membership.personId)?.displayName ?? "Alguien",
        role: membership.role
      }));
  }

  async load(): Promise<HouseholdSyncSnapshot> {
    const config = await loadHouseholdConfig();
    if (!config) { this.emit({ phase: "disabled", message: undefined }); return this.snapshot; }
    const replica = await loadHouseholdReplica(config.capabilities.workspaceId);
    this.emit({
      phase: "ready",
      role: config.role,
      workspaceName: config.workspaceName,
      members: this.membersOf(config.directory, config.capabilities.workspaceId),
      lastSyncedAt: replica?.lastSyncedAt
    });
    return this.snapshot;
  }

  /** Acto 1 · El anfitrión crea el espacio de la casa. */
  async startHousehold(profile: Profile, document: ProfileDocument, relayUrl: string, provisioningSecret: string, displayName: string, myProfileId: string): Promise<string> {
    if (profile.kind !== "shared") throw new Error("Este espacio es para el libro de la casa, y este perfil no es compartido.");
    if (!displayName.trim()) throw new Error("Escribe tu nombre: es el que va a ver la otra persona.");
    if (!myProfileId) throw new Error("Elige cuál de tus perfiles eres tú en esta casa.");
    const now = Date.now();
    this.emit({ phase: "inviting", message: "Preparando el espacio de la casa…" });

    /* El nombre de la PERSONA, no el del espacio. Usar `profile.name` dejaba a
       los dos miembros llamándose «La casa» en la lista de quién está dentro. */
    const host = await mintPersonIdentity(displayName, "Este equipo", now);
    const rawWorkspaceKey = generateWorkspaceKeyBytes();
    const workspaceKey = await importWorkspaceKey(rawWorkspaceKey);
    const capabilities = generateRelayCapabilities();
    const workspace = createHouseholdWorkspace(profile.name, profile.currency, host.person.id, now, capabilities.workspaceId);
    // Nace con la clave de recuperación, no después: un espacio que ya tiene
    // eventos no se puede dotar de recuperación retroactivamente.
    const recoveryCode = generateRecoveryCode();
    const recoveryEnvelope = await createRecoveryEnvelope(rawWorkspaceKey, recoveryCode, capabilities.workspaceId, 1);

    const config: HouseholdSyncConfig = {
      id: "active",
      protocol: 1,
      relayUrl,
      sharedProfileId: document.profileId,
      workspaceName: profile.name,
      personId: host.person.id,
      deviceId: host.device.id,
      role: "host",
      capabilities,
      workspaceKey,
      signingPrivateKey: host.keys.signingPrivateKey,
      agreementPrivateKey: host.keys.agreementPrivateKey,
      directory: { people: [host.person], devices: [host.device], workspaces: [workspace] },
      personMap: { [myProfileId]: host.person.id },
      rawWorkspaceKey: bytesToBase64Url(rawWorkspaceKey),
      recoveryEnvelope,
      createdAt: now
    };

    const transport = new CloudflareD1Transport(relayUrl, capabilities);
    if (!provisioningSecret.trim()) throw new Error("Ingresa el código de activación avanzada.");
    await transport.provision(await capabilityHashes(capabilities), provisioningSecret.trim());

    await saveHouseholdConfig(config);
    await saveHouseholdReplica(emptyReplica(capabilities.workspaceId, host.device.id));
    await this.queueCurrentDocument(config, true);
    await this.syncNow();
    this.emit({ phase: "ready", role: "host", workspaceName: profile.name, members: this.membersOf(config.directory, capabilities.workspaceId), message: "La casa ya tiene su espacio cifrado." });
    return recoveryCode;
  }

  /** Acto 2 · Quien entra genera su código. Sus claves nacen aquí y la privada
   *  no sale de este aparato ni queriendo: es un `CryptoKey` no exportable. */
  async createJoinCode(displayName: string, deviceLabel: string): Promise<string> {
    this.emit({ phase: "joining", message: "Generando tu código…" });
    this.pendingJoin = await createJoinRequest(displayName, deviceLabel, Date.now());
    const code = await encodeJoinCode({ protocol: 1, request: this.pendingJoin.request });
    this.emit({ code, message: "Pásale este código a quien lleva la casa." });
    return code;
  }

  /** Acto 3 · El anfitrión admite a quien pidió entrar y le sella la clave. */
  async grantFromJoinCode(joinCode: string): Promise<string> {
    const config = await loadHouseholdConfig();
    if (!config || config.role !== "host") throw new Error("Sólo desde el aparato donde se creó el espacio se puede sumar a alguien.");
    const claveDelEspacio = await claveParaInvitar(config);
    if (!claveDelEspacio) throw new Error("Este aparato no guarda la clave con la que sellar la invitación.");
    const { request } = await decodeJoinCode(joinCode);
    const now = Date.now();

    const grant = await grantHouseholdAccess({
      request,
      directory: config.directory,
      workspaceId: config.capabilities.workspaceId,
      workspaceName: config.workspaceName,
      relayUrl: config.relayUrl,
      rawWorkspaceKey: claveDelEspacio,
      keyVersion: config.capabilities.currentKeyVersion,
      hostPersonId: config.personId,
      now
    });

    /* Los tokens del relay van cifrados bajo la clave del espacio: quien no
       pueda abrir la clave —o sea, cualquiera menos ese teléfono— tampoco los
       abre. En claro, interceptar el código bastaría para bajarse el cifrado
       del relay y empujarle basura. */
    const sealedCapabilities = await sealCapabilitiesForGuest(config.workspaceKey, config.capabilities);

    // El directorio con la persona nueva es ahora el bueno también aquí: si no
    // se guarda, este aparato no reconocerá lo que el otro firme.
    const emparejado = this.buildPersonMap(grant.directory, config.sharedProfileId);
    const ajenos = emparejado.unmatched.filter((person) => person.id !== config.personId);
    const adoptados = this.adoptPeople(ajenos, config.sharedProfileId);
    await saveHouseholdConfig({
      ...config,
      directory: grant.directory,
      // El mapa propio se conserva: el emparejamiento por nombre puede fallar
      // con el tuyo y perderlo sería dejar de reconocerte a ti mismo.
      personMap: { ...emparejado.map, ...adoptados, ...config.personMap },
      unmatchedPeople: []
    });
    this.emit({ members: this.membersOf(grant.directory, config.capabilities.workspaceId), unmatchedPeople: [] });
    /* El documento que salió al crear el espacio viajó antes de conocer a
       nadie, así que nombraba a la otra persona con un identificador de este
       aparato. Ahora que el mapa la conoce, se vuelve a empujar traducido.
       Estuvo a punto de irse por no matarlo ningún mutante; el mutante nunca
       se llegó a aplicar. Quitarlo de verdad deja la cuenta común con un
       titular que el otro aparato rechaza, y el sync se para. */
    const actualizado = await loadHouseholdConfig();
    if (actualizado) { await this.queueCurrentDocument(actualizado, true); await this.syncNow(); }
    return encodeGrantCode({ grant, sealedCapabilities, sharedProfileId: config.sharedProfileId });
  }

  /** Acto 4 · Quien entra abre la respuesta con la clave que nunca salió de aquí. */
  async acceptGrantCode(grantCode: string, localSharedProfileId: string | undefined, myProfileId: string): Promise<void> {
    if (!this.pendingJoin) throw new Error("Genera primero tu código para entrar, en este mismo aparato.");
    const envelope = await decodeGrantCode(grantCode);

    /* Quien entra NO tiene por qué haber creado la casa antes. Exigírselo
       invertía el sentido de la invitación: la casa ya existe, la creó el
       otro, y lo que hace éste es entrar. Gonzalo, 2026-09-20: «él desde su
       navegador lo abre y además de su perfil personal tiene el compartido
       también». Si no hay casa local, se crea aquí con el nombre que trae la
       invitación y con él dentro; su integrante es él mismo, y el otro
       aparece por el directorio. */
    let casaLocal = localSharedProfileId;
    if (!casaLocal) {
      const creada = store.createProfile(envelope.grant.workspaceName, "shared", [myProfileId]);
      if (!creada) throw new Error(store.getSnapshot().notice?.message ?? "No se pudo crear la casa en este aparato.");
      casaLocal = creada.id;
    }
    const rawWorkspaceKey = await openHouseholdGrant(envelope.grant, this.pendingJoin.deviceId, this.pendingJoin.keys);
    const workspaceKey = await importWorkspaceKey(rawWorkspaceKey);
    const capabilities = await openWithWorkspaceKey<RelayCapabilities>(
      workspaceKey, envelope.sealedCapabilities, HOUSEHOLD_CAPABILITIES_PURPOSE, envelope.grant.workspaceId
    );

    const config: HouseholdSyncConfig = {
      id: "active",
      protocol: 1,
      relayUrl: envelope.grant.relayUrl,
      /* EL PERFIL LOCAL, no el del anfitrión. Cada aparato tiene su propio
         identificador para la misma casa —son documentos distintos que se
         fusionan—, y guardar el ajeno hacía que todo lo que llegaba se
         descartara en silencio por no coincidir. Es el defecto que dejaba a
         Rocco con la casa vacía después de entrar sin un solo error. */
      sharedProfileId: casaLocal,
      workspaceName: envelope.grant.workspaceName,
      personId: this.pendingJoin.personId,
      deviceId: this.pendingJoin.deviceId,
      role: "member",
      capabilities,
      workspaceKey,
      signingPrivateKey: this.pendingJoin.keys.signingPrivateKey,
      agreementPrivateKey: this.pendingJoin.keys.agreementPrivateKey,
      directory: envelope.grant.directory,
      personMap: {},
      createdAt: Date.now()
    };
    /* El mapa se arma DESPUÉS del config porque necesita el directorio que
       acaba de llegar: sin él no se sabe a quién emparejar. */
    const emparejado = this.buildPersonMap(config.directory, casaLocal);
    const ajenos = emparejado.unmatched.filter((person) => person.id !== this.pendingJoin?.personId);
    config.personMap = { ...emparejado.map, ...this.adoptPeople(ajenos, casaLocal), [myProfileId]: this.pendingJoin.personId };
    config.unmatchedPeople = [];

    await saveHouseholdConfig(config);
    await saveHouseholdReplica(emptyReplica(capabilities.workspaceId, config.deviceId));
    this.pendingJoin = undefined;
    this.emit({ phase: "ready", role: "member", workspaceName: config.workspaceName, code: undefined, members: this.membersOf(config.directory, capabilities.workspaceId) });
    await this.syncNow();
  }

  async syncNow(): Promise<void> {
    if (this.activeSync) return this.activeSync;
    const run = this.execute().finally(() => { if (this.activeSync === run) this.activeSync = null; });
    this.activeSync = run;
    return run;
  }

  private async execute(): Promise<void> {
    const config = await loadHouseholdConfig();
    if (!config) return;
    if (navigator.onLine === false) {
      this.emit({ phase: "offline", message: "Sin conexión. Lo registrado aquí sale en cuanto vuelva." });
      return;
    }
    this.emit({ phase: "syncing", message: "Poniendo la casa al día…" });
    try {
      await this.queueCurrentDocument(config);
      await this.runEngine(config);
      const replica = await updateHouseholdReplica(config.capabilities.workspaceId, (record) => ({ ...record, lastSyncedAt: Date.now() }));
      this.emit({ phase: "ready", message: mensajeAlDia("La casa está al día.", replica.retry?.length ?? 0), lastSyncedAt: replica.lastSyncedAt });
    } catch (error) {
      this.emit({ phase: "error", message: error instanceof Error ? error.message : "No se pudo sincronizar la casa." });
      throw error;
    }
  }

  private async queueCurrentDocument(config: HouseholdSyncConfig, force = false): Promise<void> {
    const current = store.getSnapshot().document;
    /* Se sincroniza el documento ACTIVO, así que la casa se pone al día cuando
       estás mirando la casa. No se falsea: si estás en tu libro personal, no
       hay nada que empujar y se dice. */
    if (current.profileId !== config.sharedProfileId) return;
    const workspaceId = config.capabilities.workspaceId;
    const updatedAt = current.meta.updatedAt;
    // Sale con las personas de la casa, nunca con perfiles de este aparato.
    const payload: HouseholdSnapshotPayload = { protocol: 1, profileId: config.sharedProfileId, document: toPeople(current, config.personMap) };
    // Y3: la posición en la cadena se toma y se avanza sin que otro encolado se cruce.
    await conCerrojo(`flowtracker-sync-${workspaceId}`, () => encolarEncadenado({
      leer: async () => {
        const replica = await loadHouseholdReplica(workspaceId);
        if (!replica) throw new Error("No existe una réplica local de la casa.");
        return replica;
      },
      posicion: (replica) => posicionEnCadena(replica, config.deviceId),
      preparar: async (replica, posicion) => {
        if (!force && updatedAt <= replica.lastQueuedUpdatedAt) return null;
        const stamp = tickStamp(replica.clock, Date.now());
        const eventId = randomBase64Url(24);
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
        clock: stamp,
        outbox: [...record.outbox, encrypted],
        nextDeviceSequence: encrypted.deviceSequence + 1,
        previousDeviceEventId: eventId,
        lastQueuedUpdatedAt: Math.max(record.lastQueuedUpdatedAt, updatedAt)
      }),
      guardar: (cambio) => updateHouseholdReplica(workspaceId, cambio)
    }));
  }

  private async runEngine(config: HouseholdSyncConfig): Promise<void> {
    const transport = new CloudflareD1Transport(config.relayUrl, config.capabilities);
    const publicKeys = new Map<string, CryptoKey>();
    const signingKey = async (deviceId: string): Promise<CryptoKey | null> => {
      const cached = publicKeys.get(deviceId);
      if (cached) return cached;
      const device = config.directory.devices.find((candidate) => candidate.id === deviceId);
      if (!device) return null;
      const imported = await importSigningPublicKey(JSON.parse(device.signingPublicKey) as JsonWebKey);
      publicKeys.set(deviceId, imported);
      return imported;
    };
    const persistence = new HouseholdReplicaPersistence(
      (events) => this.applyRemoteEvents(config, events),
      () => store.documentOf(config.sharedProfileId)?.meta.updatedAt ?? 0
    );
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

  private async applyRemoteEvents(config: HouseholdSyncConfig, events: VerifiedWorkspaceEvent[]): Promise<{ changed: boolean; limpio: boolean; hasta: number }> {
    let changed = false;
    const ventana = vigilarVentana(() => store.documentOf(config.sharedProfileId)?.meta.updatedAt ?? 0);
    /* El esquema (zod) llega con el primer lote remoto, no con la app: validar lo
       que viene de otro aparato es su único uso aquí. */
    const { isValidDocumentShape } = await import("../../data/schema");
    for (const event of events) {
      if (event.deviceId === config.deviceId || event.type !== "entity.amend") continue;
      const payload = event.payload as Partial<HouseholdSnapshotPayload>;
      if (payload.protocol !== 1 || !revisarEsquema(payload.document, isValidDocumentShape)) continue;
      // El `profileId` local manda: cada casa tiene su propio identificador en
      // cada aparato, y el del otro no significa nada aquí.
      // Y entra traducido a los perfiles de ESTE aparato.
      const miembrosLocales = store.getSnapshot().registry.profiles
        .find((profile) => profile.id === config.sharedProfileId)?.linkedProfileIds ?? [];
      const traducido = toLocalProfiles(payload.document as ProfileDocument, config.personMap, miembrosLocales);
      /* Aunque la casa no sea el perfil abierto: saltarlo perdía el cambio,
         porque el cursor avanzaba igual (Y5). */
      ventana.antes();
      const resultado = aplicarALaCasa(store, config.sharedProfileId, traducido);
      ventana.despues();
      if (resultado === "aplicado") changed = true;
    }
    return { changed, ...ventana.cerrar() };
  }
}

export const householdSync = new HouseholdSyncController();
