/* La cuenta y el store, atados (ADR-0010).
 *
 * Dos reglas gobiernan todo lo de aquí, y las dos existen porque romperlas se
 * paga con datos de alguien:
 *
 * 1. **Al entrar se BAJA y se FUNDE antes de subir nada.** Subir primero
 *    convertiría un aparato recién estrenado —con su perfil vacío de
 *    arranque— en la versión buena, y borraría lo de la nube.
 * 2. **Subir va con retardo y nunca en mitad de una escritura.** El store
 *    avisa en cada cambio; mandar una petición por tecla pulsada sería
 *    absurdo y además llenaría el relay de revisiones inútiles.
 *
 * La app sigue funcionando sin cuenta. Eso no es una concesión: es lo que
 * permite registrar en el metro sin señal, y ADR-0010 lo mantiene explícito.
 */

import { ahora as horaComun } from "../lib/reloj";
import { marcarAparatoConocido } from "./device";
import { listReceivedInvitations, type InvitacionRecibida } from "./session";
import { store } from "../state/useStore";
import { isBlankProfile } from "../state/storeRules";
import { contenidoCompartido, mergeRegistries } from "../sync/merge";
import { countAttachments } from "../data/attachments";
import type { ProfileDocument, Registry } from "../data/model";
import { deviceOwnerId } from "../data/ownership";
import { avisoDeLaCasa } from "../sync/household/avisos";
import { conMarcasAcotadas } from "../sync/merge";
import { todayISO } from "../data/dates";
import { SCHEMA_VERSION } from "../data/model";
import { backfillDocument } from "../data/migrate";
import { MENSAJE_ESQUEMA_NUEVO } from "../sync/schemaGate";
import { leerCapturas, type CapturaDelAtajo, type ResumenDelMes } from "../data/captures";
import {
  captureKeyStatus, createCaptureKey, deleteCaptureKey, discardCapture, fetchCaptures, setCaptureCategories, setCaptureSummary, setCaptureTotal,
  type EstadoBuzon
} from "./session";
import { pedirRevisarEnlace } from "./enlaceVivo";
import { anotarIngreso, ingresosPendientes, olvidarIngreso } from "./ingresoCasa";
import { CLAVE_DUENO, OtraCuentaSinCopia, anotarCierre, anotarSubido, leerSubido, type SinCopia, CambiosSinSubir, CasaSoloAqui, FotosSinCopia, SalirSinSubir, borrarDatosLocales, esDeOtraCuenta } from "./localWipe";
import {
  acceptInvitation, cancelInvitation, changePassword as cambiarClaveEnElServidor, deleteAccount as borrarCuentaEnElServidor, listInvitations, listSessions, listCopies, fetchCopy, closeSession, clearSession, revokeOtherSessions as cerrarOtrasEnElServidor, createInvitation, ensureSharedProfiles, fetchRemote, fetchRevisions, leaveHouse, loadSession, loginAccount, logoutAccount, removeHouseMember,
  mensajeParaLaPersona, mergeRemoteIntoLocal, publishAviso, pushRemote, reconcileHouses, reconcileMembership, registerAccount, resendVerification, olvidarSesionDeLaVentana, saveSession, sesionVencida, translateSharedIn, verifyEmail,
  type AccountSession, type AparatoConectado, type CopiaAnterior, type DatosInvitacion, type HouseInfo, type Invitacion, type InvitacionPendiente
} from "./session";

/* Lo justo para juntar en un envío varios cambios seguidos. Con 4 s, registrar
   un gasto y guardar el teléfono lo dejaba sin subir hasta volver a abrir. */
const RETARDO_SUBIDA = 1_000;
/** Con la app a la vista, cada cuánto se pregunta si el otro aparato escribió. */
const CADA_CUANTO_MIRAR = 45_000;
/** Tras un fallo, cuánto se espera antes de reintentar solo. */
const REINTENTOS = [10_000, 30_000, 60_000, 180_000, 600_000];
/** Choques seguidos que se resuelven al momento; pasados éstos, con espera. */
const CHOQUES_SEGUIDOS = 3;

/** Tras borrar lo local, el libro sigue en memoria: se recarga para arrancar
 *  de cero (y, si hay sesión, bajar lo de la cuenta). */
const recargar = () => { window.location.reload(); };

export type AccountPhase = "anonymous" | "working" | "ready" | "offline" | "error";

export interface AccountSnapshot {
  phase: AccountPhase;
  email?: string;
  message?: string;
  lastSyncedAt?: number;
  /** Las casas de esta cuenta según el servidor, con quién está en cada una:
   *  lo que Ajustes › Cuenta necesita para quitar a alguien o salir. */
  houses?: HouseInfo[];
  /** Los perfiles que no caben en la cuenta: siguen aquí, pero sin copia. */
  sinSubir?: string[];
}

/** El servidor rechazó ESE documento por su tamaño: los demás sí pueden subir. */
const esPorTamano = (error: unknown) => ["document-too-large", "request-too-large"].includes((error as { code?: string } | null)?.code ?? "");

/** Lo que baja de la cuenta no cabe en este navegador. */
export function mensajeSinEspacio(nombres: string[]): string {
  const quienes = nombres.map((n) => `"${n}"`);
  const lista = quienes.length === 1 ? quienes[0] : `${quienes.slice(0, -1).join(", ")} y ${quienes.at(-1)}`;
  return `No hay espacio en este navegador para ${lista}. Los datos de tu cuenta se conservan y puedes verlos en otro aparato.`;
}

/** «"Casa" ya no cabe en tu cuenta. Sigue completo en este aparato…» */
export function mensajeSinSubir(nombres: string[]): string {
  const quienes = nombres.map((n) => `"${n}"`);
  return quienes.length === 1
    ? `${quienes[0]} supera el tamaño máximo de tu cuenta. Los cambios nuevos se guardan solo en este aparato. Descarga un respaldo.`
    : `${quienes.slice(0, -1).join(", ")} y ${quienes.at(-1)} superan el tamaño máximo de tu cuenta. Los cambios nuevos se guardan solo en este aparato. Descarga un respaldo.`;
}

/** Deja pasar un toque y el dibujo pendiente antes de seguir calculando. Con la app oculta
 *  no se espera: ahí el sistema puede detenerla con el libro sin subir. */
const respiro = (): Promise<void> => typeof document !== "undefined" && document.visibilityState === "visible"
  ? new Promise((listo) => { setTimeout(listo); }) : Promise.resolve();

class AccountController {
  private listeners = new Set<() => void>();
  /* El estado inicial se decide con la sesión guardada, que es una lectura
     síncrona de `localStorage`. Arrancar siempre en `anonymous` y corregirlo
     desde `boot()` enseñaría la puerta un instante a quien ya está dentro,
     en cada carga. */
  private snapshot: AccountSnapshot = (() => {
    const sesion = loadSession();
    return sesion ? { phase: "working" as const, email: sesion.email } : { phase: "anonymous" as const };
  })();
  private session?: AccountSession;
  private temporizador?: ReturnType<typeof setTimeout>;
  private enVuelo: Promise<void> | null = null;
  private otraVuelta = false;
  private ultimoIntento = 0;
  private desuscribir?: () => void;
  private reintento?: ReturnType<typeof setTimeout>;
  private fallosSeguidos = 0;
  private choquesSeguidos = 0;
  /** Otra ventana borró el libro guardado y ésta conserva el anterior en memoria. */
  private libroBorrado = false;
  /** Una casa de la que esta persona está saliendo a propósito: no se le avisa. */
  private saliendoDe = new Set<string>();
  /* Mientras se aplica lo que bajó, los avisos del store NO programan una
     subida: eran ellos los que la programaban, la subida volvía a bajar, y
     la app sincronizaba cada cuatro segundos sin que nadie tocara nada
     (Gonzalo: «el refresh de la data se hace casi cada segundo»). */
  private aplicandoRemoto = false;
  /* Lo último que se subió, para no volver a subir lo mismo (Y4: por
     documento, porque subirlos todos juntos pasaba de 1 MiB), y la revisión
     que el servidor dijo tener de cada uno: se sube ENCIMA de esa, y si
     alguien escribió en medio el servidor lo rechaza en vez de pisarlo. */
  private ultimaSubida = "";
  private subidos = new Map<string, number>();
  private revisiones = new Map<string, number>();
  /* Lo que el servidor rechazó por tamaño, tal como estaba: no se vuelve a
     mandar hasta que cambie. */
  private rechazados = new Map<string, number>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getSnapshot = (): AccountSnapshot => this.snapshot;

  private emit(next: Partial<AccountSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...next };
    for (const listener of this.listeners) listener();
  }

  /** Al arrancar: si hay sesión guardada y válida, se pone al día. */
  async boot(): Promise<void> {
    const sesion = loadSession();
    if (!sesion) {
      if (sesionVencida()) anotarCierre("vencida");
      this.emit({ phase: "anonymous", email: undefined });
      return;
    }
    marcarAparatoConocido();
    this.session = sesion;
    this.emit({ phase: "working", email: sesion.email, message: "Actualizando tus datos" });
    this.escuchar();
    await this.syncNow();
  }

  /** Vista previa (lib/preview.ts): dentro, sin sesión de verdad y sin
   *  hablar nunca con el servidor. Sin `this.session`, nada programa subidas. */
  vistaPrevia(): void {
    this.session = undefined;
    this.emit({ phase: "ready", email: "Vista previa", message: undefined });
  }

  /** Crea la cuenta. No entra: el correo trae un código que hay que
   *  escribir (ver `verify`). `devCode` sólo llega del relay de pruebas. */
  async register(email: string, password: string, remember = true): Promise<{ email: string; devCode?: string }> {
    /* Exista o no el correo, el relay contesta igual (no delata quién tiene
       cuenta): si ya la tenía, al dueño le llega un correo para entrar en vez
       del código, y la pantalla del código lo dice. */
    const respuesta = await registerAccount(email, password, remember);
    return { email: respuesta.email ?? email, devCode: respuesta.devCode };
  }

  async verify(email: string, code: string, remember = true): Promise<void> {
    await this.adoptar(await verifyEmail(email, code, remember));
  }

  resendCode(email: string) {
    return resendVerification(email);
  }

  async login(email: string, password: string, remember = true): Promise<void> {
    await this.adoptar(await loginAccount(email, password, remember));
  }

  /** Lo de este aparato que todavía no está en la cuenta, contado sin red. */
  sinSubirAqui(): Omit<SinCopia, "fotos"> {
    const subido = leerSubido();
    const { registry } = store.getSnapshot();
    let registros = 0, cambios = false, deOtraCasa = 0;
    for (const perfil of registry.profiles) {
      const documento = perfil.remote ? null : store.documentOf(perfil.id);
      if (!documento) continue;
      const vivos = documento.movements.filter((m) => m.deletedAt == null).length;
      if (perfil.detachedAt != null) { deOtraCasa += vivos; continue; }
      // Sin constancia de la última subida, todo lo que alguien haya escrito cuenta.
      if (!subido) { cambios ||= !store.isUntouched(perfil.id); continue; }
      const enLaCuenta = subido.docs[perfil.id] ?? 0;
      if (enLaCuenta === documento.meta.updatedAt) continue;
      cambios = true;
      registros += documento.movements.filter((m) => m.updatedAt > enLaCuenta && (m.deletedAt == null || enLaCuenta > 0)).length;
    }
    return { registros: subido ? registros : undefined, cambios, deOtraCasa };
  }

  /** Estrena una sesión: guardar, escuchar, y ponerse al día. `borrarAjenos`:
   *  ya se aceptó perder lo que la otra cuenta tenía solo aquí. */
  async adoptar(sesion: AccountSession, { borrarAjenos = false } = {}): Promise<void> {
    /* Si el libro de este aparato lo llenó OTRA cuenta (un cierre que no llegó
       a borrarlo), no se funde con ésta ni se sube como suyo: se borra, se
       guarda la sesión nueva y se arranca de cero, que baja lo de la cuenta.
       Si algo suyo no tiene copia, primero se pregunta. */
    if (esDeOtraCuenta(sesion.email)) {
      if (!borrarAjenos) {
        const sinCopia: SinCopia = { ...this.sinSubirAqui(), fotos: await countAttachments() };
        if (sinCopia.cambios || sinCopia.deOtraCasa || sinCopia.fotos) throw new OtraCuentaSinCopia(sesion, sinCopia);
      }
      /* La sesión nueva se guarda al final: otra ventana que la viera antes
         abriría con ella el libro que se está borrando. */
      clearSession();
      await borrarDatosLocales({ conservarSesion: true });
      saveSession(sesion);
      recargar();
      return;
    }
    /* El libro que esta ventana tiene en memoria ya no existe y puede ser de otra
       cuenta: fundirlo con ésta los mezclaría. Se arranca de cero. */
    if (this.libroBorrado) {
      saveSession(sesion);
      recargar();
      return;
    }
    this.session = sesion;
    this.ultimaSubida = "";
    this.subidos.clear();
    this.revisiones.clear();
    this.rechazados.clear();
    saveSession(sesion);
    anotarCierre();
    this.emit({ phase: "working", email: sesion.email, message: "Descargando tus datos" });
    this.escuchar();
    await this.syncNow();
  }

  /** No entrar, y dejar lo de la otra cuenta como estaba. La sesión recién
   *  abierta se cierra en el servidor para que no quede suelta. */
  async noAdoptar(sesion: AccountSession): Promise<void> {
    await logoutAccount(sesion.token).catch(() => {});
  }

  /** Las invitaciones que esta cuenta mandó y siguen vivas. */
  async pendingInvitations(): Promise<InvitacionPendiente[]> {
    const sesion = this.session;
    if (!sesion) return [];
    return (await listInvitations(sesion.token)).invitations;
  }

  /** Las que otras personas mandaron al correo de esta cuenta y siguen vivas. */
  async receivedInvitations(): Promise<InvitacionRecibida[]> {
    const sesion = this.session;
    if (!sesion) return [];
    return (await listReceivedInvitations(sesion.token)).invitations ?? [];
  }

  async cancelInvitation(id: string): Promise<void> {
    const sesion = this.session;
    if (!sesion) throw new Error("Primero entra a tu cuenta.");
    await cancelInvitation(sesion.token, id);
  }

  /** Quitar de una casa propia a quien entró por invitación. */
  async removeHouseMember(profileId: string, memberId: string): Promise<void> {
    const sesion = this.session;
    if (!sesion) throw new Error("Primero entra a tu cuenta.");
    await removeHouseMember(sesion.token, profileId, memberId);
    await this.syncNow();
  }

  /** Salir de una casa ajena. Lo ya anotado sigue en este aparato. */
  async leaveHouse(profileId: string, { aunqueFalte = false }: { aunqueFalte?: boolean } = {}): Promise<void> {
    const sesion = this.session;
    if (!sesion) throw new Error("Primero entra a tu cuenta.");
    /* Lo último que anotaste sube antes de salir: después ya no hay cómo, y la
       otra persona se quedaba sin ese gasto. */
    if (!await this.ponerseAlDia() && !aunqueFalte) throw new SalirSinSubir();
    this.saliendoDe.add(profileId);
    try {
      await leaveHouse(sesion.token, profileId);
      await this.syncNow();
    } finally {
      this.saliendoDe.delete(profileId);
    }
  }

  /** La laptop prestada, el teléfono perdido: echa a los demás aparatos sin
   *  tener que cambiar la contraseña. */
  async revokeOtherSessions(): Promise<void> {
    const sesion = this.session;
    if (!sesion) throw new Error("Primero entra a tu cuenta.");
    await cerrarOtrasEnElServidor(sesion.token);
    pedirRevisarEnlace("sesiones");
  }

  /** Los aparatos con la sesión abierta, el más reciente primero. */
  async connectedDevices(): Promise<AparatoConectado[]> {
    const sesion = this.session;
    if (!sesion) return [];
    return (await listSessions(sesion.token)).sessions ?? [];
  }

  async closeDevice(id: string): Promise<void> {
    const sesion = this.session;
    if (!sesion) throw new Error("Primero entra a tu cuenta.");
    await closeSession(sesion.token, id);
  }

  /** Cómo estaba un perfil en días anteriores, lo más reciente primero. */
  async previousCopies(profileId: string): Promise<CopiaAnterior[]> {
    const sesion = this.session;
    if (!sesion) return [];
    return (await listCopies(sesion.token, profileId)).copies ?? [];
  }

  /** El perfil como estaba en esa copia, listo para `store.restoreActive`. */
  async previousCopy(profileId: string, dia: string): Promise<ProfileDocument> {
    const sesion = this.session;
    if (!sesion) throw new Error("Primero entra a tu cuenta.");
    const { document } = await fetchCopy(sesion.token, profileId, dia);
    if ((document?.meta?.schemaVersion ?? 0) > SCHEMA_VERSION) throw new Error(MENSAJE_ESQUEMA_NUEVO);
    const perfil = store.getSnapshot().registry.profiles.find((p) => p.id === profileId);
    return backfillDocument(translateSharedIn(document, perfil, "local"), Date.now());
  }

  /** Cambia la contraseña y se queda con la sesión nueva que devuelve. */
  async changePassword(current: string, password: string): Promise<void> {
    const sesion = this.session;
    if (!sesion) throw new Error("Primero entra a tu cuenta.");
    const renovada = await cambiarClaveEnElServidor(sesion.token, current, password);
    // La sesión nueva recuerda lo mismo que la que la pidió.
    const conPreferencia = { ...renovada, remember: sesion.remember };
    this.session = conPreferencia;
    saveSession(conPreferencia);
    pedirRevisarEnlace("clave");
    this.emit({ phase: "ready", email: renovada.email, message: "Contraseña cambiada. Las demás sesiones se cerraron." });
  }

  // ---- el buzón de Atajos (ADR-0012) ----

  /** La sesión de este aparato, o nada si no hay cuenta. */
  sessionToken(): string | undefined { return this.session?.token; }

  private tokenDeSesion(): string {
    const sesion = this.session;
    if (!sesion) throw new Error("Primero entra a tu cuenta.");
    return sesion.token;
  }

  /** Hay sesión: el buzón sólo existe dentro de una cuenta. */
  hasSession(): boolean { return Boolean(this.session); }

  async captureKeyStatus(): Promise<EstadoBuzon> { return captureKeyStatus(this.tokenDeSesion()); }
  /** Crea la clave del buzón, o la cambia: la anterior deja de servir. */
  async createCaptureKey(): Promise<{ key: string; createdAt: number }> { return createCaptureKey(this.tokenDeSesion()); }
  async deleteCaptureKey(): Promise<void> { await deleteCaptureKey(this.tokenDeSesion()); }
  async setCaptureCategories(categories: string[]): Promise<void> { await setCaptureCategories(this.tokenDeSesion(), categories); }
  async setCaptureTotal(activo: boolean, resumen?: ResumenDelMes): Promise<void> { await setCaptureTotal(this.tokenDeSesion(), activo, resumen); }
  async setCaptureSummary(resumen: ResumenDelMes): Promise<void> { await setCaptureSummary(this.tokenDeSesion(), resumen); }
  /** Lo que dejaron los atajos y nadie anotó ni descartó todavía. */
  async captures(): Promise<CapturaDelAtajo[]> {
    if (!this.session) return [];
    return leerCapturas(await fetchCaptures(this.session.token));
  }
  async discardCapture(id: string): Promise<void> { await discardCapture(this.tokenDeSesion(), id); }

  /** Crea una invitación a un espacio: con correo, además la envía. */
  async invite(datos: DatosInvitacion): Promise<Invitacion> {
    const sesion = this.session;
    if (!sesion) throw new Error("Entra a tu cuenta para poder invitar.");
    /* Se sincroniza ANTES: el relay sólo deja invitar a un espacio que ya
       tiene documento, y uno recién creado todavía no ha subido. Sin esto el
       botón fallaba justo en el caso más común, que es invitar al crearlo. */
    await this.syncNow();
    return createInvitation(sesion.token, datos);
  }

  /** Acepta una invitación y deja el espacio visible en este aparato. */
  async acceptInvitation(codigo: string | { id: string }): Promise<string> {
    const sesion = this.session;
    if (!sesion) throw new Error("Entra a tu cuenta para aceptar la invitación.");
    /* Se dice al servidor cuál es TU perfil personal: si la casa no te tenía
       un lugar, ése es el que el libro usará para nombrarte. */
    /* Y antes se pone al día: si tu cuenta guardaba una copia suelta de esta
       casa, lo que tenga entra a este aparato antes de volver a la de verdad. */
    await this.syncNow();
    const registro = store.getSnapshot().registry;
    const propio = registro.profiles.find((p) => p.id === deviceOwnerId(registro));
    const ingreso = { on: todayISO(), at: horaComun() };
    const aceptada = await acceptInvitation(sesion.token, codigo, propio?.id, propio?.name);
    /* Participa desde hoy. Quien vuelve, o entra al lugar que la casa ya le daba,
       ya participaba: su reparto no cambia. */
    const volvia = registro.profiles.some((p) => p.id === aceptada.profileId);
    if (propio && !volvia && aceptada.houseProfileId === propio.id) anotarIngreso({ houseId: aceptada.profileId, memberId: propio.id, ...ingreso });
    /* Dar de alta el perfil en el registro local es lo que hace que se VEA.
       Sin esto el documento baja, se guarda y no aparece en ningún selector,
       porque los selectores sólo muestran lo que el registro nombra. */
    store.adoptSharedProfile(aceptada.profileId, aceptada.label);
    /* Una cuenta recién creada llama «Personal» a su perfil; la casa ya sabe
       cómo se llama esta persona, y así la ven los demás. */
    if (propio && aceptada.memberName && propio.name.trim() === "Personal") store.upsertProfile({ id: propio.id, name: aceptada.memberName });
    /* Una corrida ya en vuelo bajó datos de ANTES de aceptar: se la espera y
       se lanza otra, que ya trae el espacio y a quienes viven en él. */
    await this.syncNow();
    await this.syncNow();
    // Y se entra a la casa: es lo que la persona vino a ver.
    store.switchProfile(aceptada.profileId);
    return aceptada.label;
  }

  /** Deja dicho por qué falló una invitación, en el mismo sitio donde la
   *  persona ya mira el estado de su cuenta. */
  reportInvitationFailure(mensaje: string): void {
    this.emit({ phase: "error", message: mensaje });
  }

  /** Borrar la cuenta. Después se sale sin subir nada —ya no hay a dónde— y
   *  se borra también lo que quedaba en este aparato. */
  async deleteAccount(password: string): Promise<void> {
    const sesion = this.session;
    if (!sesion) throw new Error("Primero entra a tu cuenta.");
    if (this.temporizador) { clearTimeout(this.temporizador); this.temporizador = undefined; }
    await borrarCuentaEnElServidor(sesion.token, password);
    this.soltarSesion();
    await borrarDatosLocales();
    recargar();
  }

  /** ¿El libro guardado es ahora de otra cuenta, que entró en otra ventana de
   *  este navegador? Hay un solo libro: seguir aquí mezclaba los dos y subía
   *  cada uno a la cuenta ajena. Esta ventana suelta lo suyo y se recarga. */
  cedioElAparato(): boolean {
    if (!this.session || !esDeOtraCuenta(this.session.email)) return false;
    this.cederSesion();
    recargar();
    return true;
  }

  /** Otra ventana borró el libro, para salir o para entrar con otra cuenta. */
  seBorroElLibro(): void {
    this.libroBorrado = true;
    this.cederSesion();
  }

  /** Deja de sincronizar sin borrar ni escribir nada del libro. */
  cederSesion(): void {
    const sesion = this.session;
    if (!sesion) return;
    if (this.temporizador) { clearTimeout(this.temporizador); this.temporizador = undefined; }
    // Si la sesión guardada es la nueva, se respeta. Si es ésta, abrir con ella volvería aquí.
    if (loadSession()?.email === sesion.email) clearSession();
    else olvidarSesionDeLaVentana();
    if (this.reintento) { clearTimeout(this.reintento); this.reintento = undefined; }
    this.desuscribir?.();
    this.desuscribir = undefined;
    this.session = undefined;
    this.emit({ phase: "anonymous", email: undefined, message: undefined });
  }

  /** Soltar la sesión en este aparato, sin hablar con el servidor. */
  private soltarSesion(): void {
    if (this.reintento) { clearTimeout(this.reintento); this.reintento = undefined; }
    this.desuscribir?.();
    this.desuscribir = undefined;
    this.session = undefined;
    clearSession();
    this.emit({ phase: "anonymous", email: undefined, message: undefined, lastSyncedAt: undefined, houses: undefined, sinSubir: undefined });
  }

  /** Cerrar sesión: sube lo pendiente y, si subió, borra lo de esta cuenta
   *  en este aparato (Gonzalo: «estoy de acuerdo con tu propuesta de borrar
   *  al salir»). Si no pudo subir —sin red, un error— NO borra y lo dice con
   *  `CambiosSinSubir`; `force` borra igual, pero no responde por una casa que
   *  sólo está aquí (`CasaSoloAqui`): eso lo dice `borrarCasas`.
   *
   *  Las fotos de los vouchers no están en la cuenta: sin decir qué hacer con
   *  ellas no se borra nada y se avisa con `FotosSinCopia`. */
  async logout({ force = false, borrarCasas = false, fotos }: { force?: boolean; borrarCasas?: boolean; fotos?: "borrar" | "conservar" } = {}): Promise<void> {
    const cuantas = fotos ? 0 : await countAttachments();
    if (cuantas > 0) throw new FotosSinCopia(cuantas);
    const sesion = this.session;
    if (sesion) {
      if (this.temporizador) { clearTimeout(this.temporizador); this.temporizador = undefined; }
      // Una corrida en vuelo pudo empezar antes del último cambio: se espera y se corre otra.
      await this.enVuelo?.catch(() => {});
      const alDia = await this.ponerseAlDia();
      /* Después de sincronizar, no antes: es ahí donde este aparato se entera de
         que ya no forma parte de una casa. `force` es sólo para los cambios sin
         subir: aceptar perderlos no es aceptar perder la casa. */
      const sueltas = store.getSnapshot().registry.profiles.filter((perfil) => perfil.detachedAt != null);
      if (!borrarCasas && sueltas.length) throw new CasaSoloAqui(sueltas.map((perfil) => perfil.name.trim() || "la casa"));
      if (!force && !alDia) throw new CambiosSinSubir();
    }
    this.soltarSesion();
    await borrarDatosLocales({ conservarFotos: fotos === "conservar" });
    // Se avisa al servidor después de soltar la sesión local: si la red falla,
    // aquí ya estás fuera, que es lo que pediste.
    if (sesion) await logoutAccount(sesion.token).catch(() => {});
    recargar();
  }

  /** Sincroniza y espera a que termine de verdad: si otro aparato escribió en
   *  medio queda otra vuelta en camino. ¿Subió todo? */
  private async ponerseAlDia(): Promise<boolean> {
    await this.syncNow().catch(() => {});
    for (let i = 0; i <= CHOQUES_SEGUIDOS + 1 && this.enVuelo; i += 1) await this.enVuelo.catch(() => {});
    return this.snapshot.phase === "ready";
  }

  private escuchar(): void {
    this.desuscribir?.();
    const alStore = store.subscribe(() => this.programarSubida());
    /* También fuera de las ediciones (E8): al volver la red, al volver a la
       app (lo del otro aparato o de la pareja se baja al abrirla, como mucho
       una vez cada 30 s) y, al irse, lo que esperaba su turno se manda. En el
       teléfono, pasar a segundo plano es la única señal segura de que la
       persona se fue: cerrar la app desde ahí ya no avisa. */
    const alVolverLaRed = () => { void this.syncNow(); };
    const alVolver = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") { alIrse(); return; }
      if (Date.now() - this.ultimoIntento < 30_000) return;
      void this.syncNow();
    };
    const alIrse = () => {
      if (!this.temporizador) return;
      clearTimeout(this.temporizador);
      this.temporizador = undefined;
      void this.syncNow();
    };
    /* La casa abierta en dos teléfonos a la vez: se pregunta sólo por las
       revisiones, que pesa nada, y se baja si alguna cambió. */
    const mirar = typeof setInterval === "function" ? setInterval(() => { void this.mirarSiHayNovedades(); }, CADA_CUANTO_MIRAR) : undefined;
    const w = typeof window !== "undefined" && typeof window.addEventListener === "function" ? window : undefined;
    const d = typeof document !== "undefined" && typeof document.addEventListener === "function" ? document : undefined;
    w?.addEventListener("online", alVolverLaRed);
    w?.addEventListener("pagehide", alIrse);
    d?.addEventListener("visibilitychange", alVolver);
    this.desuscribir = () => {
      alStore();
      if (mirar) clearInterval(mirar);
      w?.removeEventListener("online", alVolverLaRed);
      w?.removeEventListener("pagehide", alIrse);
      d?.removeEventListener("visibilitychange", alVolver);
    };
  }

  /** ¿Escribió algo otro aparato desde la última vez que se bajó? */
  async mirarSiHayNovedades(): Promise<void> {
    const sesion = this.session;
    if (!sesion || this.enVuelo || this.snapshot.phase !== "ready" || navigator.onLine === false) return;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    try {
      const { revisions } = await fetchRevisions(sesion.token);
      if (!Array.isArray(revisions) || this.enVuelo) return;
      const cambio = revisions.length !== this.revisiones.size || revisions.some((r) => this.revisiones.get(r.profileId) !== r.revision);
      if (cambio) await this.syncNow();
    } catch {
      /* Preguntar es una cortesía: si falla, no se le dice nada a nadie. La
         próxima sincronización de verdad contará lo que pase. */
    }
  }

  /** Un fallo no espera a la próxima edición: se vuelve a intentar solo, cada
   *  vez con más pausa. Antes, un corte de un segundo dejaba lo anotado sin
   *  subir hasta que la persona tocara otra cosa. */
  private programarReintento(): void {
    if (!this.session || this.reintento) return;
    const espera = REINTENTOS[Math.min(this.fallosSeguidos, REINTENTOS.length - 1)];
    this.fallosSeguidos += 1;
    this.reintento = setTimeout(() => { this.reintento = undefined; void this.syncNow(); }, espera);
  }

  private programarSubida(): void {
    if (!this.session || this.aplicandoRemoto) return;
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => { this.temporizador = undefined; void this.syncNow(); }, RETARDO_SUBIDA);
  }

  async syncNow(): Promise<void> {
    /* Con una corrida en vuelo, se anota que hace falta otra: lo que cambió
       mientras tanto puede no haber entrado en ella, y antes esperaba a la
       próxima edición (E8). */
    if (this.enVuelo) { this.otraVuelta = true; return this.enVuelo; }
    this.ultimoIntento = Date.now();
    const corrida = this.ejecutar().finally(() => {
      if (this.enVuelo === corrida) this.enVuelo = null;
      if (this.otraVuelta && this.session) { this.otraVuelta = false; void this.syncNow(); }
    });
    this.enVuelo = corrida;
    return corrida;
  }

  private async ejecutar(): Promise<void> {
    const sesion = this.session;
    if (!sesion || this.cedioElAparato()) return;
    /* Antes de bajar nada, no al terminar: si la primera corrida se cortaba a la
       mitad, el libro quedaba aquí sin dueño y la siguiente cuenta lo subía como suyo. */
    try { localStorage.setItem(CLAVE_DUENO, sesion.email.trim().toLowerCase()); } catch { /* sin espacio: se sincroniza igual */ }
    if (navigator.onLine === false) {
      this.emit({ phase: "offline", message: "Sin conexión. Lo registrado aquí subirá al recuperarla." });
      return;
    }
    this.emit({ phase: "working", message: "Sincronizando" });
    try {
      // 1 · Bajar y fundir. Siempre antes de subir.
      const remoto = await fetchRemote(sesion.token);
      // Sin sesión: esta ventana la soltó mientras bajaba.
      if (!this.session || this.cedioElAparato()) return;
      /* Y9: un documento de un esquema más nuevo no se puede fundir aquí, y
         subir después lo pisaría con la versión vieja. No se toca nada. */
      if (remoto.documents.some((d) => ((d.document as { meta?: { schemaVersion?: number } })?.meta?.schemaVersion ?? 0) > SCHEMA_VERSION)) {
        throw new Error(MENSAJE_ESQUEMA_NUEVO);
      }
      this.emit({ houses: remoto.houses ?? [] });
      await respiro();
      if (!this.session || this.cedioElAparato()) return;
      /* El registro se FUNDE, no se impone. Reemplazarlo entero borraba en
         silencio cualquier cambio de este aparato que no hubiera subido
         todavía —el nombre de un perfil, su foto— y así fue como «Gonzalo»
         volvió a llamarse «Personal» al reentrar. */
      const fundidoSinCompartidos = remoto.registry
        ? mergeRegistries(store.getSnapshot().registry, remoto.registry, (id) => [store.documentOf(id), remoto.documents.find((d) => d.profileId === id)?.document]
          .some((documento) => documento && !isBlankProfile(documento)))
        : store.getSnapshot().registry;
      // Lo compartido con esta cuenta, y quién vive en cada casa, lo dice el servidor.
      const { registry: conMembresia, left } = reconcileMembership(ensureSharedProfiles(fundidoSinCompartidos, remoto.documents), remoto.documents);
      const conCompartidos = reconcileHouses(conMembresia, remoto.houses);
      const registroFundido = remoto.registry || conCompartidos !== fundidoSinCompartidos ? conCompartidos : undefined;
      const registroVigente = registroFundido ?? store.getSnapshot().registry;
      const perfilDe = (id: string) => registroVigente.profiles.find((p) => p.id === id);

      const locales = new Map<string, ProfileDocument>();
      for (const perfil of store.getSnapshot().registry.profiles) {
        const documento = store.documentOf(perfil.id);
        if (documento) locales.set(perfil.id, documento);
      }
      /* Una casa a la que entraste por invitación llega con los nombres del
         libro; se traduce a los de este aparato ANTES de fundir. */
      const eliminados = new Set(registroVigente.removedProfileIds);
      // Otro aparato eliminó un perfil que sí tiene registros: hay que volver a subir la lista que lo nombra.
      if (remoto.registry?.removedProfileIds?.some((id) => !eliminados.has(id))) this.ultimaSubida = "";
      const entrantes = remoto.documents.filter((d) => !eliminados.has(d.profileId)).map((d) => (d.sharedFrom ? { ...d, document: translateSharedIn(d.document, perfilDe(d.profileId), "local") } : d));
      const ahora = horaComun();
      const fundidos = mergeRemoteIntoLocal(locales, entrantes, ahora);
      const enServidor = new Map(entrantes.map((d) => [d.profileId, { updatedAt: d.updatedAt, contenido: () => contenidoCompartido(conMarcasAcotadas(d.document, ahora)) }]));
      /* Lo que el servidor tiene HOY, no lo que tuvo alguna vez: una revisión
         vieja de algo que ya no está ahí daba conflicto en cada vuelta. */
      this.revisiones = new Map(remoto.documents.map((d) => [d.profileId, d.revision]));
      for (const id of [...this.subidos.keys()]) if (!enServidor.has(id)) this.subidos.delete(id);

      /* Un libro que no se pudo aplicar no frena a los demás. Antes, un dato
         que no cuadraba en la casa dejaba sin subir también el libro personal. */
      const sinAplicar = new Map<string, string>();
      /* Los que no caben en el almacenamiento de este navegador. */
      const faltos = new Set<string>();
      let avisos: ReturnType<typeof store.alignOwnBooks> = [];
      this.aplicandoRemoto = true;
      /* La pantalla se entera después: fundir y dibujar en un solo paso la detenía. */
      try { store.holdScreens(() => {
        for (const { profileId, document } of fundidos) {
          /* Si lo fundido es idéntico a lo que ya hay, no se toca nada: volver
             a aplicarlo avisaba al store, y eso era otra vuelta del bucle. */
          const local = locales.get(profileId);
          /* Idéntico —sin mirar la marca de guardado— se salta aunque venga
             registro: re-aplicarlo todo en cada corrida vaciaba la pila de
             deshacer cada cuatro segundos (E1). El registro se aplica aparte. */
          if (local && JSON.stringify({ ...local, meta: null }) === JSON.stringify({ ...document, meta: null })) continue;
          if (!store.adoptRemoteDocument(profileId, document, registroFundido)) {
            /* Si lo que bajó no se puede aplicar, ESE libro no se sube: subir
               sobre un documento que no se aceptó es la forma de perder datos. */
            const aviso = store.getSnapshot().notice;
            /* Lo dice la sincronización, con el nombre del perfil. El aviso general
               («Los cambios no se guardaron») aquí no es cierto. */
            if (aviso?.kind === "quota") { faltos.add(profileId); store.clearNotice(); }
            sinAplicar.set(profileId, aviso?.message ?? "");
          }
        }

        /* Y si la cuenta trae registro pero ningún documento, hay que aplicarlo
           igual: el bucle de arriba no se ejecuta y el nombre nuevo se quedaría
           sin entrar. */
        if (registroFundido && JSON.stringify(registroFundido) !== JSON.stringify(store.getSnapshot().registry)) store.adoptRegistry(registroFundido);
        /* Lo que la otra persona borró o corrigió de lo que tú pagaste llega
           también a tu libro personal, y sube en esta misma vuelta. */
        avisos = store.alignOwnBooks();
        for (const { houseId, memberId, on, at } of ingresosPendientes()) {
          if (enServidor.has(houseId) && !sinAplicar.has(houseId) && store.recordHouseJoin(houseId, memberId, { on, at })) olvidarIngreso(houseId);
        }
      }); } finally {
        this.aplicandoRemoto = false;
        await respiro();
        store.releaseScreens();
      }

      /* En un solo aviso: dos seguidos se tapan y sólo se leía el último. */
      const mensajes = [
        ...avisos.map(({ house, cambios }) => avisoDeLaCasa(house, cambios)),
        ...left.filter((casa) => !this.saliendoDe.has(casa.id))
          .map((casa) => `Ya no formas parte de ${casa.name.trim() || "la casa"}. Lo registrado hasta ahora queda en este aparato, solo para consulta.`)
      ];
      if (mensajes.length) publishAviso({ message: mensajes.join(" "), tone: "info" });

      /* 2 · Subir lo que hay ahora, ya fundido: un POST por documento al que el
         servidor le falta algo, encima de la revisión leída (Y4).
         Se compara el CONTENIDO. Comparar sólo la hora del último cambio se
         saltaba lo propio cuando la otra persona había escrito después: tu
         gasto quedaba en tu teléfono, con la app diciendo «al día». */
      const registro: Registry = store.getSnapshot().registry;
      /* Por motivo: con el servidor caído, los tres perfiles repetían la misma frase. */
      const problemas = new Map<string, string[]>();
      let pisaba = false;
      /* Uno que no cabe no detiene a los demás, ni se vuelve a mandar mientras no cambie. */
      const sinSubir: string[] = [];
      let faltaUnoNuevo = false;
      const noCupo = (perfil: Registry["profiles"][number]) => {
        sinSubir.push(perfil.name.trim() || "Un perfil");
        if (!this.revisiones.has(perfil.id)) faltaUnoNuevo = true;
      };
      for (const perfil of registro.profiles) {
        if (perfil.detachedAt != null || sinAplicar.has(perfil.id)) continue;
        await respiro();
        if (!this.session || this.cedioElAparato()) return;
        const documento = store.documentOf(perfil.id);
        if (!documento) continue;
        const updatedAt = documento.meta.updatedAt;
        const remota = enServidor.get(perfil.id);
        const yaEsta = remota && (remota.contenido() === contenidoCompartido(documento)
          // En un libro propio también viajan las preferencias del aparato, para estrenar otro con ellas.
          && (perfil.kind === "shared" || remota.updatedAt === updatedAt || this.subidos.get(perfil.id) === updatedAt));
        if (yaEsta) { this.subidos.set(perfil.id, updatedAt); continue; }
        if (this.rechazados.get(perfil.id) === updatedAt) { noCupo(perfil); continue; }
        try {
          const respuesta = await pushRemote(sesion.token, { documents: [{
            profileId: perfil.id, document: translateSharedIn(documento, perfil, "casa"), updatedAt, baseRevision: this.revisiones.get(perfil.id) ?? 0
          }] });
          this.rechazados.delete(perfil.id);
          for (const guardado of respuesta.saved) {
            this.revisiones.set(guardado.profileId, guardado.revision);
            this.subidos.set(guardado.profileId, updatedAt);
          }
          if (respuesta.conflicts?.length) pisaba = true;
        } catch (causa) {
          if (esPorTamano(causa)) { this.rechazados.set(perfil.id, updatedAt); noCupo(perfil); continue; }
          // Sin sesión o sin red no hay nada que seguir intentando en esta vuelta.
          const codigo = (causa as { code?: string } | null)?.code;
          if (!codigo || ["invalid-session", "missing-session", "offline"].includes(codigo)) throw causa;
          const motivo = mensajeParaLaPersona(causa, "no se pudo subir.");
          problemas.set(motivo, [...(problemas.get(motivo) ?? []), perfil.name.trim() || "Un perfil"]);
          if (!this.revisiones.has(perfil.id)) faltaUnoNuevo = true;
        }
      }
      /* El registro va después de los documentos que nombra, y sólo si cambió.
         Una casa de la que ya no formas parte no viaja: en un aparato nuevo
         saldría un nombre sin libro detrás. */
      const registroParaSubir: Registry = { ...registro, profiles: registro.profiles.filter((perfil) => perfil.detachedAt == null) };
      if (!registroParaSubir.profiles.some((perfil) => perfil.id === registroParaSubir.activeProfileId)) {
        registroParaSubir.activeProfileId = deviceOwnerId(registro) ?? registroParaSubir.profiles[0]?.id ?? registro.activeProfileId;
      }
      const huella = JSON.stringify(registroParaSubir);
      // Un registro que nombrara un perfil que nunca subió lo abriría vacío en otro aparato.
      if (huella !== this.ultimaSubida && !faltaUnoNuevo) {
        await pushRemote(sesion.token, { registry: registroParaSubir, documents: [] });
        this.ultimaSubida = huella;
      }

      // Se soltó mientras subía: lo guardado ya no es de esta cuenta y no se marca como suyo.
      if (!this.session) return;
      anotarSubido(this.subidos);

      if (sinAplicar.size || problemas.size) {
        const nombres = [...sinAplicar].filter(([id]) => !faltos.has(id)).map(([id, reparo]) => `${registro.profiles.find((p) => p.id === id)?.name.trim() || "Un perfil"} no se pudo actualizar. Los datos de este aparato se conservan${reparo ? `. ${reparo}` : "."}`);
        this.emit({ phase: "error", message: [...nombres, ...(faltos.size ? [mensajeSinEspacio([...faltos].map((id) => perfilDe(id)?.name.trim() || "Un perfil"))] : []), ...[...problemas].map(([motivo, de]) => `${de.length < 2 ? de[0] : `${de.slice(0, -1).join(", ")} y ${de.at(-1)}`}: ${motivo}`), ...(sinSubir.length ? [mensajeSinSubir(sinSubir)] : [])].join(" "), lastSyncedAt: Date.now(), sinSubir: sinSubir.length ? sinSubir : undefined });
        this.programarReintento();
        return;
      }

      /* Otro aparato escribió en medio: no se pisó; la vuelta siguiente baja lo
         suyo, lo funde con lo de aquí y lo sube encima. Si chocan una y otra
         vez, se espera un poco en vez de insistir sin pausa. */
      this.choquesSeguidos = pisaba ? this.choquesSeguidos + 1 : 0;
      if (pisaba && this.choquesSeguidos <= CHOQUES_SEGUIDOS) this.otraVuelta = true;
      else if (pisaba) this.programarReintento();
      if (!pisaba) {
        this.fallosSeguidos = 0;
        if (this.reintento) { clearTimeout(this.reintento); this.reintento = undefined; }
      }
      /* No es «al día»: cerrar sesión borra lo de este aparato, y sólo lo hace cuando todo subió. */
      if (sinSubir.length && !pisaba) { this.emit({ phase: "error", message: mensajeSinSubir(sinSubir), sinSubir }); return; }
      if (!pisaba) anotarSubido(this.subidos, Date.now());
      this.emit(pisaba
        ? { phase: "working", message: "Combinando los datos de tus aparatos" }
        : { phase: "ready", message: "Tus datos están al día.", lastSyncedAt: Date.now(), sinSubir: undefined });
    } catch (error) {
      // Un fallo de la sesión soltada no puede cerrar la que acaba de entrar en la otra ventana.
      if (!this.session) return;
      const mensaje = mensajeParaLaPersona(error, "No se pudo sincronizar. Vuelve a intentarlo en un momento.");
      /* Una sesión caducada no es un error que el usuario pueda arreglar
         reintentando: se sale y se le pide entrar otra vez. */
      // Por su código, no por el texto (E8): el mensaje puede decir cualquier cosa.
      const codigo = (error as { code?: string } | null)?.code;
      if (codigo === "invalid-session" || codigo === "missing-session") {
        /* Cambiar la contraseña cierra también la sesión que lo pidió. Una vuelta que
           venía de antes, o la de otra pestaña, no debe botar la sesión nueva. */
        const guardada = loadSession();
        if (guardada && guardada.token !== sesion.token && guardada.email === sesion.email) {
          this.session = guardada;
          this.otraVuelta = true;
          return;
        }
        clearSession();
        this.session = undefined;
        anotarSubido(this.subidos);
        anotarCierre(sesion.expiresAt <= Date.now() ? "vencida" : "cerrada");
        this.emit({ phase: "anonymous", email: undefined, message: undefined });
        return;
      }
      if (codigo === "offline") this.emit({ phase: "offline", message: "Sin conexión con tu cuenta. Lo registrado está guardado aquí y subirá al recuperarla." });
      else this.emit({ phase: "error", message: mensaje });
      this.programarReintento();
    }
  }
}

export const account = new AccountController();

/* Otra ventana cerró sesión (y borró el libro) o entró con otra cuenta: ésta
   todavía tiene el libro anterior en memoria y lo volvería a escribir con su
   próxima acción. Al borrarse el libro suelta la sesión, y se recarga cuando la
   cuenta nueva empieza a sincronizar (CLAVE_DUENO): antes, las dos ventanas
   estrenaban cada una su perfil vacío. */
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (evento) => {
    const { phase, email } = account.getSnapshot();
    if (evento.key === "flowtracker.v3.account") {
      if (phase === "anonymous") return;
      if (evento.newValue === null) recargar();
      else if (loadSession()?.email !== email) account.cederSesion();
    } else if (evento.key === CLAVE_DUENO) {
      if (evento.newValue === null) account.seBorroElLibro();
      else if (phase === "anonymous") recargar();
      else account.cedioElAparato();
    }
  });
}
