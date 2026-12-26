// Tiny external store over the repository (ADR-0001/0003), consumed with React 19's
// useSyncExternalStore. No state library. Every mutation routes through boundary
// validation, stamps `updatedAt`, persists through the repository, and (best-effort)
// notifies other tabs. Deletes are tombstones (the sync substrate). Integrity guards
// live here: accounts with movements are archive-only, cards with debt can't be
// deleted, earmark reservations can't exceed a real balance.

import { seededBefore20261222, withSuggestedCategories } from "../data/categorySeeds";
import { refreshHouseholdLabels } from "../data/householdLabels";
import { deviceOwnerId, houseOf, sameName } from "../data/ownership";
import { ciclosDelAbono, cicloSugeridoDelAbono, firstInstallmentCycle, houseCycle, householdBackEvents, houseReturnables, houseWithExpense, memberCuotasMinor, nextDeposits, type HouseExpenseDraft, type HouseReturnable } from "../data/houseCycle";
import {
  SCHEMA_VERSION,
  demoDocument,
  normalizeTags,
  type Account,
  type Category,
  type CategoryGroup,
  type CategoryRule,
  MOVEMENT_COMMENT_MAX,
  type MovementComment,
  type RefundNotice,
  type Asset,
  type AssetKind,
  type HouseholdAgreement,
  type HouseholdPlanLine,
  type CreditCard,
  type ExpenseBehavior,
  type IncomeSource,
  type ExpenseMovement,
  type Movement,
  type Preferences,
  type Profile,
  type ProfileKind,
  type ProfileDocument,
  type Installments,
  type AgreementStage,
  type OpeningOverdue,
  type Junta,
  type Loan,
  type CardStatementRecord,
  type CategorySplit,
  type PastCardCycle,
  type PaymentInstrument,
  type RecurringRule,
  type Registry,
  type SavingsAllocation,
  type SavingsGoal,
  type Split
} from "../data/model";
import { dueAmountOf, groupLimitOn } from "../data/selectors";
import { backfillDocument, bootstrap, freshProfileDocument } from "../data/migrate";
import { withFreshStart, withoutFreshStart } from "../data/houseFreshStart";
import { LocalStorageAdapter, Repository, type StorageAdapter } from "../data/repository";
import { devolucionesConSuGasto } from "./storeRules";
import { retakenDocument, type RetakeInput } from "./retake";
import { planWithLine, withShareHistory } from "./houseVigencia";
import { validateAccountHolders, validateDocumentIntegrity, validateMovement, type MovementInput } from "../data/validate";
import { openingAlreadyHas } from "./savedBalance";
import { absorbedBy, accountBalance, overdueStatement, definedPayment, withPaymentsDefined, nextLoanDueDate, suggestedPaymentAccount, availableReal, cardCloseOf, cardCurrencies, cardDaysIn, cardDebt, cardStatementOf, dueDateForClose, statementGap, statementTotalAt, goalReserved, unrecordedGaps, householdAgreementsOf, householdCommonAccountId, isHouseAdvanceLeg, householdContributionCashEvents, householdPartOfLinked, loanBalance, loanDisbursement, loanHasPayments, loanReading, agreementReading, agreementOverdrawn, agreementSources, isDebtMove, cardOpeningDebtForCurrency, checkpointAt, movementCurrency, normalizeForMatch, type KnownCashEvent, loanOverpaidBy } from "../data/selectors";
import { addDays, addMonths, dayInMonthOf, compareISO, financialMonthKeyOf, financialMonthRange, isValidISODate, monthKeyOf, peruDateOf, porMomento, todayISO } from "../data/dates";
import { JUNTA_MAX_CUOTAS, isJuntaLeg, juntaBalance, juntaById, juntaCloseId, juntaCuotaLabel, juntaHasMovements, juntaReading, juntaReceipts } from "../data/juntas";
import { HOUSE_GROUP_ID } from "../data/groupPlan";
import { currentCycleKey, scheduledLimit, withGroupLimit, type LimitOptions } from "../data/limits";
import { formatMoney, type Minor } from "../data/money";
import { capturaDelGasto, idParaAnotar } from "../data/captures";
import { dayMonthLabel, dayMonthMaybeYear, sinPuntoFinal } from "../data/format";
import { contenidoCompartido, mergeDocuments } from "../sync/merge";
import { ahora } from "../lib/reloj";
import { marcarCambios } from "../sync/camposMarcados";
import { repararDocumento } from "../sync/reparar";
import { alinearConLaCasa, gastosQueVuelven, type CambioDeLaCasa } from "../sync/household/alinear";
import { EMERGENCY_BACKUP_SCHEMA, type EmergencyBackup } from "../data/emergencyBackup";
import { idDerivado } from "../data/derivedId";
import { houseSaldo, type SaldoDestino } from "../data/houseSaldo";
import { withSaldoDestino } from "./houseSaldo";
import { leerArchivoDeEmergencia } from "../data/emergencyRestore";
import { anchoredDebts, startedOver, type Debts } from "./startOver";
import { absorberCambios, conservarIngresos, invertirHacia } from "./undoInverse";
import { volverSinTocarLaCasa } from "../sync/household/volverSinCasa";
import {
  HOUSEHOLD_ADVANCE_CATEGORY_ID,
  HOUSEHOLD_ADVANCE_GROUP_ID,
  accountInUse,
  instrumentInUse,
  isBlankProfile,
  categoryInUse,
  clearPlanAmounts,
  mergeCategoryDoc,
  sinReabrirElFijo,
  dependientesVivos,
  editRecurringRule,
  goalBackingIntegrityError,
  goalReturnPlan,
  conFilaFija,
  householdAdvanceCategory,
  householdAdvanceGroup,
  idsQueUsa,
  mediumOf,
  normalizeGoalOwnership,
  prepareDocument,
  sinNombreViejo,
  tombstone,
  yaEliminado
} from "./storeRules";
import { recortar } from "../lib/letras";
import { conLoQueLlegoTarde, llegoTarde, type LlegoTarde } from "../data/llegoTarde";

export interface StoreNotice {
  kind: "quota" | "quarantine" | "blocked" | "info";
  message: string;
}

export interface StoreSnapshot {
  registry: Registry;
  document: ProfileDocument;
  notice: StoreNotice | null;
  canUndo: boolean;
}

const now = ahora;
/** Un error por un registro que otro aparato ya eliminó: qué pasó y qué hacer. */
const yaNoExiste = (cosa: string, verbo = "existe") => `${cosa} ya no ${verbo}. Pudo eliminarse en otro aparato. Vuelve a la lista para ver los cambios.`;
const tieneSaldoDesde = ({ name, openingAsOf }: { name: string; openingAsOf: string }) => `${name} tiene saldo desde el ${sinPuntoFinal(dayMonthLabel(openingAsOf))}. Elige esa fecha o una posterior.`;

const CASA_CERRADA = "Ya no formas parte de esta casa: solo puedes ver lo registrado. Para volver necesitas otra invitación.";
/* ~48 KB de `data:` URL: una foto cuadrada de 128 px en JPEG cabe de sobra, y
   el registro completo sigue siendo pequeño con varios espacios. */
const AVATAR_MAX_CHARS = 160_000; // por debajo del FOTO_MAX del servidor (200 000)

export const FULL_BACKUP_SCHEMA = "flowtracker.full-backup";

export interface FullBackup {
  schema: typeof FULL_BACKUP_SCHEMA;
  schemaVersion: number;
  exportedAt: string;
  registry: Registry;
  profiles: Record<string, ProfileDocument>;
}

/** Un archivo ya revisado: se puede restaurar, y todavía no se ha escrito nada. */
export interface RestorePlan {
  backup: FullBackup;
  /** Los libros que trae, listos para escribir. */
  documents: ProfileDocument[];
  /** Lo que no se pudo leer de un archivo de emergencia, en palabras. */
  missing?: string;
}

const uid = (p: string) => `${p}-${now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

const makeChannel = (): BroadcastChannel | null => {
  try {
    // Cross-tab sync is a browser concern; skip it under Node/tests (no window).
    return typeof window !== "undefined" && typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("flowtracker.sync") : null;
  } catch {
    return null;
  }
};

interface CommitOpts {
  registry?: Registry;
  pushUndo?: boolean;
  clearUndo?: boolean;
  notice?: StoreNotice | null;
  /** Lo que se guarda llegó de otro aparato: ya trae sus marcas por campo, y lo
   *  que cambió entra también en las fotos del deshacer (ver `absorberEnFotos`). */
  remote?: boolean;
  /** El OTRO libro que este acto tocó, como estaba antes. Deshacer lo devuelve
   *  junto con el activo: un acto de la casa vive en dos libros y volver a
   *  medias rompe el invariante de la caja. */
  undoCompanion?: ProfileDocument;
  /** El otro libro del acto: se escribe primero, y si el activo falla vuelve a `base`. */
  companero?: { next: ProfileDocument; base: ProfileDocument };
}

/** Idéntico a como lo sembró la app: ni un movimiento, ni un ajuste, ni el nombre.
 *  Que esté pendiente la pregunta de cuánta plata hay (`firstSteps`), o que se
 *  haya dejado para después, no lo estrena: la app la pone sola. */
function sinEstrenar(profile: Profile, document: ProfileDocument): boolean {
  const sembrado = freshProfileDocument(profile.createdAt, peruDateOf(profile.createdAt));
  const sinMeta = (d: ProfileDocument) => {
    const { firstSteps: _pregunta, updatedAt: _u, fieldUpdatedAt: _f, ...preferences } = d.preferences as ProfileDocument["preferences"] & { firstSteps?: unknown };
    return JSON.stringify({ ...d, preferences, meta: null });
  };
  // También como se sembraba antes: un aparato que quedó sin usar con las categorías viejas.
  const igualA = (d: ProfileDocument) => sinMeta(document) === sinMeta(d);
  return JSON.stringify(profile) === JSON.stringify(sembrado.profile)
    && (igualA(sembrado.document) || igualA({ ...sembrado.document, ...seededBefore20261222(profile.createdAt) }));
}

/** La cuenta común vista desde el libro de una persona, para pasar dinero entre los dos. */
export interface HouseTransfer {
  houseId: string;
  houseName: string;
  account: { id: string; name: string; currency: string };
  returns: (HouseReturnable & { accountId?: string; /** Con qué se pagó, en el libro de quien pagó. */ paidWith?: string; emoji?: string })[];
}

export class FlowStore {
  private repo: Repository;
  private snapshot: StoreSnapshot;
  private listeners = new Set<() => void>();
  private undoStack: ProfileDocument[] = [];
  /* Una marca por entrada de la pila: el «Deshacer» de un aviso guarda la de
     SU acción y sólo deshace si sigue arriba (E7). */
  private undoTokens: number[] = [];
  private undoSerial = 0;
  /* Un acto de la casa vive en DOS libros, así que deshacerlo tiene que
     devolver los dos. `undo()` restauraba sólo el activo y el acto volvía a
     medias: la caja con el gasto y sin su reposición, o al revés, que es
     justo el invariante que ADR-0009 protege. El acompañante se guarda en
     paralelo a la pila y se restaura con ella. */
  private undoCompanions: Array<ProfileDocument | undefined> = [];
  private channel: BroadcastChannel | null;

  constructor(adapter: StorageAdapter = new LocalStorageAdapter()) {
    this.repo = new Repository(adapter);
    this.repo.completarActo();
    const boot = bootstrap(this.repo, now(), todayISO());
    this.snapshot = {
      registry: boot.registry,
      document: this.withFreshHouseLabels(boot.document),
      notice: null,
      canUndo: false
    };
    this.channel = makeChannel();
    if (this.channel) this.channel.onmessage = (e) => this.onRemoteChange(e.data);
    /* Otra pestaña puede haber escrito el registro después de que ésta lo
       cargó: guardar el nuestro tal cual dejaba huérfano el perfil que la otra
       acababa de crear (E4). Se conservan los perfiles del disco que esta
       pestaña nunca conoció; los que conocía y quitó siguen quitados. Y toda
       escritura se avisa a las demás pestañas. */
    const guardarRegistro = this.repo.saveRegistry.bind(this.repo);
    this.repo.saveRegistry = (registry: Registry) => {
      const conocidos = new Set(this.snapshot.registry.profiles.map((p) => p.id));
      const nuevos = new Set(registry.profiles.map((p) => p.id));
      const ajenos = (this.repo.loadRegistry()?.profiles ?? []).filter((p) => !conocidos.has(p.id) && !nuevos.has(p.id));
      const result = guardarRegistro(ajenos.length ? { ...registry, profiles: [...registry.profiles, ...ajenos] } : registry);
      if (result.ok) this.broadcastRegistry();
      return result;
    };
    const guardarPerfil = this.repo.saveProfile.bind(this.repo);
    this.repo.saveProfile = (document: ProfileDocument) => {
      const result = guardarPerfil(document);
      if (result.ok && document.profileId !== this.snapshot.document.profileId) this.broadcast(document.profileId, document.meta.updatedAt);
      return result;
    };
  }

  /* Si otra pestaña escribió ESTE libro después de que ésta lo cargó, lo
     que se va a guardar se funde con lo del disco (registro a registro, por
     fecha) en vez de pisarlo: lo nuevo de aquí gana por ser más reciente, y
     lo que la otra escribió entra (E4). */
  private fundirConDisco(document: ProfileDocument): ProfileDocument {
    if (document.profileId !== this.snapshot.document.profileId) return document;
    const disco = this.repo.loadProfile(document.profileId);
    if (!disco || disco.meta.updatedAt <= this.snapshot.document.meta.updatedAt) return document;
    return mergeDocuments(document, disco);
  }

  private broadcastRegistry() {
    try {
      this.channel?.postMessage({ registry: true });
    } catch {
      /* channel closed; ignore */
    }
  }

  /* Un libro personal guarda el NOMBRE de la categoría de la casa en cada
     pierna de un gasto de la casa; si en la casa se renombró, aquí se pone al
     día al abrirlo (ver data/householdLabels.ts). Sólo escribe si cambió algo. */
  private withFreshHouseLabels(doc: ProfileDocument): ProfileDocument {
    const houses = new Set(doc.movements.map((movement) => movement.forHousehold?.profileId).filter((id): id is string => Boolean(id) && id !== doc.profileId));
    let current = doc;
    for (const houseId of houses) {
      const house = this.repo.loadProfile(houseId);
      if (!house) continue;
      const fresh = refreshHouseholdLabels(current, house, now());
      if (fresh) current = fresh;
    }
    if (current === doc) return doc;
    const stamped: ProfileDocument = { ...marcarCambios(doc, current), meta: { updatedAt: now(), schemaVersion: SCHEMA_VERSION } };
    return this.repo.saveProfile(stamped).ok ? stamped : doc;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): StoreSnapshot => this.snapshot;

  /* La pantalla escucha aparte: es lo único que puede esperar un cuadro. La
     cuenta y lo demás se enteran siempre en el acto, así que un gasto guardado
     justo antes de salir de la app sube igual. */
  private screens = new Set<() => void>();
  private holdingScreens = false;
  private screensPending = false;
  /** El próximo aviso a la pantalla lo causa la persona, aquí, y no otro aparato. */
  private cambioPropio = false;
  /** Quien dibuja un cambio propio (lib/movimiento.ts). Sin él se avisa y ya. */
  alCambiarAqui: ((dibujar: () => void, trasLaHoja: boolean) => void) | null = null;

  subscribeScreen = (listener: () => void): (() => void) => {
    this.screens.add(listener);
    return () => this.screens.delete(listener);
  };

  /** Escribe ya y deja el aviso a la pantalla para `releaseScreens()`: guardar
   *  tarda 8 ms y recalcular las vistas, medio segundo (VEL-11). */
  holdScreens<T>(write: () => T): T {
    this.holdingScreens = true;
    try { return write(); } finally { this.holdingScreens = false; }
  }

  releaseScreens(): void {
    if (this.screensPending) this.emitScreens(true);
  }

  private emitScreens(trasLaHoja = false) {
    this.screensPending = false;
    const propio = this.cambioPropio;
    this.cambioPropio = false;
    const avisar = () => { for (const l of this.screens) l(); };
    if (propio && this.alCambiarAqui) this.alCambiarAqui(avisar, trasLaHoja);
    else avisar();
  }

  private emit() {
    for (const l of this.listeners) l();
    if (this.holdingScreens) this.screensPending = true;
    else this.emitScreens();
  }

  private broadcast(profileId: string, updatedAt: number) {
    try {
      this.channel?.postMessage({ profileId, updatedAt });
    } catch {
      /* channel closed; ignore */
    }
  }

  // Another tab wrote the active profile: reload from storage if it's newer.
  private onRemoteChange(data: { profileId?: string; updatedAt?: number; registry?: boolean }, intento = 0) {
    if (data?.registry) {
      // Otra pestaña cambió el registro: se relee (perfiles nuevos, nombres, fotos).
      const registry = this.repo.loadRegistry();
      /* Cada pestaña sigue en su perfil. Sin leerlo cuando la otra estaba en
         otro, al guardar aquí volvía el nombre o la foto de antes. */
      const activeProfileId = this.snapshot.registry.activeProfileId;
      if (registry?.profiles.some((profile) => profile.id === activeProfileId)) {
        this.snapshot = { ...this.snapshot, registry: { ...registry, activeProfileId } };
        this.emit();
      }
      return;
    }
    if (!data || data.updatedAt == null) return;
    if (data.profileId !== this.snapshot.document.profileId) {
      // Deshacer aquí un acto de la casa devolvería ese otro libro a su foto, sin lo que la otra pestaña acaba de guardar.
      if (this.undoCompanions.some((document) => document?.profileId === data.profileId) || this.undoStack.some((document) => document.profileId === data.profileId)) {
        this.clearUndoState();
        this.snapshot = { ...this.snapshot, canUndo: false };
        this.emit();
      }
      return;
    }
    if (data.updatedAt <= this.snapshot.document.meta.updatedAt) return;
    const doc = this.repo.loadProfile(data.profileId);
    /* El aviso puede llegar antes que el dato: el navegador tarda en mostrarle a
       esta ventana lo que guardó la otra. Se vuelve a leer, y no siempre. */
    if ((!doc || doc.meta.updatedAt < data.updatedAt) && intento < 3) setTimeout(() => this.onRemoteChange(data, intento + 1), 60 * 4 ** intento);
    if (!doc || doc.meta.updatedAt <= this.snapshot.document.meta.updatedAt) return;
    this.clearUndoState();
    this.snapshot = { ...this.snapshot, document: doc, canUndo: false };
    this.cambioPropio = false;
    this.emit();
  }

  private writeFailureNotice(write: { ok: boolean; quota?: boolean }): StoreNotice {
    return {
      kind: "quota",
      message: write.quota
        ? "No hay espacio de almacenamiento. Los cambios no se guardaron."
        : "No se pudo guardar en este navegador."
    };
  }

  // Failure changes only the immediately-readable notice. It deliberately does not
  // emit: subscribers, undo state and the broadcast channel must not observe a commit.
  private reportWriteFailure(write: { ok: boolean; quota?: boolean }): false {
    this.snapshot = { ...this.snapshot, notice: this.writeFailureNotice(write) };
    return false;
  }

  private commit(escrito: ProfileDocument, opts: CommitOpts = {}): boolean {
    const document = opts.remote || escrito.profileId !== this.snapshot.document.profileId ? escrito : withPaymentsDefined(this.snapshot.document, escrito, now());
    const registry = opts.registry ?? this.snapshot.registry;
    if (!opts.remote && this.houseClosed(document.profileId)
      // El tema, la foto o de quién es el aparato no son cosa de la casa.
      && (document.profileId !== this.snapshot.document.profileId || contenidoCompartido(document) !== contenidoCompartido(this.snapshot.document))) return this.reject(CASA_CERRADA, "blocked");
    const antes = this.snapshot.document;
    const marcado = opts.remote || antes.profileId !== document.profileId ? document : marcarCambios(antes, document);
    const stamped: ProfileDocument = { ...this.fundirConDisco(marcado), meta: { updatedAt: now(), schemaVersion: SCHEMA_VERSION } };
    const { companero } = opts;
    const write = companero
      ? this.repo.enUnActo(companero.next, [stamped], () => {
        const primero = this.repo.saveProfile(companero.next);
        if (!primero.ok) return primero;
        const segundo = this.repo.saveProfile(stamped);
        if (!segundo.ok) this.repo.saveProfile(companero.base);
        return segundo;
      })
      : this.repo.saveProfile(stamped);
    if (!write.ok) return this.reportWriteFailure(write);

    if (opts.registry !== undefined && registry !== this.snapshot.registry) {
      const registryWrite = this.repo.saveRegistry(registry);
      if (!registryWrite.ok) {
        if (stamped.profileId === this.snapshot.document.profileId) this.repo.saveProfile(this.snapshot.document);
        else this.repo.removeProfile(stamped.profileId);
        return this.reportWriteFailure(registryWrite);
      }
    }

    /* Una preferencia (tema, día de inicio, tipo de cambio) no se deshace: entra
       en las fotos, o deshacer un gasto la devolvía a la de antes. */
    if (opts.remote || opts.pushUndo === false) this.absorberEnFotos(antes, stamped);
    if (opts.clearUndo) this.clearUndoState();
    else if (opts.pushUndo !== false) {
      this.undoStack.push(this.snapshot.document);
      this.undoCompanions.push(opts.undoCompanion);
      this.undoTokens.push(++this.undoSerial);
      if (this.undoStack.length > 25) { this.undoStack.shift(); this.undoCompanions.shift(); this.undoTokens.shift(); }
    }
    const notice: StoreNotice | null =
      opts.notice !== undefined
        ? opts.notice
        : null;
    this.snapshot = {
      registry,
      document: stamped,
      notice,
      canUndo: this.undoStack.length > 0
    };
    this.cambioPropio = !opts.remote && opts.pushUndo !== false && antes.profileId === stamped.profileId;
    this.emit();
    this.broadcast(stamped.profileId, stamped.meta.updatedAt);
    return true;
  }

  /* Un acto que vive en DOS libros (ADR-0009) se escribe como una sola
     transacción: el libro ajeno primero y el activo al final, para que si el
     activo falla se pueda devolver el ajeno —mejor ningún libro que medio acto—,
     y con el ajeno como acompañante del deshacer, para que ⌘Z devuelva los dos.
     Sin libro ajeno (vive en otro aparato) es una escritura normal. Era el mismo
     bloque copiado en cinco escritores (X1). */
  private commitAct(activeNext: ProfileDocument, other: { next: ProfileDocument; base: ProfileDocument } | undefined, at: number): boolean {
    if (!other) return this.commit(activeNext);
    /* A una casa cerrada no se le anota nada nuevo; lo TUYO que ya estaba se
       puede borrar o corregir, y la copia de aquí lo acompaña para seguir
       cuadrando. A la otra persona no le llega: esa copia no se sube. */
    if (this.houseClosed(other.next.profileId) && other.next.movements.length > other.base.movements.length) return this.reject(CASA_CERRADA, "blocked");
    const next: ProfileDocument = { ...marcarCambios(other.base, other.next), meta: { updatedAt: at, schemaVersion: SCHEMA_VERSION } };
    return this.commit(activeNext, { undoCompanion: other.base, companero: { next, base: other.base } });
  }

  /** Si un gasto o aporte de la casa se escribe también en ella. Tras salir de la
   *  casa, el cambio queda solo en tu perfil. */
  houseIsOpen(movementId: string): boolean {
    const { document, registry } = this.snapshot;
    const linkId = document.movements.find((m) => m.id === movementId)?.linkId;
    const house = registry.profiles.find((profile) => profile.kind === "shared" && (profile.id === document.profileId
      || this.documentOf(profile.id)?.movements.some((m) => m.id === movementId || (linkId != null && m.linkId === linkId))));
    return !house || house.detachedAt == null;
  }

  /** ¿Es una casa de la que ya no formas parte? Se mira, no se escribe. */
  private houseClosed(profileId: string): boolean {
    return this.snapshot.registry.profiles.find((profile) => profile.id === profileId)?.detachedAt != null;
  }

  /* Deshacer vuelve a una FOTO del libro. Lo que llegó de la otra persona
     después de esa foto no estaba en ella, así que deshacer un gasto propio
     borraba también el que ella acababa de registrar. Cada registro que trae la
     sincronización entra en las fotos tal como llegó: deshacer sólo deshace lo
     de este aparato. */
  private absorberEnFotos(antes: ProfileDocument, despues: ProfileDocument): void {
    if (antes.profileId !== despues.profileId || !this.undoStack.length) return;
    const poner = (foto: ProfileDocument): ProfileDocument => absorberCambios(foto, antes, despues);
    this.undoStack = this.undoStack.map((foto) => (foto.profileId === despues.profileId ? poner(foto) : foto));
    this.undoCompanions = this.undoCompanions.map((foto) => (foto?.profileId === despues.profileId ? poner(foto) : foto));
  }

  private setNotice(notice: StoreNotice | null) {
    this.snapshot = { ...this.snapshot, notice };
    this.emit();
  }
  clearNotice() {
    if (this.snapshot.notice) this.setNotice(null);
  }

  /** Las categorías vivas del libro de la casa, leídas desde un perfil personal.
   *
   *  Un gasto de la casa se clasifica en el libro de la CASA, y ahí viven sus
   *  categorías: «Antonia», «Limpieza», las que ellos inventen. La pantalla
   *  ofrecía las del perfil personal porque es donde uno está parado, y mandaba
   *  ese id al libro compartido: en cuanto los dos libros dejaban de compartir
   *  ids semilla, el adelanto se rechazaba entero con «La categoría no existe».
   *  Medido en el navegador el 2026-09-19 — era imposible registrar un gasto de
   *  la casa pagado con débito.
   *
   *  Sólo lectura y sólo categorías: no expone saldos, cuentas ni movimientos
   *  ajenos, así que no abre nada que ADR-0005 cierre. */
  /** Tu depósito a la casa cuando nadie ha dicho qué día se hace: no tiene fecha en
   *  la que restarlo de lo disponible, así que se dice aparte. */
  undatedHouseDeposit(today: string, currency = "PEN"): Minor {
    const registry = this.snapshot.registry;
    const active = registry.profiles.find((profile) => profile.id === registry.activeProfileId);
    const shared = active?.kind === "personal" ? houseOf(registry, active.id) : undefined;
    const house = shared && this.repo.loadProfile(shared.id);
    if (!active || !shared || !house || householdAgreementsOf(house).some((row) => row.profileId === active.id && row.contributionDay)) return 0;
    return nextDeposits(house, shared.linkedProfileIds ?? [], today, currency).find(({ row }) => row.profileId === active.id)?.amountMinor ?? 0;
  }

  /** Tus abonos acordados a la casa como salidas conocidas de TU caja. El acuerdo
   *  vive en el libro compartido; sólo se lee de él el día y el monto. */
  householdCashEvents(fromDate: string, horizonDays: number, currency: string, /** Con este gasto tuyo encima, antes de guardarlo. */ con?: HouseExpenseDraft,
    /** De quién. Sin decirlo, del perfil personal abierto. */ personId?: string): KnownCashEvent[] {
    const registry = this.snapshot.registry;
    const active = registry.profiles.find((profile) => profile.id === (personId ?? registry.activeProfileId));
    if (active?.kind !== "personal") return [];
    const shared = houseOf(registry, active.id);
    if (!shared) return [];
    const guardada = this.snapshot.document.profileId === shared.id ? this.snapshot.document : this.repo.loadProfile(shared.id);
    if (!guardada) return [];
    const members = shared.linkedProfileIds ?? [];
    const sharedDoc = con ? houseWithExpense(guardada, active.id, members, con, currency) : guardada;
    const startDay = sharedDoc.preferences.startDayOfMonth ?? 1;
    /* El monto de cada abono sigue la regla de la casa (2026-09-26): su parte
       menos lo que ya puso de su bolsillo desde el abono anterior. Sin esto la
       proyección personal restaba el abono entero y lo adelantado dos veces. */
    const abonos = householdContributionCashEvents(sharedDoc, active.id, members, fromDate, horizonDays, currency, shared.name.trim() || "la casa")
      .map((event) => {
        const row = houseCycle(sharedDoc, financialMonthKeyOf(event.date, startDay), members, fromDate, currency).members.find((member) => member.profileId === active.id);
        /* `pendingMinor` y no `toDepositMinor`: pasado su día y ya con un depósito,
           lo que se gaste de más va al ciclo siguiente, igual que en la casa. */
        return row ? { ...event, amountMinor: row.pendingMinor } : event;
      })
      .filter((event) => event.amountMinor > 0);
    /* Lo que la casa te devuelve por una cuota con reparto propio (la cama): sin
       esto, «Hasta tu próximo sueldo» decía que la Visa entera salía de tu
       bolsillo (Gonzalo, 2026-12-12). */
    const back = householdBackEvents(sharedDoc, active.id, members, fromDate, horizonDays, currency, { id: shared.id, name: shared.name.trim() || "La casa" });
    return [...back, ...abonos];
  }

  /** La cuenta común de la casa de una persona y lo que le puede devolver hoy,
   *  con la cuenta desde la que paga la tarjeta que usó. */
  houseTransfer(memberId: string): HouseTransfer | undefined {
    const active = this.snapshot.document;
    const shared = houseOf(this.snapshot.registry, memberId);
    if (!shared) return undefined;
    const house = active.profileId === shared.id ? active : this.repo.loadProfile(shared.id);
    const book = active.profileId === memberId ? active : this.repo.loadProfile(memberId);
    if (!house || !book) return undefined;
    const members = [...new Set(shared.linkedProfileIds ?? [])];
    const account = house.accounts.find((entry) => entry.id === householdCommonAccountId(house, members));
    if (!account) return undefined;
    const returns = houseReturnables(house, memberId, members, undefined, account.currency).map((item) => {
      const paid = book.movements.find((m) => m.deletedAt == null && m.linkId === item.linkId);
      const cardId = paid?.kind === "expense" ? paid.cardId
        : book.creditCards.find((card) => card.deletedAt == null && card.openingInstallments?.some((plan) => plan.forHousehold?.linkId === item.linkId))?.id;
      const accountId = cardId ? suggestedPaymentAccount(book, cardId, account.currency) : paid?.kind === "transfer" ? paid.from.id : undefined;
      const paidWith = cardId ? book.creditCards.find((card) => card.id === cardId)?.name
        : paid?.kind === "transfer" ? book.accounts.find((entry) => entry.id === paid.from.id)?.name : undefined;
      const emoji = paid && "forHousehold" in paid ? paid.forHousehold?.categoryEmoji : undefined;
      return { ...item, ...(accountId ? { accountId } : {}), ...(paidWith ? { paidWith } : {}), ...(emoji ? { emoji } : {}) };
    });
    const name = shared.name.trim() || "la casa";
    return { houseId: shared.id, houseName: name, account: { id: account.id, name: `${account.name} de ${name}`, currency: account.currency }, returns };
  }

  /** Tu parte de la casa en los próximos ciclos de la casa, con lo que sea
   *  cuota (la lavadora) aparte. Sólo lectura: lo usa Plan › Próximos. `firstCycle`
   *  (AAAA-MM) es el mes del primer ciclo: con una fecha, el 25 de diciembre caía
   *  en el ciclo de la casa que cierra el 29. Lo depositado y lo pendiente se
   *  miran a hoy. */
  householdShareByCycle(firstCycle: string, count: number, currency = "PEN", today = todayISO(), /** Con este gasto tuyo encima, antes de guardarlo. */ con?: HouseExpenseDraft): { cycle: string; shareMinor: Minor; cuotasMinor: Minor; expectedMinor?: Minor; carriedMinor?: Minor }[] {
    const registry = this.snapshot.registry;
    const active = registry.profiles.find((profile) => profile.id === registry.activeProfileId);
    if (active?.kind !== "personal") return [];
    const shared = houseOf(registry, active.id);
    const guardada = shared ? this.repo.loadProfile(shared.id) : null;
    if (!shared || !guardada) return [];
    const members = shared.linkedProfileIds ?? [];
    const sharedDoc = con ? houseWithExpense(guardada, active.id, members, con, currency) : guardada;
    const startDay = sharedDoc.preferences.startDayOfMonth ?? 1;
    const out: { cycle: string; shareMinor: Minor; cuotasMinor: Minor; expectedMinor?: Minor; carriedMinor?: Minor }[] = [];
    let cycle = firstCycle;
    for (let step = 0; step < count; step += 1) {
      const view = houseCycle(sharedDoc, cycle, members, today, currency);
      const mine = view.members.find((member) => member.profileId === active.id);
      out.push({ cycle, shareMinor: mine?.shareMinor ?? 0, cuotasMinor: memberCuotasMinor(view, active.id, members),
        ...(mine ? { expectedMinor: Math.max(0, mine.advancedMinor - mine.returnedMinor + mine.depositedMinor + mine.pendingMinor), carriedMinor: Math.min(mine.carriedMinor + mine.saldoMinor, mine.shareMinor) } : {}) });
      cycle = financialMonthKeyOf(addDays(view.range.endDate, 1), startDay);
    }
    return out;
  }

  /** Tu parte de una cuota de la casa que adelantaste, leída del libro de la casa. */
  householdPartOf(sharedProfileId: string, linkId: string, amountMinor: Minor): ReturnType<typeof householdPartOfLinked> {
    const shared = this.snapshot.registry.profiles.find((profile) => profile.id === sharedProfileId);
    const doc = this.snapshot.document.profileId === sharedProfileId ? this.snapshot.document : this.repo.loadProfile(sharedProfileId);
    if (!shared || !doc) return undefined;
    return householdPartOfLinked(doc, shared.linkedProfileIds ?? [], linkId, this.snapshot.registry.activeProfileId, amountMinor);
  }

  householdCategories(sharedProfileId: string): Category[] {
    if (this.snapshot.document.profileId === sharedProfileId) {
      return this.snapshot.document.categories.filter((c) => c.deletedAt == null && !c.archived);
    }
    const shared = this.repo.loadProfile(sharedProfileId);
    return shared ? shared.categories.filter((c) => c.deletedAt == null && !c.archived) : [];
  }

  /** Los macrogrupos vivos del libro de la casa, leídos desde un perfil personal.
   *
   *  Espejo exacto de `householdCategories`, y por la misma razón un nivel más
   *  arriba: el diálogo ofrecía las categorías de la casa agrupadas bajo los
   *  macrogrupos del libro PERSONAL. Funcionaba de milagro porque ambos libros
   *  nacían con los mismos ids semilla; en cuanto alguien renombrara o recreara
   *  un macrogrupo, todas las categorías de la casa caían al cajón «Otros».
   *
   *  Sólo lectura y sólo grupos: no expone saldos, cuentas ni movimientos
   *  ajenos, así que no abre nada que ADR-0005 cierre. */
  householdCategoryGroups(sharedProfileId: string): CategoryGroup[] {
    const live = (groups: CategoryGroup[]) => groups.filter((g) => g.deletedAt == null && !g.archived);
    if (this.snapshot.document.profileId === sharedProfileId) return live(this.snapshot.document.categoryGroups);
    const shared = this.repo.loadProfile(sharedProfileId);
    return shared ? live(shared.categoryGroups) : [];
  }

  /** Materializa una línea del plan del ciclo.
   *
   *  `householdCyclePlan` devuelve siempre un borrador y no escribe nada al
   *  leerse: la app propone, la persona confirma. Esto es la confirmación —se
   *  llama cuando alguien toca una línea, no al abrir la pantalla— y por eso el
   *  `label` se congela aquí: renombrar la regla después no reescribe lo que ya
   *  se pactó para ese ciclo. */
  setPlanLine(line: Partial<HouseholdPlanLine> & { cycle: string; label: string; plannedMinor: Minor; included: boolean }, vigencia?: "desde" | "solo"): boolean {
    const doc = this.snapshot.document;
    return this.commit({ ...doc, householdPlan: planWithLine(doc, line, vigencia, now(), () => uid("plan")) });
  }

  /** Retira una partida desde un ciclo. Los anteriores la conservan: el fijo
   *  termina el día antes en vez de borrarse. */
  retirePartida(target: { ruleId?: string; lineId?: string }, from: string): boolean {
    const doc = this.snapshot.document;
    if (this.activeProfileKind() !== "shared") return this.reject("Las partidas de la casa se retiran en el perfil de la casa.", "blocked");
    if (!target.ruleId) return target.lineId ? this.removePlanLine(target.lineId) : this.reject(yaNoExiste("Esa partida"));
    const rule = doc.recurringRules.find((r) => r.id === target.ruleId && r.deletedAt == null);
    if (!rule) return this.reject(yaNoExiste("Esa partida"));
    const t = now();
    const endDate = addDays(financialMonthRange(from, doc.preferences.startDayOfMonth ?? 1).startDate, -1);
    return this.commit({
      ...doc,
      recurringRules: compareISO(rule.startDate, endDate) > 0 ? tombstone(doc.recurringRules, rule.id)
        : doc.recurringRules.map((r) => (r.id === rule.id ? { ...r, endDate, updatedAt: t } : r)),
      householdPlan: (doc.householdPlan ?? []).map((line) => (line.ruleId === rule.id && line.cycle >= from && line.deletedAt == null ? { ...line, deletedAt: t, updatedAt: t } : line))
    });
  }

  /* El reparto propio de una partida (Gonzalo, 2026-12-12: «una cuota puede
     ser 50-50 aunque el aporte sea 60-40»). Vive donde vive la partida: en la
     regla si sale de un fijo (vale todos los ciclos), en el gasto si es una
     cuota, en la línea si es suelta. Sin `split`, vuelve al acuerdo general. */
  setPartidaSplit(target: { ruleId?: string; movementId?: string; lineId?: string }, split?: Split): boolean {
    const doc = this.snapshot.document;
    if (this.activeProfileKind() !== "shared") return this.reject("El reparto por partida es de la casa.", "blocked");
    const t = now();
    if (target.movementId) {
      if (!doc.movements.some((m) => m.id === target.movementId && m.deletedAt == null)) return this.reject(yaNoExiste("Ese gasto"));
      return this.commit({ ...doc, movements: doc.movements.map((m) => (m.id === target.movementId ? { ...m, split, updatedAt: t } as Movement : m)) });
    }
    if (target.ruleId) {
      if (!doc.recurringRules.some((r) => r.id === target.ruleId && r.deletedAt == null)) return this.reject(yaNoExiste("Ese fijo"));
      return this.commit({ ...doc, recurringRules: doc.recurringRules.map((r) => (r.id === target.ruleId ? { ...r, householdSplit: split, updatedAt: t } : r)) });
    }
    if (target.lineId) {
      const plan = doc.householdPlan ?? [];
      if (!plan.some((line) => line.id === target.lineId && line.deletedAt == null)) return this.reject(yaNoExiste("Esa partida"));
      return this.commit({ ...doc, householdPlan: plan.map((line) => (line.id === target.lineId ? { ...line, split, updatedAt: t } : line)) });
    }
    return this.reject("Elige qué gasto de la casa se reparte.");
  }

  /* «Ya terminé de pagar la lavadora pero aquí sigue» (Gonzalo, 2026-12-12).
     Unas cuotas de la casa dadas por pagadas: su última cuota pasa al ciclo
     anterior a `cycle`, así que desde este ciclo ya no entran al plan ni al
     abono. El gasto y su monto no cambian: lo adelantado sigue adelantado. */
  finishHouseCuotas(movementId: string, cycle: string): boolean {
    const doc = this.snapshot.document;
    if (this.activeProfileKind() !== "shared") return this.reject("Las cuotas de la casa se cierran en el perfil de la casa.", "blocked");
    const movement = doc.movements.find((m) => m.id === movementId && m.deletedAt == null);
    if (!movement || movement.kind !== "expense" || !movement.householdSpread) return this.reject(yaNoExiste("Esas cuotas", "existen"));
    const startCycle = addMonths(`${cycle}-01`, -movement.householdSpread.count).slice(0, 7);
    const t = now();
    return this.commit({ ...doc, movements: doc.movements.map((m) => (m.id === movementId ? { ...m, householdSpread: { ...movement.householdSpread!, startCycle }, updatedAt: t } as Movement : m)) });
  }

  /* «Lo ideal sería que yo también lo ponga directamente en el depósito»
     (Gonzalo, 2026-12-23). Vale desde `from`: los ciclos anteriores no cambian. */
  setQuotaInDeposit(movementId: string, from: string, on: boolean): boolean {
    const doc = this.snapshot.document;
    if (this.activeProfileKind() !== "shared") return this.reject("Las cuotas de la casa se cambian en el perfil de la casa.", "blocked");
    const movement = doc.movements.find((m) => m.id === movementId && m.deletedAt == null);
    if (!movement || movement.kind !== "expense" || !movement.householdSpread) return this.reject(yaNoExiste("Esas cuotas", "existen"));
    const before = (movement.quotaInDeposit ?? []).filter((change) => change.from < from);
    const quotaInDeposit = (before.at(-1)?.on ?? false) === on ? before : [...before, { from, on }];
    const t = now();
    return this.commit({ ...doc, movements: doc.movements.map((m) => (m.id === movementId ? { ...m, quotaInDeposit, updatedAt: t } as Movement : m)) });
  }

  removePlanLine(id: string): boolean {
    const doc = this.snapshot.document;
    return this.commit({ ...doc, householdPlan: tombstone(doc.householdPlan ?? [], id) });
  }

  /** Las filas de los acuerdos. La primera escritura arrastra lo que hubiera en
   *  el campo viejo, porque si no el resolutor dejaría de mirarlo en cuanto exista
   *  una sola fila y los acuerdos de los demás se perderían de vista. */
  private agreementRows(doc: ProfileDocument, t: number): HouseholdAgreement[] {
    if (doc.householdAgreements?.length) return doc.householdAgreements;
    /* Con la fecha del campo viejo, no la de hoy: si los dos arrastran a la vez,
       la fila que nadie editó no le gana a la que el otro acaba de cambiar. */
    const legacyAt = doc.preferences.fieldUpdatedAt?.householdSplitRule ?? Math.min(doc.preferences.updatedAt, t - 1);
    return (doc.preferences.householdSplitRule ?? []).map((entry) => ({
      id: uid("agree"), profileId: entry.profileId, capMinor: entry.capMinor, contributionDay: entry.contributionDay, sharePercent: entry.sharePercent, updatedAt: legacyAt
    }));
  }

  /** El acuerdo de una persona: su tope y el día en que abona.
   *
   *  Escribe una FILA, no un campo de `preferences`. Ahí vivía antes, y
   *  `preferences` se fusiona como un objeto entero por `updatedAt`: si Gonzalo
   *  movía el inicio del ciclo mientras Rocco subía su tope, una de las dos
   *  ediciones desaparecía sin decir nada. Con una fila por persona la fusión
   *  por id las conserva las dos.
   *
   *  Sin tope y sin día no hay acuerdo que guardar: la fila se marca borrada en
   *  vez de quedarse vacía, y así el borrado también viaja. */
  setHouseholdAgreement(profileId: string, agreement: { capMinor?: Minor; capByCycle?: Record<string, Minor>; contributionDay?: number; sharePercent?: number; depositSkippedFor?: string }, options: { restTo?: string; /** Desde qué ciclo vale el porcentaje. */ from?: string } = {}): boolean {
    const doc = this.snapshot.document;
    const t = now();
    const base = this.agreementRows(doc, t);
    /* En una casa de dos, declarar la parte de uno deja al otro con lo que
       falta. En el mismo acto: en dos, un «Deshacer» dejaba la suma en otra
       cosa que 100. */
    const libre = agreement.sharePercent == null || !options.restTo ? base
      : base.map((row) => (row.profileId === options.restTo && row.deletedAt == null && row.sharePercent != null ? { ...row, sharePercent: undefined, updatedAt: t } : row));
    const existing = base.find((row) => row.profileId === profileId && row.deletedAt == null);
    /* Sin ninguna fila viva la lectura vuelve al campo viejo, que traía de vuelta
       el acuerdo recién quitado. Se vacía en el mismo acto, así «Deshacer» lo repone. */
    const sinCampoViejo = (next: HouseholdAgreement[]): Partial<ProfileDocument> => !doc.preferences.householdSplitRule?.length || next.some((row) => row.deletedAt == null) ? {}
      : { preferences: { ...doc.preferences, householdSplitRule: [], updatedAt: t, fieldUpdatedAt: { ...doc.preferences.fieldUpdatedAt, householdSplitRule: t } } };
    /* El porcentaje de los ciclos anteriores a `from` se guarda antes de cambiarlo. */
    const members = this.snapshot.registry.profiles.find((profile) => profile.id === doc.profileId)?.linkedProfileIds ?? [];
    const guardar = (cambiados: HouseholdAgreement[]) => {
      const next = withShareHistory(doc, base, cambiados, [...new Set(members)], options.from, t);
      return this.commit({ ...doc, householdAgreements: next, ...sinCampoViejo(next) });
    };
    const vacio = agreement.capMinor == null && agreement.capByCycle == null && agreement.contributionDay == null && agreement.sharePercent == null;
    // Con porcentajes anteriores, un saldo descontado o la fecha de ingreso la fila se queda, vacía: de ella los leen los ciclos.
    const empty = vacio && existing?.shareUntil == null && existing?.saldoCredit == null && existing?.joinedOn == null;
    const sinNada = vacio ? { capMinor: undefined, capByCycle: undefined, contributionDay: undefined, sharePercent: undefined } : {};
    if (existing) {
      const next = libre.map((row) => (row.id === existing.id
        ? { ...row, ...sinNada, ...agreement, ...(empty ? { deletedAt: t } : { deletedAt: undefined }), updatedAt: t }
        : row));
      return guardar(next);
    }
    if (empty) return guardar(libre);
    return guardar([...libre, { id: uid("agree"), profileId, ...agreement, updatedAt: t }]);
  }

  /** El día de depósito de cada persona, en un solo acto: «Deshacer» los devuelve juntos. */
  setDepositDays(days: Readonly<Record<string, number>>): boolean {
    if (this.activeProfileKind() !== "shared") return this.reject("Solo se aplica a un perfil de casa.", "blocked");
    if (Object.values(days).some((day) => !Number.isInteger(day) || day < 1 || day > 31)) return this.reject("Usa un día del 1 al 31.");
    const doc = this.snapshot.document;
    const t = now();
    const rows = this.agreementRows(doc, t);
    const conFila = new Set(rows.filter((row) => row.deletedAt == null).map((row) => row.profileId));
    return this.commit({ ...doc, householdAgreements: [
      ...rows.map((row) => (row.deletedAt == null && days[row.profileId] != null ? { ...row, contributionDay: days[row.profileId], updatedAt: t } : row)),
      ...Object.entries(days).filter(([profileId]) => !conFila.has(profileId)).map(([profileId, contributionDay]) => ({ id: uid("agree"), profileId, contributionDay, updatedAt: t }))
    ] });
  }

  /** Retirar sin borrar: deja de ofrecerse al registrar y no toca el historial.
   *
   *  El campo existía desde siempre y TODAS las lecturas ya lo respetaban, pero
   *  nada lo escribía — y mientras tanto `removeCategory` te decía «reasígnalos
   *  o archívala» ofreciendo una salida que no estaba en ninguna pantalla. */
  setCategoryArchived(id: string, archived: boolean): boolean {
    const doc = this.snapshot.document;
    if (!doc.categories.some((c) => c.id === id && c.deletedAt == null)) return this.reject(yaNoExiste("Esa subcategoría"));
    // Un fijo o una regla automática con una categoría archivada dejan el documento inválido.
    const usada = archived ? dependientesVivos(doc, { category: id }) : undefined;
    if (usada) return this.reject(usada, "blocked");
    return this.commit({ ...doc, categories: doc.categories.map((c) => (c.id === id ? { ...c, archived, updatedAt: now() } : c)) });
  }

  setCategoryGroupArchived(id: string, archived: boolean): boolean {
    const doc = this.snapshot.document;
    if (!doc.categoryGroups.some((g) => g.id === id && g.deletedAt == null)) return this.reject(yaNoExiste("Esa categoría"));
    return this.commit({ ...doc, categoryGroups: doc.categoryGroups.map((g) => (g.id === id ? { ...g, archived, updatedAt: now() } : g)) });
  }

  /** Vaciar deshacer entero: la pila, sus compañeros y sus marcas. */
  private clearUndoState(): void {
    this.undoStack = [];
    this.undoCompanions = [];
    this.undoTokens = [];
  }

  /** La marca de la última acción deshacible, para ofrecer SU deshacer. */
  undoToken(): number | null {
    return this.undoTokens.at(-1) ?? null;
  }

  /** ¿Esa acción todavía está entre las que se pueden deshacer? */
  sePuedeDeshacer(token: number): boolean {
    return this.undoTokens.includes(token);
  }

  /** Deshace sólo si la acción de esa marca sigue siendo la última. */
  undoIf(token: number | null): boolean {
    if (token == null || this.undoTokens.at(-1) !== token) {
      return this.reject("Hay un cambio más reciente. Este ya no se puede deshacer desde el aviso.", "blocked");
    }
    return this.undo();
  }

  undo(): boolean {
    const foto = this.undoStack.at(-1);
    if (!foto) return false;
    if (this.houseClosed(foto.profileId)) {
      this.clearUndoState();
      this.snapshot = { ...this.snapshot, canUndo: false };
      return this.reject(CASA_CERRADA, "blocked");
    }
    /* No se repone la foto: se escribe el cambio inverso con marcas de ahora,
       para que la sincronización no lo revierta (E2, ver `invertirHacia`). */
    const t = now();
    /* Con marca sólo en lo que vuelve atrás: deshacer mi cambio de categoría no
       pisa el monto que la otra persona corrigió mientras tanto. */
    const actual = this.snapshot.document;
    /* Lo que llegó de otro aparato después del acto no está en la foto: un
       reembolso, un retiro. Se cuadra igual que al sincronizar; si no, el libro
       queda inválido y su respaldo no se puede restaurar. */
    const fotoCompanera = this.undoCompanions.at(-1);
    const actualCompanero = fotoCompanera ? this.repo.loadProfile(fotoCompanera.profileId) : null;
    const activoVuelto = (hacia: ProfileDocument) => repararDocumento(this.fundirConDisco(marcarCambios(actual, invertirHacia(actual, hacia, t))));
    const companeroVuelto = (hacia: ProfileDocument) => repararDocumento(marcarCambios(actualCompanero ?? hacia, invertirHacia(actualCompanero ?? hacia, hacia, t)));
    /* La foto personal puede ser de antes de que la casa eliminara otro gasto: sin
       cuadrarla con ella, deshacer lo devolvía sólo a la cuenta de la persona. */
    const activoEsCasa = this.activeProfileKind() === "shared";
    let prev: ProfileDocument, companion: ProfileDocument | undefined;
    if (fotoCompanera && !activoEsCasa) {
      companion = companeroVuelto(fotoCompanera);
      prev = activoVuelto(alinearConLaCasa(foto, companion).document);
    } else {
      prev = activoVuelto(foto);
      companion = fotoCompanera && companeroVuelto(alinearConLaCasa(fotoCompanera, prev).document);
    }
    /* El otro libro del mismo acto. Si su escritura falla se revierte la
       primera: el acto vuelve entero o no vuelve. */
    const escribir = () => {
      const primero = this.repo.saveProfile(prev);
      if (!primero.ok || !companion) return primero;
      const segundo = this.repo.saveProfile(companion);
      if (!segundo.ok) this.repo.saveProfile(this.snapshot.document);
      return segundo;
    };
    const write = companion ? this.repo.enUnActo(prev, [companion], escribir) : escribir();
    if (!write.ok) return this.reportWriteFailure(write);
    this.undoStack.pop();
    this.undoCompanions.pop();
    this.undoTokens.pop();
    this.snapshot = { ...this.snapshot, document: prev, notice: null, canUndo: this.undoStack.length > 0 };
    this.cambioPropio = true;
    this.emit();
    this.broadcast(prev.profileId, prev.meta.updatedAt);
    if (companion) this.broadcast(companion.profileId, companion.meta.updatedAt);
    return true;
  }

  // ---- movements ----
  /** `id`: para un movimiento que nace de algo con identidad propia (un gasto
   *  del buzón de Atajos, ADR-0012). Dos aparatos que anoten lo mismo escriben
   *  el MISMO id y la sincronización (LWW por id) deja uno solo. Si el libro ya
   *  tiene ese id, vivo o borrado, no se escribe otro. */
  addMovement(input: MovementInput, opciones: { id?: string; /** Un gasto a medias cuya devolución ya llegó, y a qué cuenta: un solo acto. */ returnedTo?: string; /** El contacto que la hizo, si se le avisa. */ noticeTo?: string } = {}): boolean {
    const res = validateMovement(input, this.snapshot.document);
    if (!res.ok) return this.reject(res.errors[0]);
    if (opciones.id && this.snapshot.document.movements.some((m) => m.id === opciones.id)) return this.reject("Ese gasto ya está registrado.");
    const t = now();
    const doc = this.snapshot.document;
    const movement = { ...input, id: opciones.id ?? uid("mov"), createdAt: t, updatedAt: t } as Movement;
    if (opciones.returnedTo && movement.kind === "expense") {
      const conGasto = { ...doc, movements: [movement, ...doc.movements] };
      const refund = this.receivableRefund(doc, movement, { accountId: opciones.returnedTo, amountMinor: movement.owedMinor ?? movement.amountMinor, date: movement.date });
      const check = validateMovement(refund, conGasto);
      if (!check.ok) return this.reject(check.errors[0]);
      const con = (extra?: object): ProfileDocument => ({ ...doc, movements: [movement, { ...refund, ...extra, id: uid("mov"), createdAt: t, updatedAt: t } as Movement, ...doc.movements] });
      if (!opciones.noticeTo) return this.commit(con());
      const label = movement.note?.trim() || doc.categories.find((category) => category.id === movement.categoryId)?.name;
      const act = this.refundNoticeAct(doc.profileId, opciones.noticeTo, { label: label ?? "Gasto", amountMinor: refund.amountMinor, currency: movementCurrency(doc, movement), date: refund.date }, t);
      return act ? this.commitAct(con({ refundBy: movement.owedBy?.trim() || undefined, refundNoticeId: act.id }), act.house, t) : false;
    }
    return this.commit({ ...doc, movements: [movement, ...doc.movements] });
  }

  // ADR-0005 case 2, "aporte personal": money moving from someone's own account into
  // the joint one is ONE fact with two legs. The private leg knows which account it left
  // and never tells the shared book; the shared leg knows only who contributed and how
  // much. Both carry the SAME movement id — that is the opaque link the ADR asks for, and
  // it costs no new field. The whole data layer was already built for this (LedgerRef
  // .profileId in the type and the zod schema, `refExists` trusting a foreign leg,
  // `legIs` keeping it out of local balances); only this writer was missing.
  // The whole of it: the registry and every profile document. Until now a backup held
  // ONE document, so somebody with three profiles could only save a third of their data
  // and had no way to put it all back. That gap is also what makes any migration
  // dangerous, which is why this comes before the v4 work rather than after it
  // (docs/scope-lock-v4-workspaces-2026-09-18.md).
  exportEverything(): FullBackup {
    const registry = this.snapshot.registry;
    const profiles: Record<string, ProfileDocument> = {};
    for (const profile of registry.profiles) {
      const document = profile.id === this.snapshot.document.profileId
        ? this.snapshot.document
        : this.repo.loadProfile(profile.id);
      if (document) profiles[profile.id] = document;
    }
    return { schema: FULL_BACKUP_SCHEMA, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), registry, profiles };
  }

  /** Revisa cualquiera de los dos archivos con todos los perfiles, el que se exporta
   *  en Ajustes o el de emergencia que ofrece la pantalla de error, sin escribir nada:
   *  la persona lee qué trae antes de reemplazar lo suyo. */
  planRestore(file: FullBackup | EmergencyBackup): RestorePlan | { error: string } {
    if (file?.schema !== EMERGENCY_BACKUP_SCHEMA) {
      const backup = file as FullBackup;
      const checked = this.checkBackup(backup);
      return "error" in checked ? checked : { backup, documents: checked.documents };
    }
    const leido = leerArchivoDeEmergencia(file);
    if (!leido.ok) return { error: leido.error };
    /* Un perfil que venía roto no se borra de la lista: sigue como estaba aquí.
       El que la app siembra al abrir y nadie tocó sí se va: en un aparato nuevo
       quedaba un «Personal» vacío al lado del restaurado. */
    const quedan = this.snapshot.registry.profiles.filter((p) => {
      const documento = leido.profiles[p.id] ? undefined : this.documentOf(p.id);
      return documento && !sinEstrenar(p, documento);
    });
    const registry: Registry = { ...leido.registry, profiles: [...leido.registry.profiles, ...quedan] };
    const profiles = { ...leido.profiles, ...Object.fromEntries(quedan.map((p) => [p.id, this.documentOf(p.id)!])) };
    const backup: FullBackup = { schema: FULL_BACKUP_SCHEMA, schemaVersion: SCHEMA_VERSION, exportedAt: file.exportedAt, registry, profiles };
    const checked = this.checkBackup(backup);
    if ("error" in checked) return checked;
    const faltas = [
      leido.apartados ? `${leido.apartados === 1 ? "1 movimiento no se pudo leer" : `${leido.apartados} movimientos no se pudieron leer`}` : "",
      leido.sinLeer.length ? `no se pudo leer ${leido.sinLeer.map((n) => `"${n}"`).join(", ")}` : ""
    ].filter(Boolean);
    return { backup, documents: checked.documents, ...(faltas.length ? { missing: faltas.join(" y ") } : {}) };
  }

  /** Revisar y restaurar en un paso. */
  restoreFile(file: FullBackup | EmergencyBackup): { message: string; partial: boolean } | null {
    const plan = this.planRestore(file);
    if ("error" in plan) { this.reject(plan.error); return null; }
    return this.restorePlan(plan);
  }

  restorePlan(plan: RestorePlan): { message: string; partial: boolean } | null {
    if (!this.restoreEverything(plan.backup)) return null;
    if (plan.missing) return { message: `Respaldo restaurado, pero ${plan.missing}.`, partial: true };
    const n = plan.documents.length;
    return { message: n === 1 ? "Perfil restaurado." : `Restaurados ${n} perfiles con sus enlaces.`, partial: false };
  }

  // Restoring replaces everything, so it validates everything FIRST and writes nothing
  // until every document has passed. A half-restored state is worse than a refused one:
  // the user would be left with some profiles from the backup and some from before, with
  // no way to tell which is which.
  private checkBackup(backup: FullBackup): { documents: ProfileDocument[] } | { error: string } {
    if (backup?.schema !== FULL_BACKUP_SCHEMA) return { error: "Ese archivo no es un respaldo completo de FlowTracker." };
    const profiles = Array.isArray(backup.registry?.profiles) ? backup.registry.profiles : [];
    if (!profiles.length) return { error: "El respaldo no contiene ningún perfil." };
    /* El registro también se valida, no sólo los libros: un perfil sin id o sin
       nombre, o un perfil activo que no está en la lista, dejarían la app sin
       saber qué abrir después de restaurar. */
    const ids = new Set<string>();
    for (const profile of profiles) {
      if (typeof profile?.id !== "string" || !profile.id || typeof profile.name !== "string" || (profile.kind !== "personal" && profile.kind !== "shared") || ids.has(profile.id)) {
        return { error: "El respaldo contiene un perfil incompleto o repetido." };
      }
      ids.add(profile.id);
    }
    if (!ids.has(backup.registry.activeProfileId)) return { error: "El respaldo no indica el perfil activo." };
    const documents: ProfileDocument[] = [];
    for (const profile of profiles) {
      const document = backup.profiles?.[profile.id];
      /* Quien comparte la casa desde su propio teléfono está en la lista, pero su
         libro nunca estuvo aquí. Exigirlo dejaba sin restaurar todo respaldo de una
         casa compartida. El perfil abierto sí tiene que venir. */
      if (!document && profile.remote && profile.id !== backup.registry.activeProfileId) continue;
      if (!document) return { error: `El respaldo no contiene los datos de "${profile.name}".` };
      const prepared = prepareDocument(backfillDocument(document, now()), profile.id, backup.registry);
      if (prepared.error) return { error: `"${profile.name}": ${prepared.error}` };
      const check = validateDocumentIntegrity(prepared.document);
      if (!check.ok) return { error: `"${profile.name}": ${check.errors[0]}` };
      documents.push(prepared.document);
    }
    return { documents };
  }

  restoreEverything(backup: FullBackup): boolean {
    const checked = this.checkBackup(backup);
    if ("error" in checked) return this.reject(checked.error);
    /* Un respaldo hecho entre un cambio de la casa y su sincronización trae las dos
       mitades distintas. Se restauran ya cuadradas, como lo haría la sincronización. */
    const casas = checked.documents.filter((d) => backup.registry.profiles.some((p) => p.id === d.profileId && p.kind === "shared"));
    const documents = checked.documents.map((d) => casas.includes(d) ? d : casas.reduce((mio, casa) => alinearConLaCasa(mio, casa).document, d));

    /* Lo que había ANTES, leído antes de escribir nada. Deshacer leyendo el perfil
       después de sobrescribirlo —como hacía esto— devolvía el documento NUEVO: un
       fallo a mitad dejaba justo la mezcla de dos estados que el comentario prometía
       evitar. Un perfil que no existía se retira; uno que existía vuelve a lo suyo. */
    const before = new Map(documents.map((document) => [document.profileId, this.repo.loadProfile(document.profileId)] as const));
    const rollback = (ids: readonly string[]) => {
      for (const id of ids) {
        const previous = before.get(id);
        if (previous) this.repo.saveProfile(previous);
        else this.repo.removeProfile(id);
      }
    };
    const written: string[] = [];
    const escritos = new Map<string, ProfileDocument>();
    const t = now();
    for (const restored of documents) {
      /* Restaurar es volver A ESTO, también frente a la sincronización: lo que
         se creó después del respaldo se borra con lápida y lo demás se escribe
         con la marca de ahora. Si no, la nube —más nueva— lo «des-restauraba»
         en la siguiente corrida (E2). Marca solo lo que cambia: con el registro entero
         como nuevo, tu mitad de un aporte tapaba el monto que la casa ya corrigió. */
      const previous = before.get(restored.profileId);
      const document: ProfileDocument = { ...(previous ? marcarCambios(previous, invertirHacia(previous, conservarIngresos(previous, restored), t)) : restored), meta: { updatedAt: t, schemaVersion: SCHEMA_VERSION } };
      escritos.set(document.profileId, document);
    }
    const [primero, ...resto] = [...escritos.values()];
    const write = this.repo.enUnActo(primero!, resto, () => {
      for (const document of escritos.values()) {
        const uno = this.repo.saveProfile(document);
        if (!uno.ok) { rollback(written); return uno; }
        written.push(document.profileId);
      }
      const registro = this.repo.saveRegistry(backup.registry);
      if (!registro.ok) rollback(written);
      return registro;
    }, backup.registry);
    if (!write.ok) return this.reportWriteFailure(write);

    const active = backup.registry.activeProfileId;
    const document = escritos.get(active)!;
    /* Lo restaurado reemplaza todo: no queda nada que deshacer, y el botón no
       puede decir que sí (E6). Las otras pestañas se enteran. */
    this.clearUndoState();
    this.snapshot = { ...this.snapshot, registry: backup.registry, document, notice: null, canUndo: false };
    this.emit();
    for (const profileId of written) this.broadcast(profileId, now());
    return true;
  }

  addContribution(input: { amountMinor: Minor; date: string; fromAccountId: string; toProfileId: string; toAccountId?: string; note?: string; fromProfileId?: string; /** El saldo guardado ese día en la cuenta de origen ya lo incluye. */ inBalance?: boolean }): boolean {
    const active = this.snapshot.document;
    const payerProfileId = input.fromProfileId ?? active.profileId;
    if (input.toProfileId === payerProfileId) return this.reject("Un aporte debe dirigirse a otro perfil.");
    const target = active.profileId === input.toProfileId ? active : this.repo.loadProfile(input.toProfileId);
    if (!target) return this.reject("No se encontró el perfil que recibe el aporte.");
    // The payer's book may not live on this device: with two people, only its owner
    // writes it. The shared leg alone already credits them correctly.
    const payerBase = active.profileId === payerProfileId ? active : this.repo.loadProfile(payerProfileId);

    // The caller need not know which account is the joint one — only this side has the
    // house's book open, so it resolves it rather than making every screen carry it.
    const targetProfile = this.snapshot.registry.profiles.find((candidate) => candidate.id === input.toProfileId);
    const toAccountId = input.toAccountId
      ?? householdCommonAccountId(target, [...new Set(targetProfile?.linkedProfileIds ?? [])]);
    if (!toAccountId) return this.reject("La casa necesita una cuenta común con todos sus integrantes como titulares.");
    /* Las dos piernas llevan el mismo monto: con monedas distintas, US$ 100.00
       entraban a la casa como S/ 100.00 (CUE-20). */
    const fromCurrency = payerBase?.accounts.find((account) => account.id === input.fromAccountId)?.currency;
    const toCurrency = target.accounts.find((account) => account.id === toAccountId)?.currency;
    if (fromCurrency && toCurrency && fromCurrency !== toCurrency) {
      return this.reject("Elige una cuenta en la moneda de la cuenta común. Para usar otra moneda, primero mueve el dinero entre tus cuentas.");
    }

    const linkId = uid("lnk");
    const t = now();
    const stamp = <T extends object>(movement: T): Movement => ({ ...movement, id: uid("mov"), linkId, createdAt: t, updatedAt: t } as unknown as Movement);

    // The shared leg names the member by `profileId`, never by the account the money
    // left: ADR-0005 L46 forbids a shared event from referencing a personal account, and
    // L49-50 says the shared book learns the contributor and the amount, nothing else.
    const deLaCasa = [...new Set(targetProfile?.linkedProfileIds ?? [])];
    const paraCiclo = targetProfile?.kind === "shared" ? cicloSugeridoDelAbono(target, deLaCasa, payerProfileId, input.date) : undefined;
    const sharedLeg: MovementInput = {
      kind: "transfer", amountMinor: input.amountMinor, date: input.date, note: input.note,
      from: { kind: "account", id: payerProfileId, profileId: payerProfileId },
      to: { kind: "account", id: toAccountId },
      ...(paraCiclo ? { houseCycle: paraCiclo } : {})
    };
    const sharedCheck = validateMovement(sharedLeg, target);
    if (!sharedCheck.ok) return this.reject(sharedCheck.errors[0]);

    let privateLeg: MovementInput | undefined;
    if (payerBase) {
      privateLeg = {
        kind: "transfer", amountMinor: input.amountMinor, date: input.date, note: input.note,
        from: { kind: "account", id: input.fromAccountId },
        to: { kind: "account", id: toAccountId, profileId: input.toProfileId }, ...(input.inBalance ? { inBalance: true } : {})
      };
      const privateCheck = validateMovement(privateLeg, payerBase);
      if (!privateCheck.ok) return this.reject(privateCheck.errors[0]);
    }

    const sharedDocument: ProfileDocument = { ...target, movements: [stamp(sharedLeg), ...target.movements] };
    const privateDocument = payerBase && privateLeg
      ? { ...payerBase, movements: [stamp(privateLeg), ...payerBase.movements] }
      : undefined;

    // Paying from the open book, `payerBase` IS it, so the private leg always exists.
    if (active.profileId === payerProfileId) return this.commitAct(privateDocument!, { next: sharedDocument, base: target }, t);
    return this.commitAct(sharedDocument, privateDocument && payerBase ? { next: privateDocument, base: payerBase } : undefined, t);
  }

  /** Turn an income of the house into what it actually was: somebody's contribution.
   *
   *  The notice that offers this exists because the difference is not cosmetic. While the
   *  deposit sits there as income of the house, it lowers what each member is asked to
   *  put in — so a contribution filed as income quietly credits BOTH of them for money
   *  one of them alone put up.
   *
   *  It touches only the shared book, and that is deliberate rather than lazy. The
   *  private leg says the money left somebody's own account, and this device cannot know
   *  whether that already happened in their book; writing it on a guess would take the
   *  amount out of their balance twice. `addContribution` already treats the private leg
   *  as optional for the same reason — the shared leg alone credits the member correctly.
   *
   *  One save, not two. Tombstoning the income and adding the transfer in separate
   *  commits would leave a window where the house has the money twice, or not at all.
   *  The `linkId` ties the tombstone to its replacement so the change stays legible. */
  reclassifyHouseIncomeAsContribution(input: { movementId: string; fromProfileId: string }): boolean {
    const active = this.snapshot.document;
    const profile = this.snapshot.registry.profiles.find((candidate) => candidate.id === active.profileId);
    // A stated precondition, and honestly a redundant one: I tried three ways to make
    // this the refusal that fires and could not — the member check below catches the
    // same cases first, because a personal profile carries no members. It stays for the
    // message, which is the true one from a personal book, and it is recorded here as
    // unproven rather than left looking load-bearing.
    if (profile?.kind !== "shared") return this.reject("Solo se aplica a un perfil de casa.");
    const members = [...new Set(profile.linkedProfileIds ?? [])];
    if (!members.includes(input.fromProfileId)) return this.reject("Esa persona no es integrante de la casa.");

    const income = active.movements.find((movement) => movement.id === input.movementId && movement.deletedAt == null);
    if (!income || income.kind !== "income") return this.reject("Ese ingreso ya no está en la casa.");

    const toAccountId = income.accountId ?? householdCommonAccountId(active, members);
    if (!toAccountId) return this.reject("La casa necesita una cuenta común con todos sus integrantes como titulares.");

    /* Los ids salen del ingreso: declararlo en dos aparatos sin conexión es un solo aporte. */
    const usados = new Set(active.movements.flatMap((movement) => [movement.id, movement.linkId]));
    const id = idDerivado("aporte", [income.id], (candidato) => usados.has(candidato));
    const linkId = income.linkId ?? `${id}-lnk`;
    const t = now();
    const paraCiclo = cicloSugeridoDelAbono({ ...active, movements: active.movements.filter((movement) => movement.id !== income.id) }, members, input.fromProfileId, income.date);
    const contribution: MovementInput = {
      kind: "transfer", amountMinor: income.amountMinor, date: income.date, note: income.note,
      from: { kind: "account", id: input.fromProfileId, profileId: input.fromProfileId },
      to: { kind: "account", id: toAccountId },
      ...(paraCiclo ? { houseCycle: paraCiclo } : {})
    };
    const check = validateMovement(contribution, active);
    if (!check.ok) return this.reject(check.errors[0]);

    return this.commit({
      ...active,
      movements: [
        // Hereda cuándo se registró: un ajuste de saldo posterior del mismo día ya lo resume.
        { ...contribution, id, linkId, createdAt: income.createdAt, updatedAt: t } as unknown as Movement,
        ...active.movements.map((movement) => (movement.id === income.id
          ? { ...movement, linkId, deletedAt: t, updatedAt: t }
          : movement))
      ]
    });
  }

  /** Un aporte registrado DESDE la casa (revamp F10): «no está claro dónde
   *  poner los aportes de cada uno este mes». Es la misma pierna que escribe
   *  `reclassifyHouseIncomeAsContribution` —una transferencia desde el
   *  integrante a la cuenta común—, sin pasar por un ingreso primero. La
   *  pierna privada (de qué cuenta suya salió) es de su libro.
   *
   *  Con `fromAccountId` el aporte escribe las dos piernas en un solo acto
   *  (`addContribution`). Sin ella sólo se escribía la de la casa, y si el
   *  libro de quien aporta vivía en este aparato su cuenta seguía con la plata:
   *  Gonzalo depositó S/ 1,150.40 desde su BCP, la casa lo vio llegar y su
   *  cuenta no se movió (2026-10-03). Volver a registrarlo desde el perfil
   *  personal tampoco servía: ese camino escribe también la pierna de la casa,
   *  y el aporte quedaba dos veces. */
  recordHouseholdContribution(input: { fromProfileId: string; amountMinor: number; date: string; note?: string; fromAccountId?: string }): boolean {
    const active = this.snapshot.document;
    const profile = this.snapshot.registry.profiles.find((candidate) => candidate.id === active.profileId);
    if (profile?.kind !== "shared") return this.reject("Solo se aplica a un perfil de casa.");
    const members = [...new Set(profile.linkedProfileIds ?? [])];
    if (!members.includes(input.fromProfileId)) return this.reject("Esa persona no es integrante de la casa.");
    if (!(input.amountMinor > 0)) return this.reject("Escribe un monto mayor que cero.");
    const toAccountId = householdCommonAccountId(active, members);
    if (!toAccountId) return this.reject("La casa necesita una cuenta común con todos sus integrantes como titulares.");
    if (input.fromAccountId) {
      // Sin su libro aquí, `addContribution` escribiría sólo la casa y callaría la cuenta pedida.
      if (!this.repo.loadProfile(input.fromProfileId)) return this.reject("El perfil personal de esa persona no está en este equipo.");
      return this.addContribution({
        amountMinor: input.amountMinor, date: input.date, note: input.note?.trim() || undefined,
        fromAccountId: input.fromAccountId, fromProfileId: input.fromProfileId, toProfileId: active.profileId, toAccountId
      });
    }
    const paraCiclo = cicloSugeridoDelAbono(active, members, input.fromProfileId, input.date);
    const contribution: MovementInput = {
      kind: "transfer", amountMinor: input.amountMinor, date: input.date, note: input.note?.trim() || undefined,
      from: { kind: "account", id: input.fromProfileId, profileId: input.fromProfileId },
      to: { kind: "account", id: toAccountId },
      ...(paraCiclo ? { houseCycle: paraCiclo } : {})
    };
    const check = validateMovement(contribution, active);
    if (!check.ok) return this.reject(check.errors[0]);
    const t = now();
    return this.commit({
      ...active,
      movements: [{ ...contribution, id: uid("mov"), createdAt: t, updatedAt: t } as unknown as Movement, ...active.movements]
    });
  }

  /** Los aportes de la casa hechos por `profileId` cuya pierna personal no está
   *  en su libro, cuando ese libro vive en este aparato. Son los que quedaron
   *  anotados sólo en la casa antes de que el aporte preguntara de qué cuenta
   *  salió: la casa vio llegar la plata y la cuenta de origen siguió con ella. */
  contributionsWithoutOrigin(profileId: string): Set<string> {
    const book = profileId === this.snapshot.document.profileId ? null : this.repo.loadProfile(profileId);
    if (!book) return new Set();
    const links = new Set(book.movements.filter((m) => m.deletedAt == null && m.linkId).map((m) => m.linkId));
    return new Set(this.snapshot.document.movements
      .filter((m) => m.deletedAt == null && m.kind === "transfer" && m.from.profileId === profileId && m.from.id === profileId && !(m.linkId && links.has(m.linkId)))
      .map((m) => m.id));
  }

  /** Edita un abono a la casa —monto, fecha, nota y de qué cuenta salió— en
   *  los dos libros a la vez. Si quedó sólo en la casa (sin pierna personal),
   *  editarlo es también completarlo: escribe la salida desde la cuenta que
   *  diga y ata las dos piernas con un `linkId`. Sólo se puede con el libro de
   *  quien aportó en este aparato: el de la otra persona no se toca. */
  /** Editar un gasto de la casa que alguien adelantó —monto, fecha, hora y
   *  nota— en sus tres piernas a la vez (2026-10-03). Antes, en el perfil
   *  personal no se podía abrir, y desde la casa o con tarjeta se editaba UNA
   *  pierna: la otra seguía diciendo otra cosa y, con otro monto, la caja dejaba
   *  de valer cero. «Comida» quedó a las 05:40 y no había cómo corregirla.
   *
   *  No cambia el medio, la tarjeta ni la categoría (eso se recategoriza aparte).
   *  Con cuotas o repartido en ciclos se borra y se vuelve a registrar: el plan
   *  de cuotas vive en la tarjeta y no se rehace a mano aquí. */
  editHouseholdAdvance(input: { movementId: string; amountMinor: Minor; date: string; time?: string; note?: string }): boolean {
    const active = this.snapshot.document;
    const leg = active.movements.find((m) => m.id === input.movementId && m.deletedAt == null);
    if (!leg || !isHouseAdvanceLeg(active, leg) || !leg.linkId) return this.reject(yaNoExiste("Ese gasto de la casa"));
    if (!(input.amountMinor > 0)) return this.reject("Escribe un monto mayor que cero.");
    if (!isValidISODate(input.date)) return this.reject("Elige una fecha válida.");
    const linkId = leg.linkId;
    const otherId = this.linkedProfileIdFor(active, linkId);
    const other = otherId ? this.repo.loadProfile(otherId) : null;
    const activeIsShared = this.snapshot.registry.profiles.find((p) => p.id === active.profileId)?.kind === "shared";
    if (!activeIsShared && !other) return this.reject("La casa no está en este aparato.");
    const legs = [...active.movements, ...(other?.movements ?? [])].filter((m) => m.linkId === linkId && m.deletedAt == null);
    if (legs.some((m) => m.kind === "expense" && (m.installments || m.householdSpread || (m.splits?.length ?? 0) > 0))) {
      return this.reject("Este gasto de la casa está en cuotas o repartido. Elimínalo y regístralo de nuevo.");
    }
    const returnedMinor = this.houseReturnsOf(active, linkId).reduce((total, m) => total + m.amountMinor, 0);
    if (returnedMinor > input.amountMinor) {
      return this.reject(`La casa ya devolvió ${formatMoney(returnedMinor, this.snapshot.registry.profiles.find((p) => p.id === active.profileId)?.currency ?? "PEN")} de este gasto. Elimina primero esa devolución.`, "blocked");
    }
    const t = now();
    const note = input.note?.trim() || undefined;
    /* La salida de una cuenta no guardaba la hora: corregir el gasto desde ahí,
       con el campo vacío, borraba la que sí tenía la casa. */
    const cambiaHora = Boolean(input.time || leg.time);
    const rewrite = (doc: ProfileDocument): ProfileDocument => ({
      ...doc,
      movements: doc.movements.map((m) => (m.linkId !== linkId || m.deletedAt != null ? m : {
        ...m, amountMinor: input.amountMinor, date: input.date, note,
        ...(cambiaHora && (m.kind === "expense" || (m.kind === "transfer" && m.forHousehold)) ? { time: input.time || undefined } : {}), updatedAt: t
      } as Movement))
    });
    // Se valida contra los libros YA reescritos: la caja tiene que cuadrar con las dos piernas nuevas.
    const check = (doc: ProfileDocument): string | undefined => {
      for (const m of doc.movements) {
        if (m.linkId !== linkId || m.deletedAt != null) continue;
        const { id: _id, createdAt: _c, updatedAt: _u, deletedAt: _d, ...rest } = m;
        const result = validateMovement(rest as MovementInput, doc, { movementId: m.id, preservedIds: idsQueUsa(m), enforceCurrentFunds: false });
        if (!result.ok) return result.errors[0];
      }
      return undefined;
    };
    const activeNext = rewrite(active);
    const otherNext = other ? rewrite(other) : null;
    const error = check(activeNext) ?? (otherNext ? check(otherNext) : undefined);
    if (error) return this.reject(error);
    return this.commitAct(activeNext, other && otherNext ? { next: otherNext, base: other } : undefined, t);
  }

  editHouseholdContribution(input: { movementId: string; fromAccountId: string; amountMinor: number; date: string; note?: string; houseCycle?: string }): boolean {
    const active = this.snapshot.document;
    const profile = this.snapshot.registry.profiles.find((candidate) => candidate.id === active.profileId);
    if (profile?.kind !== "shared") return this.reject("Solo se aplica a un perfil de casa.");
    const leg = active.movements.find((m) => m.id === input.movementId && m.deletedAt == null);
    if (!leg || leg.kind !== "transfer" || !leg.from.profileId || leg.from.id !== leg.from.profileId) return this.reject("Ese aporte ya no está en la casa.");
    if (!(input.amountMinor > 0)) return this.reject("Escribe un monto mayor que cero.");
    const memberId = leg.from.profileId;
    const privateBase = memberId === active.profileId ? null : this.repo.loadProfile(memberId);
    if (!privateBase) return this.reject("El perfil personal de quien aportó no está en este equipo.");
    const existing = leg.linkId ? privateBase.movements.find((m) => m.linkId === leg.linkId && m.deletedAt == null) : undefined;
    if (existing && existing.kind !== "transfer") return this.reject("Ese aporte no se puede editar desde aquí.");

    /* Los ids salen del aporte: completarlo en dos aparatos sin conexión es una sola salida. */
    const usados = new Set(privateBase.movements.map((m) => m.id));
    const idPropio = idDerivado("salida", [leg.id], (candidato) => usados.has(candidato));
    const linkId = leg.linkId ?? idDerivado("lnk", [leg.id], () => false);
    const note = input.note?.trim() || undefined;
    const t = now();
    // Sin decirlo se queda como estaba, si con la fecha nueva sigue teniendo sentido.
    const [propio, siguiente] = ciclosDelAbono(active, input.date);
    const elegido = input.houseCycle ?? leg.houseCycle;
    const sharedInput: MovementInput = {
      kind: "transfer", amountMinor: input.amountMinor, date: input.date, note, from: leg.from, to: leg.to,
      houseCycle: elegido && elegido !== propio && elegido === siguiente ? elegido : undefined
    };
    const sharedCheck = validateMovement(sharedInput, active, { movementId: leg.id, preservedIds: idsQueUsa(leg) });
    if (!sharedCheck.ok) return this.reject(sharedCheck.errors[0]);
    const privateInput: MovementInput = {
      kind: "transfer", amountMinor: input.amountMinor, date: input.date, note,
      from: { kind: "account", id: input.fromAccountId },
      to: { kind: "account", id: leg.to.id, profileId: active.profileId }
    };
    const privateCheck = validateMovement(privateInput, privateBase, existing ? { movementId: existing.id, preservedIds: idsQueUsa(existing) } : {});
    if (!privateCheck.ok) return this.reject(privateCheck.errors[0]);

    const privateMovements = existing
      ? privateBase.movements.map((m) => (m.id === existing.id ? { ...m, ...privateInput, updatedAt: t } as Movement : m))
      : [{ ...privateInput, id: idPropio, linkId, createdAt: t, updatedAt: t } as unknown as Movement, ...privateBase.movements];
    return this.commitAct(
      { ...active, movements: active.movements.map((m) => (m.id === leg.id ? { ...m, ...sharedInput, linkId, updatedAt: t } as Movement : m)) },
      { next: { ...privateBase, movements: privateMovements }, base: privateBase },
      t
    );
  }

  /** La cuenta de la que salió un abono, si su pierna personal existe. */
  contributionOrigin(movementId: string): string | undefined {
    const leg = this.snapshot.document.movements.find((m) => m.id === movementId && m.deletedAt == null);
    if (!leg || leg.kind !== "transfer" || !leg.linkId || !leg.from.profileId) return undefined;
    const book = this.repo.loadProfile(leg.from.profileId);
    const mine = book?.movements.find((m) => m.linkId === leg.linkId && m.deletedAt == null);
    return mine?.kind === "transfer" ? mine.from.id : undefined;
  }

  /** Record one occurrence of a recurring rule, because somebody said so.
   *
   *  He asked for the circle to close and I offered the implications: an app that posts
   *  money on its own posts a bill nobody checked, on a month it may not have been paid
   *  or was paid for another amount, and two months away it would post both at once on
   *  the next open. So this is the half that is safe — the app proposes, a person
   *  confirms, and the amount can be corrected before it lands.
   *
   *  `recurringRuleId` on the movement is what stops the same date being proposed twice.
   *  `amountMinor` overrides the rule's when the real bill came in different, which is
   *  the ordinary case for water and electricity. */
  /** `partial`: es sólo una parte y el resto queda pendiente en la misma fecha. */
  postRecurrence(input: { ruleId: string; date: string; amountMinor?: Minor; partial?: boolean; /** El saldo guardado ese día en la cuenta ya lo incluye. */ inBalance?: boolean }): boolean {
    const doc = this.snapshot.document;
    const rule = doc.recurringRules.find((candidate) => candidate.id === input.ruleId && candidate.deletedAt == null);
    if (!rule) return this.reject(yaNoExiste("Esa regla"));
    const inParts = (rule.partialDates ?? []).includes(input.date);
    const amountMinor = input.amountMinor ?? dueAmountOf(doc, rule)(input.date);
    if (!inParts && doc.movements.some((m) => (m.kind === "expense" || m.kind === "income") && m.recurringRuleId === rule.id && m.date === input.date && m.deletedAt == null)) {
      return this.reject("Ese vencimiento ya está registrado.");
    }

    /* «Llegó el sueldo»: el ingreso previsto queda confirmado con el cobro
       mismo, atado a la regla. Sin ese acto la proyección no tenía cómo saber
       que el sueldo ya entró. */
    let movement: MovementInput;
    if (rule.type === "income") {
      if (!rule.accountId || !rule.sourceId) return this.reject("Ese ingreso fijo no tiene cuenta o fuente. Complétalo para registrarlo.");
      movement = {
        kind: "income",
        amountMinor,
        date: input.date,
        time: rule.time,
        note: rule.label,
        accountId: rule.accountId,
        sourceId: rule.sourceId,
        paymentMedium: rule.paymentMedium,
        recurringRuleId: rule.id
      };
    } else {
      if (!rule.categoryId || !rule.paymentMethod) return this.reject("Ese gasto fijo no tiene subcategoría o medio de pago. Complétalo para registrarlo.");
      movement = {
        kind: "expense",
        amountMinor,
        date: input.date,
        time: rule.time,
        note: rule.label,
        paymentMethod: rule.paymentMethod,
        accountId: rule.paymentMethod === "debit" ? rule.accountId : undefined,
        cardId: rule.paymentMethod === "credit" ? rule.cardId : undefined,
        cardCurrency: rule.paymentMethod === "credit" ? rule.cardCurrency : undefined,
        paymentMedium: rule.paymentMethod === "debit" ? rule.paymentMedium : undefined,
        categoryId: rule.categoryId,
        behavior: "fixed",
        recurringRuleId: rule.id
      };
    }
    const check = validateMovement(movement, doc);
    if (!check.ok) return this.reject(check.errors[0]);
    const t = now();
    /* El pago de un fijo en una fecha es UN hecho: si los dos lo confirman a la
       vez, cada uno en su teléfono, es el mismo gasto y no dos. Dos PARTES del
       mismo pago sí son dos, y con el mismo id una se comería a la otra. */
    const fijo = `mov-${rule.id}-${input.date}`;
    const id = input.partial || inParts || doc.movements.some((m) => m.id === fijo) ? uid("mov") : fijo;
    /* Una parte abre la fecha; decir «ya está completo» con menos de lo que falta la cierra. */
    const add = (list: readonly string[] | undefined) => [...new Set([...(list ?? []), input.date])].sort();
    const parts = input.partial && !inParts ? { partialDates: add(rule.partialDates) }
      : inParts && !input.partial && amountMinor < dueAmountOf(doc, rule)(input.date) ? { skippedDates: add(rule.skippedDates) } : undefined;
    return this.commit({
      ...doc,
      movements: [{ ...movement, ...(input.inBalance ? { inBalance: true } : {}), id, createdAt: t, updatedAt: t } as unknown as Movement, ...doc.movements],
      ...(parts ? { recurringRules: doc.recurringRules.map((candidate) => (candidate.id === rule.id ? { ...candidate, ...parts, updatedAt: t } : candidate)) } : {})
    });
  }

  /* Dar por cerrada una fecha de un gasto fijo SIN registrar gasto: «este mes
     no tocaba», o se pagó por fuera. Sin esto la única forma de callar un
     aviso de atraso era inventar un gasto, y el aviso ya no se apaga solo. */
  skipRecurrence(input: { ruleId: string; date: string }): boolean {
    return this.skipRecurrences({ ruleId: input.ruleId, dates: [input.date] });
  }

  /** Varias fechas atrasadas de un fijo, de una vez y con un solo Deshacer: tras
   *  un mes sin abrir la app, un fijo semanal pedía omitir cuatro veces. */
  skipRecurrences(input: { ruleId: string; dates: readonly string[] }): boolean {
    const doc = this.snapshot.document;
    const rule = doc.recurringRules.find((candidate) => candidate.id === input.ruleId && candidate.deletedAt == null);
    if (!rule) return this.reject(yaNoExiste("Esa regla"));
    if (input.dates.length === 0 || !input.dates.every((date) => isValidISODate(date))) return this.reject("Esa fecha no es válida.");
    const nuevas = input.dates.filter((date) => !(rule.skippedDates ?? []).includes(date));
    if (nuevas.length === 0) return this.reject("Esa fecha ya estaba omitida.");
    const skippedDates = [...new Set([...(rule.skippedDates ?? []), ...nuevas])].sort();
    return this.commit({ ...doc, recurringRules: doc.recurringRules.map((r) => (r.id === rule.id ? { ...r, skippedDates, updatedAt: now() } : r)) });
  }

  // The household cash box: the anchor a member-advanced expense is charged against.
  // Created on first use so nobody has to know it should exist. Every member is a
  // holder because `validateAccountHolders` requires holders on a shared profile, and
  // because the box belongs to the house rather than to any of them.
  private ensureHouseholdCashBox(doc: ProfileDocument, profile: Profile): { document: ProfileDocument; cashBoxId: string } | null {
    const existing = doc.accounts.find((account) => account.deletedAt == null && account.liquidity === "caja");
    if (existing) return { document: doc, cashBoxId: existing.id };
    const holders = [...new Set(profile.linkedProfileIds ?? [])];
    if (!holders.length) return null;
    const t = now();
    /* Con el mismo nombre en los dos teléfonos: si los dos registran el primer
       adelanto sin señal, nace UNA caja y no dos. */
    const id = `caja-${doc.profileId}`;
    const retirada = doc.accounts.find((account) => account.id === id);
    if (retirada) {
      const { deletedAt: _deletedAt, ...viva } = retirada;
      return { document: { ...doc, accounts: doc.accounts.map((account) => (account.id === id ? { ...viva, updatedAt: t } : account)) }, cashBoxId: id };
    }
    const cashBox: Account = {
      id,
      name: "Caja de la casa",
      kind: "cash",
      liquidity: "caja",
      currency: profile.currency,
      openingBalanceMinor: 0,
      openingAsOf: todayISO(),
      holderProfileIds: holders,
      colorRole: "other",
      iconKey: "wallet",
      updatedAt: t
    };
    return { document: { ...doc, accounts: [...doc.accounts, cashBox] }, cashBoxId: cashBox.id };
  }

  // ADR-0005 case 3, "gasto común pagado por una persona". One act, three legs:
  //   · shared  — the expense, charged against the cash box, carrying who advanced it;
  //   · shared  — the leg that replenishes the box, so the box always reads zero;
  //   · private — what actually happened to the payer's own money.
  // The replenishing leg names the member by `profileId`, never by account: an opaque
  // handle that satisfies ADR-0005 L46 ("una cuenta personal nunca se referencia desde
  // un evento compartido") while still saying who is owed.
  // The private leg is ASYMMETRIC on purpose, because the economic fact is: cash, Yape,
  // Plin and debit LEFT the payer's account today, so they are a transfer and the balance
  // drops now; a credit card took nothing out — it raised a debt — so it stays an
  // ordinary credit expense, which is the only shape `cardDebt` and `cardCharges` can
  // read without being rewritten.
  addHouseholdAdvance(input: {
    sharedProfileId: string;
    payerProfileId: string;
    amountMinor: Minor;
    date: string;
    time?: string;
    note?: string;
    sharedCategoryId: string;
    behavior: ExpenseBehavior;
    split?: Split;
    privateCategoryId?: string;
    /** El saldo guardado ese día en la cuenta de quien paga ya lo incluye. */
    inBalance?: boolean;
    instrument:
      | { method: "debit"; accountId: string; instrumentId?: string }
      | { method: "credit"; cardId: string; cardCurrency?: string };
    /** El plan de cuotas de la tarjeta de quien adelanta. Va sólo en la pierna
     *  PRIVADA: es su banco el que reparte los cargos, y el libro de la casa
     *  no conoce —ni debe conocer— el estado de cuenta de nadie. Sin esto, una
     *  lavadora en doce se guardaba como un cargo único y su tarjeta pedía la
     *  compra entera el mes siguiente. */
    installments?: Installments;
    /** Name the medium in the SHARED book: «esto lo pagó la Visa de Gonzalo».
     *
     *  Off unless asked, and that is the ADR's rule, not caution on my part.
     *  Enmienda 1 of ADR-0005 allows naming the medium and keeps it OPTIONAL, and it
     *  requires the interface to say — before the first one is recorded — that the
     *  shared book stops being opaque about each person's instruments. A default of
     *  `true` would make that first disclosure happen before anybody was told. */
    shareMedium?: boolean;
    /** Por revisar · «era de la casa»: el gasto personal que este adelanto
     *  REEMPLAZA. Se retira en el mismo acto (un solo deshacer, los dos
     *  libros) y la pierna privada hereda su `createdAt`, para que un punto de
     *  partida declarado después la siga resumiendo igual que al original. */
    replaces?: { movementId: string; createdAt: number };
    /** La casa ya devolvió la compra: la cuenta propia donde entró el dinero. La
     *  devolución sale de la cuenta común y se guarda en el mismo acto. */
    returnedTo?: string;
    /** El id de la pierna privada cuando sale de un gasto del buzón. Las otras
     *  salen de él: dos aparatos que anotan lo mismo escriben lo mismo. */
    movementId?: string;
  }): boolean {
    const active = this.snapshot.document;
    if (input.sharedProfileId === input.payerProfileId) return this.reject("Un gasto de la casa debe registrarse en la casa.");
    const sharedProfile = this.snapshot.registry.profiles.find((candidate) => candidate.id === input.sharedProfileId);
    if (sharedProfile?.kind !== "shared") return this.reject("El perfil que recibe el gasto no es un perfil compartido.");
    if (!(sharedProfile.linkedProfileIds ?? []).includes(input.payerProfileId)) return this.reject("Quien paga no es integrante de esta casa.");

    const sharedBase = active.profileId === input.sharedProfileId ? active : this.repo.loadProfile(input.sharedProfileId);
    if (!sharedBase) return this.reject("No se encontró la casa.");
    const prepared = this.ensureHouseholdCashBox(sharedBase, sharedProfile);
    if (!prepared) return this.reject("El perfil compartido no tiene integrantes.");
    const { cashBoxId } = prepared;
    const cashBox = prepared.document.accounts.find((account) => account.id === cashBoxId);

    // The payer's book may simply not live on this device: with two people, only its
    // owner writes it. The shared pair alone already makes their position correct.
    const privateBase = active.profileId === input.payerProfileId ? active : this.repo.loadProfile(input.payerProfileId);

    /* Pasar a la casa un gasto con devolución dejaba la devolución suelta en el
       perfil personal, y la casa recibía el monto completo. */
    if (input.replaces && privateBase?.movements.some((m) => m.deletedAt == null && m.kind === "expense" && m.refundOf === input.replaces!.movementId)) {
      return this.reject("Este gasto tiene una devolución registrada. Elimina la devolución antes de pasarlo a la casa.", "blocked");
    }

    if (input.replaces && privateBase?.movements.some((m) => m.id === input.replaces!.movementId && m.kind === "expense" && m.juntaFeeOf)) {
      return this.reject("Este descuento es parte de un pozo y no puede pasar a la casa.", "blocked");
    }

    const instrument = input.instrument;
    if (privateBase && cashBox) {
      const source = instrument.method === "debit"
        ? privateBase.accounts.find((account) => account.id === instrument.accountId)?.currency
        : instrument.cardCurrency ?? privateBase.creditCards.find((card) => card.id === instrument.cardId)?.currency;
      // `validateMovement` cannot catch this: for a foreign leg `ledgerCurrency` returns
      // undefined and its cross-currency guard is skipped entirely.
      if (source && source !== cashBox.currency) return this.reject("El gasto debe estar en la moneda de la casa.");
    }

    /* Un gasto del iPhone que pasa a la casa sigue siendo el de su aviso: sin
       ese id, el buzón de otro aparato lo volvía a ofrecer. */
    const capturaId = input.replaces ? capturaDelGasto(input.replaces.movementId) : undefined;
    const baseId = input.movementId ?? (capturaId && privateBase ? idParaAnotar(privateBase, capturaId) : undefined);
    if (baseId && [...sharedBase.movements, ...(privateBase?.movements ?? [])].some((m) => m.id === baseId || m.id === `casa-${baseId}`)) return this.reject("Ese gasto ya está registrado.");
    /* Un gasto que pasa a la casa deriva su enlace del original: si se pasa desde dos
       aparatos sin conexión, los dos escriben las mismas piernas y cuenta una vez. */
    const enlaces = new Set([...prepared.document.movements, ...(privateBase?.movements ?? [])].map((m) => m.linkId));
    const linkId = baseId ? `lnk-${baseId}` : input.replaces ? idDerivado("casa", [input.replaces.movementId], (id) => enlaces.has(id)) : uid("lnk");
    const t = now();
    const idDe = (pierna: "gasto" | "repone" | "pago" | "devuelve"): string => {
      if (baseId) return { gasto: `casa-${baseId}`, repone: `casa-${baseId}-aporte`, pago: baseId, devuelve: `${baseId}-devuelve` }[pierna];
      return input.replaces ? `${linkId}-${pierna}` : uid("mov");
    };
    /* Un gasto que pasa a la casa conserva su fecha de alta en los dos libros: con una por
       aparato, deshacerlo en uno lo sacaba del personal y lo dejaba en la casa. La
       devolución es de ahora: con la fecha del gasto, un punto de partida la absorbía. */
    const stamp = <T extends object>(movement: T, pierna: "gasto" | "repone" | "pago" | "devuelve"): Movement =>
      ({ ...movement, id: idDe(pierna), linkId, createdAt: pierna === "devuelve" ? t : input.replaces?.createdAt ?? t, updatedAt: t,
        ...(pierna === "gasto" && input.replaces ? { inHouseSince: t } : {}),
        // Solo en el libro propio: la casa no necesita saber qué gasto era.
        ...(pierna === "pago" && input.replaces ? { insteadOf: [input.replaces.movementId] } : {}) } as unknown as Movement);

    // Resolved from the PAYER's own book, which is the only place the medium has a
    // name. With that book absent — her phone recording what he paid — there is no
    // label to state, and inventing one would be worse than saying nothing.
    const paidWith = input.shareMedium ? mediumOf(input.instrument, input.payerProfileId, privateBase) : undefined;
    /* Si quien paga lo hace en cuotas, la CASA reparte el gasto en tantos
       ciclos como cuotas, desde el primer depósito que la puede cubrir. La pierna compartida
       no nombra la tarjeta ni el estado de cuenta —no puede—: sólo declara
       en cuántas partes lo paga la casa. El libro guarda el gasto entero;
       lo que se reparte es la lectura del ciclo. */
    const householdSpread = input.installments && input.installments.count >= 2
      ? { count: input.installments.count, startCycle: firstInstallmentCycle(prepared.document, input.payerProfileId, input.date) }
      : undefined;
    const sharedExpense: MovementInput = {
      kind: "expense", amountMinor: input.amountMinor, date: input.date, time: input.time, note: input.note,
      paymentMethod: "debit", accountId: cashBoxId, categoryId: input.sharedCategoryId, behavior: input.behavior,
      paidBy: input.payerProfileId, split: input.split, ...(paidWith ? { paidWith } : {}),
      ...(householdSpread ? { householdSpread } : {})
    };
    const replenish: MovementInput = {
      kind: "transfer", amountMinor: input.amountMinor, date: input.date, note: input.note,
      from: { kind: "account", id: input.payerProfileId, profileId: input.payerProfileId },
      to: { kind: "account", id: cashBoxId }
    };
    const sharedCheck = [sharedExpense, replenish].map((movement) => validateMovement(movement, prepared.document)).find((result) => !result.ok);
    if (sharedCheck && !sharedCheck.ok) return this.reject(sharedCheck.errors[0]);

    // The card leg lives in the PAYER's book, and ADR-0003 asks every expense to name
    // a live category OF THAT BOOK. The house's categories are not in it: «Limpieza»,
    // «Mascota» and anything else they invent for the house are ids that exist only
    // there. Until now that rejected the whole advance with «La categoría no existe»,
    // which is true and useless — and it hit the most common way this house pays.
    //
    // The category on this leg is a label, not a total: `isOwnSpend` already keeps
    // advances out of the payer's own category figures. So the fallback anchors it on
    // one personal category named for what the row actually is, created once.
    let privateCategories = privateBase?.categories;
    let privateGroups = privateBase?.categoryGroups;
    const privateCategoryId = (() => {
      if (!privateBase) return undefined;
      const live = (id?: string) => id != null && privateBase.categories.some((c) => c.id === id && c.deletedAt == null && !c.archived);
      if (live(input.privateCategoryId)) return input.privateCategoryId as string;
      if (live(input.sharedCategoryId)) return input.sharedCategoryId;
      const existing = privateBase.categories.find((c) => c.id === HOUSEHOLD_ADVANCE_CATEGORY_ID && c.deletedAt == null);
      if (existing) return existing.id;
      privateCategories = conFilaFija(privateBase.categories, householdAdvanceCategory(t));
      if (!privateBase.categoryGroups.some((group) => group.id === HOUSEHOLD_ADVANCE_GROUP_ID && group.deletedAt == null)) {
        privateGroups = conFilaFija(privateBase.categoryGroups, householdAdvanceGroup(t));
      }
      return HOUSEHOLD_ADVANCE_CATEGORY_ID;
    })();

    // What his own book should be able to say about this row: that it was for the
    // house, and of what kind. Read from the SHARED book, which is where that category
    // has a name.
    const houseCategory = prepared.document.categories.find((c) => c.id === input.sharedCategoryId);
    const houseCategoryLabel = houseCategory?.name;
    const forHousehold = houseCategoryLabel
      ? { profileId: input.sharedProfileId, categoryLabel: houseCategoryLabel, ...(houseCategory?.emoji ? { categoryEmoji: houseCategory.emoji } : {}) }
      : undefined;

    let privateLeg: MovementInput | undefined;
    if (privateBase) {
      // Las etiquetas del gasto reemplazado siguen en el libro de quien las puso.
      const tags = input.replaces && privateBase.movements.find((m) => m.id === input.replaces!.movementId)?.tags;
      privateLeg = instrument.method === "debit"
        ? {
            kind: "transfer", amountMinor: input.amountMinor, date: input.date, time: input.time, note: input.note,
            from: { kind: "account", id: instrument.accountId },
            to: { kind: "account", id: cashBoxId, profileId: input.sharedProfileId },
            ...(input.inBalance ? { inBalance: true } : {}),
            ...(forHousehold ? { forHousehold } : {}), ...(tags?.length ? { tags } : {})
          }
        : {
            kind: "expense", amountMinor: input.amountMinor, date: input.date, time: input.time, note: input.note,
            paymentMethod: "credit", cardId: instrument.cardId, cardCurrency: instrument.cardCurrency,
            categoryId: privateCategoryId as string, behavior: input.behavior,
            ...(input.installments ? { installments: input.installments } : {}),
            advanceFor: input.sharedProfileId, ...(forHousehold ? { forHousehold } : {}), ...(tags?.length ? { tags } : {})
          };
      // Esa subcategoría sólo nombra la fila: archivarla no impide registrar otro gasto de la casa.
      const privateCheck = validateMovement(privateLeg, { ...privateBase, categories: privateCategories ?? privateBase.categories }, { preservedIds: new Set([HOUSEHOLD_ADVANCE_CATEGORY_ID]) });
      if (!privateCheck.ok) return this.reject(privateCheck.errors[0]);
    }

    let returnLegs: { shared: Movement; private?: Movement } | undefined;
    if (input.returnedTo) {
      if (householdSpread) return this.reject("Una compra en cuotas se devuelve cuota por cuota.");
      const legs = this.settlementLegs(sharedProfile, prepared.document, privateBase, {
        memberProfileId: input.payerProfileId, amountMinor: input.amountMinor, date: input.date,
        note: `Devolución de ${input.note?.trim() || houseCategoryLabel || "un gasto"}`,
        target: { kind: "account", id: input.returnedTo }, returnOf: linkId
      });
      if ("error" in legs) return this.reject(legs.error);
      const returnLink = input.replaces ? `${linkId}-devuelve` : uid("lnk");
      const stampReturn = (leg: MovementInput): Movement => ({ ...stamp(leg, "devuelve"), linkId: returnLink });
      returnLegs = { shared: stampReturn(legs.shared), ...(legs.private ? { private: stampReturn(legs.private) } : {}) };
    }

    const sharedDocument: ProfileDocument = {
      ...prepared.document,
      movements: [stamp(sharedExpense, "gasto"), stamp(replenish, "repone"), ...(returnLegs ? [returnLegs.shared] : []), ...prepared.document.movements]
    };
    const privateDocument = privateBase && privateLeg
      ? { ...privateBase, categories: privateCategories ?? privateBase.categories, categoryGroups: privateGroups ?? privateBase.categoryGroups,
          recurringRules: input.replaces ? sinReabrirElFijo(privateBase, input.replaces.movementId, t) : privateBase.recurringRules, movements: [
          stamp(privateLeg, "pago"),
          ...(returnLegs?.private ? [returnLegs.private] : []),
          ...(input.replaces
            ? privateBase.movements.map((m) => (m.id === input.replaces!.movementId && m.deletedAt == null ? { ...m, deletedAt: t, updatedAt: t } : m))
            : privateBase.movements)
        ] }
      : undefined;

    if (active.profileId === input.payerProfileId) return this.commitAct(privateDocument!, { next: sharedDocument, base: sharedBase }, t);
    return this.commitAct(sharedDocument, privateDocument && privateBase ? { next: privateDocument, base: privateBase } : undefined, t);
  }

  /* Declarar que unas cuotas de apertura son de la casa.
   *
   * Es la otra puerta por la que entra un gasto de la casa pagado en cuotas, y
   * la que el caso real de Gonzalo usó: cuando empezó a registrar, la lavadora
   * ya estaba comprada y la declaró como `openingInstallments` de su
   * Mastercard —3 × S/ 612.35 desde octubre—. Una cuota de apertura es DEUDA
   * pura, sin categoría y sin vínculo con ningún libro, así que no había forma
   * de decir que era de la casa.
   *
   * NO se escribe nada en el libro privado: la deuda YA está en la tarjeta y
   * volver a anotarla como gasto la contaría dos veces. Lo que se escribe es
   * el par del libro compartido —el gasto contra la caja, repartido en tantos
   * ciclos como cuotas, y el reintegro que lo ancla a quien lo puso— que es lo
   * mismo que hace un adelanto normal.
   */
  declareOpeningInstallmentsForHousehold(input: {
    cardId: string;
    planId: string;
    sharedProfileId: string;
    payerProfileId: string;
    sharedCategoryId: string;
    behavior: ExpenseBehavior;
    /** Cómo se reparte ESTA compra; sin él, como el resto del ciclo. */
    split?: Split;
  }): boolean {
    const active = this.snapshot.document;
    if (input.sharedProfileId === input.payerProfileId) return this.reject("Un gasto de la casa debe registrarse en la casa.");
    const sharedProfile = this.snapshot.registry.profiles.find((candidate) => candidate.id === input.sharedProfileId);
    if (sharedProfile?.kind !== "shared") return this.reject("El perfil que recibe el gasto no es un perfil compartido.");
    if (!(sharedProfile.linkedProfileIds ?? []).includes(input.payerProfileId)) return this.reject("Quien paga no es integrante de esta casa.");

    const privateBase = active.profileId === input.payerProfileId ? active : this.repo.loadProfile(input.payerProfileId);
    if (!privateBase) return this.reject("El perfil del titular de la tarjeta no está en este aparato.");
    const card = privateBase.creditCards.find((candidate) => candidate.id === input.cardId && candidate.deletedAt == null);
    if (!card) return this.reject("No se encontró esa tarjeta.");
    const plan = (card.openingInstallments ?? []).find((candidate) => candidate.id === input.planId);
    if (!plan) return this.reject("No se encontró ese plan de cuotas.");
    if (plan.forHousehold) return this.reject("Esas cuotas ya son un gasto de la casa.");
    if (plan.count < 1) return this.reject("La compra no tiene cuotas pendientes.");

    const sharedBase = active.profileId === input.sharedProfileId ? active : this.repo.loadProfile(input.sharedProfileId);
    if (!sharedBase) return this.reject("No se encontró la casa.");
    const prepared = this.ensureHouseholdCashBox(sharedBase, sharedProfile);
    if (!prepared) return this.reject("El perfil compartido no tiene integrantes.");
    const { cashBoxId } = prepared;
    const cashBox = prepared.document.accounts.find((account) => account.id === cashBoxId);
    if (cashBox && cashBox.currency !== plan.currency) return this.reject("Las cuotas deben estar en la moneda de la casa.");

    const houseCategory = prepared.document.categories.find((c) => c.id === input.sharedCategoryId && c.deletedAt == null);
    if (!houseCategory) return this.reject("Elige una subcategoría de la casa.");

    /* Los ids salen de la compra: declararla en dos aparatos sin conexión es un solo gasto. */
    const enlaces = new Set(prepared.document.movements.map((m) => m.linkId));
    const linkId = idDerivado("cuotas", [card.id, plan.id], (candidato) => enlaces.has(candidato));
    const t = now();
    const stamp = <T extends object>(movement: T, pierna: "gasto" | "repone"): Movement => ({ ...movement, id: `${linkId}-${pierna}`, linkId, createdAt: t, updatedAt: t } as unknown as Movement);
    // Lo que falta por pagar, que es lo que la casa asume desde hoy.
    const amountMinor = plan.amountMinor * plan.count;

    const sharedExpense: MovementInput = {
      kind: "expense", amountMinor, date: card.openingAsOf, note: plan.label,
      paymentMethod: "debit", accountId: cashBoxId, categoryId: input.sharedCategoryId, behavior: input.behavior,
      paidBy: input.payerProfileId,
      /* Una cuota por ciclo, desde el mes que el plan declara. El libro de la
         casa no sabe —ni debe— de qué tarjeta salen: sólo en cuántas partes las
         paga. */
      householdSpread: { count: plan.count, startCycle: plan.startMonth },
      ...(input.split ? { split: input.split } : {})
    };
    const replenish: MovementInput = {
      kind: "transfer", amountMinor, date: card.openingAsOf, note: plan.label,
      from: { kind: "account", id: input.payerProfileId, profileId: input.payerProfileId },
      to: { kind: "account", id: cashBoxId }
    };
    const check = [sharedExpense, replenish].map((movement) => validateMovement(movement, prepared.document)).find((result) => !result.ok);
    if (check && !check.ok) return this.reject(check.errors[0]);

    const sharedDocument: ProfileDocument = {
      ...prepared.document,
      movements: [stamp(sharedExpense, "gasto"), stamp(replenish, "repone"), ...prepared.document.movements]
    };
    const privateDocument: ProfileDocument = {
      ...privateBase,
      creditCards: privateBase.creditCards.map((candidate) => candidate.id !== card.id ? candidate : {
        ...candidate,
        openingInstallments: (candidate.openingInstallments ?? []).map((candidatePlan) => candidatePlan.id !== plan.id ? candidatePlan : {
          ...candidatePlan,
          forHousehold: { profileId: input.sharedProfileId, categoryLabel: houseCategory.name, linkId, declaredAt: t }
        }),
        updatedAt: t
      })
    };

    if (active.profileId === input.payerProfileId) return this.commitAct(privateDocument, { next: sharedDocument, base: sharedBase }, t);
    return this.commitAct(sharedDocument, { next: privateDocument, base: privateBase }, t);
  }

  // ADR-0005 case 4, "liquidación": «una transferencia común que reduce la posición
  // interpersonal; no es un gasto nuevo». Paying a member back is not the house spending
  // money — the house already spent it when they fronted it, and counting it again would
  // double the month. So it is a transfer with two legs, never an expense.
  // For this household that single act IS "pagamos la tarjeta con lo de la cuenta común":
  // the shared leg empties the joint account towards him, the private leg lands on his
  // card and `cardDebt` subtracts it, so his debt falls without inventing an income.
  addHouseholdSettlement(input: {
    sharedProfileId: string;
    memberProfileId: string;
    amountMinor: Minor;
    date: string;
    note?: string;
    fromAccountId?: string;
    target: { kind: "account"; id: string } | { kind: "card"; id: string; currency?: string };
    /** Cómo se llama la tarjeta en el libro de la casa. Si no se pasa y el libro
     *  del miembro está en este equipo, se toma de ahí. */
    targetLabel?: string;
    /** El `linkId` del gasto que se devuelve. */
    returnOf?: string;
    /** El saldo guardado ese día en la cuenta de destino ya lo incluye. */
    inBalance?: boolean;
  }): boolean {
    const active = this.snapshot.document;
    if (input.sharedProfileId === input.memberProfileId) return this.reject("Una devolución va de la casa a una persona.");
    const sharedProfile = this.snapshot.registry.profiles.find((candidate) => candidate.id === input.sharedProfileId);
    if (sharedProfile?.kind !== "shared") return this.reject("El perfil que devuelve no es un perfil compartido.");
    if (!(sharedProfile.linkedProfileIds ?? []).includes(input.memberProfileId)) return this.reject("Quien recibe la devolución no es integrante de esta casa.");

    const sharedBase = active.profileId === input.sharedProfileId ? active : this.repo.loadProfile(input.sharedProfileId);
    if (!sharedBase) return this.reject("No se encontró la casa.");
    const privateBase = active.profileId === input.memberProfileId ? active : this.repo.loadProfile(input.memberProfileId);

    const legs = this.settlementLegs(sharedProfile, sharedBase, privateBase, input);
    if ("error" in legs) return this.reject(legs.error);

    const linkId = uid("lnk");
    const t = now();
    const stamp = <T extends object>(movement: T): Movement => ({ ...movement, id: uid("mov"), linkId, createdAt: t, updatedAt: t } as unknown as Movement);

    const sharedDocument: ProfileDocument = { ...sharedBase, movements: [stamp(legs.shared), ...sharedBase.movements] };
    const privateDocument = privateBase && legs.private
      ? { ...privateBase, movements: [stamp(legs.private), ...privateBase.movements] }
      : undefined;

    if (active.profileId === input.memberProfileId) return this.commitAct(privateDocument!, { next: sharedDocument, base: sharedBase }, t);
    return this.commitAct(sharedDocument, privateDocument && privateBase ? { next: privateDocument, base: privateBase } : undefined, t);
  }

  /** Las dos piernas de una devolución de la casa, revisadas y sin guardar. Las
   *  usan la devolución suelta y la compra que se registra ya devuelta. */
  private settlementLegs(sharedProfile: Profile, sharedBase: ProfileDocument, privateBase: ProfileDocument | null | undefined, input: {
    memberProfileId: string;
    amountMinor: Minor;
    date: string;
    note?: string;
    fromAccountId?: string;
    target: { kind: "account"; id: string } | { kind: "card"; id: string; currency?: string };
    targetLabel?: string;
    returnOf?: string;
    inBalance?: boolean;
  }): { shared: MovementInput; private?: MovementInput } | { error: string } {
    const fail = (error = "Revisa los datos de la devolución.") => ({ error });
    // Same as `addContribution`: only this side has the house's book open, so it
    // resolves the joint account instead of making every screen carry it.
    const fromAccountId = input.fromAccountId
      ?? householdCommonAccountId(sharedBase, [...new Set(sharedProfile.linkedProfileIds ?? [])]);
    if (!fromAccountId) return fail("La casa necesita una cuenta común con todos sus integrantes como titulares.");
    if (sharedBase.accounts.find((account) => account.id === fromAccountId)?.liquidity === "caja") {
      return fail("La devolución se registra desde la cuenta común.");
    }

    // The shared leg names the MEMBER, not the card or account the money lands on: that
    // destination is theirs, and ADR-0005 L46 keeps a personal account out of a shared
    // event. The house's book needs to know who was paid back and how much, nothing more.
    /* Cuando lo que se paga es una tarjeta, la pierna compartida lleva su
       ETIQUETA. Sin ella, un miembro con dos tarjetas deja el cierre ambiguo y
       habría que inventar un FIFO para adivinar cuál se pagó. Es etiqueta y
       dueño, nunca un `LedgerRef` a una tarjeta ajena: ADR-0005 L46 intacto, y
       `paidWith` vive en `MovementBase`, así que una transferencia puede
       llevarlo sin tocar el modelo. */
    const targetLabel = input.target.kind === "card"
      ? input.targetLabel ?? privateBase?.creditCards.find((card) => card.id === input.target.id)?.name
      : undefined;
    const sharedLeg: MovementInput = {
      kind: "transfer", amountMinor: input.amountMinor, date: input.date, note: input.note,
      from: { kind: "account", id: fromAccountId },
      to: { kind: "account", id: input.memberProfileId, profileId: input.memberProfileId },
      ...(input.returnOf ? { returnOf: input.returnOf } : {}),
      ...(targetLabel ? { paidWith: { ownerProfileId: input.memberProfileId, label: targetLabel, kind: "card" as const } } : {})
    };
    const sharedCheck = validateMovement(sharedLeg, sharedBase);
    if (!sharedCheck.ok) return fail(sharedCheck.errors[0]);

    let privateLeg: MovementInput | undefined;
    if (privateBase) {
      privateLeg = {
        kind: "transfer", amountMinor: input.amountMinor, date: input.date, note: input.note,
        from: { kind: "account", id: fromAccountId, profileId: sharedProfile.id },
        to: input.target,
        ...(input.returnOf ? { returnOf: input.returnOf } : {}), ...(input.inBalance ? { inBalance: true } : {})
      };
      const privateCheck = validateMovement(privateLeg, privateBase);
      if (!privateCheck.ok) return fail(privateCheck.errors[0]);
    }

    return { shared: sharedLeg, ...(privateLeg ? { private: privateLeg } : {}) };
  }

  editMovement(id: string, input: MovementInput): boolean {
    const doc = this.snapshot.document;
    const existing = doc.movements.find((m) => m.id === id);
    if (!existing) return false;
    if (existing.deletedAt != null) return this.reject("Este movimiento ya se eliminó. Regístralo de nuevo.", "blocked");
    /* Un pago ya guardado que pasó de la deuda se sigue pudiendo corregir (la
       nota, la cuenta, la fecha) mientras el monto no suba. */
    if (existing.kind === "expense" && existing.juntaFeeOf && (input.kind !== "expense" || input.amountMinor !== existing.amountMinor || input.date !== existing.date || input.accountId !== existing.accountId)) {
      return this.reject("Este descuento es parte de un pozo. Elimina el pozo para corregirlo.", "blocked");
    }
    const samePayment = existing.kind === "transfer" && input.kind === "transfer" && existing.to.id === input.to.id && existing.to.currency === input.to.currency
      && (input.amountToMinor ?? input.amountMinor) <= (existing.amountToMinor ?? existing.amountMinor);
    const res = validateMovement(input, doc, { movementId: id, preservedIds: idsQueUsa(existing), acceptOverpayment: samePayment });
    if (!res.ok) return this.reject(res.errors[0]);
    /* Los campos que describen el HECHO, no el movimiento, sobreviven a la edición:
     * el formulario no los conoce y `{ ...input }` los borraba. Perder `paidBy`
     * dejaba a la casa sin saber quién puso la plata —y el reparto entero mal— y
     * perder `linkId` desataba las tres piernas, dejando el adelanto imposible de
     * borrar entero después. Medido el 2026-09-19: editar un gasto de la casa
     * perdía los dos y dejaba la caja en −4.400. */
    /* DESPUÉS del spread, y no antes: `buildMovementInput` emite
     * `paidBy: form.paidBy || undefined`, así que la clave EXISTE con valor
     * `undefined` y `...input` pisaba el valor preservado. `linkId` sobrevivía de
     * casualidad, sólo porque el formulario no lo emite. Un `undefined` del
     * formulario significa «no lo sé», no «bórralo»: quien lo sabe es el
     * movimiento que ya estaba. */
    const keep = <T,>(fromInput: T | undefined, fromExisting: T | undefined): T | undefined =>
      fromInput !== undefined ? fromInput : fromExisting;
    /* Y todo campo que el formulario NI SIQUIERA emite es del hecho, no de la
     * edición: se conserva. `buildMovementInput` emite siempre las claves que
     * controla (aunque valgan `undefined`, que ahí sí significa «vacío»), así
     * que lo AUSENTE es lo que no conoce: el reparto en ciclos de la casa y el
     * medio (`householdSpread`, `paidWith`), la marca de revisado, la regla que
     * confirmó un ingreso con «Llegó», el bruto y la retención… Antes se
     * perdían al corregir una nota. Sólo si el tipo sigue siendo el mismo, y
     * sin los campos de un medio de pago que se abandonó. */
    const DE_TARJETA = ["cardId", "cardCurrency", "installments"];
    const DE_CUENTA = ["accountId", "paymentMedium", "instrumentId"];
    const heredado: Record<string, unknown> = {};
    if (existing.kind === input.kind) {
      const cambioDeMedio = existing.kind === "expense" && input.kind === "expense" && existing.paymentMethod !== input.paymentMethod;
      const abandonados = cambioDeMedio ? (existing.paymentMethod === "credit" ? DE_TARJETA : DE_CUENTA) : [];
      for (const [clave, valor] of Object.entries(existing)) {
        if (!(clave in input) && !abandonados.includes(clave)) heredado[clave] = valor;
      }
    }
    const movement = {
      ...heredado,
      ...input,
      id,
      linkId: keep((input as { linkId?: string }).linkId, existing.linkId),
      ...(existing.kind === "expense" && input.kind === "expense" ? {
        paidBy: keep(input.paidBy, existing.paidBy),
        split: keep(input.split, existing.split),
        advanceFor: keep(input.advanceFor, existing.advanceFor),
        forHousehold: keep(input.forHousehold, existing.forHousehold)
      } : {}),
      createdAt: existing.createdAt,
      updatedAt: now(),
      deletedAt: existing.deletedAt
    } as Movement;

    /* Una pierna de un hecho de varias no se edita sola: cambiar aquí el monto
     * dejaba a las otras con el viejo y la caja descuadrada. Borrar el adelanto
     * entero y registrarlo de nuevo sí es un camino completo, y desde `4e802ff`
     * funciona en los dos libros. */
    if (existing.linkId && input.amountMinor !== existing.amountMinor) {
      return this.reject("Este gasto está en tu perfil y en la casa. Elimínalo y regístralo con el monto correcto.", "blocked");
    }
    const prospectiveDocument = { ...doc, movements: devolucionesConSuGasto(doc.movements.map((candidate) => (candidate.id === id ? movement : candidate)), new Set([id]), now()) };
    const dependentRefunds = prospectiveDocument.movements.filter((candidate) => candidate.deletedAt == null && candidate.kind === "expense" && candidate.refundOf === id);
    for (const refund of dependentRefunds) {
      const dependentResult = validateMovement(refund, prospectiveDocument, { movementId: refund.id, preservedIds: idsQueUsa(refund) });
      if (!dependentResult.ok) return this.reject("El cambio no es compatible con el reembolso de este gasto. Corrige o elimina primero el reembolso.", "blocked");
    }
    const enNegativo = this.ahorroEnNegativo(doc, prospectiveDocument) ?? this.yaEnAcuerdo(doc, prospectiveDocument);
    if (enNegativo) return this.reject(enNegativo, "blocked");
    const t = now();
    return this.commitAct(prospectiveDocument, input.amountMinor === existing.amountMinor && input.date === existing.date ? undefined
      : this.noticeOf(doc, existing, (notice, at) => ({ ...notice, amountMinor: input.amountMinor, date: input.date, updatedAt: at }), t), t);
  }

  /* Cambiar la categoría desde la fila, sin abrir el formulario (revamp,
   * regla «tocar da más»). Pasa por `editMovement` entero: la categoría nueva
   * se valida como cualquier edición y los campos de la casa sobreviven. Un
   * gasto repartido entre varias categorías no tiene UNA categoría que
   * cambiar, así que se abre para editarlo completo. En un ingreso lo que se
   * cambia es la fuente, que es su categoría. */
  recategorizeMovement(id: string, categoryId: string, options?: { review?: boolean }): boolean {
    const existing = this.snapshot.document.movements.find((m) => m.id === id && m.deletedAt == null);
    if (!existing || existing.kind === "transfer") return false;
    if (existing.kind === "expense" && existing.splits?.length) {
      return this.reject("Este gasto está repartido entre varias subcategorías. Se cambian al editarlo.", "blocked");
    }
    const { id: _id, createdAt: _c, updatedAt: _u, deletedAt: _d, ...datos } = existing;
    const rest = sinNombreViejo(datos, existing.kind === "expense"
      ? this.snapshot.document.categories.find((c) => c.id === existing.categoryId)?.name
      : this.snapshot.document.incomeSources.find((source) => source.id === existing.sourceId)?.name);
    /* Desde Por revisar, elegir la categoría es confirmarla: un solo acto, un
       solo deshacer. */
    const reviewed = options?.review ? { reviewedAt: now() } : {};
    const input = (existing.kind === "expense" ? { ...rest, ...reviewed, categoryId } : { ...rest, ...reviewed, sourceId: categoryId }) as MovementInput;
    return this.editMovement(id, input);
  }

  /* Inversiones y bienes. Crear lleva su primer valor; después, cada
   * «Actualizar valor» agrega una anotación con fecha (la del mismo día la
   * reemplaza). Nada de esto mueve plata: comprar el fondo con tu cuenta sigue
   * siendo un gasto o una transferencia que registras aparte, si quieres. */
  addAsset(input: { name: string; kind: AssetKind; currency: string; valueMinor: Minor; date: string }): boolean {
    const doc = this.snapshot.document;
    const name = input.name.trim();
    if (!name) return this.reject("Escribe un nombre.");
    if (!Number.isInteger(input.valueMinor) || input.valueMinor < 0) return this.reject("Escribe un valor válido, mayor o igual que cero.");
    if (!isValidISODate(input.date)) return this.reject("Esa fecha no es válida.");
    const t = now();
    const asset: Asset = { id: uid("asset"), name, kind: input.kind, currency: input.currency, valuations: [{ date: input.date, valueMinor: input.valueMinor }], updatedAt: t };
    return this.commit({ ...doc, assets: [...(doc.assets ?? []), asset] });
  }

  valueAsset(id: string, valueMinor: Minor, date: string): boolean {
    const doc = this.snapshot.document;
    const asset = (doc.assets ?? []).find((candidate) => candidate.id === id && candidate.deletedAt == null);
    if (!asset) return this.reject(yaNoExiste("Esa inversión"));
    if (!Number.isInteger(valueMinor) || valueMinor < 0) return this.reject("Escribe un valor válido, mayor o igual que cero.");
    if (!isValidISODate(date)) return this.reject("Esa fecha no es válida.");
    const valuations = [...asset.valuations.filter((valuation) => valuation.date !== date), { date, valueMinor }].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return this.commit({ ...doc, assets: doc.assets.map((candidate) => (candidate.id === id ? { ...candidate, valuations, updatedAt: now() } : candidate)) });
  }

  removeAsset(id: string): boolean {
    const doc = this.snapshot.document;
    if (!(doc.assets ?? []).some((asset) => asset.id === id && asset.deletedAt == null)) return this.reject(yaNoExiste("Esa inversión"));
    return this.commit({ ...doc, assets: tombstone(doc.assets, id) });
  }

  /* Reglas de autocategorización: «si la descripción dice X, es Y». Una por
   * texto y tipo: repetir el texto reemplaza la categoría en vez de crear una
   * regla gemela que competiría con la primera. */
  upsertCategoryRule(input: { id?: string; match: string; type: CategoryRule["type"]; categoryId: string }): boolean {
    const doc = this.snapshot.document;
    const match = input.match.trim().replace(/\s+/g, " ");
    if (normalizeForMatch(match).length < 2) return this.reject("Escribe al menos dos letras para reconocer la descripción.");
    const exists = input.type === "expense"
      ? doc.categories.some((c) => c.id === input.categoryId && c.deletedAt == null && !c.archived)
      : doc.incomeSources.some((source) => source.id === input.categoryId && source.deletedAt == null && !source.archived);
    if (!exists) return this.reject(input.type === "expense" ? yaNoExiste("Esa subcategoría") : yaNoExiste("Esa fuente"));
    const rules = doc.categoryRules ?? [];
    const t = now();
    const twin = rules.find((rule) => rule.deletedAt == null && rule.id !== input.id && rule.type === input.type && normalizeForMatch(rule.match) === normalizeForMatch(match));
    const targetId = input.id ?? twin?.id;
    if (targetId && rules.some((rule) => rule.id === targetId && rule.deletedAt == null)) {
      // Corregir el texto hasta igualar otra regla la reemplaza: no quedan gemelas.
      return this.commit({ ...doc, categoryRules: rules.map((rule) => (twin && rule.id === twin.id && twin.id !== targetId ? { ...rule, deletedAt: t, updatedAt: t } : rule.id === targetId ? { ...rule, match, type: input.type, categoryId: input.categoryId, updatedAt: t } : rule)) });
    }
    return this.commit({ ...doc, categoryRules: [...rules, { id: uid("crule"), match, type: input.type, categoryId: input.categoryId, updatedAt: t }] });
  }

  removeCategoryRule(id: string): boolean {
    const doc = this.snapshot.document;
    if (!(doc.categoryRules ?? []).some((rule) => rule.id === id && rule.deletedAt == null)) return this.reject(yaNoExiste("Esa regla"));
    return this.commit({ ...doc, categoryRules: tombstone(doc.categoryRules, id) });
  }

  /* Comentarios en los gastos de la casa (Gonzalo, 2026-12-12). Sólo el libro
   * compartido los lleva: en un libro personal no hay con quién hablar. Firma
   * el dueño de este aparato, que es la persona que lo usa; editar o borrar es
   * sólo de quien lo escribió, para que nadie cambie lo que dijo el otro. */
  private commentContext(): { doc: ProfileDocument; author: string } | string {
    const registry = this.snapshot.registry;
    const doc = this.snapshot.document;
    const house = registry.profiles.find((profile) => profile.id === doc.profileId);
    if (house?.kind !== "shared") return "Los comentarios son para los gastos de la casa.";
    const author = deviceOwnerId(registry);
    if (!author) return "Para comentar, elige tu perfil en Ajustes › Perfiles.";
    return { doc, author };
  }

  addMovementComment(movementId: string, text: string): boolean {
    const context = this.commentContext();
    if (typeof context === "string") return this.reject(context);
    const { doc, author } = context;
    const clean = text.trim();
    if (!clean) return this.reject("Escribe el comentario antes de enviarlo.");
    if (clean.length > MOVEMENT_COMMENT_MAX) return this.reject(`Un comentario tiene hasta ${MOVEMENT_COMMENT_MAX} caracteres.`);
    const movement = doc.movements.find((candidate) => candidate.id === movementId && candidate.deletedAt == null);
    if (!movement) return this.reject(yaNoExiste("Ese gasto"));
    const t = now();
    const comment: MovementComment = { id: uid("cmt"), movementId, authorProfileId: author, text: clean, createdAt: t, updatedAt: t };
    return this.commit({ ...doc, movementComments: [...(doc.movementComments ?? []), comment] });
  }

  editMovementComment(id: string, text: string): boolean {
    const context = this.commentContext();
    if (typeof context === "string") return this.reject(context);
    const { doc, author } = context;
    const comments = doc.movementComments ?? [];
    const current = comments.find((comment) => comment.id === id && comment.deletedAt == null);
    if (!current) return this.reject(yaNoExiste("Ese comentario"));
    if (current.authorProfileId !== author) return this.reject("Solo quien escribió un comentario puede cambiarlo.");
    const clean = text.trim();
    if (!clean) return this.reject("El comentario está vacío.");
    if (clean.length > MOVEMENT_COMMENT_MAX) return this.reject(`Un comentario tiene hasta ${MOVEMENT_COMMENT_MAX} caracteres.`);
    if (clean === current.text) return true;
    const t = now();
    return this.commit({ ...doc, movementComments: comments.map((comment) => (comment.id === id ? { ...comment, text: clean, editedAt: t, updatedAt: t } : comment)) });
  }

  removeMovementComment(id: string): boolean {
    const context = this.commentContext();
    if (typeof context === "string") return this.reject(context);
    const { doc, author } = context;
    const comments = doc.movementComments ?? [];
    const current = comments.find((comment) => comment.id === id && comment.deletedAt == null);
    if (!current) return this.reject(yaNoExiste("Ese comentario"));
    if (current.authorProfileId !== author) return this.reject("Solo quien escribió un comentario puede eliminarlo.");
    return this.commit({ ...doc, movementComments: tombstone(comments, id) });
  }

  /* Varios movimientos a la vez, en UN acto: un solo «Deshacer» los devuelve
   * todos. Se toca sólo lo que se puede tocar sin romper nada —un gasto
   * repartido pide abrirlo, y un acto de la casa (`linkId`) vive en dos libros
   * y se retira uno por uno— y lo demás se cuenta como omitido para decirlo. */
  recategorizeMovements(ids: string[], categoryId: string): { changed: number; skipped: number } | null {
    const doc = this.snapshot.document;
    const wanted = new Set(ids);
    const stamp = now();
    let changed = 0;
    let skipped = 0;
    /* En el libro de la casa, un gasto que alguien adelantó (contra la caja,
       con `paidBy`) SÍ cambia de categoría: la categoría vive sólo aquí. La
       palta y el culantro de S/ 1.40 habían caído en Despensa y no había cómo
       moverlos a «Compras menores Bodega» (Gonzalo, 2026-10-03). */
    const shared = this.snapshot.registry.profiles.find((p) => p.id === doc.profileId)?.kind === "shared";
    const caja = new Set(doc.accounts.filter((a) => a.liquidity === "caja").map((a) => a.id));
    const houseAdvance = (m: Movement) => shared && m.kind === "expense" && Boolean(m.linkId && m.paidBy && m.accountId && caja.has(m.accountId));
    const payers = new Set<string>();
    const nombres = new Map(doc.categories.map((c) => [c.id, c.name]));
    const cambiados = new Set<string>();
    const recategorizados = doc.movements.map((m) => {
      if (!wanted.has(m.id) || m.deletedAt != null) return m;
      // Una devolución elegida junto con su gasto va con él: no es un omitido.
      if (m.kind === "expense" && m.refundOf && wanted.has(m.refundOf)) return m;
      if (m.kind !== "expense" || (m.linkId && !houseAdvance(m)) || (m.splits?.length ?? 0) > 0) { skipped += 1; return m; }
      if (houseAdvance(m) && m.paidBy && m.categoryId !== categoryId) payers.add(m.paidBy);
      if (m.categoryId === categoryId) return m;
      const { id: _id, createdAt: _c, updatedAt: _u, deletedAt: _d, ...rest } = m;
      const check = validateMovement({ ...rest, categoryId } as MovementInput, doc, { movementId: m.id, preservedIds: idsQueUsa(m), enforceCurrentFunds: false });
      if (!check.ok) { skipped += 1; return m; }
      changed += 1;
      cambiados.add(m.id);
      return { ...sinNombreViejo(m, nombres.get(m.categoryId)), categoryId, updatedAt: stamp };
    });
    const movements = devolucionesConSuGasto(recategorizados, cambiados, stamp);
    if (changed === 0) {
      this.reject(skipped ? "La subcategoría de estos movimientos se cambia uno por uno." : "Ya estaban en esa subcategoría.");
      return null;
    }
    const next = { ...doc, movements };
    // El libro de quien pagó, si vive aquí, dice lo mismo en el mismo acto.
    const books = [...payers].filter((id) => id !== doc.profileId).map((id) => this.repo.loadProfile(id)).filter((book): book is ProfileDocument => Boolean(book));
    if (books.length > 1) { this.reject("Elige los gastos de una sola persona a la vez."); return null; }
    const book = books[0];
    const relabeled = book ? refreshHouseholdLabels(book, next, stamp) : null;
    return this.commitAct(next, book && relabeled ? { next: relabeled, base: book } : undefined, stamp) ? { changed, skipped } : null;
  }

  /** Pasar varios ingresos a otra fuente en UN acto (la regla automática que se
   *  aplica a lo ya registrado). Uno por uno eran tantos «Deshacer» como
   *  ingresos, y si fallaba a la mitad quedaba hecho a medias. */
  reassignIncomeSource(ids: string[], sourceId: string): { changed: number; skipped: number } | null {
    const doc = this.snapshot.document;
    if (!doc.incomeSources.some((source) => source.id === sourceId && source.deletedAt == null && !source.archived)) { this.reject(yaNoExiste("Esa fuente")); return null; }
    const wanted = new Set(ids);
    const nombres = new Map(doc.incomeSources.map((source) => [source.id, source.name]));
    const stamp = now();
    let changed = 0;
    let skipped = 0;
    const movements = doc.movements.map((m) => {
      if (!wanted.has(m.id) || m.deletedAt != null) return m;
      if (m.kind !== "income" || m.linkId) { skipped += 1; return m; }
      if (m.sourceId === sourceId) return m;
      changed += 1;
      return { ...sinNombreViejo(m, nombres.get(m.sourceId)), sourceId, updatedAt: stamp };
    });
    if (changed === 0) { this.reject("No hay ingresos que cambiar de fuente."); return null; }
    return this.commit({ ...doc, movements }) ? { changed, skipped } : null;
  }

  /** Añade UNA etiqueta a varios movimientos. No toca el hecho —monto, fecha,
   *  categoría—, así que ni la casa ni un reparto lo impiden. */
  tagMovements(ids: string[], rawTag: string): { changed: number; skipped: number } | null {
    const [tag] = normalizeTags(rawTag);
    if (!tag) { this.reject("Escribe la etiqueta."); return null; }
    const doc = this.snapshot.document;
    const wanted = new Set(ids);
    const stamp = now();
    let changed = 0;
    const movements = doc.movements.map((m) => {
      if (!wanted.has(m.id) || m.deletedAt != null || m.tags?.includes(tag)) return m;
      changed += 1;
      return { ...m, tags: normalizeTags([...(m.tags ?? []), tag]), updatedAt: stamp };
    });
    if (changed === 0) { this.reject("Ya tenían esa etiqueta."); return null; }
    return this.commit({ ...doc, movements }) ? { changed, skipped: ids.length - changed } : null;
  }

  removeMovements(ids: string[]): { changed: number; skipped: number } | null {
    const doc = this.snapshot.document;
    const wanted = new Set(ids);
    const refunded = new Set(doc.movements.filter((m) => m.deletedAt == null && m.kind === "expense" && m.refundOf && (!wanted.has(m.id) || m.refundNoticeId)).map((m) => (m as { refundOf?: string }).refundOf!));
    // Un pago cuyos intereses tienen una devolución tampoco se quita de aquí: la dejaría suelta.
    for (const m of doc.movements) if (m.deletedAt == null && m.kind === "expense" && m.chargeOf && refunded.has(m.id)) refunded.add(m.chargeOf);
    const stamp = now();
    const removed = new Set<string>();
    let skipped = 0;
    const movements = doc.movements.map((m) => {
      if (!wanted.has(m.id) || m.deletedAt != null) return m;
      if (m.linkId || refunded.has(m.id) || isDebtMove(m) || (m.kind === "transfer" && isJuntaLeg(doc, m.from)) || (m.kind === "expense" && (m.refundNoticeId || m.juntaFeeOf))) { skipped += 1; return m; }
      removed.add(m.id);
      return { ...m, deletedAt: stamp, updatedAt: stamp };
    });
    if (removed.size === 0) {
      this.reject("Los gastos de la casa, los que tienen reembolsos y el pozo de una junta se eliminan uno por uno.", "blocked");
      return null;
    }
    const enNegativo = this.ahorroEnNegativo(doc, { ...doc, movements }) ?? this.yaEnAcuerdo(doc, { ...doc, movements });
    if (enNegativo) { this.reject(enNegativo, "blocked"); return null; }
    // Los intereses y la cuota que dejó cada pago eliminado se van con él. Los que ya se eligieron no se cuentan otra vez.
    return this.commit(this.withoutPaymentExtras({ ...doc, movements }, removed, stamp)) ? { changed: removed.size, skipped } : null;
  }

  /** Lo que un pago dejó además de sí mismo: sus intereses, como gasto, y la cuota
   *  del préstamo que bajó. La cuota solo vuelve si nadie la cambió después. */
  private withoutPaymentExtras(doc: ProfileDocument, ids: ReadonlySet<string>, t: number): ProfileDocument {
    let loans = doc.loans;
    // Del más nuevo al más antiguo: dos pagos que bajaron la cuota se quitan en orden.
    const lowered = doc.movements.filter((m): m is Extract<Movement, { kind: "transfer" }> => ids.has(m.id) && m.kind === "transfer" && m.loweredInstallment != null)
      .sort((a, b) => b.createdAt - a.createdAt);
    for (const { to, loweredInstallment: was } of lowered) loans = loans?.map((loan) => {
      const past = loan.pastInstallments ?? [];
      if (loan.id !== to.id || loan.installmentMinor !== was!.toMinor || (was!.until && past.at(-1)?.until !== was!.until)) return loan;
      const left = was!.until ? past.slice(0, -1) : past;
      return { ...loan, installmentMinor: was!.fromMinor, pastInstallments: left.length ? left : undefined, updatedAt: t };
    });
    return { ...doc, loans, movements: doc.movements.map((m) => (m.deletedAt == null && m.kind === "expense" && m.chargeOf && ids.has(m.chargeOf) ? { ...m, deletedAt: t, updatedAt: t } : m)) };
  }

  /** Reponer un pago que había bajado la cuota la vuelve a bajar, si sigue como antes de él. */
  private withLoweredAgain(doc: ProfileDocument, target: Movement, t: number): ProfileDocument["loans"] {
    const was = target.kind === "transfer" ? target.loweredInstallment : undefined;
    if (!was || target.kind !== "transfer") return doc.loans;
    return doc.loans?.map((loan) => loan.id !== target.to.id || loan.installmentMinor !== was.fromMinor ? loan
      : { ...loan, installmentMinor: was.toMinor, ...(was.until ? { pastInstallments: [...(loan.pastInstallments ?? []), { until: was.until, installmentMinor: was.fromMinor }] } : {}), updatedAt: t });
  }

  /** Juntar varios gastos en uno (Gonzalo, 2026-10-03). Registra el pasaje de
   *  S/ 1 dos veces al día y prefiere llevar un solo gasto por día o por semana:
   *  los que ya anotó sueltos se juntan aquí. El total, la cuenta y el saldo no
   *  cambian; lo que cambia es que son una fila en vez de seis.
   *
   *  Solo se juntan gastos que salieron de la MISMA cuenta: con tarjeta, juntar
   *  consumos de fechas distintas podía pasar uno a otro estado de cuenta. Y
   *  nunca los que llevan otra historia —de la casa, en cuotas, de un gasto
   *  fijo, repartidos, por cobrar o con reembolsos—: perderían lo que dicen.
   *  Se junta todo o nada, en un solo commit, y un «Deshacer» lo revierte. */
  mergeMovements(ids: string[], note?: string): { merged: number; id: string } | null {
    const doc = this.snapshot.document;
    const wanted = new Set(ids);
    const picked = doc.movements.filter((m) => wanted.has(m.id) && m.deletedAt == null);
    if (picked.length < 2) { this.reject("Elige al menos dos gastos."); return null; }
    const refunded = new Set(doc.movements.filter((m) => m.deletedAt == null && m.kind === "expense" && m.refundOf).map((m) => (m as { refundOf?: string }).refundOf!));
    const expenses: ExpenseMovement[] = [];
    for (const m of picked) {
      if (m.kind !== "expense") { this.reject("Solo se fusionan gastos."); return null; }
      if (m.paymentMethod !== "debit" || !m.accountId) { this.reject("Solo se fusionan gastos pagados desde una cuenta, no con tarjeta."); return null; }
      if (m.linkId || m.advanceFor || m.forHousehold || m.paidBy || m.installments || m.recurringRuleId || m.householdSpread
        || (m.splits?.length ?? 0) > 0 || m.refundOf || m.reimbursable || m.juntaFeeOf || m.chargeOf || refunded.has(m.id)) {
        this.reject(`"${m.note?.trim() || "Un gasto"}" no se puede fusionar. Es de la casa, en cuotas, fijo, repartido, por cobrar o parte de un pozo.`);
        return null;
      }
      expenses.push(m);
    }
    const accountId = expenses[0]!.accountId!;
    if (expenses.some((m) => m.accountId !== accountId)) { this.reject("Solo se fusionan gastos de una misma cuenta."); return null; }

    /* Un ajuste de saldo ya resume lo anterior a él. Un gasto de antes y otro de
       después, juntos, cuentan los dos o ninguno: el saldo se movía. */
    const cuenta = doc.accounts.find((account) => account.id === accountId);
    if (cuenta?.checkpoints?.some((cp) => expenses.some((m) => absorbedBy(m, cp) !== absorbedBy(expenses[0]!, cp)))) {
      this.reject("El saldo de la cuenta se ajustó entre estos gastos. Fusiona por separado los anteriores y los posteriores al ajuste.");
      return null;
    }

    const byDate = [...expenses].sort(porMomento);
    const last = byDate[byDate.length - 1]!;
    const common = <T,>(pick: (m: ExpenseMovement) => T | undefined): T | undefined => {
      const first = pick(expenses[0]!);
      return expenses.every((m) => pick(m) === first) ? first : undefined;
    };
    /* Sin nota, todos se llaman como su categoría: seis pasajes juntos siguen
       diciendo «Pasaje ×6». */
    const notes = common((m) => m.note?.trim() || doc.categories.find((c) => c.id === m.categoryId)?.name);
    const tags = [...new Set(expenses.flatMap((m) => m.tags ?? []))];
    const sameDay = expenses.every((m) => m.date === last.date);
    const input: MovementInput = {
      kind: "expense", amountMinor: expenses.reduce((sum, m) => sum + m.amountMinor, 0), date: last.date,
      ...(sameDay && last.time ? { time: last.time } : {}),
      note: note?.trim() || (notes ? `${notes} ×${expenses.length}` : undefined),
      paymentMethod: "debit", accountId, categoryId: common((m) => m.categoryId) ?? last.categoryId,
      behavior: common((m) => m.behavior) ?? "flexible",
      ...(common((m) => m.instrumentId) ? { instrumentId: common((m) => m.instrumentId) } : {}),
      ...(tags.length ? { tags } : {}),
      ...(expenses.some((m) => m.inBalance && m.date === last.date) ? { inBalance: true } : {})
    };
    const stamp = now();
    /* Se registró cuando el último de su día: con la hora de hoy, un ajuste de ese
       mismo día dejaba de resumirlo y el gasto se restaba otra vez. */
    const createdAt = Math.max(...expenses.filter((m) => m.date === last.date).map((m) => m.createdAt));
    const rest = doc.movements.map((m) => (wanted.has(m.id) && m.deletedAt == null ? { ...m, deletedAt: stamp, updatedAt: stamp } : m));
    const check = validateMovement(input, { ...doc, movements: rest }, { preservedIds: new Set(expenses.flatMap((m) => [...idsQueUsa(m)])), enforceCurrentFunds: false });
    if (!check.ok) { this.reject(check.errors[0]); return null; }
    const usados = new Set(doc.movements.map((m) => m.id));
    const id = idDerivado("fus", expenses.map((m) => m.id), (candidato) => usados.has(candidato));
    return this.commit({ ...doc, movements: [{ ...input, id, insteadOf: expenses.map((m) => m.id).sort(), createdAt, updatedAt: stamp } as Movement, ...rest] })
      ? { merged: expenses.length, id }
      : null;
  }

  /* Marcar como revisados, de a varios. No toca el hecho —ni monto, ni fecha,
   * ni categoría—, así que no se valida contra el libro; sí sube `updatedAt`,
   * porque la sincronización decide por él y una marca que no viaja al otro
   * aparato sería una marca a medias. */
  markReviewed(ids: string[], reviewed = true): boolean {
    const doc = this.snapshot.document;
    const wanted = new Set(ids);
    const stamp = now();
    let changed = false;
    const movements = doc.movements.map((m) => {
      if (!wanted.has(m.id) || m.deletedAt != null) return m;
      if (reviewed === (m.reviewedAt != null)) return m;
      changed = true;
      return { ...m, reviewedAt: reviewed ? stamp : undefined, updatedAt: stamp };
    });
    return changed ? this.commit({ ...doc, movements }) : false;
  }

  /* Inicio › Por revisar · repartir lo «sin registrar» de un punto de partida.
   * Cada fila es un gasto fechado la víspera del punto de partida, de esa
   * cuenta o tarjeta: la diferencia se achica y el saldo de hoy no se mueve.
   * Todo en un acto, un solo deshacer. Nace revisado: lo escribió a propósito. */
  distributeUnrecorded(gapId: string, rows: { categoryId: string; amountMinor: Minor; note?: string }[]): boolean {
    const doc = this.snapshot.document;
    const gap = unrecordedGaps(doc).find((item) => item.id === gapId);
    if (!gap) return this.reject("Ese punto de partida no tiene diferencias sin registrar.");
    const valid = rows.filter((row) => row.amountMinor > 0);
    if (!valid.length) return this.reject("Escribe un monto mayor que cero.");
    const total = valid.reduce((sum, row) => sum + row.amountMinor, 0);
    if (total > gap.amountMinor) return this.reject(`El monto sin registrar en ${gap.name} es ${formatMoney(gap.amountMinor, gap.currency)}. Ingresa ese monto o uno menor.`);
    const t = now();
    let movements = doc.movements;
    for (const row of valid) {
      const input: MovementInput = gap.kind === "account"
        ? { kind: "expense", amountMinor: row.amountMinor, date: gap.spendDate, paymentMethod: "debit", accountId: gap.entityId, categoryId: row.categoryId, behavior: "flexible", note: row.note?.trim() || undefined }
        : { kind: "expense", amountMinor: row.amountMinor, date: gap.spendDate, paymentMethod: "credit", cardId: gap.entityId, cardCurrency: gap.currency, categoryId: row.categoryId, behavior: "flexible", note: row.note?.trim() || undefined };
      const check = validateMovement(input, { ...doc, movements }, { enforceCurrentFunds: false });
      if (!check.ok) return this.reject(check.errors[0]);
      /* Repartirlo igual en dos aparatos sin conexión es un solo gasto. */
      const usados = new Set(movements.map((m) => m.id));
      const id = idDerivado("reparto", [gap.id, row.categoryId, String(row.amountMinor), row.note?.trim() ?? ""], (candidato) => usados.has(candidato));
      movements = [{ ...input, id, reviewedAt: t, createdAt: t, updatedAt: t } as Movement, ...movements];
    }
    return this.commit({ ...doc, movements });
  }

  /** «Dejarlo así»: lo sin registrar de ese punto de partida no se reparte. */
  settleUnrecorded(checkpointId: string): boolean {
    const doc = this.snapshot.document;
    const t = now();
    let found = false;
    const accounts = doc.accounts.map((account) => {
      if (!account.checkpoints?.some((cp) => cp.id === checkpointId)) return account;
      found = true;
      return { ...account, checkpoints: account.checkpoints.map((cp) => (cp.id === checkpointId ? { ...cp, gapSettledAt: t } : cp)), updatedAt: t };
    });
    const creditCards = doc.creditCards.map((card) => {
      if (!card.checkpoints?.some((cp) => cp.id === checkpointId)) return card;
      found = true;
      return { ...card, checkpoints: card.checkpoints.map((cp) => (cp.id === checkpointId ? { ...cp, gapSettledAt: t } : cp)), updatedAt: t };
    });
    if (!found) return this.reject(yaNoExiste("Ese punto de partida"));
    return this.commit({ ...doc, accounts, creditCards });
  }

  /* Por revisar · «era de la casa». Un gasto personal ya guardado pasa a ser
   * un gasto de la casa pagado con tu plata: el mismo acto que registrarlo con
   * el interruptor encendido (las piernas de `addHouseholdAdvance`), y el
   * gasto personal se retira EN EL MISMO ACTO: un deshacer devuelve los dos
   * libros, y si algo falla no se escribe nada. */
  moveExpenseToHousehold(movementId: string, input: { sharedProfileId: string; sharedCategoryId: string }): boolean {
    const doc = this.snapshot.document;
    const m = doc.movements.find((candidate) => candidate.id === movementId && candidate.deletedAt == null);
    if (!m || m.kind !== "expense") return this.reject(yaNoExiste("Ese gasto"));
    if (isHouseAdvanceLeg(doc, m) || m.advanceFor || m.forHousehold) return this.reject("Ese gasto ya es de la casa.");
    if (m.splits?.length || m.refundOf || m.reimbursable) return this.reject("Este gasto está repartido o por cobrar. Regístralo de nuevo como gasto de la casa.", "blocked");
    const ok = this.addHouseholdAdvance({
      sharedProfileId: input.sharedProfileId,
      payerProfileId: this.snapshot.registry.activeProfileId,
      amountMinor: m.amountMinor,
      date: m.date,
      time: m.time,
      note: m.note,
      sharedCategoryId: input.sharedCategoryId,
      behavior: m.behavior,
      shareMedium: true,
      installments: m.installments,
      instrument: m.paymentMethod === "credit"
        ? { method: "credit", cardId: m.cardId!, cardCurrency: m.cardCurrency }
        : { method: "debit", accountId: m.accountId!, instrumentId: m.instrumentId },
      replaces: { movementId, createdAt: m.createdAt }
    });
    return ok;
  }

  /** «Me lo devolvió»: la plata de algo por cobrar vuelve a una cuenta. Es una
   *  devolución (`refundOf`) del gasto original —no un ingreso—, así que baja lo
   *  pendiente y el gasto de su categoría, y sube el saldo de la cuenta. */
  settleReceivable(movementId: string, input: { accountId: string; amountMinor: number; date: string; /** El contacto a quien se le avisa. */ noticeTo?: string }): boolean {
    const original = this.snapshot.document.movements.find((m) => m.id === movementId && m.deletedAt == null);
    if (!original || original.kind !== "expense" || !original.reimbursable) return this.reject("Ese gasto ya no está por cobrar.");
    if (input.noticeTo) return this.registerRefund(movementId, { ...input, refundBy: original.owedBy });
    return this.addMovement(this.receivableRefund(this.snapshot.document, original, input));
  }

  /** Un reembolso registrado desde «Añadir movimiento»: cualquier gasto propio,
   *  esté o no por cobrar, y a cualquier cuenta o a la tarjeta con que se pagó. */
  registerRefund(movementId: string, input: { accountId?: string; amountMinor: Minor; date: string; time?: string; note?: string; refundBy?: string; /** El contacto a quien se le avisa. */ noticeTo?: string }): boolean {
    const doc = this.snapshot.document;
    const original = doc.movements.find((m): m is ExpenseMovement => m.id === movementId && m.deletedAt == null && m.kind === "expense");
    if (!original) return this.reject(yaNoExiste("Ese gasto"));
    if (original.linkId || original.advanceFor || original.paidBy) return this.reject("Ese gasto es de la casa. Su devolución se registra como transferencia.");
    if (!input.accountId && original.paymentMethod !== "credit") return this.reject("Elige la cuenta de destino.");
    if (compareISO(input.date, original.date) < 0) return this.reject("El reembolso no puede ser anterior al gasto.");
    const splits = this.refundSplits(doc, original, input.amountMinor);
    const who = input.refundBy?.trim();
    const name = original.note?.trim() || doc.categories.find((category) => category.id === original.categoryId)?.name;
    const refund: MovementInput = {
      kind: "expense", amountMinor: input.amountMinor, date: input.date, time: input.time,
      ...(input.accountId ? { paymentMethod: "debit", accountId: input.accountId } : { paymentMethod: "credit", cardId: original.cardId, cardCurrency: original.cardCurrency }),
      categoryId: original.categoryId, behavior: original.behavior, refundOf: original.id, ...(who ? { refundBy: who } : {}), ...(splits ? { splits } : {}),
      note: input.note?.trim() || (who ? `Devolución de ${who}` : name ? `Devolución de ${name}` : undefined)
    };
    const check = validateMovement(refund, doc, { preservedIds: idsQueUsa(original) });
    if (!check.ok) return this.reject(check.errors[0]);
    const t = now();
    const con = (extra?: object): ProfileDocument => ({ ...doc, movements: [{ ...refund, ...extra, id: uid("mov"), createdAt: t, updatedAt: t } as Movement, ...doc.movements] });
    if (!input.noticeTo) return this.commit(con());
    const act = this.refundNoticeAct(doc.profileId, input.noticeTo, { label: name ?? "Gasto", amountMinor: input.amountMinor, currency: movementCurrency(doc, original), date: input.date }, t);
    return act ? this.commitAct(con({ refundNoticeId: act.id }), act.house, t) : false;
  }

  /** El aviso de una devolución, escrito en la casa que las dos personas comparten. */
  private refundNoticeAct(fromProfileId: string, toProfileId: string, what: { label: string; amountMinor: Minor; currency?: string; date: string }, t: number) {
    const house = this.contactHouse(fromProfileId, toProfileId);
    const { currency } = what;
    if (!house || !currency) { this.reject("No se puede avisar a esa persona: ya no comparten un perfil."); return undefined; }
    const notice: RefundNotice = { id: uid("rnt"), fromProfileId, toProfileId, ...what, currency, createdAt: t, updatedAt: t };
    return { id: notice.id, house: { next: { ...house, refundNotices: [...(house.refundNotices ?? []), notice] }, base: house } };
  }

  /** El libro de la casa que estas dos personas comparten, si está vigente. */
  private contactHouse(personalId: string, contactId: string): ProfileDocument | undefined {
    const shared = houseOf(this.snapshot.registry, personalId);
    if (!shared || contactId === personalId || !(shared.linkedProfileIds ?? []).includes(contactId)) return undefined;
    return this.documentOf(shared.id) ?? undefined;
  }

  /** El aviso de un reembolso propio, para leer si ya tiene respuesta. */
  refundNotice(noticeId: string): RefundNotice | undefined {
    const owner = deviceOwnerId(this.snapshot.registry);
    const shared = owner ? houseOf(this.snapshot.registry, owner) : undefined;
    return (shared ? this.documentOf(shared.id) : undefined)?.refundNotices?.find((entry) => entry.id === noticeId && entry.deletedAt == null);
  }

  /** Aceptar o rechazar una devolución que alguien dice haber recibido de mí.
   *  Aceptarla con cuenta anota la salida en mi libro, en el mismo acto; sin
   *  cuenta es que ya la tenía registrada. La casa sólo guarda la respuesta. */
  answerRefundNotice(noticeId: string, answer: { accept: true; accountId?: string; categoryId?: string } | { accept: false }): boolean {
    const owner = deviceOwnerId(this.snapshot.registry);
    const shared = owner ? houseOf(this.snapshot.registry, owner) : undefined;
    const house = shared ? this.documentOf(shared.id) : undefined;
    const mine = owner ? this.documentOf(owner) : undefined;
    const notice = house?.refundNotices?.find((entry) => entry.id === noticeId && entry.deletedAt == null);
    if (!owner || !house || !mine || !notice || notice.toProfileId !== owner) return this.reject("Ese aviso ya no existe. Pudo responderse en otro aparato.");
    if (notice.answer) return this.reject("Ese aviso ya tiene respuesta.");
    const t = now();
    const houseNext: ProfileDocument = { ...house, refundNotices: house.refundNotices.map((entry) => entry.id === noticeId ? { ...entry, answer: answer.accept ? "aceptado" : "rechazado", answeredAt: t, updatedAt: t } : entry) };
    let mineNext = mine;
    if (answer.accept && answer.accountId) {
      if (!answer.categoryId) return this.reject("Elige una subcategoría.");
      const name = this.snapshot.registry.profiles.find((profile) => profile.id === notice.fromProfileId)?.name.trim();
      const expense: MovementInput = { kind: "expense", amountMinor: notice.amountMinor, date: notice.date, paymentMethod: "debit", accountId: answer.accountId, categoryId: answer.categoryId, behavior: "flexible", note: `Devolución${name ? ` a ${name}` : ""}: ${notice.label}` };
      const check = validateMovement(expense, mine);
      if (!check.ok) return this.reject(check.errors[0]);
      if (movementCurrency(mine, expense as Movement) !== notice.currency) return this.reject("La cuenta debe estar en la moneda de la devolución.");
      /* El id sale del aviso: aceptarlo en dos aparatos sin conexión es un solo gasto,
         y aceptarlo otra vez porque se corrigió el monto actualiza el que ya estaba. */
      const base = idDerivado("dev", [noticeId], () => false);
      const previo = mine.movements.find((m) => (m.id === base || m.id.startsWith(`${base}~`)) && m.deletedAt == null);
      const usados = new Set(mine.movements.map((m) => m.id));
      const gasto = { ...expense, id: previo?.id ?? idDerivado("dev", [noticeId], (candidato) => usados.has(candidato)), createdAt: previo?.createdAt ?? t, updatedAt: t } as Movement;
      mineNext = { ...mine, movements: [gasto, ...mine.movements.filter((m) => m.id !== gasto.id)] };
    }
    return this.commitHouseAct(mine, mineNext, house, houseNext, t);
  }

  /** «Entendido» en un rechazo: deja de mostrarse a quien lo envió. */
  closeRefundNotice(noticeId: string): boolean {
    const owner = deviceOwnerId(this.snapshot.registry);
    const shared = owner ? houseOf(this.snapshot.registry, owner) : undefined;
    const house = shared ? this.documentOf(shared.id) : undefined;
    const mine = owner ? this.documentOf(owner) : undefined;
    if (!house || !mine || !house.refundNotices?.some((entry) => entry.id === noticeId && entry.fromProfileId === owner)) return this.reject("Ese aviso ya no existe. Pudo responderse en otro aparato.");
    const t = now();
    return this.commitHouseAct(mine, mine, house, { ...house, refundNotices: house.refundNotices.map((entry) => entry.id === noticeId ? { ...entry, closedAt: t, updatedAt: t } : entry) }, t);
  }

  /** Escribe mi libro y el de la casa en un acto, esté abierto uno u otro. */
  private commitHouseAct(mine: ProfileDocument, mineNext: ProfileDocument, house: ProfileDocument, houseNext: ProfileDocument, at: number): boolean {
    if (this.snapshot.document.profileId === house.profileId) return this.commitAct(houseNext, mineNext === mine ? undefined : { next: mineNext, base: mine }, at);
    return this.commitAct(mineNext, { next: houseNext, base: house }, at);
  }

  /** El aviso sin responder de un reembolso que se corrige o se elimina lo sigue. */
  private noticeOf(doc: ProfileDocument, movement: Movement | undefined, change: (notice: RefundNotice, at: number) => RefundNotice, at: number): { next: ProfileDocument; base: ProfileDocument } | undefined {
    const noticeId = movement?.kind === "expense" ? movement.refundNoticeId : undefined;
    const shared = noticeId ? houseOf(this.snapshot.registry, doc.profileId) : undefined;
    const house = shared ? this.documentOf(shared.id) : undefined;
    if (!house?.refundNotices?.some((entry) => entry.id === noticeId && entry.deletedAt == null && !entry.answer)) return undefined;
    return { next: { ...house, refundNotices: house.refundNotices.map((entry) => (entry.id === noticeId ? change(entry, at) : entry)) }, base: house };
  }

  private receivableRefund(doc: ProfileDocument, original: ExpenseMovement, input: { accountId: string; amountMinor: Minor; date: string }): MovementInput {
    const who = original.owedBy?.trim();
    const splits = this.refundSplits(doc, original, input.amountMinor);
    return {
      kind: "expense", amountMinor: input.amountMinor, date: input.date, paymentMethod: "debit", accountId: input.accountId,
      categoryId: original.categoryId, behavior: original.behavior, refundOf: original.id, ...(splits ? { splits } : {}),
      note: who ? `Devolución de ${who}` : `Devolución: ${original.note?.trim() || "gasto por cobrar"}`
    };
  }

  /** Quitar o bajar un aporte deja en negativo un ahorro del que ya se retiró. */
  private yaEnAcuerdo(antes: ProfileDocument, despues: ProfileDocument): string | undefined {
    const loan = agreementOverdrawn(antes, despues);
    return loan && `Esta deuda ya pasó al acuerdo "${loan.name}". Para corregirla, anula antes el acuerdo en Deudas › Préstamos.`;
  }

  private ahorroEnNegativo(antes: ProfileDocument, despues: ProfileDocument): string | undefined {
    const goal = despues.savingsGoals.find((g) => g.deletedAt == null && !g.archived && goalReserved(despues, g.id) < 0 && goalReserved(antes, g.id) >= 0);
    return goal && `El ahorro "${goal.name}" quedaría en negativo. Corrige o elimina primero su retiro.`;
  }

  removeMovement(id: string): boolean {
    const doc = this.snapshot.document;
    /* Se dice cuál: «los reembolsos asociados» obligaba a buscarlos en la lista. */
    const target = doc.movements.find((movement) => movement.id === id);
    /* El pozo se elimina con su descuento: una devolución de ese gasto también lo detiene. */
    const descuento = doc.movements.find((movement) => movement.deletedAt == null && movement.kind === "expense" && (movement.juntaFeeOf === id || movement.chargeOf === id))?.id;
    const devoluciones = [...doc.movements.filter((movement) => movement.deletedAt == null && movement.kind === "expense" && movement.refundOf && (movement.refundOf === id || movement.refundOf === descuento)), ...this.houseReturnsOf(doc, target?.linkId)];
    if (devoluciones.length) {
      const [primera] = devoluciones;
      return this.reject(`Elimina primero ${devoluciones.length === 1 ? "su devolución" : `sus ${devoluciones.length} devoluciones`}: "${primera!.note?.trim() || "Devolución"}", del ${devoluciones.length > 1 ? `${dayMonthLabel(primera!.date)}, y las demás` : sinPuntoFinal(dayMonthLabel(primera!.date))}.`, "blocked");
    }

    /* Un adelanto de la casa NO es un movimiento: son tres piernas que describen un
     * solo hecho —el gasto contra la caja, la reposición que la deja en cero, y lo
     * que salió del bolsillo de quien puso la plata— unidas por `linkId`. Borrar una
     * sola dejaba la caja con el adelanto y sin el gasto, rompiendo el invariante
     * madre del ADR-0009 (la caja vale CERO en toda fecha), y dejaba a quien pagó
     * figurando como acreedor de algo que la casa ya no reconoce. Medido en el
     * navegador el 2026-09-19, con el aviso diciendo «el balance y los reportes
     * fueron recalculados»: tranquilizador y falso.
     *
     * Se borra el hecho entero o no se borra nada. */
    if (target && isDebtMove(target)) return this.reject("Esta deuda pasó a un acuerdo. Anúlalo desde Deudas › Préstamos.", "blocked");
    if (target?.kind === "expense" && doc.movements.some((movement) => movement.deletedAt == null && movement.id === target.juntaFeeOf)) return this.reject("Este descuento es parte de un pozo. Elimina el pozo para corregirlo.", "blocked");
    const linkId = target?.linkId;
    const t = now();
    const pot = target?.kind === "transfer" && isJuntaLeg(doc, target.from) ? this.withoutPot(doc, target, t) : undefined;
    const pago = target?.kind === "transfer" && !target.linkId ? this.withoutPaymentExtras(doc, new Set([id]), t) : doc;
    const sinEl = pot ?? { ...pago, movements: tombstone(pago.movements, id) };
    const enNegativo = this.ahorroEnNegativo(doc, sinEl) ?? this.yaEnAcuerdo(doc, sinEl);
    if (enNegativo) return this.reject(enNegativo, "blocked");
    if (pot) return this.commit(pot);
    if (!linkId) return this.commitAct(sinEl, this.noticeOf(doc, target, (notice, at) => ({ ...notice, deletedAt: at, updatedAt: at }), t), t);

    const drop = (list: Movement[]): Movement[] => list.map((movement) =>
      movement.linkId === linkId && movement.deletedAt == null ? { ...movement, deletedAt: t, updatedAt: t } : movement);

    // La pierna del otro libro: la del miembro que adelantó, o la de la casa.
    const otherId = this.linkedProfileIdFor(doc, linkId);
    const other = otherId ? this.repo.loadProfile(otherId) : undefined;
    const next = { ...doc, movements: drop(doc.movements) };
    if (!other) return this.commitAct(next, undefined, t);
    /* `alinearConLaCasa` además suelta las cuotas de apertura que se habían
       declarado de la casa: borradas allá, seguían «declaradas» aquí y no había
       cómo volver a llevarlas. */
    const conPierna = { ...other, movements: drop(other.movements) };
    const otherNext = this.activeProfileKind() === "shared" ? alinearConLaCasa(conPierna, next).document : conPierna;
    const cambia = otherNext !== conPierna || other.movements.some((movement) => movement.linkId === linkId && movement.deletedAt == null);
    return this.commitAct(next, cambia ? { next: otherNext, base: other } : undefined, t);
  }

  /** «Son distintos», dos gastos o dos aportes: no se vuelve a preguntar por este par. */
  markDistinctExpenses(a: string, b: string): boolean {
    const doc = this.snapshot.document;
    const vivos = doc.movements.filter((m) => (m.id === a || m.id === b) && m.kind !== "income" && m.deletedAt == null);
    if (vivos.length < 2) return this.reject(yaNoExiste("Uno de los dos registros"));
    const t = now();
    return this.commit({ ...doc, movements: doc.movements.map((m) => (m.id === b && m.kind !== "income"
      ? { ...m, distinctFrom: [...new Set([...(m.distinctFrom ?? []), a])], updatedAt: t } : m)) });
  }

  /** Lo que la casa ya devolvió por esta compra. Sin la compra, o con un monto
   *  menor, ese dinero volvía a pedirse en el depósito sin decir por qué. En
   *  cuotas no cuenta: esa compra sólo se corrige borrándola. */
  private houseReturnsOf(doc: ProfileDocument, linkId: string | undefined): Movement[] {
    if (!linkId || doc.movements.some((m) => m.linkId === linkId && m.kind === "expense" && (m.installments || m.householdSpread))) return [];
    return doc.movements.filter((m) => m.deletedAt == null && m.kind === "transfer" && m.returnOf === linkId);
  }

  /** El perfil al otro lado de un `linkId`: la casa nombra al miembro en la pierna de
   *  reposición, y el libro del miembro nombra a la casa en su propia pierna. */
  private linkedProfileIdFor(doc: ProfileDocument, linkId: string): string | undefined {
    for (const movement of doc.movements) {
      if (movement.linkId !== linkId) continue;
      if (movement.kind === "expense" && movement.advanceFor) return movement.advanceFor;
      if (movement.kind === "expense" && movement.forHousehold) return movement.forHousehold.profileId;
      if (movement.kind === "transfer") {
        const side = movement.from.profileId ?? movement.to.profileId;
        if (side && side !== doc.profileId) return side;
      }
    }
    return undefined;
  }

  /** Repone un movimiento borrado. Uno de la casa vuelve ENTERO, como se borró:
   *  reponer una sola pierna dejaba la caja descuadrada. */
  restoreMovement(id: string): boolean {
    const doc = this.snapshot.document;
    const target = doc.movements.find((movement) => movement.id === id);
    if (!target) return this.reject(yaNoExiste("Ese movimiento"));
    const { linkId } = target;
    const t = now();
    const reponer = (list: Movement[]): Movement[] => list.map((movement) =>
      // Un ingreso que se convirtió en aporte dejó su lápida con el mismo `linkId`: ésa no vuelve.
      (movement.id === id || (movement.kind === "expense" && (movement.juntaFeeOf === id || movement.chargeOf === id)) || (linkId && movement.linkId === linkId && movement.kind !== "income")) && movement.deletedAt != null ? { ...movement, deletedAt: undefined, updatedAt: t } : movement);
    const prepared = prepareDocument({ ...doc, movements: reponer(doc.movements), loans: target.deletedAt == null ? doc.loans : this.withLoweredAgain(doc, target, t) }, doc.profileId, this.snapshot.registry);
    if (prepared.error) return this.reject(prepared.error, "blocked");
    const otherId = linkId ? this.linkedProfileIdFor(doc, linkId) : undefined;
    const other = otherId ? this.repo.loadProfile(otherId) : undefined;
    const suya = other?.movements.some((movement) => movement.linkId === linkId && movement.kind !== "income" && movement.deletedAt != null);
    return this.commitAct(prepared.document, other && suya ? { next: { ...other, movements: reponer(other.movements) }, base: other } : undefined, t);
  }

  // ---- accounts ----
  /** `balanceIsToday`: el saldo de una cuenta nueva se guarda también como punto de
   *  partida, y lo que se registre después con fecha anterior ya no lo cambia. */
  upsertAccount({ balanceIsToday, ...account }: Partial<Account> & { name: string; currency: string; id?: string; balanceIsToday?: boolean }): boolean {
    const doc = this.snapshot.document;
    const profile = this.snapshot.registry.profiles.find((candidate) => candidate.id === doc.profileId);
    if (!profile) return this.reject("Este perfil ya no está disponible. Elige otro en el menú de perfiles.", "blocked");
    const existing = account.id ? doc.accounts.find((candidate) => candidate.id === account.id) : undefined;
    const holderProfileIds = profile.kind === "shared"
      ? [...new Set(account.holderProfileIds ?? existing?.holderProfileIds ?? [])]
      : undefined;
    const holderValidation = validateAccountHolders({ name: account.name.trim(), holderProfileIds }, profile, this.snapshot.registry.profiles);
    if (!holderValidation.ok) return this.reject(holderValidation.errors[0], "blocked");
    const t = now();
    if (account.id && existing) {
      return this.commit({ ...doc, accounts: doc.accounts.map((a) => (a.id === account.id ? { ...a, ...account, holderProfileIds, name: account.name.trim(), updatedAt: t } : a)) });
    }
    const created: Account = {
      id: account.id ?? uid("acc"),
      name: account.name.trim(),
      bankName: account.bankName,
      holderProfileIds,
      kind: account.kind ?? "bank",
      liquidity: account.liquidity,
      currency: account.currency,
      openingBalanceMinor: account.openingBalanceMinor ?? 0,
      openingAsOf: account.openingAsOf ?? todayISO(),
      checkpoints: balanceIsToday ? [{ id: uid("cp"), date: todayISO(), at: t, balanceMinor: account.openingBalanceMinor ?? 0 }] : undefined,
      colorRole: account.colorRole ?? "custom",
      iconKey: account.iconKey ?? "bank",
      emoji: account.emoji,
      updatedAt: t
    };
    return this.commit({ ...doc, accounts: [...doc.accounts, created] });
  }

  // Accounts referenced by any live movement are archive-only, never hard-deleted.
  /* El saldo va primero a cero (DEC-09): archivar una cuenta con dinero lo
     quitaba del total sin decirlo (CUE-21). `transferTo` lo mueve a otra cuenta
     y `emptied` declara que el banco ya la tiene en cero; las dos cosas van en
     el mismo guardado, así que «Deshacer» las devuelve juntas. */
  removeAccount(id: string, settle?: { transferTo: string } | { emptied: true }): boolean {
    let doc = this.snapshot.document;
    const usada = dependientesVivos(doc, { account: id });
    if (usada) return this.reject(usada, "blocked");
    const today = todayISO();
    /* Lo que tiene fecha futura movería el saldo de una cuenta que ya no se ve. */
    const later = doc.movements.filter((m) => m.deletedAt == null && compareISO(m.date, today) > 0 && (m.kind === "transfer" ? [m.from, m.to].some((side) => side.kind === "account" && side.id === id && (side.profileId == null || side.profileId === doc.profileId)) : m.accountId === id)).length;
    if (later) return this.reject(`Esta cuenta tiene ${later === 1 ? "1 movimiento" : `${later} movimientos`} con fecha futura. ${later === 1 ? "Pásalo a otra cuenta o elimínalo" : "Pásalos a otra cuenta o elimínalos"} antes de archivarla.`, "blocked");
    const balanceMinor = accountBalance(doc, id);
    if (balanceMinor !== 0) {
      const t = now();
      if (!settle) return this.reject("Esta cuenta tiene saldo. Elige su destino antes de archivarla.", "blocked");
      if ("transferTo" in settle) {
        const name = doc.accounts.find((account) => account.id === id)?.name ?? "";
        const target = doc.accounts.find((account) => account.id === settle.transferTo);
        const currency = doc.accounts.find((account) => account.id === id)?.currency;
        if (balanceMinor < 0) return this.reject("El saldo es negativo. Corrígelo antes de archivar la cuenta.", "blocked");
        if (!target || target.currency !== currency) return this.reject("Elige una cuenta de la misma moneda.");
        const input: MovementInput = { kind: "transfer", amountMinor: balanceMinor, date: today, note: `Saldo de ${name}`, from: { kind: "account", id }, to: { kind: "account", id: target.id } };
        // Una ya archivada, con saldo de antes, también lo puede trasladar.
        const check = validateMovement(input, { ...doc, accounts: doc.accounts.map((account) => (account.id === id ? { ...account, archived: false } : account)) });
        if (!check.ok) return this.reject(check.errors[0]);
        // El mismo id en dos aparatos que archivan a la vez: el saldo se traslada una sola vez.
        const transferId = idDerivado("archivo", [id], (used) => doc.movements.some((m) => m.id === used && m.deletedAt == null));
        // También después de «Deshacer»: se reutiliza el traslado eliminado, o el otro aparato sumaba uno más.
        doc = { ...doc, movements: [{ ...input, id: transferId, createdAt: t, updatedAt: t } as Movement, ...doc.movements.filter((m) => m.id !== transferId)] };
      } else {
        doc = { ...doc, accounts: doc.accounts.map((account) => account.id === id ? { ...account, checkpoints: [...(account.checkpoints ?? []), { id: uid("cp"), date: today, at: t, balanceMinor: 0 }], updatedAt: t } : account) };
      }
      return this.commit({ ...doc, accounts: doc.accounts.map((a) => (a.id === id ? { ...a, archived: true, updatedAt: t } : a)) });
    }
    if (accountInUse(doc, id)) {
      return this.commit({ ...doc, accounts: doc.accounts.map((a) => (a.id === id ? { ...a, archived: true, updatedAt: now() } : a)) }, { notice: { kind: "blocked", message: "La cuenta tiene movimientos y se archivó." } });
    }
    return this.commit({ ...doc, accounts: tombstone(doc.accounts, id) });
  }

  /** Devuelve una cuenta archivada a la lista, con su historial. */
  restoreAccount(id: string): boolean {
    const doc = this.snapshot.document;
    if (!doc.accounts.some((account) => account.id === id && account.deletedAt == null && account.archived)) return this.reject("Esa cuenta ya no está archivada.");
    return this.commit({ ...doc, accounts: doc.accounts.map((account) => account.id === id ? { ...account, archived: false, updatedAt: now() } : account) });
  }

  /** Elimina una cuenta archivada que ningún movimiento usa, tenga o no saldo. Con
   *  movimientos se conserva: es el nombre de su historial. */
  removeArchivedAccount(id: string): boolean {
    const doc = this.snapshot.document;
    if (!doc.accounts.some((account) => account.id === id && account.deletedAt == null && account.archived)) return this.reject("Esa cuenta ya no está archivada.");
    const usada = dependientesVivos(doc, { account: id });
    if (usada) return this.reject(usada, "blocked");
    if (accountInUse(doc, id)) return this.reject("La cuenta tiene movimientos y se conserva archivada.", "blocked");
    return this.commit({ ...doc, accounts: tombstone(doc.accounts, id) });
  }

  /** La respuesta sobre un pago o una compra que llegó después de «Empezar de nuevo». */
  answerLate(item: Pick<LlegoTarde, "kind" | "id" | "currency">, include: boolean): boolean {
    const doc = this.snapshot.document;
    const late = llegoTarde(doc).find((one) => one.kind === item.kind && one.id === item.id && one.currency === item.currency);
    if (!late) return this.reject("Ese movimiento ya se revisó.");
    return this.commit(conLoQueLlegoTarde(doc, late, include, now()));
  }

  /* Retomar desde hoy (2026-12-12). Declara el saldo de una o varias cuentas
     y la deuda de una o varias tarjetas en un momento, en UN solo acto: un
     ⌘Z lo devuelve entero. No escribe movimientos; ver `AccountCheckpoint`. */
  retakeFrom(input: RetakeInput & { date?: string }): boolean {
    const doc = this.snapshot.document;
    /* La casa SÍ retoma su cuenta común (Gonzalo, 2026-12-12: «la casa también
       está empezando de 0»). Lo que la casa lee por ciclo —el plan, los abonos,
       lo adelantado— sale de movimientos y no se toca; sólo el saldo arranca
       de lo que dice el banco. El precio, aceptado por él: la posición
       acumulada entre miembros (que no se muestra en ninguna pantalla) deja de
       cerrar contra la cuenta común antes del punto de partida. Tarjetas no:
       la casa no tiene. */
    if (this.activeProfileKind() === "shared" && (input.cards?.length ?? 0) > 0) return this.reject("La casa no tiene tarjetas. Solo se actualiza el saldo de su cuenta.", "blocked");
    const date = input.date ?? todayISO();
    if (!isValidISODate(date)) return this.reject("La fecha no es válida.");
    if (date > todayISO()) return this.reject("El punto de partida no puede ser una fecha futura.");
    const { accounts = [], cards = [], loans = [] } = input;
    const skipDues = (input.skipDues ?? []).map((entry) => ({ ...entry, dates: entry.dates.filter(isValidISODate) }));
    if (!accounts.length && !cards.length && !loans.length && !skipDues.some((entry) => entry.dates.length)) return this.reject("No hay cambios en los saldos ni en las deudas.");
    for (const entry of accounts) {
      const account = doc.accounts.find((a) => a.id === entry.id && a.deletedAt == null);
      if (!account) return this.reject(yaNoExiste("Esa cuenta"));
      if (!Number.isInteger(entry.balanceMinor)) return this.reject(`Revisa el saldo de ${account.name}.`);
      if (date < account.openingAsOf) return this.reject(tieneSaldoDesde(account));
    }
    for (const entry of cards) {
      const card = doc.creditCards.find((c) => c.id === entry.id && c.deletedAt == null);
      if (!card) return this.reject(yaNoExiste("Esa tarjeta"));
      for (const [currency, debt] of Object.entries(entry.debtMinorByCurrency)) {
        /* Un saldo a favor que la app ya conoce se conserva: rechazarlo dejaba
           sin guardar también las cuentas (DEU-55). */
        if (!Number.isInteger(debt) || (debt < 0 && debt !== cardDebt(doc, card.id, undefined, currency))) return this.reject(`Revisa la deuda de ${card.name}: no puede ser negativa.`);
      }
      for (const [currency, statement] of Object.entries(entry.statementMinorByCurrency ?? {})) {
        if (!Number.isInteger(statement) || statement < 0) return this.reject(`Revisa la deuda de ${card.name}: no puede ser negativa.`);
        if (statement > Math.max(0, entry.debtMinorByCurrency[currency] ?? 0)) return this.reject(`En ${card.name}, el pago de este mes no puede ser mayor que la deuda total.`);
      }
      for (const plan of entry.plans ?? []) {
        if (!Number.isInteger(plan.amountMinor) || plan.amountMinor <= 0 || !Number.isInteger(plan.count) || plan.count < 1 || plan.count > 120) return this.reject(`Revisa las cuotas de ${card.name}.`);
        if (plan.amountMinor * plan.count > (entry.debtMinorByCurrency[plan.currency] ?? 0) - (entry.statementMinorByCurrency?.[plan.currency] ?? 0)) return this.reject(`En ${card.name}, las cuotas superan la deuda por facturar.`);
      }
      if (date < card.openingAsOf) return this.reject(tieneSaldoDesde(card));
    }
    for (const entry of loans) {
      const loan = doc.loans?.find((item) => item.id === entry.id && item.deletedAt == null);
      if (!loan) return this.reject(yaNoExiste("Ese préstamo"));
      if (loan.agreement) return this.reject("El saldo de un acuerdo se corrige en el acuerdo.");
      if (!Number.isInteger(entry.balanceMinor) || entry.balanceMinor < 0) return this.reject(`Revisa el saldo de ${loan.name}.`);
      if (date < loan.openingAsOf) return this.reject(tieneSaldoDesde(loan));
    }
    return this.commit(retakenDocument(doc, { accounts, cards, loans, skipDues }, date, now(), uid));
  }

  /* Primeros pasos (2026-12-21): cuánta plata hay hoy y si Yape o Plin salen de
     esa cuenta, en UN solo acto que se deshace entero. El saldo que se escribe
     es el de HOY aunque ya haya gastos registrados: una cuenta sin uso cambia su
     saldo inicial, y una con movimientos recibe un punto de partida, igual que
     `retakeFrom`. No escribe movimientos ni toca otras cuentas. */
  declareFirstBalances(input: { balances: { id: string; balanceMinor: Minor }[]; wallets?: { instrumentIds: string[]; accountId: string } }): boolean {
    if (!input.balances.length && this.activeProfileKind() !== "shared") return this.reject("Escribe tu dinero disponible.");
    const next = this.withFirstBalances(input);
    return next ? this.commit(next) : false;
  }

  /** Todo lo escrito en la guía de primeros pasos, en un solo acto que se deshace entero.
   *  Sin saldos queda en "later": Inicio dice lo gastado, no un saldo que nadie escribió. */
  completeFirstSteps(input: {
    balances: { id: string; balanceMinor: Minor }[]; wallets?: { instrumentIds: string[]; accountId: string };
    rules: (Partial<RecurringRule> & { label: string; type: RecurringRule["type"] })[];
    /** Fijos que ya estaban, con su monto o su día corregidos. */
    changedRules?: { id: string; amountMinor: Minor; dueDay?: number }[];
    removedRuleIds?: string[];
    debts?: Debts;
  }): boolean {
    const next = this.withFirstBalances(input);
    if (!next) return false;
    const t = now();
    for (const entry of [...(input.debts?.cards ?? []).flatMap((card) => Object.values(card.debtMinorByCurrency)), ...(input.debts?.loans ?? []).map((loan) => loan.balanceMinor)]) {
      if (!Number.isInteger(entry) || entry < 0) return this.reject("Revisa el monto de la deuda.");
    }
    const debts = input.debts?.cards?.length || input.debts?.loans?.length ? anchoredDebts(next, input.debts, todayISO(), t, uid) : {};
    const changed = new Map((input.changedRules ?? []).map((entry) => [entry.id, entry]));
    const removed = new Set(input.removedRuleIds ?? []);
    const kept = next.recurringRules.map((rule): RecurringRule => {
      if (rule.deletedAt != null) return rule;
      if (removed.has(rule.id)) return { ...rule, deletedAt: t, updatedAt: t };
      const entry = changed.get(rule.id);
      if (!entry) return rule;
      const dated = rule.cadence === "monthly" && entry.dueDay !== rule.dueDay;
      return { ...rule, amountMinor: entry.amountMinor, ...(dated ? { dueDay: entry.dueDay, ...(entry.dueDay == null && rule.type === "expense" ? { fixedPayment: true } : {}) } : {}), updatedAt: t };
    });
    return this.commit({ ...next, ...debts, recurringRules: [...kept, ...input.rules.map((rule) => this.newRule(rule, t))] });
  }

  private withFirstBalances(input: { balances: { id: string; balanceMinor: Minor }[]; wallets?: { instrumentIds: string[]; accountId: string } }): ProfileDocument | false {
    const doc = this.snapshot.document;
    if (this.activeProfileKind() === "shared") return this.reject("Los primeros pasos son de tu perfil personal.", "blocked");
    const today = todayISO();
    const t = now();
    const alive = (id: string) => doc.accounts.find((account) => account.id === id && account.deletedAt == null && !account.archived);
    for (const entry of input.balances) {
      const account = alive(entry.id);
      if (!account) return this.reject(yaNoExiste("Esa cuenta"));
      if (!Number.isInteger(entry.balanceMinor) || entry.balanceMinor < 0) return this.reject(`Revisa el monto de ${account.name}.`);
    }
    const linked = new Set(input.wallets?.instrumentIds ?? []);
    if (linked.size && !alive(input.wallets!.accountId)) return this.reject(yaNoExiste("Esa cuenta"));
    const byId = new Map(input.balances.map((entry) => [entry.id, entry.balanceMinor]));
    return {
      ...doc,
      accounts: doc.accounts.map((account) => {
        const balanceMinor = byId.get(account.id);
        if (balanceMinor == null) return account;
        // El punto de partida va también en una cuenta sin uso: es el saldo de hoy, y un
        // gasto que se registre después con fecha anterior ya está descontado.
        if (!accountInUse(doc, account.id) && !account.checkpoints?.length) return { ...account, openingBalanceMinor: balanceMinor, openingAsOf: today, checkpoints: [{ id: uid("cp"), date: today, at: t, balanceMinor }], updatedAt: t };
        const date = account.openingAsOf > today ? account.openingAsOf : today;
        return { ...account, checkpoints: [...(account.checkpoints ?? []), { id: uid("cp"), date, at: t, balanceMinor }], updatedAt: t };
      }),
      paymentInstruments: (doc.paymentInstruments ?? []).map((instrument) => (linked.has(instrument.id) && instrument.deletedAt == null
        ? { ...instrument, accountId: input.wallets!.accountId, updatedAt: t }
        : instrument)),
      preferences: {
        ...doc.preferences,
        firstSteps: input.balances.length ? "done" : "later",
        fieldUpdatedAt: { ...doc.preferences.fieldUpdatedAt, firstSteps: t },
        updatedAt: t
      }
    };
  }

  /* Empezar de cero en la casa (Gonzalo, 2026-12-12: «cortar cuentas desde el
     30»). Un solo acto que ⌘Z devuelve entero: fija el día del corte y, si se
     da, el saldo real de la cuenta común ese día como punto de partida. Lo
     anterior se queda como historial. Sin fecha, quita el corte. */
  setHouseholdFreshStart(input: { date?: string; commonAccountId?: string; commonBalanceMinor?: Minor; forgive?: boolean }): boolean {
    const doc = this.snapshot.document;
    if (this.activeProfileKind() !== "shared") return this.reject("Empezar de cero es de la casa.", "blocked");
    if (!input.date) return this.commit(withoutFreshStart(doc, now()));
    if (!isValidISODate(input.date)) return this.reject("La fecha no es válida.");
    let balance: { accountId: string; minor: Minor } | undefined;
    if (input.commonBalanceMinor != null) {
      if (input.date > todayISO()) return this.reject("El saldo real corresponde a una fecha anterior a hoy.");
      if (!Number.isInteger(input.commonBalanceMinor)) return this.reject("Revisa el saldo de la cuenta común.");
      const account = doc.accounts.find((a) => a.id === input.commonAccountId && a.deletedAt == null);
      if (!account) return this.reject("No se encontró la cuenta común.");
      if (input.date < account.openingAsOf) return this.reject(tieneSaldoDesde(account));
      balance = { accountId: account.id, minor: input.commonBalanceMinor };
    }
    return this.commit(withFreshStart(doc, { date: input.date, balance, forgive: input.forgive }, now(), uid("cp")));
  }

  /** Qué se hace con el saldo del ciclo que cerró. Conservarlo no guarda nada. */
  setHouseSaldo(destino: SaldoDestino): boolean {
    if (this.activeProfileKind() !== "shared") return this.reject("El saldo de la casa se cambia en el perfil de la casa.", "blocked");
    const doc = this.snapshot.document;
    const members = [...new Set(this.snapshot.registry.profiles.find((profile) => profile.id === doc.profileId)?.linkedProfileIds ?? [])];
    const saldo = houseSaldo(doc, members);
    if (!saldo) return this.reject("Ese ciclo ya no tiene saldo.");
    if (saldo.locked) return this.reject("El saldo ya se descontó de un depósito.", "blocked");
    if (destino === "ahorro" && !saldo.canSave) return this.reject("El saldo de la cuenta común es menor a ese monto.", "blocked");
    if (saldo.destino === destino) return true;
    const t = now();
    return this.commit(withSaldoDestino({ ...doc, householdAgreements: this.agreementRows(doc, t) }, saldo, members, destino, t));
  }

  /** «No se hizo»: el depósito de un ciclo cerrado que nadie registró deja de preguntarse. */
  skipHouseDeposit(profileId: string, cycle: string): boolean {
    if (this.activeProfileKind() !== "shared") return this.reject("Solo se aplica a un perfil de casa.", "blocked");
    const agreement = householdAgreementsOf(this.snapshot.document).find((row) => row.profileId === profileId);
    if (!agreement) return this.reject("Esa persona no tiene un día de depósito.");
    const { capMinor, contributionDay, sharePercent } = agreement;
    return this.setHouseholdAgreement(profileId, { capMinor, contributionDay, sharePercent, depositSkippedFor: cycle });
  }

  /** Quita un punto de partida: la cuenta vuelve a contar desde el anterior. */
  removeCheckpoint(checkpointId: string): boolean {
    const doc = this.snapshot.document;
    const t = now();
    let found = false;
    const accounts = doc.accounts.map((account) => {
      if (!account.checkpoints?.some((cp) => cp.id === checkpointId)) return account;
      found = true;
      return { ...account, checkpoints: account.checkpoints.filter((cp) => cp.id !== checkpointId), updatedAt: t };
    });
    const creditCards = doc.creditCards.map((card) => {
      if (!card.checkpoints?.some((cp) => cp.id === checkpointId)) return card;
      found = true;
      return { ...card, checkpoints: card.checkpoints.filter((cp) => cp.id !== checkpointId), openingInstallments: card.openingInstallments?.filter((plan) => plan.checkpointId !== checkpointId), updatedAt: t };
    });
    const loans = doc.loans?.map((loan) => {
      if (!loan.checkpoints?.some((cp) => cp.id === checkpointId)) return loan;
      found = true;
      return { ...loan, checkpoints: loan.checkpoints.filter((cp) => cp.id !== checkpointId), updatedAt: t };
    });
    if (!found) return this.reject(yaNoExiste("Ese punto de partida"));
    const next = { ...doc, accounts, creditCards, loans };
    const enAcuerdo = this.yaEnAcuerdo(doc, next);
    if (enAcuerdo) return this.reject(enAcuerdo, "blocked");
    return this.commit(next);
  }

  // ---- credit cards ----
  private activeProfileKind(): ProfileKind | undefined {
    return this.snapshot.registry.profiles.find((profile) => profile.id === this.snapshot.registry.activeProfileId)?.kind;
  }

  /* `statement`, sólo al crear: qué parte de la deuda de hoy cobra el estado que
     ya cerró y todavía no vence. Se guarda como punto de partida, que ya reparte
     la deuda entre lo cerrado y lo abierto (DEU-31). */
  upsertCard(input: Partial<CreditCard> & { name: string; currency: string; id?: string }, statement?: Record<string, Minor>): boolean {
    /* La abreviatura del distintivo: hasta tres letras, en mayúsculas; vacía
       vuelve a las iniciales del banco. Se normaliza aquí para que ningún
       formulario pueda guardar una de cuatro. */
    const card = "shortLabel" in input
      ? { ...input, shortLabel: recortar(input.shortLabel?.trim().toLocaleUpperCase("es-PE") ?? "", 3) || undefined }
      : input;
    const doc = this.snapshot.document;
    const t = now();
    // A house has no cards of its own. Gonzalo, 2026-09-19: «la casa no registra
    // tarjetas, registra sólo una cuenta bancaria compartida como fondo». What it can
    // do is name WHOSE card paid for something of the house — a reference to a member's
    // instrument, not a card living in the shared book.
    //
    // Editing an existing one is still allowed: a shared profile created before this
    // rule may already hold cards, and refusing to let anybody fix their name or close
    // them would trap the data instead of protecting it.
    const isNewCard = !card.id || !doc.creditCards.some((candidate) => candidate.id === card.id);
    if (isNewCard && this.activeProfileKind() === "shared") {
      return this.reject("Una casa no tiene tarjetas propias. Se registran en el perfil personal de cada integrante.");
    }
    if (card.id && doc.creditCards.some((c) => c.id === card.id)) {
      return this.commit({ ...doc, creditCards: doc.creditCards.map((c) => {
        if (c.id !== card.id) return c;
        const next: CreditCard = { ...c, ...card, name: card.name.trim(), updatedAt: t };
        /* La deuda de una moneda que se habilita ahora va también al punto de
           partida vigente: con uno, la inicial ya no cuenta. */
        const latest = checkpointAt(c.checkpoints);
        const added = card.checkpoints ? [] : cardCurrencies(next).filter((currency) => !cardCurrencies(c).includes(currency) && cardOpeningDebtForCurrency(next, currency) > 0);
        /* Es la deuda de HOY: con la fecha en que se registró la tarjeta salía
           vencida desde entonces. */
        if (next.openingAsOf !== c.openingAsOf) next.openingDebtSince = undefined;
        else if (added.length) next.openingDebtSince = { ...c.openingDebtSince, ...Object.fromEntries(added.map((currency) => [currency, todayISO()])) };
        if (latest && added.length) next.checkpoints = c.checkpoints!.map((cp) => cp.id !== latest.id ? cp
          : { ...cp, debtMinorByCurrency: { ...cp.debtMinorByCurrency, ...Object.fromEntries(added.map((currency) => [currency, cardOpeningDebtForCurrency(next, currency)])) } });
        return next;
      }) });
    }
    const created: CreditCard = {
      id: card.id ?? uid("card"),
      name: card.name.trim(),
      shortLabel: card.shortLabel,
      issuerName: card.issuerName,
      currency: card.currency,
      currencies: card.currencies,
      creditLineCurrency: card.creditLineCurrency,
      creditLimitMinor: card.creditLimitMinor ?? 0,
      creditLimitsMinor: card.creditLimitsMinor,
      closingDay: card.closingDay ?? 1,
      dueDay: card.dueDay ?? 15,
      openingDebtMinor: card.openingDebtMinor ?? 0,
      openingDebtMinorByCurrency: card.openingDebtMinorByCurrency,
      openingAsOf: card.openingAsOf ?? todayISO(),
      openingOverdue: card.openingOverdue,
      negotiatingSince: card.negotiatingSince,
      /* Se perdían al CREAR. El objeto enumera campo por campo —a propósito,
         para no dejar entrar basura— y éste se quedó fuera, así que una
         tarjeta creada con su plan de cuotas nacía sin él y sólo sobrevivía
         si después se editaba. La rama de edición hace `...card` y no tenía
         el fallo, que es justo por donde pasó el libro real y por eso nadie
         lo vio. */
      openingInstallments: card.openingInstallments,
      annualRatePercent: card.annualRatePercent,
      minimumPaymentPercent: card.minimumPaymentPercent,
      minimumPaymentDivisor: card.minimumPaymentDivisor,
      colorRole: card.colorRole ?? "debt",
      iconKey: card.iconKey ?? "card",
      emoji: card.emoji,
      updatedAt: t
    };
    if (statement) {
      const debtMinorByCurrency = Object.fromEntries(cardCurrencies(created).map((currency) => [currency, cardOpeningDebtForCurrency(created, currency)]));
      for (const [currency, minor] of Object.entries(statement)) {
        if (!Number.isInteger(minor) || minor < 0) return this.reject("Revisa el pago de este mes.");
        if (minor > (debtMinorByCurrency[currency] ?? 0)) return this.reject("El pago de este mes no puede ser mayor que la deuda de hoy.");
        if (minor < (created.openingOverdue?.minorByCurrency[currency] ?? 0)) return this.reject("El pago de este mes debe incluir la deuda vencida.");
      }
      created.checkpoints = [{ id: uid("cp"), date: created.openingAsOf, at: t, debtMinorByCurrency, statementMinorByCurrency: { ...statement }, overdue: created.openingOverdue }];
    }
    return this.commit({ ...doc, creditCards: [...doc.creditCards, created] });
  }

  /** Declara que la deuda con la que se registró la tarjeta ya venía vencida.
   *  Con un punto de partida posterior («Ajustar deuda a hoy»), la deuda que
   *  manda es la de ese día y la marca va ahí. */
  setCardOverdue(cardId: string, overdue: OpeningOverdue | undefined): boolean {
    const doc = this.snapshot.document;
    const card = doc.creditCards.find((candidate) => candidate.id === cardId && candidate.deletedAt == null);
    if (!card) return this.reject(yaNoExiste("Esa tarjeta"));
    if (overdue && (!isValidISODate(overdue.dueOn) || compareISO(overdue.dueOn, todayISO()) >= 0)) return this.reject("La fecha de vencimiento debe ser anterior a hoy.");
    const cp = checkpointAt(card.checkpoints);
    let next: CreditCard;
    if (cp) {
      const over = overdue && Object.entries(overdue.minorByCurrency).find(([currency, minor]) => minor > (cp.debtMinorByCurrency[currency] ?? 0));
      if (over) return this.reject(`El monto vencido no puede superar ${formatMoney(cp.debtMinorByCurrency[over[0]] ?? 0, over[0])}, la deuda registrada el ${sinPuntoFinal(dayMonthLabel(cp.date))}. Para un monto mayor, usa primero "Ajustar deuda a hoy".`);
      next = { ...card, checkpoints: card.checkpoints!.map((item) => item.id === cp.id ? { ...item, overdue } : item) };
    } else {
      const debts = Object.fromEntries(cardCurrencies(card).map((currency) => [currency, Math.max(cardOpeningDebtForCurrency(card, currency), overdue?.minorByCurrency[currency] ?? 0)]));
      next = { ...card, openingOverdue: overdue, openingDebtMinor: debts[card.currency] ?? 0, openingDebtMinorByCurrency: debts };
    }
    return this.commit({ ...doc, creditCards: doc.creditCards.map((item) => item.id === cardId ? { ...next, updatedAt: now() } : item) });
  }

  /** «En negociación»: lo vencido de la tarjeta va aparte y no se resta de lo
   *  disponible. La fecha dice qué atraso se negocia; uno posterior no hereda la marca. */
  setCardNegotiating(cardId: string, on: boolean): boolean {
    const doc = this.snapshot.document;
    const card = doc.creditCards.find((candidate) => candidate.id === cardId && candidate.deletedAt == null);
    if (!card) return this.reject(yaNoExiste("Esa tarjeta"));
    const today = todayISO();
    if (on && !cardCurrencies(card).some((currency) => overdueStatement(doc, cardId, today, currency))) return this.reject("Esta tarjeta no tiene deuda vencida.");
    return this.commit({ ...doc, creditCards: doc.creditCards.map((item) => item.id === cardId ? { ...item, negotiatingSince: on ? today : undefined, updatedAt: now() } : item) });
  }

  /** Corrige los días de cierre y de pago (dic. 2026).
   *
   *  Con `fromMonth` (YYYY-MM del estado) el banco los cambió: lo anterior
   *  conserva sus días. Sin él, estaban mal escritos y se corrige todo. Una
   *  compra en cuotas cuyo primer mes salió de la regla vieja se vuelve a
   *  calcular con la nueva; si la persona lo eligió a mano, no se toca. */
  setCardCycle(cardId: string, input: { closingDay: number; dueDay: number; fromMonth?: string }): boolean {
    const doc = this.snapshot.document;
    const card = doc.creditCards.find((candidate) => candidate.id === cardId && candidate.deletedAt == null);
    if (!card) return this.reject(yaNoExiste("Esa tarjeta"));
    const validDay = (day: number) => Number.isInteger(day) && day >= 1 && day <= 31;
    if (!validDay(input.closingDay) || !validDay(input.dueDay)) return this.reject("Usa un día del 1 al 31.");
    if (input.fromMonth != null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(input.fromMonth)) return this.reject("Elige el primer estado con los días nuevos.");
    const t = now();
    let pastCycles: PastCardCycle[] | undefined;
    if (input.fromMonth) {
      const until = monthKeyOf(addMonths(`${input.fromMonth}-01`, -1));
      const days = cardDaysIn(card, until);
      pastCycles = [...(card.pastCycles ?? []).filter((past) => past.until < until), { until, closingDay: days.closingDay, dueDay: days.dueDay }];
    }
    const next: CreditCard = { ...card, closingDay: input.closingDay, dueDay: input.dueDay, pastCycles, updatedAt: t };
    return this.commit({
      ...doc,
      creditCards: doc.creditCards.map((candidate) => candidate.id === cardId ? next : candidate),
      movements: doc.movements.map((m) => {
        if (m.deletedAt != null || m.kind !== "expense" || m.cardId !== cardId || !m.installments) return m;
        const before = monthKeyOf(cardCloseOf(card, m.date));
        const after = monthKeyOf(cardCloseOf(next, m.date));
        return before === after || m.installments.startMonth !== before ? m : { ...m, installments: { ...m.installments, startMonth: after }, updatedAt: t };
      })
    });
  }

  /** Anota lo que dice el estado del banco para un cierre (dic. 2026).
   *
   *  Si el banco cobra más de lo que calculaba la app, la diferencia se guarda
   *  como gasto de la tarjeta en `differenceCategoryId`, con la fecha del
   *  cierre: así la deuda cuadra. Sin categoría sólo se anota. Si cobra menos,
   *  no se toca nada: falta un pago o una devolución, y eso no se inventa.
   *  Volver a guardar el mismo cierre reemplaza lo anterior. */
  saveCardStatement(cardId: string, input: { closeOn: string; dueOn?: string; totalMinorByCurrency: Record<string, Minor>; minimumMinorByCurrency?: Record<string, Minor>; differenceCategoryId?: string }): boolean {
    const doc = this.snapshot.document;
    const card = doc.creditCards.find((candidate) => candidate.id === cardId && candidate.deletedAt == null);
    if (!card) return this.reject(yaNoExiste("Esa tarjeta"));
    if (!isValidISODate(input.closeOn) || input.closeOn > todayISO()) return this.reject("Ese estado de cuenta todavía no cierra.");
    const totals = Object.entries(input.totalMinorByCurrency);
    if (totals.length === 0) return this.reject("Escribe el pago total que dice tu estado de cuenta.");
    if ([...totals, ...Object.entries(input.minimumMinorByCurrency ?? {})].some(([, minor]) => !Number.isInteger(minor) || minor < 0)) return this.reject("Revisa los montos del estado de cuenta.");
    if (Object.entries(input.minimumMinorByCurrency ?? {}).some(([currency, minor]) => minor > (input.totalMinorByCurrency[currency] ?? 0))) return this.reject("El pago mínimo no puede ser mayor que el pago total.");
    if (input.dueOn != null && (!isValidISODate(input.dueOn) || input.dueOn <= input.closeOn)) return this.reject("El último día de pago debe ser posterior al cierre.");
    const t = now();
    const without = this.withoutStatement(doc, card, input.closeOn, t);
    const added: Movement[] = [];
    if (input.differenceCategoryId) {
      for (const [currency, totalMinor] of totals) {
        const computed = statementTotalAt(without, cardId, input.closeOn, currency);
        const gapMinor = computed == null ? 0 : statementGap(totalMinor, computed);
        if (gapMinor <= 0) continue;
        const expense: MovementInput = { kind: "expense", amountMinor: gapMinor, date: input.closeOn, paymentMethod: "credit", cardId, cardCurrency: currency, categoryId: input.differenceCategoryId, behavior: "flexible", note: "Diferencia con el estado del banco" };
        const check = validateMovement(expense, without);
        if (!check.ok) return this.reject(check.errors[0]);
        added.push({ ...expense, id: uid("mov"), createdAt: t, updatedAt: t } as Movement);
      }
    }
    const usual = dueDateForClose(input.closeOn, cardDaysIn(card, monthKeyOf(input.closeOn)).dueDay);
    const statement: CardStatementRecord = {
      id: uid("est"), closeOn: input.closeOn, at: t,
      ...(input.dueOn && input.dueOn !== usual ? { dueOn: input.dueOn } : {}),
      totalMinorByCurrency: { ...input.totalMinorByCurrency },
      ...(input.minimumMinorByCurrency && Object.keys(input.minimumMinorByCurrency).length ? { minimumMinorByCurrency: { ...input.minimumMinorByCurrency } } : {}),
      ...(added.length ? { differenceIds: added.map((m) => m.id) } : {})
    };
    const next: ProfileDocument = {
      ...without,
      movements: [...added, ...without.movements],
      creditCards: without.creditCards.map((candidate) => candidate.id === cardId ? { ...candidate, statements: [...(candidate.statements ?? []), statement], updatedAt: t } : candidate)
    };
    const enAcuerdo = this.yaEnAcuerdo(doc, next);
    if (enAcuerdo) return this.reject(enAcuerdo, "blocked");
    return this.commit(next);
  }

  /** Quita lo anotado para un cierre, y el gasto que había creado su diferencia. */
  removeCardStatement(cardId: string, closeOn: string): boolean {
    const doc = this.snapshot.document;
    const card = doc.creditCards.find((candidate) => candidate.id === cardId && candidate.deletedAt == null);
    if (!card || !cardStatementOf(card, closeOn)) return this.reject("Ese estado de cuenta ya no está registrado.");
    const next = this.withoutStatement(doc, card, closeOn, now());
    const enAcuerdo = this.yaEnAcuerdo(doc, next);
    if (enAcuerdo) return this.reject(enAcuerdo, "blocked");
    return this.commit(next);
  }

  private withoutStatement(doc: ProfileDocument, card: CreditCard, closeOn: string, t: number): ProfileDocument {
    const previous = cardStatementOf(card, closeOn);
    if (!previous) return doc;
    const refunded = new Set(doc.movements.flatMap((m) => m.deletedAt == null && m.kind === "expense" && m.refundOf ? [m.refundOf] : []));
    const gone = new Set((previous.differenceIds ?? []).filter((id) => !refunded.has(id)));
    const left = card.statements!.filter((statement) => statement !== previous);
    return {
      ...doc,
      movements: doc.movements.map((m) => gone.has(m.id) && m.deletedAt == null ? { ...m, deletedAt: t, updatedAt: t } : m),
      creditCards: doc.creditCards.map((candidate) => candidate.id === card.id ? { ...candidate, statements: left.length ? left : undefined, updatedAt: t } : candidate)
    };
  }

  /** Una tienda devolvió plata a la tarjeta con la que se compró (dic. 2026).
   *
   *  Conserva la categoría de la compra aunque ya esté archivada. Si la compra
   *  estaba repartida entre varias, la devolución se reparte igual, contando lo
   *  que ya se devolvió de cada una: devolver todo las deja todas en cero. */
  refundCardPurchase(purchaseId: string, input: { amountMinor: Minor; date: string; note?: string }): boolean {
    const doc = this.snapshot.document;
    const purchase = doc.movements.find((m) => m.id === purchaseId && m.deletedAt == null);
    if (purchase?.kind !== "expense" || purchase.paymentMethod !== "credit") return this.reject(yaNoExiste("Esa compra"));
    const refund: MovementInput = {
      kind: "expense", amountMinor: input.amountMinor, date: input.date, paymentMethod: "credit", cardId: purchase.cardId, cardCurrency: purchase.cardCurrency,
      categoryId: purchase.categoryId, behavior: purchase.behavior, refundOf: purchase.id, note: input.note, splits: this.refundSplits(doc, purchase, input.amountMinor)
    };
    const check = validateMovement(refund, doc, { preservedIds: idsQueUsa(purchase) });
    if (!check.ok) return this.reject(check.errors[0]);
    const t = now();
    return this.commit({ ...doc, movements: [{ ...refund, id: uid("mov"), createdAt: t, updatedAt: t } as Movement, ...doc.movements] });
  }

  private refundSplits(doc: ProfileDocument, purchase: ExpenseMovement, amountMinor: Minor): CategorySplit[] | undefined {
    if (!purchase.splits?.length) return undefined;
    const left = purchase.splits.map((split) => ({ ...split }));
    const take = (categoryId: string, minor: Minor) => {
      let rest = minor;
      for (const split of [...left.filter((one) => one.categoryId === categoryId), ...left]) { const cut = Math.min(split.amountMinor, rest); split.amountMinor -= cut; rest -= cut; }
    };
    for (const m of doc.movements) {
      if (m.deletedAt != null || m.kind !== "expense" || m.refundOf !== purchase.id) continue;
      for (const part of m.splits?.length ? m.splits : [{ categoryId: m.categoryId, amountMinor: m.amountMinor }]) take(part.categoryId, part.amountMinor);
    }
    const total = left.reduce((sum, split) => sum + split.amountMinor, 0);
    if (total <= 0) return undefined;
    const parts = left.map((split) => Math.floor((amountMinor * split.amountMinor) / total));
    let rest = amountMinor - parts.reduce((sum, minor) => sum + minor, 0);
    for (let i = 0; i < parts.length && rest > 0; i += 1) { const more = Math.min(rest, left[i]!.amountMinor - parts[i]!); if (more > 0) { parts[i]! += more; rest -= more; } }
    return left.map((split, i) => ({ categoryId: split.categoryId, amountMinor: parts[i]! })).filter((split) => split.amountMinor > 0);
  }

  /** Paga una tarjeta y, si el pago pasa de la deuda porque el banco cobró
   *  intereses o comisiones, los registra en el mismo acto (un solo Deshacer).
   *  `asCredit`: la persona eligió dejar el exceso como saldo a favor. Sin
   *  elegirlo se rechaza, que protege de un cero de más. */
  payCard(payment: Extract<MovementInput, { kind: "transfer" }>, charge?: { amountMinor: Minor; categoryId: string }, asCredit = false): boolean {
    const doc = this.snapshot.document;
    const t = now();
    const paymentId = uid("mov");
    const inputs: MovementInput[] = [];
    if (charge) inputs.push({ kind: "expense", chargeOf: paymentId, amountMinor: charge.amountMinor, date: payment.date, paymentMethod: "credit", cardId: payment.to.id, cardCurrency: payment.to.currency, categoryId: charge.categoryId, behavior: "flexible", note: "Intereses y comisiones de la tarjeta" });
    inputs.push(payment);
    let next = doc;
    for (const input of inputs) {
      const check = validateMovement(input, next, { acceptOverpayment: asCredit });
      if (!check.ok) return this.reject(check.errors[0]);
      next = { ...next, movements: [{ ...input, id: input === payment ? paymentId : uid("mov"), createdAt: t, updatedAt: t } as Movement, ...next.movements] };
    }
    return this.commit(next);
  }

  // ---- payment instruments ----
  upsertInstrument(instrument: Partial<PaymentInstrument> & { name: string; id?: string }): boolean {
    const doc = this.snapshot.document;
    const t = now();
    const list = doc.paymentInstruments ?? [];
    if (yaEliminado(list, instrument.id)) return this.reject("Este medio de pago ya se eliminó. Regístralo de nuevo.", "blocked");
    if (instrument.id && list.some((i) => i.id === instrument.id)) {
      return this.commit({ ...doc, paymentInstruments: list.map((i) => (i.id === instrument.id ? { ...i, ...instrument, name: instrument.name.trim(), updatedAt: t } : i)) });
    }
    const created: PaymentInstrument = {
      id: instrument.id ?? uid("inst"),
      name: instrument.name.trim(),
      kind: instrument.kind ?? "other",
      accountId: instrument.accountId,
      issuerName: instrument.issuerName,
      legacyMedium: instrument.legacyMedium,
      colorRole: instrument.colorRole ?? "other",
      iconKey: instrument.iconKey ?? "wallet",
      emoji: instrument.emoji,
      updatedAt: t
    };
    return this.commit({ ...doc, paymentInstruments: [...list, created] });
  }

  // An instrument still used by a movement is archive-only: deleting it would orphan
  // the "paid with" of movements already recorded.
  removeInstrument(id: string): boolean {
    const doc = this.snapshot.document;
    if (instrumentInUse(doc, id)) return this.reject("Este medio tiene movimientos. Puedes cambiarle el nombre.");
    return this.commit({ ...doc, paymentInstruments: tombstone(doc.paymentInstruments ?? [], id) });
  }

  // ---- loans (ADR-0008) ----
  /* `received` dice dónde entró el dinero del préstamo (su desembolso):
     undefined lo deja como está, null lo quita, y una cuenta lo crea o lo
     corrige. Préstamo y desembolso se guardan juntos —un solo «Deshacer»—,
     y si el desembolso no pasa la validación no se guarda ninguno de los dos. */
  upsertLoan(loan: Partial<Loan> & { name: string; currency: string; id?: string }, received?: { accountId: string; amountMinor: Minor; /** Cuándo entró; sin ella, la del préstamo. */ date?: string; /** El saldo guardado ese día en la cuenta ya lo incluye. */ inBalance?: boolean } | null): boolean {
    const doc = this.snapshot.document;
    const t = now();
    const loans = doc.loans ?? [];
    const existingLoan = loan.id ? loans.find((l) => l.id === loan.id) : undefined;
    if (yaEliminado(loans, loan.id)) return this.reject("Este préstamo ya se eliminó. Regístralo de nuevo.", "blocked");
    /* Los pagos ya hechos salieron en la moneda de antes: cambiarla los leería
       como dólares siendo soles, y el libro dejaría de sincronizarse. */
    if (existingLoan && loan.currency !== existingLoan.currency && loanHasPayments(doc, existingLoan.id)) {
      return this.reject("Este préstamo ya tiene pagos registrados. Su moneda no se puede cambiar.", "blocked");
    }
    const saved: Loan = existingLoan
      ? this.withPastInstallment(doc, existingLoan, { ...existingLoan, ...loan, id: existingLoan.id, name: loan.name.trim(), updatedAt: t })
      : this.newLoan(loan, t);
    /* Un saldo inicial menor que lo pagado dejaba la deuda en cero y subía el patrimonio. */
    if (existingLoan && saved.openingBalanceMinor < existingLoan.openingBalanceMinor && loanOverpaidBy(doc, saved)) {
      return this.reject("El saldo inicial es menor que los pagos registrados. Ingresa un monto mayor o corrige esos pagos.", "blocked");
    }
    const withLoan: ProfileDocument = {
      ...doc,
      loans: existingLoan ? loans.map((l) => (l.id === saved.id ? saved : l)) : [...loans, saved]
    };
    const current = loanDisbursement(withLoan, saved.id);
    if (received === null) {
      return this.commit(current ? { ...withLoan, movements: tombstone(withLoan.movements, current.id) } : withLoan);
    }
    if (received === undefined) {
      // Cambiar el préstamo no puede dejar inválido el desembolso que ya tenía.
      if (current) {
        const { id: _id, createdAt: _c, updatedAt: _u, deletedAt: _d, ...input } = current;
        const check = validateMovement(input as MovementInput, withLoan, { movementId: current.id, preservedIds: idsQueUsa(current), enforceCurrentFunds: false });
        if (!check.ok) return this.reject(check.errors[0]);
      }
      return this.commit(withLoan);
    }
    const input: MovementInput = {
      kind: "transfer",
      amountMinor: received.amountMinor,
      date: received.date ?? current?.date ?? saved.openingAsOf,
      note: current?.note ?? (/^préstamo\b/i.test(saved.name) ? saved.name : `Préstamo ${saved.name}`),
      from: { kind: "loan", id: saved.id },
      to: { kind: "account", id: received.accountId },
      inBalance: received.inBalance || undefined
    };
    const counted = current?.to.id === received.accountId && current.date === input.date ? undefined : openingAlreadyHas(doc, received.accountId, input.date);
    if (counted) return this.reject(`El saldo inicial de ${counted.name}, del ${dayMonthLabel(counted.openingAsOf)}, ya incluye este dinero. Elige "Recibido antes".`);
    /* La cuenta de un desembolso ya guardado puede estar archivada: se
       conserva, como al editar cualquier movimiento, para que cambiar el
       nombre o la cuota del préstamo no obligue a mover un saldo pasado. */
    const keep = current && current.to.id === received.accountId ? idsQueUsa(current) : undefined;
    const check = validateMovement(input, withLoan, current ? { movementId: current.id, preservedIds: keep } : {});
    if (!check.ok) return this.reject(check.errors[0]);
    /* Un id FIJO por préstamo: si dos aparatos le ponen cuenta al mismo
       préstamo antes de sincronizar, la mezcla por id se queda con uno (el más
       reciente) en vez de guardar dos desembolsos, que el documento rechazaría
       y dejaría el sync detenido. Uno retirado antes se revive con el mismo id. */
    const id = current?.id ?? `mov-desembolso-${saved.id}`;
    const previous = withLoan.movements.find((m) => m.id === id);
    const movement = (previous
      ? { ...previous, ...input, deletedAt: undefined, updatedAt: t }
      : { ...input, id, createdAt: t, updatedAt: t }) as Movement;
    return this.commit({
      ...withLoan,
      movements: previous ? withLoan.movements.map((m) => (m.id === id ? movement : m)) : [movement, ...withLoan.movements]
    });
  }

  /** Cambiar la cuota de un préstamo con pagos vale desde la próxima: las anteriores
   *  se pagaron con la de entonces, y con la nueva salían vencidas. Si los pagos ya
   *  hechos calzan con la nueva, era un error al escribirla y vale para todas (T-127). */
  private withPastInstallment(doc: ProfileDocument, before: Loan, saved: Loan): Loan {
    if (before.schedule || saved.schedule || before.installmentMinor <= 0 || saved.installmentMinor <= 0 || before.installmentMinor === saved.installmentMinor
      || saved.pastInstallments !== before.pastInstallments || !loanHasPayments(doc, before.id)) return saved;
    const read = (loan: Loan) => loanReading({ ...doc, loans: doc.loans!.map((one) => (one.id === loan.id ? loan : one)) }, loan.id);
    const was = read(before);
    const now = read(saved);
    if (now && !now.overdue && now.nextDueMinor === Math.min(saved.installmentMinor, now.balanceMinor) && now.nextDueDate === was?.nextDueDate) return saved;
    const thisMonth = dayInMonthOf(todayISO(), before.dueDay);
    const until = compareISO(thisMonth, todayISO()) <= 0 ? thisMonth : dayInMonthOf(addMonths(dayInMonthOf(todayISO(), 1), -1), before.dueDay);
    const past = before.pastInstallments ?? [];
    if (compareISO(until, before.openingAsOf) <= 0 || past.some((one) => compareISO(one.until, until) >= 0)) return saved;
    return { ...saved, pastInstallments: [...past, { until, installmentMinor: before.installmentMinor }] };
  }

  private newLoan(loan: Partial<Loan> & { name: string; currency: string; id?: string }, t: number): Loan {
    return {
      id: loan.id ?? uid("loan"),
      name: loan.name.trim(),
      lenderName: loan.lenderName,
      currency: loan.currency,
      openingBalanceMinor: loan.openingBalanceMinor ?? 0,
      openingAsOf: loan.openingAsOf ?? todayISO(),
      openingOverdue: loan.openingOverdue,
      annualRatePercent: loan.annualRatePercent,
      installmentMinor: loan.installmentMinor ?? 0,
      dueDay: loan.dueDay ?? 1,
      ...(loan.lenderKind ? { lenderKind: loan.lenderKind } : {}),
      ...(loan.firstDueOn ? { firstDueOn: loan.firstDueOn } : {}),
      ...(loan.schedule ? { schedule: loan.schedule } : {}),
      ...(loan.scheduleBaseMinor != null ? { scheduleBaseMinor: loan.scheduleBaseMinor } : {}),
      ...(loan.variable ? { variable: true as const } : {}),
      ...(loan.installmentsOn?.length ? { installmentsOn: loan.installmentsOn } : {}),
      termMonths: loan.termMonths,
      colorRole: loan.colorRole ?? "debt",
      iconKey: loan.iconKey ?? "other",
      emoji: loan.emoji,
      updatedAt: t
    };
  }

  /* Un acuerdo por deuda vencida (ADR-0013). Sin `loanId`, crea el acuerdo y toma
     la deuda de cada tarjeta en el mismo guardado: nunca quedan las dos. Con
     `loanId`, reemplaza lo acordado desde `stage.on` (un incumplimiento o un
     acuerdo nuevo); lo pagado antes queda en su etapa. */
  recordAgreement(input: { loanId?: string; name: string; lenderName?: string; currency: string; cardIds?: string[]; stage: Omit<AgreementStage, "id" | "at"> }): boolean {
    const doc = this.snapshot.document;
    const t = now();
    const { stage } = input;
    if (!isValidISODate(stage.on) || compareISO(stage.on, todayISO()) > 0) return this.reject("La fecha del acuerdo no puede ser futura.");
    if (stage.dues.length === 0 || stage.dues.some((due) => !(due.amountMinor > 0) || !isValidISODate(due.date) || compareISO(due.date, stage.on) < 0)) {
      return this.reject("Revisa los montos y las fechas de pago. Deben ser posteriores a la fecha del acuerdo.");
    }
    const existing = input.loanId ? (doc.loans ?? []).find((loan) => loan.id === input.loanId && loan.deletedAt == null) : undefined;
    if (input.loanId && !existing?.agreement) return this.reject(yaNoExiste("Ese acuerdo"));
    const last = existing?.agreement?.stages.map((item) => item.on).sort(compareISO).at(-1);
    if (last && compareISO(stage.on, last) < 0) return this.reject(`La fecha no puede ser anterior al ${dayMonthLabel(last)}, fecha de la deuda que reemplaza.`);
    const saved: AgreementStage = { ...stage, id: uid("etapa"), at: t };
    const regular = stage.dues.find((due) => !due.initial) ?? stage.dues[0]!;
    const terms = { installmentMinor: regular.amountMinor, dueDay: Number(regular.date.slice(8)) };
    if (existing) {
      return this.commit({ ...doc, loans: doc.loans!.map((loan) => loan.id === existing.id
        ? { ...loan, ...terms, name: input.name.trim(), lenderName: input.lenderName, agreement: { ...loan.agreement!, certificateOn: undefined, stages: [...loan.agreement!.stages, saved] }, updatedAt: t }
        : loan) });
    }
    const agreedMinor = stage.dues.reduce((sum, due) => sum + due.amountMinor, 0);
    const loan: Loan = {
      ...this.newLoan({ name: input.name, lenderName: input.lenderName, currency: input.currency, openingAsOf: stage.on, openingBalanceMinor: stage.form === "cuotas" ? agreedMinor : Math.max(stage.owedMinor, agreedMinor), ...terms }, t),
      agreement: { stages: [saved] }
    };
    let next: ProfileDocument = { ...doc, loans: [...(doc.loans ?? []), loan] };
    if (!input.cardIds?.length) return this.reject("Elige la tarjeta que entra en el acuerdo.");
    for (const cardId of input.cardIds) {
      const card = doc.creditCards.find((item) => item.id === cardId && item.deletedAt == null);
      if (!card) return this.reject("Elige la tarjeta que entra en el acuerdo.");
      // Un ajuste de deuda posterior ya resume ese día: el traspaso no bajaría nada y la deuda quedaría en los dos lados.
      const adjusted = checkpointAt(card.checkpoints);
      if (adjusted && compareISO(stage.on, adjusted.date) < 0) {
        return this.reject(`Ajustaste la deuda de ${card.name} el ${sinPuntoFinal(dayMonthLabel(adjusted.date))}. La fecha del acuerdo debe ser desde ese día.`);
      }
      // Lo pagado o devuelto después bajó la tarjeta, no el acuerdo: esa parte se debería otra vez.
      const later = doc.movements.filter((m) => m.deletedAt == null && compareISO(m.date, stage.on) > 0
        && (m.kind === "transfer" ? m.to.kind === "card" && m.to.id === cardId && (m.to.currency ?? card.currency) === input.currency
          : m.kind === "expense" && m.refundOf != null && m.cardId === cardId && (m.cardCurrency ?? card.currency) === input.currency))
        .sort((a, b) => compareISO(b.date, a.date))[0];
      if (later) {
        return this.reject(`${card.name} tiene ${later.kind === "transfer" ? "un pago" : "una devolución"} del ${sinPuntoFinal(dayMonthLabel(later.date))}. La fecha del acuerdo debe ser desde ese día.`);
      }
      const amountMinor = cardDebt(doc, cardId, stage.on, input.currency);
      if (amountMinor <= 0) return this.reject("La tarjeta no tenía deuda en la fecha del acuerdo.");
      const move: MovementInput = { kind: "transfer", amountMinor, date: stage.on, note: loan.name, from: { kind: "loan", id: loan.id }, to: { kind: "card", id: cardId, currency: input.currency } };
      const check = validateMovement(move, next);
      if (!check.ok) return this.reject(check.errors[0]);
      /* Con un ajuste del mismo día, el traspaso va después de él. Un ajuste hecho en otro
         aparato puede traer una hora igual o mayor, y lo absorbería. */
      const createdAt = adjusted?.date === stage.on ? Math.max(t, adjusted.at + 1) : t;
      next = { ...next, movements: [{ ...move, id: `mov-acuerdo-${loan.id}-${cardId}`, createdAt, updatedAt: t } as Movement, ...next.movements] };
    }
    // Con el acuerdo termina la negociación, salvo en la otra moneda que siga vencida: lo que
    // vuelva a deberse en la tarjeta se resta como cualquier atraso.
    const agreed = next;
    next = { ...next, creditCards: next.creditCards.map((card) => card.negotiatingSince && input.cardIds!.includes(card.id)
      && !cardCurrencies(card).some((currency) => overdueStatement(agreed, card.id, todayISO(), currency)?.aside) ? { ...card, negotiatingSince: undefined, updatedAt: t } : card) };
    return this.commit(next);
  }

  /** Paga un préstamo en un solo guardado. `over` es lo que pasa del saldo y va
   *  como gasto de intereses o comisiones, desde la misma cuenta. Con
   *  `installmentMinor`, el pago anticipado cambió la cuota: rige después de la
   *  del periodo y las anteriores conservan la suya. */
  payLoan(payment: Extract<MovementInput, { kind: "transfer" }>, extra: { over?: { amountMinor: Minor; categoryId: string }; installmentMinor?: Minor; /** Lo pagado es el monto completo de esa fecha, que estaba por definir. */ settles?: { date: string; amountMinor: Minor } } = {}): boolean {
    const doc = this.snapshot.document;
    const loan = (doc.loans ?? []).find((item) => item.id === payment.to.id && item.deletedAt == null);
    if (!loan) return this.reject(yaNoExiste("Ese préstamo"));
    const counted = payment.from.kind === "account" ? openingAlreadyHas(doc, payment.from.id, payment.date) : undefined;
    if (counted) return this.reject(`El saldo inicial de ${counted.name}, del ${dayMonthLabel(counted.openingAsOf)}, ya descontó este pago. Corrige el préstamo en Ajustar saldo.`);
    const t = now();
    const paymentId = uid("mov");
    const inputs: MovementInput[] = [payment];
    if (extra.over) inputs.push({ kind: "expense", chargeOf: paymentId, amountMinor: extra.over.amountMinor, date: payment.date, paymentMethod: "debit", accountId: payment.from.id, categoryId: extra.over.categoryId, behavior: "flexible", note: `Intereses y comisiones de ${loan.name}`, ...(payment.inBalance ? { inBalance: true } : {}) });
    let next = doc;
    for (const input of inputs) {
      const check = validateMovement(input, next);
      if (!check.ok) return this.reject(check.errors[0]);
      next = { ...next, movements: [{ ...input, id: input === payment ? paymentId : uid("mov"), createdAt: t, updatedAt: t } as Movement, ...next.movements] };
    }
    if (extra.installmentMinor != null) {
      const changed = this.withInstallment(next, loan, payment.date, extra.installmentMinor, t, paymentId);
      if (!changed) return this.reject("La nueva cuota debe ser mayor que cero y menor que la actual.");
      next = changed;
    }
    if (extra.settles) {
      const settles = { ...extra.settles, paidBy: paymentId };
      next = { ...next, loans: next.loans!.map((item) => item.id === loan.id ? { ...item, ...definedPayment(item, settles), updatedAt: t } : item) };
    }
    return this.commit(next);
  }

  private withInstallment(doc: ProfileDocument, loan: Loan, paidOn: string, installmentMinor: Minor, t: number, paymentId: string): ProfileDocument | null {
    if (!Number.isInteger(installmentMinor) || installmentMinor <= 0 || installmentMinor >= loan.installmentMinor) return null;
    const until = nextLoanDueDate(doc, loan.id, paidOn) ?? paidOn;
    const past = loan.pastInstallments ?? [];
    const covered = past.some((one) => compareISO(one.until, until) >= 0);
    const pastInstallments = covered ? past : [...past, { until, installmentMinor: loan.installmentMinor }];
    const loweredInstallment = { fromMinor: loan.installmentMinor, toMinor: installmentMinor, ...(covered ? {} : { until }) };
    return { ...doc, movements: doc.movements.map((m) => (m.id === paymentId ? { ...m, loweredInstallment } as Movement : m)), loans: doc.loans!.map((item) => item.id === loan.id ? { ...item, installmentMinor, pastInstallments, updatedAt: t } : item) };
  }

  /** Corrige qué hizo un pago con las cuotas, sin borrarlo. */
  setLoanPaymentType(movementId: string, type: "anticipado" | "adelanto"): boolean {
    const doc = this.snapshot.document;
    const payment = doc.movements.find((m) => m.id === movementId && m.deletedAt == null && m.kind === "transfer" && m.to.kind === "loan");
    if (!payment) return this.reject(yaNoExiste("Ese pago"));
    return this.commit({ ...doc, movements: doc.movements.map((m) => m.id === movementId ? { ...m, excessTo: type === "adelanto" ? "next" : undefined, updatedAt: now() } as Movement : m) });
  }

  /** Anula un acuerdo registrado por error: la deuda vuelve a sus tarjetas. Con
   *  pagos registrados no: ese dinero salió de una cuenta y quedaría sin destino. */
  voidAgreement(id: string): boolean {
    const doc = this.snapshot.document;
    if (loanHasPayments(doc, id)) {
      return this.reject("Este acuerdo ya tiene pagos registrados y no se puede anular.", "blocked");
    }
    const t = now();
    /* Un ajuste posterior de la tarjeta ya cuenta el traspaso: quitarlo no le
       devolvería la deuda y desaparecería de los dos lados. */
    for (const move of agreementSources(doc, id)) {
      const card = doc.creditCards.find((item) => item.id === move.to.id);
      const adjusted = checkpointAt(card?.checkpoints);
      if (card && adjusted && absorbedBy(move, adjusted)) return this.reject(`Ajustaste la deuda de ${card.name} el ${sinPuntoFinal(dayMonthLabel(adjusted.date))}. Quita ese ajuste antes de anular el acuerdo.`, "blocked");
    }
    const sources = new Set(agreementSources(doc, id).map((m) => m.id));
    return this.commit({
      ...doc,
      loans: tombstone(doc.loans ?? [], id),
      movements: doc.movements.map((m) => sources.has(m.id) ? { ...m, deletedAt: t, updatedAt: t } : m)
    });
  }

  setAgreementCertificate(id: string, receivedOn: string | undefined): boolean {
    const doc = this.snapshot.document;
    if (receivedOn && !agreementReading(doc, id)?.completed) return this.reject("Registra primero los pagos pendientes.");
    return this.commit({ ...doc, loans: (doc.loans ?? []).map((loan) => loan.id === id && loan.agreement
      ? { ...loan, agreement: { ...loan.agreement, certificateOn: receivedOn }, updatedAt: now() } : loan) });
  }

  /** Un préstamo registrado por error, sin pagos: deja de contar, y con él el dinero
   *  que se anotó como recibido. Con pagos no: saldrían de una cuenta hacia nada. */
  deleteLoan(id: string): boolean {
    const doc = this.snapshot.document;
    const loan = (doc.loans ?? []).find((item) => item.id === id && item.deletedAt == null);
    if (!loan) return this.reject(yaNoExiste("Ese préstamo"));
    if (loan.agreement) return this.reject("Un acuerdo se anula, no se elimina.", "blocked");
    if (loanHasPayments(doc, id)) return this.reject("Este préstamo ya tiene pagos registrados y no se puede eliminar.", "blocked");
    const t = now();
    const received = loanDisbursement(doc, id)?.id;
    return this.commit({
      ...doc,
      loans: doc.loans!.map((item) => item.id === id ? { ...item, deletedUnpaid: true as const, deletedAt: t, updatedAt: t } : item),
      movements: doc.movements.map((m) => m.id === received ? { ...m, deletedAt: t, updatedAt: t } : m)
    });
  }

  // Mirrors the card rule: an outstanding balance may not silently vanish from net worth.
  removeLoan(id: string): boolean {
    const doc = this.snapshot.document;
    if (loanBalance(doc, id) > 0) return this.reject("Este préstamo aún tiene saldo. Registra los pagos antes de retirarlo.");
    return this.commit({ ...doc, loans: tombstone(doc.loans ?? [], id) });
  }

  // ---- juntas (ADR-0017) ----
  /** Crea o corrige una junta. Con cuotas o pozo registrados, la cuota, las fechas
   *  y la moneda ya no cambian: el saldo dejaría de cuadrar con lo pagado. */
  upsertJunta(input: Omit<Partial<Junta>, "updatedAt"> & Pick<Junta, "name" | "currency" | "quotaMinor" | "dates">): boolean {
    const doc = this.snapshot.document;
    if (this.activeProfileKind() === "shared") return this.reject("Las juntas se registran en tu perfil personal.", "blocked");
    const existing = input.id ? juntaById(doc, input.id) : undefined;
    const name = input.name.trim();
    const dates = [...new Set(input.dates)].sort(compareISO);
    if (!name) return this.reject("Escribe el nombre de la junta.");
    if (!Number.isInteger(input.quotaMinor) || input.quotaMinor <= 0) return this.reject("La cuota debe ser mayor que cero.");
    if (dates.length < 2 || dates.length > JUNTA_MAX_CUOTAS || !dates.every(isValidISODate)) return this.reject(`Una junta tiene entre 2 y ${JUNTA_MAX_CUOTAS} cuotas.`);
    if (input.turnOn && !dates.includes(input.turnOn)) return this.reject("Selecciona una de las fechas de la junta para tu turno.");
    if (existing && juntaHasMovements(doc, existing.id) && (existing.quotaMinor !== input.quotaMinor || existing.currency !== input.currency || dates.join() !== existing.dates.join())) {
      return this.reject("Esta junta ya tiene movimientos. La cuota y las fechas no se pueden cambiar.", "blocked");
    }
    const t = now();
    const saved: Junta = {
      ...(existing ?? { openingAsOf: todayISO(), colorRole: "savings", iconKey: "goal" }),
      ...input,
      id: input.id ?? uid("junta"), name, dates, updatedAt: t
    };
    return this.commit({ ...doc, juntas: existing ? doc.juntas.map((one) => (one.id === saved.id ? saved : one)) : [...doc.juntas, saved] });
  }

  /** Agrega un movimiento de una junta con un id propio del hecho: si dos aparatos
   *  anotan la misma cuota sin verse, al juntarse queda una sola. Una parte lleva su
   *  fecha, su cuenta y su monto en el id: dos partes distintas quedan las dos. */
  private withJuntaMove(doc: ProfileDocument, id: string, input: MovementInput, t: number): ProfileDocument {
    const previous = doc.movements.find((m) => m.id === id);
    const free = !previous || previous.deletedAt != null;
    const saved = { ...input, id: free ? id : uid("mov"), createdAt: t, updatedAt: t } as Movement;
    return { ...doc, movements: [saved, ...doc.movements.filter((m) => m.id !== saved.id)] };
  }

  private juntaAccount(doc: ProfileDocument, accountId: string, date: string): string | undefined {
    const counted = openingAlreadyHas(doc, accountId, date);
    return counted && `El saldo inicial de ${counted.name}, del ${sinPuntoFinal(dayMonthLabel(counted.openingAsOf))}, ya incluye este movimiento. Indícalo al editar la junta.`;
  }

  payJunta(input: { juntaId: string; due: string; amountMinor: Minor; date: string; accountId: string; /** El saldo guardado ese día en la cuenta ya la incluye. */ inBalance?: boolean }): boolean {
    const doc = this.snapshot.document;
    const reading = juntaReading(doc, input.juntaId, input.date, true);
    const cuota = reading?.cuotas.find((one) => one.date === input.due);
    if (!reading || !cuota) return this.reject(yaNoExiste("Esa cuota"));
    const counted = this.juntaAccount(doc, input.accountId, input.date);
    if (counted) return this.reject(counted);
    const move: MovementInput = {
      kind: "transfer", amountMinor: input.amountMinor, date: input.date, note: juntaCuotaLabel(reading.junta, cuota),
      from: { kind: "account", id: input.accountId }, to: { kind: "junta", id: input.juntaId }, juntaDue: input.due, ...(input.inBalance ? { inBalance: true } : {})
    };
    const check = validateMovement(move, doc);
    if (!check.ok) return this.reject(check.errors[0]);
    return this.commit(this.withJuntaMove(doc, `mov-junta-${input.juntaId}-${input.due}${input.amountMinor === cuota.pendingMinor && cuota.paidMinor === 0 ? "" : `-${input.date}-${input.accountId}-${input.amountMinor}`}`, move, now()));
  }

  /** Registra una entrega del pozo. `receivedMinor` es lo que entró a la cuenta y
   *  `feeMinor`, el otro descuento: la transferencia lleva los dos y el descuento
   *  sale como gasto el mismo día, así la cuenta queda con lo recibido. */
  receiveJuntaPot(input: { juntaId: string; accountId: string; date: string; receivedMinor: Minor; feeMinor?: Minor; categoryId?: string; deducts?: string[]; inBalance?: boolean; /** La fecha del turno, si estaba por definir. */ turnOn?: string }): boolean {
    const doc = this.snapshot.document;
    const junta = juntaById(doc, input.juntaId);
    if (!junta) return this.reject(yaNoExiste("Esa junta"));
    const feeMinor = input.feeMinor ?? 0;
    if (input.receivedMinor <= 0 || feeMinor < 0) return this.reject("El monto recibido debe ser mayor que cero.");
    return this.potMove(doc, junta, { ...input, amountMinor: input.receivedMinor + feeMinor, feeMinor, feeNote: `Descuento de ${junta.name}`, note: `Pozo de ${junta.name}` });
  }

  /** Cierra una junta que no entregó el pozo: lo aportado queda como gasto, sin
   *  mover el saldo de la cuenta. */
  closeJunta(input: { juntaId: string; accountId: string; date: string; categoryId: string }): boolean {
    const doc = this.snapshot.document;
    const reading = juntaReading(doc, input.juntaId, input.date);
    if (!reading) return this.reject(yaNoExiste("Esa junta"));
    if (reading.potDone || reading.balanceMinor <= 0) return this.reject("Solo se cierra una junta con dinero a favor.", "blocked");
    return this.potMove(doc, reading.junta, { ...input, amountMinor: reading.balanceMinor, feeMinor: reading.balanceMinor, feeNote: `Aporte no recuperado de ${reading.junta.name}`, note: `Cierre de ${reading.junta.name}`, closes: true });
  }

  private potMove(doc: ProfileDocument, junta: Junta, input: { accountId: string; date: string; amountMinor: Minor; feeMinor: Minor; categoryId?: string; deducts?: string[]; inBalance?: boolean; note: string; feeNote: string; closes?: boolean; turnOn?: string }): boolean {
    const counted = this.juntaAccount(doc, input.accountId, input.date);
    if (counted) return this.reject(counted);
    const t = now();
    const reading = juntaReading(doc, junta.id, input.date, true)!;
    const juntaDeducts = [...new Set(input.deducts ?? [])].map((date) => ({ date, amountMinor: reading.cuotas.find((cuota) => cuota.date === date)?.pendingMinor ?? 0 }));
    const receipt: MovementInput = {
      kind: "transfer", amountMinor: input.amountMinor, date: input.date, note: input.note,
      from: { kind: "junta", id: junta.id }, to: { kind: "account", id: input.accountId }, ...(juntaDeducts.length ? { juntaDeducts } : {}), ...(input.inBalance ? { inBalance: true } : {})
    };
    const check = validateMovement(receipt, doc);
    if (!check.ok) return this.reject(check.errors[0]);
    const deducted = juntaDeducts.reduce((sum, one) => sum + one.amountMinor, 0);
    const whole = input.amountMinor + deducted === reading.potLeftMinor && juntaReceipts(doc, junta.id).length === 0;
    const id = input.closes ? juntaCloseId(junta.id) : `mov-pozo-${junta.id}${whole ? "" : `-${input.date}-${input.accountId}-${input.amountMinor}`}`;
    let next = this.withJuntaMove(doc, id, receipt, t);
    const receiptId = next.movements[0]!.id;
    if (input.feeMinor > 0) {
      const fee: MovementInput = { kind: "expense", amountMinor: input.feeMinor, date: input.date, paymentMethod: "debit", accountId: input.accountId, categoryId: input.categoryId ?? "", behavior: "flexible", note: input.feeNote, juntaFeeOf: receiptId, ...(input.inBalance ? { inBalance: true } : {}) };
      const feeCheck = validateMovement(fee, next);
      if (!feeCheck.ok) return this.reject(feeCheck.errors[0]);
      next = this.withJuntaMove(next, `${receiptId}-gasto`, fee, t);
    }
    const turnOn = !junta.turnOn && input.turnOn && junta.dates.includes(input.turnOn) ? input.turnOn : undefined;
    if (input.closes || turnOn) next = { ...next, juntas: next.juntas.map((one) => (one.id === junta.id ? { ...one, ...(input.closes ? { closedOn: input.date } : {}), ...(turnOn ? { turnOn } : {}), updatedAt: t } : one)) };
    return this.commit(next);
  }

  /** El pozo se elimina con su descuento. Quitar el cierre vuelve a abrir la junta. */
  private withoutPot(doc: ProfileDocument, receipt: Extract<Movement, { kind: "transfer" }>, t: number): ProfileDocument {
    return {
      ...doc,
      movements: doc.movements.map((m) => (m.deletedAt == null && (m.id === receipt.id || (m.kind === "expense" && m.juntaFeeOf === receipt.id)) ? { ...m, deletedAt: t, updatedAt: t } : m)),
      juntas: doc.juntas.map((junta) => (junta.id === receipt.from.id && junta.closedOn ? { ...junta, closedOn: undefined, updatedAt: t } : junta))
    };
  }

  removeJunta(id: string): boolean {
    const doc = this.snapshot.document;
    if (juntaBalance(doc, id) !== 0) return this.reject("Esta junta aún tiene saldo. Registra lo que falta antes de retirarla.", "blocked");
    return this.commit({ ...doc, juntas: tombstone(doc.juntas, id) });
  }

  // A card with non-zero debt cannot be deleted (its debt would silently vanish).
  removeCard(id: string): boolean {
    const doc = this.snapshot.document;
    const usada = dependientesVivos(doc, { card: id });
    if (usada) return this.reject(usada, "blocked");
    const card = doc.creditCards.find((candidate) => candidate.id === id);
    if (card && cardCurrencies(card).some((currency) => cardDebt(doc, id, undefined, currency) !== 0)) return this.reject("La tarjeta tiene deuda. Requiere deuda cero en cada moneda.", "blocked");
    return this.commit({ ...doc, creditCards: tombstone(doc.creditCards, id) });
  }

  // ---- savings ----
  upsertGoal(goal: Partial<SavingsGoal> & { name: string; currency: string; id?: string }): boolean {
    const doc = this.snapshot.document;
    const t = now();
    const existing = goal.id ? doc.savingsGoals.find((candidate) => candidate.id === goal.id) : undefined;
    if (yaEliminado(doc.savingsGoals, goal.id)) return this.reject("Este ahorro ya se eliminó. Regístralo de nuevo.", "blocked");
    if (existing) {
      const updated = normalizeGoalOwnership({ ...existing, ...goal, name: goal.name.trim(), updatedAt: t }, doc.profileId);
      const integrityError = goalBackingIntegrityError(updated, doc);
      if (integrityError) {
        return this.reject(integrityError, "blocked");
      }
      return this.commit({ ...doc, savingsGoals: doc.savingsGoals.map((candidate) => (candidate.id === goal.id ? updated : candidate)) });
    }
    const created = normalizeGoalOwnership({
      id: goal.id ?? uid("goal"),
      name: goal.name.trim(),
      currency: goal.currency,
      targetAmountMinor: goal.targetAmountMinor ?? 0,
      targetMode: goal.targetMode ?? "fixed",
      monthsOfExpenses: goal.monthsOfExpenses,
      targetDate: goal.targetDate,
      funding: goal.funding ?? "earmark",
      backingAccountId: goal.backingAccountId,
      shared: goal.shared,
      ownerProfileId: goal.ownerProfileId,
      participantProfileIds: goal.participantProfileIds,
      colorRole: goal.colorRole ?? "savings",
      iconKey: goal.iconKey ?? "goal",
      emoji: goal.emoji,
      monthlyPayments: goal.monthlyPayments,
      updatedAt: t
    }, doc.profileId);
    const integrityError = goalBackingIntegrityError(created, doc);
    if (integrityError) {
      return this.reject(integrityError, "blocked");
    }
    return this.commit({ ...doc, savingsGoals: [...doc.savingsGoals, created] });
  }

  // Earmark reservations stay in the account, but consume only its real available
  // money and record the source account on every allocation for provenance.
  allocateSavings(goalId: string, amountMinor: number, date: string): boolean {
    const doc = this.snapshot.document;
    const goal = doc.savingsGoals.find((g) => g.id === goalId && g.deletedAt == null);
    if (!goal) return false;
    if (!Number.isInteger(amountMinor) || amountMinor === 0) return this.reject("El monto apartado debe ser distinto de cero.");
    if (goal.funding !== "earmark") return this.reject("Los ahorros fuera de la cuenta reciben aportes mediante una transferencia.");
    if (!goal.backingAccountId) return this.reject("El ahorro necesita una cuenta.", "blocked");
    const backingAccount = doc.accounts.find((account) => account.id === goal.backingAccountId && account.deletedAt == null && !account.archived);
    if (!backingAccount) return this.reject("La cuenta del ahorro no existe o está archivada.", "blocked");
    if (backingAccount.currency !== goal.currency) return this.reject("El ahorro y su cuenta deben usar la misma moneda.", "blocked");
    if (amountMinor < 0 && Math.abs(amountMinor) > goalReserved(doc, goalId)) return this.reject("El monto supera lo apartado.", "blocked");
    if (amountMinor > 0 && amountMinor > availableReal(doc, goal.backingAccountId)) {
      return this.reject("El monto supera lo disponible en la cuenta.", "blocked");
    }
    const alloc: SavingsAllocation = { id: uid("alloc"), goalId, accountId: goal.backingAccountId, amountMinor, date, updatedAt: now() };
    return this.commit({ ...doc, savingsAllocations: [alloc, ...doc.savingsAllocations] });
  }

  /** Retira dinero de un ahorro en un solo acto. Si era para la compra y el saldo
   *  llega a cero, el ahorro pasa a «Usados» y deja de pedir aportes. */
  withdrawSavings(goalId: string, amountMinor: number, { accountId, date, purchase, inBalance }: { accountId: string; date: string; purchase: boolean; inBalance?: boolean }): boolean {
    const doc = this.snapshot.document;
    const goal = doc.savingsGoals.find((g) => g.id === goalId && g.deletedAt == null);
    if (!goal) return false;
    if (!Number.isInteger(amountMinor) || amountMinor <= 0) return this.reject("Ingresa un monto mayor que cero.");
    const reservedMinor = goalReserved(doc, goalId);
    if (amountMinor > reservedMinor) return this.reject("El monto supera lo apartado.", "blocked");
    const t = now();
    let next = doc;
    if (goal.funding === "earmark") {
      if (!goal.backingAccountId) return this.reject("El ahorro necesita una cuenta.", "blocked");
      const release: SavingsAllocation = { id: uid("alloc"), goalId, accountId: goal.backingAccountId, amountMinor: -amountMinor, date, updatedAt: t };
      next = { ...doc, savingsAllocations: [release, ...doc.savingsAllocations] };
    } else {
      const input: MovementInput = { kind: "transfer", amountMinor, date, from: { kind: "savings", id: goalId }, to: { kind: "account", id: accountId }, goalId, ...(inBalance ? { inBalance } : {}) };
      const check = validateMovement(input, doc);
      if (!check.ok) return this.reject(check.errors[0]);
      next = { ...doc, movements: [{ ...input, id: uid("mov"), createdAt: t, updatedAt: t } as Movement, ...doc.movements] };
    }
    if (purchase) {
      const used = { ...goal, usedMinor: (goal.usedMinor ?? 0) + amountMinor, usedAt: amountMinor === reservedMinor ? date : undefined, updatedAt: t };
      next = { ...next, savingsGoals: doc.savingsGoals.map((candidate) => (candidate.id === goalId ? used : candidate)) };
    }
    return this.commit(next);
  }

  /** Un ahorro usado vuelve a pedir aportes. Lo ya usado se conserva. */
  reopenGoal(id: string): boolean {
    const doc = this.snapshot.document;
    const goal = doc.savingsGoals.find((candidate) => candidate.id === id && candidate.deletedAt == null);
    if (!goal) return false;
    return this.commit({ ...doc, savingsGoals: doc.savingsGoals.map((candidate) => (candidate.id === id ? { ...goal, usedAt: undefined, updatedAt: now() } : candidate)) });
  }

  removeGoal(id: string, options: { forceUntraceable?: boolean } = {}): boolean {
    const doc = this.snapshot.document;
    const goal = doc.savingsGoals.find((candidate) => candidate.id === id && candidate.deletedAt == null);
    if (!goal) return false;
    const reservedMinor = goalReserved(doc, id);
    if (reservedMinor < 0) return this.reject("El saldo de este ahorro es negativo. Corrige sus movimientos antes de eliminarlo.", "blocked");

    let savingsAllocations = doc.savingsAllocations;
    let movements = doc.movements;
    if (reservedMinor > 0 && goal.funding === "earmark") {
      if (!goal.backingAccountId) return this.reject("No se puede identificar la cuenta de origen de este ahorro.", "blocked");
      const release: SavingsAllocation = {
        id: uid("alloc"),
        goalId: id,
        accountId: goal.backingAccountId,
        amountMinor: -reservedMinor,
        date: todayISO(),
        updatedAt: now()
      };
      savingsAllocations = [release, ...savingsAllocations];
    } else if (reservedMinor > 0) {
      const returns = goalReturnPlan(doc, id, reservedMinor, goal.backingAccountId);
      if (!returns.length) {
        if (!options.forceUntraceable) return this.reject("No se puede identificar la cuenta de destino del aporte.", "blocked");
        return this.commit(
          { ...doc, savingsGoals: tombstone(doc.savingsGoals, id) },
          { notice: { kind: "info", message: `${goal.name} se eliminó. Su saldo anterior no tenía cuenta de origen y no se devolvió.` } }
        );
      }
      const t = now();
      const returnMovements: Movement[] = returns.map(({ accountId, amountMinor }) => ({
        kind: "transfer",
        id: uid("mov"),
        amountMinor,
        date: todayISO(),
        note: `Devolución al eliminar ahorro: ${goal.name}`,
        from: { kind: "savings", id },
        to: { kind: "account", id: accountId },
        goalId: id,
        createdAt: t,
        updatedAt: t
      }));
      movements = [...returnMovements, ...movements];
    }

    return this.commit({ ...doc, movements, savingsAllocations, savingsGoals: tombstone(doc.savingsGoals, id) });
  }

  // ---- categories & groups ----
  upsertCategory(category: Partial<Category> & { name: string; id?: string }): boolean {
    const doc = this.snapshot.document;
    const t = now();
    if (yaEliminado(doc.categories, category.id)) return this.reject("Esta subcategoría ya se eliminó. Créala de nuevo.", "blocked");
    const current = category.id ? doc.categories.find((c) => c.id === category.id) : undefined;
    const twin = current && sameName(current.name, category.name) ? undefined
      : doc.categories.find((c) => c.id !== category.id && c.deletedAt == null && !c.archived && sameName(c.name, category.name));
    if (twin) return this.reject(`Ya existe la subcategoría "${twin.name}".`);
    if (category.id && doc.categories.some((c) => c.id === category.id)) {
      // Un monto nuevo manda sobre el que esperaba al ciclo siguiente.
      const next = "budgetMinor" in category && !("budgetNext" in category) ? { budgetNext: undefined } : {};
      return this.commit({ ...doc, categories: doc.categories.map((c) => (c.id === category.id ? { ...c, ...next, ...category, name: category.name.trim(), updatedAt: t } : c)) });
    }
    const created: Category = {
      id: category.id ?? uid("cat"),
      name: category.name.trim(),
      groupId: category.groupId,
      // Todas nacían del mismo verde; ahora toman el color de su grupo.
      colorRole: category.colorRole ?? doc.categoryGroups.find((g) => g.id === category.groupId && g.deletedAt == null)?.colorRole ?? "custom",
      iconKey: category.iconKey ?? "custom",
      emoji: category.emoji,
      budgetMinor: category.budgetMinor,
      sortOrder: category.sortOrder,
      archived: category.archived,
      updatedAt: t
    };
    return this.commit({ ...doc, categories: [...doc.categories, created] });
  }

  /** Suma las categorías sugeridas que la persona eligió. Un solo Deshacer. */
  addSuggestedCategories(ids: readonly string[]): boolean {
    const doc = this.snapshot.document;
    const household = this.snapshot.registry.profiles.some((profile) => profile.id === doc.profileId && profile.kind === "shared");
    const next = withSuggestedCategories(doc, ids, household, now(), uid);
    if (next === doc) return this.reject("Esas subcategorías ya están en tu lista.");
    return this.commit(next);
  }

  /** Ordena las categorías de un grupo, y mete en él las que vengan de otro
   *  (arrastrar en Categorías, 2026-12-12). Un solo cambio, un solo Deshacer. */
  reorderCategories(groupId: string, orderedIds: readonly string[]): boolean {
    const doc = this.snapshot.document;
    const t = now();
    const position = new Map(orderedIds.map((id, index) => [id, index]));
    if (![...position.keys()].every((id) => doc.categories.some((c) => c.id === id && c.deletedAt == null))) return this.reject(yaNoExiste("Esa subcategoría"));
    if (!doc.categoryGroups.some((g) => g.id === groupId && g.deletedAt == null)) return this.reject(yaNoExiste("Esa categoría"));
    return this.commit({ ...doc, categories: doc.categories.map((c) => position.has(c.id) ? { ...c, groupId, sortOrder: position.get(c.id), updatedAt: t } : c) });
  }

  /** Pasa todo lo de una categoría a otra y retira la primera (fase 7). Un solo Deshacer. */
  mergeCategory(fromId: string, intoId: string): { moved: number } | null {
    const doc = this.snapshot.document;
    if (fromId === intoId) { this.reject("Elige otra subcategoría."); return null; }
    const into = doc.categories.find((c) => c.id === intoId && c.deletedAt == null && !c.archived);
    if (!into || !doc.categories.some((c) => c.id === fromId && c.deletedAt == null)) { this.reject(yaNoExiste("Esa subcategoría")); return null; }
    const { doc: next, moved } = mergeCategoryDoc(doc, fromId, intoId, now());
    return this.commit(next) ? { moved } : null;
  }

  removeCategory(id: string): boolean {
    const doc = this.snapshot.document;
    if (categoryInUse(doc, id)) return this.reject("La subcategoría tiene movimientos. Reasígnalos o archívala.", "blocked");
    const usada = dependientesVivos(doc, { category: id });
    if (usada) return this.reject(usada, "blocked");
    return this.commit({ ...doc, categories: tombstone(doc.categories, id) });
  }

  upsertCategoryGroup(group: Partial<CategoryGroup> & { name: string; id?: string }): boolean {
    const doc = this.snapshot.document;
    const t = now();
    if (yaEliminado(doc.categoryGroups, group.id)) return this.reject("Esta categoría ya se eliminó. Créala de nuevo.", "blocked");
    if (group.id && doc.categoryGroups.some((g) => g.id === group.id)) {
      const next = "budgetMinor" in group && !("budgetNext" in group) ? { budgetNext: undefined } : {};
      return this.commit({ ...doc, categoryGroups: doc.categoryGroups.map((g) => (g.id === group.id ? { ...g, ...next, ...group, name: group.name.trim(), updatedAt: t } : g)) });
    }
    const created: CategoryGroup = {
      id: group.id ?? uid("grp"),
      name: group.name.trim(),
      colorRole: group.colorRole ?? "custom",
      emoji: group.emoji,
      budgetMinor: group.budgetMinor,
      sortOrder: group.sortOrder,
      updatedAt: t
    };
    return this.commit({ ...doc, categoryGroups: [...doc.categoryGroups, created] });
  }

  /** El monto de un grupo escrito en Plan, para el ciclo que se está viendo. Un
   *  grupo guarda un solo monto programado: otro ciclo futuro lo perdería. El del
   *  ciclo que corre no lo toca, tampoco al quitarlo. */
  setPlanAmount(id: string, amountMinor: Minor, cycle: string, today = todayISO(), options: LimitOptions = {}): boolean {
    const doc = this.snapshot.document;
    const group = doc.categoryGroups.find((g) => g.id === id && g.deletedAt == null);
    if (!group) return this.reject(yaNoExiste("Esa categoría"));
    const scheduled = scheduledLimit(doc, id, today);
    const future = cycle > currentCycleKey(doc, today);
    if (future && scheduled && scheduled.fromCycle !== cycle) {
      const start = financialMonthRange(scheduled.fromCycle, doc.preferences.startDayOfMonth ?? 1).startDate;
      return this.reject(`${group.name} ya lleva un límite programado desde el ${dayMonthMaybeYear(start, today)}: ${formatMoney(scheduled.amountMinor, "PEN")}. Solo se programa un cambio a la vez.`);
    }
    if (future || amountMinor > 0 || scheduled?.amountMinor || options.only) return this.commit(withGroupLimit(doc, id, { cycle, amountMinor, ...options }, today, now()));
    return this.clearGroupLimit(id);
  }

  /** Los límites de varias categorías para el ciclo que corre, en un solo cambio.
   *  Lo programado y el aviso de cada una no se tocan. */
  setPlanAmounts(entries: readonly { id: string; amountMinor: Minor }[], today = todayISO()): boolean {
    const doc = this.snapshot.document;
    if (entries.some(({ id }) => !doc.categoryGroups.some((g) => g.id === id && g.deletedAt == null))) return this.reject(yaNoExiste("Una de esas categorías"));
    const updatedAt = now();
    const cycle = currentCycleKey(doc, today);
    return this.commit(entries.reduce((book, { id, amountMinor }) => withGroupLimit(book, id, { cycle, amountMinor }, today, updatedAt), doc));
  }

  /** Quita el límite programado: sigue el del ciclo que corre. */
  dropScheduledLimit(id: string, today = todayISO()): boolean {
    const doc = this.snapshot.document;
    if (!scheduledLimit(doc, id, today)) return this.reject("Esa categoría no tiene un límite programado.");
    const budgetMinor = groupLimitOn(doc, id, currentCycleKey(doc, today));
    if (!budgetMinor) return this.clearGroupLimit(id);
    const updatedAt = now();
    return this.commit({ ...doc, categoryGroups: doc.categoryGroups.map((g) => (g.id === id ? { ...g, budgetMinor, budgetNext: undefined, updatedAt } : g)) });
  }

  /** Quita el límite de un grupo y los de sus categorías: si éstos quedaran, su
   *  suma volvería a ser el límite. Un solo cambio, un solo Deshacer. */
  clearGroupLimit(id: string): boolean {
    const doc = this.snapshot.document;
    if (!doc.categoryGroups.some((g) => g.id === id && g.deletedAt == null)) return this.reject(yaNoExiste("Esa categoría"));
    const none = { budgetMinor: undefined, budgetNext: undefined, budgetAlert: undefined, updatedAt: now() };
    return this.commit({
      ...doc,
      categoryGroups: doc.categoryGroups.map((g) => (g.id === id ? { ...g, ...none } : g)),
      categories: doc.categories.map((c) => (c.groupId === id && c.deletedAt == null && (c.budgetMinor != null || c.budgetNext != null) ? { ...c, ...none } : c))
    });
  }

  /** Sube o baja un grupo un puesto. Un solo cambio, un solo Deshacer. */
  moveCategoryGroup(id: string, step: -1 | 1): boolean {
    const doc = this.snapshot.document;
    const order = doc.categoryGroups.filter((g) => g.deletedAt == null && !g.archived && g.id !== HOUSE_GROUP_ID).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).map((g) => g.id);
    const from = order.indexOf(id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= order.length) return false;
    order.splice(from, 1);
    order.splice(to, 0, id);
    const t = now();
    return this.commit({ ...doc, categoryGroups: doc.categoryGroups.map((g) => {
      const place = order.indexOf(g.id);
      return place < 0 || place === g.sortOrder ? g : { ...g, sortOrder: place, updatedAt: t };
    }) });
  }

  /** «Empezar de cero» en Plan: todos los montos a nada, un solo Deshacer. */
  resetPlanAmounts(): boolean {
    return this.commit(clearPlanAmounts(this.snapshot.document, now()));
  }

  // Tombstone a group; its categories keep their groupId (they surface as ungrouped).
  removeCategoryGroup(id: string): boolean {
    const doc = this.snapshot.document;
    if (doc.categories.some((category) => category.deletedAt == null && category.groupId === id)) {
      return this.reject("La categoría tiene subcategorías. Muévelas a otra antes de retirarla.", "blocked");
    }
    return this.commit({ ...doc, categoryGroups: tombstone(doc.categoryGroups, id) });
  }

  // ---- income sources ----
  upsertIncomeSource(source: Partial<IncomeSource> & { name: string; id?: string }): boolean {
    const doc = this.snapshot.document;
    const t = now();
    if (yaEliminado(doc.incomeSources, source.id)) return this.reject("Esta categoría ya se eliminó. Créala de nuevo.", "blocked");
    if (source.id && doc.incomeSources.some((s) => s.id === source.id)) {
      return this.commit({ ...doc, incomeSources: doc.incomeSources.map((s) => (s.id === source.id ? { ...s, ...source, name: source.name.trim(), updatedAt: t } : s)) });
    }
    const created: IncomeSource = { id: source.id ?? uid("src"), name: source.name.trim(), parentId: source.parentId, colorRole: source.colorRole, iconKey: source.iconKey, emoji: source.emoji, updatedAt: t };
    return this.commit({ ...doc, incomeSources: [...doc.incomeSources, created] });
  }

  removeIncomeSource(id: string): boolean {
    const doc = this.snapshot.document;
    if (doc.incomeSources.some((source) => source.deletedAt == null && source.parentId === id)) {
      return this.reject("La categoría tiene subcategorías. Muévelas a otra antes de retirarla.", "blocked");
    }
    if (doc.movements.some((movement) => movement.deletedAt == null && movement.kind === "income" && movement.sourceId === id)
      || doc.recurringRules.some((rule) => rule.deletedAt == null && rule.sourceId === id)) {
      return this.reject("La fuente está en uso. Reasigna sus movimientos e ingresos fijos antes de retirarla.", "blocked");
    }
    return this.commit({ ...doc, incomeSources: tombstone(doc.incomeSources, id) });
  }

  // ---- recurring rules ----
  private newRule(rule: Partial<RecurringRule> & { label: string; type: RecurringRule["type"] }, t: number): RecurringRule {
    return {
      id: rule.id ?? uid("rule"),
      label: rule.label.trim(),
      type: rule.type,
      amountMinor: rule.amountMinor ?? 0,
      cadence: rule.cadence ?? "monthly",
      dueDay: rule.dueDay,
      categoryId: rule.categoryId,
      sourceId: rule.sourceId,
      paymentMethod: rule.paymentMethod,
      paymentMedium: rule.paymentMedium,
      accountId: rule.accountId,
      cardId: rule.cardId,
      // Un cargo en dólares a una tarjeta bimoneda perdía su moneda al crearse.
      cardCurrency: rule.cardCurrency,
      behavior: rule.behavior,
      time: rule.time,
      autoPost: rule.autoPost,
      amountVaries: rule.amountVaries,
      fixedPayment: rule.fixedPayment,
      startDate: rule.startDate ?? todayISO(),
      endDate: rule.endDate,
      updatedAt: t
    };
  }

  upsertRecurringRule(rule: Partial<RecurringRule> & { label: string; type: RecurringRule["type"]; id?: string }): boolean {
    const doc = this.snapshot.document;
    const t = now();
    if (yaEliminado(doc.recurringRules, rule.id)) return this.reject("Este fijo ya se eliminó. Regístralo de nuevo.", "blocked");
    if (rule.id && doc.recurringRules.some((r) => r.id === rule.id)) {
      return this.commit(editRecurringRule(doc, rule.id, { ...rule, label: rule.label.trim() }, t, todayISO()));
    }
    return this.commit({ ...doc, recurringRules: [...doc.recurringRules, this.newRule(rule, t)] });
  }

  removeRecurringRule(id: string): boolean {
    const doc = this.snapshot.document;
    return this.commit({ ...doc, recurringRules: tombstone(doc.recurringRules, id) });
  }

  // ---- preferences ----
  setPreference<K extends keyof Omit<Preferences, "updatedAt">>(key: K, value: Preferences[K]): boolean {
    const doc = this.snapshot.document;
    const t = now();
    // La marca por clave es lo que permite que dos ediciones simultáneas de
    // campos distintos lleguen las dos al fusionar (ver `mergePreferences`).
    return this.commit({ ...doc, preferences: {
      ...doc.preferences,
      [key]: value,
      fieldUpdatedAt: { ...doc.preferences.fieldUpdatedAt, [key]: t },
      updatedAt: t
    } }, { pushUndo: false });
  }

  // ---- profiles ----
  createProfile(name: string, kind: ProfileKind = "personal", linkedProfileIds?: string[]): Profile | null {
    const members = [...new Set(linkedProfileIds ?? [])];
    if (kind === "shared") {
      /* UNO basta, y ése eres tú.
       *
       *  Exigir dos obligaba a crear en TU teléfono un perfil «Rocco» que nunca
       *  vas a abrir, sólo para poder crear la casa, y lo dejaba colgado en tu
       *  selector como si fuera su libro. No lo es: su libro vive en su
       *  teléfono. Gonzalo, 2026-09-20: «funciona como una cuenta compartida
       *  solo conmigo hasta que le envío una invitación a Rocco y él desde su
       *  navegador la abre».
       *
       *  La casa nace contigo dentro y gana integrantes cuando alguien entra.
       *  Lo que sigue siendo cierto es que un integrante tiene que ser un
       *  perfil personal de este aparato: el libro compartido nombra a la
       *  gente con identificadores locales, y el sync los traduce. */
      const personalProfileIds = new Set(this.snapshot.registry.profiles.filter((profile) => profile.kind === "personal").map((profile) => profile.id));
      if (members.length < 1 || members.some((id) => !personalProfileIds.has(id))) {
        this.reject("Elige al menos tu propio perfil personal.", "blocked");
        return null;
      }
    }
    const { profile: freshProfile, document: freshDocument } = freshProfileDocument(now(), todayISO(), name.trim() || "Nuevo perfil", kind);
    const id = this.snapshot.registry.profiles.some((profile) => profile.id === freshProfile.id) ? uid("p") : freshProfile.id;
    const profile: Profile = { ...freshProfile, id, linkedProfileIds: kind === "shared" ? members : undefined };
    const document: ProfileDocument = { ...freshDocument, profileId: id, accounts: kind === "shared" ? [] : freshDocument.accounts };
    const registry: Registry = { ...this.snapshot.registry, activeProfileId: profile.id, profiles: [...this.snapshot.registry.profiles, profile] };
    return this.commit(document, { registry, pushUndo: false, clearUndo: true }) ? profile : null;
  }

  /** Una persona de la casa cuyo libro vive en OTRO aparato.
   *
   *  Nace de una invitación, no de una pantalla: cuando alguien entra a la
   *  casa, el otro aparato necesita un identificador local para poder decir
   *  «esto lo pagó Gonzalo». Va marcada `remote`, así que los conmutadores de
   *  espacio la saltan y nadie intenta abrir un libro que no está aquí.
   *
   *  Devuelve el id del perfil, o el del que ya existía con ese nombre: una
   *  segunda sincronización no puede ir dejando gente duplicada. */
  createRemotePerson(displayName: string, sharedProfileId: string): string | null {
    const name = displayName.trim() || "Alguien";
    const existente = this.snapshot.registry.profiles.find(
      (profile) => profile.remote && profile.name.toLocaleLowerCase("es-PE") === name.toLocaleLowerCase("es-PE")
    );
    const casa = this.snapshot.registry.profiles.find((profile) => profile.id === sharedProfileId);
    if (existente && (casa?.kind !== "shared" || casa.linkedProfileIds?.includes(existente.id))) return existente.id;
    if (casa?.kind !== "shared") return null;
    const t = now();
    /* Ya se le conocía, pero de otra casa o de antes de salir de ésta: sin
       enlazarla, lo que pagó quedaba a nombre de alguien que no es integrante. */
    if (existente) {
      const registry: Registry = {
        ...this.snapshot.registry,
        profiles: this.snapshot.registry.profiles.map((candidate) => (candidate.id === sharedProfileId
          ? { ...candidate, linkedProfileIds: [...(candidate.linkedProfileIds ?? []), existente.id], updatedAt: t }
          : candidate))
      };
      return this.commit(this.snapshot.document, { registry, pushUndo: false }) ? existente.id : null;
    }
    const profile: Profile = { id: uid("p"), name, kind: "personal", remote: true, currency: casa.currency, locale: casa.locale, createdAt: t, updatedAt: t };
    const registry: Registry = {
      ...this.snapshot.registry,
      profiles: this.snapshot.registry.profiles.map((candidate) => (candidate.id === sharedProfileId
        ? { ...candidate, linkedProfileIds: [...new Set([...(candidate.linkedProfileIds ?? []), profile.id])], updatedAt: t }
        : candidate)).concat(profile)
    };
    /* Su documento nace vacío y se queda vacío: es un cuerpo para el
       identificador, no un libro. El libro está en su teléfono. */
    const documento = freshProfileDocument(t, todayISO(), name, "personal").document;
    if (!this.repo.saveProfile({ ...documento, profileId: profile.id }).ok) return null;
    return this.commit(this.snapshot.document, { registry, pushUndo: false }) ? profile.id : null;
  }

  /** La foto de un espacio. `undefined` la quita.
   *
   *  Se valida el tamaño aquí y no en la pantalla: el registro se reescribe en
   *  cada cambio de perfil, y una foto sin recortar lo llena y hace fallar
   *  escrituras que no tienen nada que ver con ella. */
  /** «Este es mi perfil»: el dueño del aparato, cuyo libro personal es el que
   *  se abre aquí (ver `data/ownership.ts`). */
  setDeviceOwner(id: string): boolean {
    const registry = this.snapshot.registry;
    const profile = registry.profiles.find((candidate) => candidate.id === id);
    if (!profile || profile.kind !== "personal" || profile.remote) return this.reject("Solo un perfil personal de este aparato puede ser el tuyo.");
    return this.commit(this.snapshot.document, { registry: { ...registry, ownerProfileId: id }, pushUndo: false });
  }

  setProfileAvatar(id: string, avatar: string | undefined): boolean {
    const profile = this.snapshot.registry.profiles.find((candidate) => candidate.id === id);
    if (!profile) return this.reject(yaNoExiste("Ese espacio"));
    if (avatar != null) {
      if (!avatar.startsWith("data:image/")) return this.reject("El archivo no es una imagen.");
      if (avatar.length > AVATAR_MAX_CHARS) return this.reject("La foto es demasiado grande.");
    }
    const t = now();
    const registry: Registry = {
      ...this.snapshot.registry,
      profiles: this.snapshot.registry.profiles.map((candidate) => (candidate.id === id
        ? { ...candidate, ...(avatar ? { avatar } : { avatar: undefined }), updatedAt: t }
        : candidate))
    };
    return this.commit(this.snapshot.document, { registry, pushUndo: false });
  }

  /** El documento de un perfil, sea o no el activo.
   *
   *  La cuenta sincroniza TODOS los perfiles, no sólo el abierto: si sólo
   *  subiera el activo, la casa se quedaría atrás cada vez que mires tu libro
   *  personal (ADR-0010). */
  /** ¿Sigue el perfil como nació, sin nada escrito por la persona? */
  isUntouched(profileId: string): boolean {
    const profile = this.snapshot.registry.profiles.find((row) => row.id === profileId);
    const document = this.documentOf(profileId);
    return Boolean(profile && document && sinEstrenar(profile, document));
  }

  documentOf(profileId: string): ProfileDocument | null {
    if (profileId === this.snapshot.document.profileId) return this.snapshot.document;
    return this.repo.loadProfile(profileId);
  }

  /** Aplica un documento que llegó de la cuenta, ya fundido con el local.
   *
   *  Si es el perfil abierto pasa por la misma validación que cualquier
   *  escritura —un documento remoto no tiene más derecho que uno local—; si
   *  no lo es, se escribe directo, porque no hay pantalla que pueda quedar
   *  incoherente con él. */
  adoptRemoteDocument(profileId: string, document: ProfileDocument, registry?: Registry): boolean {
    const entrante: ProfileDocument = { ...document, profileId };
    /* Lo que baja se prepara y valida SIEMPRE, sea o no el perfil abierto:
       antes el no activo se guardaba tal cual y un documento inválido del otro
       miembro explotaba recién al cambiar a ese perfil (E10). */
    const prepared = prepareDocument(entrante, profileId, registry ?? this.snapshot.registry);
    if (prepared.error) return this.reject(prepared.error, "blocked");
    if (profileId === this.snapshot.document.profileId) {
      /* Lo que baja no es una acción de quien usa la app: no se apila para
         deshacer (E1). Y si es lo mismo que ya hay, no se toca. */
      const mismo = JSON.stringify({ ...prepared.document, meta: null }) === JSON.stringify({ ...this.snapshot.document, meta: null });
      const mismoRegistro = !registry || JSON.stringify(registry) === JSON.stringify(this.snapshot.registry);
      if (mismo && mismoRegistro) return true;
      return this.commit(prepared.document, { pushUndo: false, remote: true, ...(registry ? { registry } : {}) });
    }
    const previo = this.repo.loadProfile(profileId);
    const guardado = this.repo.saveProfile(prepared.document);
    if (!guardado.ok) return guardado.quota ? this.reportWriteFailure(guardado) : this.reject("No se pudieron guardar los datos de tu cuenta.");
    if (previo) this.absorberEnFotos(previo, prepared.document);
    if (registry) {
      const write = this.repo.saveRegistry(registry);
      if (!write.ok) return write.quota ? this.reportWriteFailure(write) : this.reject("No se pudo guardar la lista de perfiles de tu cuenta.");
      /* El registro que llega dice cuál es el perfil activo, y casi nunca es el
         que este aparato abrió solo: un navegador estrenado arranca con SU
         perfil sembrado. Hay que abrir el que el registro nombra en el mismo
         acto, porque `snapshot.registry` y `snapshot.document` tienen que
         hablar del mismo perfil. Dejarlos desacoplados no daba ningún error:
         daba la pantalla de un perfil vacío con los datos de la cuenta ya
         descargados detrás, y `switchProfile` se negaba a arreglarlo porque
         el id del registro YA era el bueno.
         Si el activo sigue siendo el mismo, su documento y su pila de deshacer
         no se tocan: guardar OTRO perfil no deshace nada del abierto (E1). */
      const cambiaDeActivo = registry.activeProfileId !== this.snapshot.document.profileId;
      const activo = !cambiaDeActivo
        ? this.snapshot.document
        : registry.activeProfileId === prepared.document.profileId ? prepared.document : this.repo.loadProfile(registry.activeProfileId);
      if (activo && cambiaDeActivo) {
        this.clearUndoState();
      }
      this.snapshot = activo
        ? { ...this.snapshot, registry, document: activo, notice: null, canUndo: this.undoStack.length > 0 }
        : { ...this.snapshot, registry };
      this.emit();
    }
    return true;
  }


  /** Da de alta en ESTE aparato un espacio que llega por invitación.
   *
   *  Es el paso que se olvida y deja el trabajo a medias: el documento
   *  compartido baja de la cuenta, se guarda, y no se ve en ningún sitio,
   *  porque el registro local no conoce ese `profileId` y los selectores sólo
   *  muestran lo que el registro nombra. `mergeRegistries` tampoco lo añade:
   *  su regla sólo admite perfiles locales nuevos, y éste es ajeno.
   *
   *  El perfil entra como `shared` y sin integrantes locales: quién lo
   *  comparte vive en otra cuenta, no en este aparato. */
  adoptSharedProfile(profileId: string, name: string): boolean {
    const conocida = this.snapshot.registry.profiles.find((profile) => profile.id === profileId);
    if (conocida) {
      // Volver a una casa de la que habías salido: lo de aquí se funde con lo de allá.
      if (conocida.detachedAt == null) return true;
      return this.adoptRegistry({
        ...this.snapshot.registry,
        profiles: this.snapshot.registry.profiles.map((profile) => (profile.id === profileId ? { ...profile, detachedAt: undefined, updatedAt: now() } : profile))
      });
    }
    const t = now();
    const profile: Profile = {
      id: profileId, name: name.trim() || "Espacio compartido", kind: "shared",
      // La moneda del espacio la hereda de quien lo adopta; el documento que
      // baja trae la suya y manda.
      currency: this.snapshot.registry.profiles[0]?.currency ?? "PEN", locale: "es-PE",
      createdAt: t, updatedAt: t
    };
    const registry: Registry = { ...this.snapshot.registry, profiles: [...this.snapshot.registry.profiles, profile] };
    const write = this.repo.saveRegistry(registry);
    if (!write.ok) return this.reportWriteFailure(write);
    this.snapshot = { ...this.snapshot, registry };
    this.emit();
    return true;
  }

  /** Adopta un registro sin tocar ningún documento.
   *
   *  Hace falta porque una cuenta puede traer registro y ningún documento
   *  —recién creada, o con todo ya al día— y entonces el camino que adopta
   *  documentos no se recorre y el registro no llegaría a aplicarse nunca. */
  adoptRegistry(registry: Registry): boolean {
    const write = this.repo.saveRegistry(registry);
    if (!write.ok) return this.reportWriteFailure(write);
    const cambiaDeActivo = registry.activeProfileId !== this.snapshot.document.profileId;
    const activo = !cambiaDeActivo
      ? this.snapshot.document
      : this.repo.loadProfile(registry.activeProfileId);
    /* Si cambia el perfil abierto, lo que había para deshacer era de OTRO
       libro: un ⌘Z después repondría ese documento en éste (E10). */
    if (activo && cambiaDeActivo) {
      this.clearUndoState();
    }
    this.snapshot = activo
      ? { ...this.snapshot, registry, document: activo, canUndo: this.undoStack.length > 0 }
      : { ...this.snapshot, registry };
    this.emit();
    return true;
  }

  /** Termina en tu libro personal lo que la otra persona hizo en la casa: un
   *  gasto tuyo que borró o corrigió (`sync/household/alinear.ts`). Lo llama la
   *  sincronización después de aplicar lo que bajó. */
  alignOwnBooks(): { house: string; cambios: CambioDeLaCasa[] }[] {
    const { registry } = this.snapshot;
    const mio = deviceOwnerId(registry);
    const out: { house: string; cambios: CambioDeLaCasa[] }[] = [];
    if (!mio) return out;
    for (const casa of registry.profiles) {
      if (casa.kind !== "shared" || casa.detachedAt != null || !(casa.linkedProfileIds ?? []).includes(mio)) continue;
      const personal = this.documentOf(mio);
      const libro = this.documentOf(casa.id);
      if (!personal || !libro) continue;
      const vuelta = gastosQueVuelven(personal, libro);
      if (vuelta && this.adoptRemoteDocument(casa.id, { ...vuelta.casa, meta: { ...vuelta.casa.meta, updatedAt: now() } })
        && this.adoptRemoteDocument(mio, { ...vuelta.personal, meta: { ...vuelta.personal.meta, updatedAt: now() } })) {
        out.push({ house: casa.name.trim() || "la casa", cambios: vuelta.cambios });
        continue;
      }
      const { document, cambios } = alinearConLaCasa(personal, libro);
      if (document === personal) continue;
      // Con marca nueva: es un cambio de este aparato y tiene que subir.
      const adoptar = (libroMio: ProfileDocument) => this.adoptRemoteDocument(mio, { ...libroMio, meta: { ...libroMio.meta, updatedAt: now() } });
      let hechos = cambios;
      if (!adoptar(document)) {
        /* Uno que no se puede aplicar no frena a los demás: acto por acto. */
        hechos = [];
        for (const linkId of new Set(document.movements.filter((m, i) => m !== personal.movements[i]).map((m) => m.linkId))) {
          const uno = alinearConLaCasa(this.documentOf(mio)!, { ...libro, movements: libro.movements.filter((m) => m.linkId === linkId) });
          if (adoptar(uno.document)) hechos.push(...uno.cambios);
        }
        this.clearNotice();
      }
      if (hechos.length) out.push({ house: casa.name.trim() || "la casa", cambios: hechos });
    }
    return out;
  }

  /** Deja dicho en la casa desde cuándo participa quien acaba de unirse: lo
   *  anterior no se le reparte. Si la casa ya lo nombraba al entrar, no cambia
   *  nada. Lo que se anotó después no cuenta: sin señal, la casa puede tardar en
   *  bajar y quien invitó ya le puso un porcentaje. */
  recordHouseJoin(houseId: string, memberId: string, join: { on: string; at: number }): boolean {
    const doc = this.documentOf(houseId);
    if (!doc) return false;
    const t = now();
    const rows = this.agreementRows(doc, t);
    const nacio = (row: HouseholdAgreement) => Math.min(row.updatedAt, ...Object.values(row.fieldUpdatedAt ?? {}));
    const nombrado = rows.some((row) => row.profileId === memberId && (row.joinedOn != null || nacio(row) < join.at))
      || doc.movements.some((m) => m.createdAt < join.at && (m.kind === "expense" ? m.paidBy === memberId : m.kind === "transfer" && (m.from.profileId === memberId || m.to.profileId === memberId)));
    if (nombrado) return true;
    const ingreso = { joinedOn: join.on, joinedAt: join.at, updatedAt: t };
    const suya = rows.find((row) => row.profileId === memberId && row.deletedAt == null);
    const next: ProfileDocument = { ...doc, householdAgreements: suya
      ? rows.map((row) => (row.id === suya.id ? { ...row, ...ingreso } : row))
      : [...rows, { id: idDerivado("agree", [doc.profileId, memberId], (id) => rows.some((row) => row.id === id)), profileId: memberId, ...ingreso }] };
    return this.adoptRemoteDocument(houseId, { ...marcarCambios(doc, next), meta: { ...doc.meta, updatedAt: t } });
  }

  /** Quitar de este aparato una casa de la que ya no formas parte. La de la
   *  otra persona no se toca: sólo se va la copia que quedó aquí. */
  forgetHouse(id: string): boolean {
    const { registry } = this.snapshot;
    const casa = registry.profiles.find((profile) => profile.id === id);
    if (casa?.kind !== "shared" || casa.detachedAt == null) return this.reject("Primero sal de esa casa en Ajustes › Perfiles.", "blocked");
    if (registry.activeProfileId === id) {
      const mio = deviceOwnerId(registry);
      if (!mio || !this.switchProfile(mio)) return this.reject("No se pudo abrir tu perfil personal.");
    }
    const actual = this.snapshot.registry;
    if (!this.adoptRegistry({ ...actual, profiles: actual.profiles.filter((profile) => profile.id !== id) })) return false;
    this.repo.removeProfile(id);
    return true;
  }

  /** ¿Se puede eliminar este perfil? Solo uno personal, propio, vacío y que no es
   *  el principal ni participa en una casa. */
  canRemoveProfile(id: string): boolean {
    const { registry } = this.snapshot;
    const profile = registry.profiles.find((one) => one.id === id);
    const doc = profile && this.documentOf(id);
    return Boolean(doc && profile.kind === "personal" && !profile.remote && id !== deviceOwnerId(registry)
      && !registry.profiles.some((one) => one.linkedProfileIds?.includes(id)) && isBlankProfile(doc));
  }

  /** Eliminar un perfil creado por error, aquí y en los demás aparatos. */
  removeBlankProfile(id: string): boolean {
    if (!this.canRemoveProfile(id)) return this.reject("Solo se puede eliminar un perfil sin registros.", "blocked");
    if (this.snapshot.registry.activeProfileId === id && !this.switchProfile(deviceOwnerId(this.snapshot.registry)!)) return this.reject("No se pudo abrir tu perfil personal.");
    const actual = this.snapshot.registry;
    if (!this.adoptRegistry({ ...actual, profiles: actual.profiles.filter((profile) => profile.id !== id), removedProfileIds: [...(actual.removedProfileIds ?? []), id] })) return false;
    this.repo.removeProfile(id);
    return true;
  }

  /** Seguir por tu cuenta con una casa de la que ya no formas parte: porque
   *  quien la creó borró su cuenta, o porque cada uno sigue por su lado.
   *
   *  Nace una casa TUYA con todo lo anotado y otro identificador: con el mismo,
   *  se confundiría con la original si algún día te vuelven a invitar. Tu libro
   *  personal pasa a apuntar a la nueva en el mismo acto. */
  keepHouse(id: string): string | null {
    const { registry } = this.snapshot;
    const casa = registry.profiles.find((profile) => profile.id === id);
    const mio = deviceOwnerId(registry);
    const libro = this.documentOf(id);
    const personal = mio ? this.documentOf(mio) : null;
    if (casa?.kind !== "shared" || casa.detachedAt == null || !mio || !libro || !personal) {
      this.reject("Esta casa sigue compartida. No necesita una copia.", "blocked");
      return null;
    }
    const t = now();
    /* El mismo id si se hace en dos aparatos de la misma cuenta: con uno al azar
       nacían dos casas y el libro personal apuntaba sólo a una. */
    const derivado = `${id}-${mio}`;
    const nuevo = derivado.length > 100 || registry.profiles.some((profile) => profile.id === derivado) ? uid("p") : derivado;
    const cambiar = <T,>(valor: T): T => {
      if (typeof valor === "string") return (valor === id ? nuevo : valor) as T;
      if (!valor || typeof valor !== "object") return valor;
      if (Array.isArray(valor)) { const lista = valor.map(cambiar); return (lista.some((v, i) => v !== valor[i]) ? lista : valor) as T; }
      const pares = Object.entries(valor).map(([clave, v]) => [clave, cambiar(v)] as const);
      return pares.some(([clave, v]) => v !== (valor as Record<string, unknown>)[clave]) ? Object.fromEntries(pares) as T : valor;
    };
    const copia: ProfileDocument = { ...cambiar(libro), profileId: nuevo, meta: { updatedAt: t, schemaVersion: SCHEMA_VERSION } };
    const conMarca = <T extends { updatedAt: number }>(lista: T[]): T[] => lista.map((fila) => { const otra = cambiar(fila); return otra === fila ? fila : { ...otra, updatedAt: t }; });
    const miLibro = marcarCambios(personal, { ...personal, movements: conMarca(personal.movements), creditCards: conMarca(personal.creditCards), meta: { updatedAt: t, schemaVersion: SCHEMA_VERSION } });
    const { detachedAt: _fuera, sharedFrom: _de, personMap: _mapa, ...sola } = casa;

    const guardada = this.repo.saveProfile(copia);
    if (!guardada.ok) { this.reportWriteFailure(guardada); return null; }
    const mia = this.repo.saveProfile(miLibro);
    if (!mia.ok) { this.repo.removeProfile(nuevo); this.reportWriteFailure(mia); return null; }
    const siguiente: Registry = {
      ...registry, activeProfileId: nuevo,
      profiles: registry.profiles.map((profile) => (profile.id === id ? { ...sola, id: nuevo, updatedAt: t } : profile))
    };
    if (!this.adoptRegistry(siguiente)) {
      this.repo.saveProfile(personal);
      this.repo.removeProfile(nuevo);
      return null;
    }
    this.repo.removeProfile(id);
    return nuevo;
  }

  switchProfile(id: string): boolean {
    if (id === this.snapshot.registry.activeProfileId) return true;
    const loaded = this.repo.loadProfile(id);
    if (!loaded) return false;
    const doc = this.withFreshHouseLabels(loaded);
    const registry: Registry = { ...this.snapshot.registry, activeProfileId: id };
    const write = this.repo.saveRegistry(registry);
    if (!write.ok) return this.reportWriteFailure(write);
    this.clearUndoState();
    this.snapshot = { ...this.snapshot, registry, document: doc, notice: null, canUndo: false };
    this.emit();
    return true;
  }

  upsertProfile(patch: Partial<Profile> & { id: string }): boolean {
    const registry: Registry = { ...this.snapshot.registry, profiles: this.snapshot.registry.profiles.map((p) => (p.id === patch.id ? { ...p, ...patch, updatedAt: now() } : p)) };
    const write = this.repo.saveRegistry(registry);
    if (!write.ok) return this.reportWriteFailure(write);
    this.snapshot = { ...this.snapshot, registry };
    this.emit();
    return true;
  }

  // ---- sync integration ----
  mergeRemote(remote: ProfileDocument): boolean {
    const merged = mergeDocuments(this.snapshot.document, remote);
    const prepared = prepareDocument(merged, this.snapshot.document.profileId, this.snapshot.registry);
    if (prepared.error) return this.reject(prepared.error, "blocked");
    // Lo que llega de otro aparato no es una acción de quien usa éste: no se deshace.
    return this.commit(prepared.document, { pushUndo: false, remote: true });
  }

  // A phone-capture device has authority over movements only. Validate the merged ledger
  // with the same per-movement boundary used for local capture, while preserving every
  // desktop-owned collection byte-for-byte. Full-document merge remains stricter above.
  mergeRemoteMovements(remote: ProfileDocument): boolean {
    const local = this.snapshot.document;
    if (remote.meta.schemaVersion !== local.meta.schemaVersion) return this.reject("El teléfono y este aparato tienen versiones distintas de la app. Actualiza los dos y vuelve a intentarlo.", "blocked");
    const movementRemote: ProfileDocument = { ...local, movements: remote.movements, meta: remote.meta };
    const merged = mergeDocuments(local, movementRemote);
    /* Y7: antes un solo movimiento inválido rechazaba el lote entero, el cursor
       no avanzaba y la sync quedaba trabada para siempre con ese evento. Ahora
       cada cambio se prueba sobre lo ya aceptado (en orden de updatedAt, para
       que dos que juntos no caben no se tumben entre sí); el que no pasa deja
       la versión local —o no entra— y se avisa. */
    const localById = new Map(local.movements.map((movement) => [movement.id, movement]));
    const cambiados = merged.movements
      .filter((movement) => JSON.stringify(movement) !== JSON.stringify(localById.get(movement.id)))
      .sort((a, b) => a.updatedAt - b.updatedAt);
    const aceptados = new Map(localById);
    const rechazados: string[] = [];
    for (const movement of cambiados) {
      const previo = aceptados.get(movement.id);
      aceptados.set(movement.id, movement);
      if (movement.deletedAt != null) continue;
      const candidato: ProfileDocument = { ...local, movements: [...aceptados.values()] };
      const result = validateMovement(movement, candidato, {
        movementId: movement.id,
        allowHistoricalReferences: true,
        enforceCurrentFunds: false
      });
      const recurrenciaRota = movement.kind === "expense" && movement.recurringRuleId != null
        && !candidato.recurringRules.some((rule) => rule.id === movement.recurringRuleId);
      if (result.ok && !recurrenciaRota) continue;
      rechazados.push(result.ok ? "corresponde a un gasto o ingreso fijo que no existe" : result.errors[0]);
      if (previo) aceptados.set(movement.id, previo);
      else aceptados.delete(movement.id);
    }
    const movements = merged.movements.flatMap((movement) => {
      const final = aceptados.get(movement.id);
      return final ? [final] : [];
    });
    const notice = rechazados.length
      ? { kind: "blocked" as const, message: `${rechazados.length === 1 ? "1 cambio del teléfono no se pudo aplicar" : `${rechazados.length} cambios del teléfono no se pudieron aplicar`}: ${rechazados[0]}. Los demás se aplicaron.` }
      : undefined;
    return this.commit({ ...local, movements }, { pushUndo: false, remote: true, ...(notice ? { notice } : {}) });
  }

  /** Volver el perfil abierto a un respaldo en archivo.
   *
   *  No es `replaceActive`: lo restaurado se escribe con la marca de AHORA y lo
   *  creado después del respaldo se borra con lápida. Si no, en una cuenta la
   *  sincronización —registro a registro, por fecha— volvía a poner lo que se
   *  quiso deshacer: la app decía «Respaldo restaurado» y a los segundos los
   *  movimientos desaparecían otra vez. Es la misma regla de
   *  `restoreEverything` (E2). */
  restoreActive(document: ProfileDocument): boolean {
    const activo = this.snapshot.document;
    /* El archivo de la casa, abierto en el perfil personal, reemplazaría un
       libro por el otro. Si el perfil del archivo existe aquí, se dice cuál es. */
    const suyo = document.profileId !== activo.profileId ? this.snapshot.registry.profiles.find((p) => p.id === document.profileId) : undefined;
    if (suyo) return this.reject(`Ese respaldo es de "${suyo.name}". Abre ese perfil y restáuralo ahí.`, "blocked");
    const prepared = prepareDocument({ ...this.afterRestoring(document).document, profileId: activo.profileId }, activo.profileId, this.snapshot.registry);
    if (prepared.error) return this.reject(prepared.error, "blocked");
    return this.commit(invertirHacia(activo, conservarIngresos(activo, prepared.document), now()));
  }

  /** Cómo queda el libro abierto al volver a `document`, y qué registros de la
   *  casa siguen como están hoy: sólo cambian desde la casa (R-44). */
  afterRestoring(document: ProfileDocument): { document: ProfileDocument; conservados: Movement[] } {
    const activo = this.snapshot.document;
    if (this.activeProfileKind() === "shared") return { document, conservados: [] };
    const casas = this.snapshot.registry.profiles.filter((p) => p.kind === "shared").flatMap((p) => this.repo.loadProfile(p.id) ?? []);
    return volverSinTocarLaCasa(document, activo, casas);
  }

  replaceActive(document: ProfileDocument): boolean {
    const prepared = prepareDocument({ ...document, profileId: this.snapshot.document.profileId }, this.snapshot.document.profileId, this.snapshot.registry);
    if (prepared.error) return this.reject(prepared.error, "blocked");
    return this.commit(prepared.document);
  }

  /** Empezar de nuevo en el perfil personal: se van los movimientos y queda lo demás,
   *  con la guía de primeros pasos para escribir los saldos de hoy (`startOver.ts`).
   *
   *  Se escribe como un cambio, con lápidas y la marca de ahora: reemplazar el
   *  documento sin más hacía que al sincronizar volviera todo. En la casa no se
   *  ofrece ni se acepta: borraría también lo de la otra persona. */
  startOver(): boolean {
    const activo = this.snapshot.document;
    if (this.activeProfileKind() === "shared") return this.reject("Un perfil compartido no se puede empezar de nuevo.", "blocked");
    return this.commit(startedOver(activo, todayISO(), now(), uid));
  }

  // Explicit only: replaces the active profile with rich fictional data for review.
  loadDemoData(): boolean {
    /* U5: la demo reemplaza el perfil ACTIVO; en la casa, la sync la mandaría
       al teléfono de la pareja. Un libro compartido no se toca. */
    const activo = this.snapshot.registry.profiles.find((profile) => profile.id === this.snapshot.document.profileId);
    if (activo?.kind === "shared") return this.reject("La demostración no se carga en un perfil compartido.", "blocked");
    return this.commit(demoDocument(this.snapshot.document.profileId, now(), todayISO()), { pushUndo: false, clearUndo: true });
  }

  // ---- helper: reject an action with a notice, return false ----
  private reject(message: string, kind: StoreNotice["kind"] = "info"): false {
    this.setNotice({ kind, message });
    return false;
  }
}

