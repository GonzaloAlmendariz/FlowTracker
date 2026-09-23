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

import { store } from "../state/useStore";
import { mergeRegistries } from "../sync/merge";
import type { ProfileDocument, Registry } from "../data/model";
import {
  acceptInvitation, changePassword as cambiarClaveEnElServidor, clearSession, createInvitation, ensureSharedProfiles, invitationLink, fetchRemote, loadSession, loginAccount, logoutAccount,
  mensajeParaLaPersona, mergeRemoteIntoLocal, pushRemote, registerAccount, saveSession,
  type AccountSession
} from "./session";

const RETARDO_SUBIDA = 4_000;

export type AccountPhase = "anonymous" | "working" | "ready" | "offline" | "error";

export interface AccountSnapshot {
  phase: AccountPhase;
  email?: string;
  message?: string;
  lastSyncedAt?: number;
}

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
  private desuscribir?: () => void;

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
    if (!sesion) { this.emit({ phase: "anonymous", email: undefined }); return; }
    this.session = sesion;
    this.emit({ phase: "working", email: sesion.email, message: "Poniendo tus datos al día…" });
    this.escuchar();
    await this.syncNow();
  }

  async register(email: string, password: string, remember = true): Promise<void> {
    const respuesta = await registerAccount(email, password, remember);
    if ((respuesta as { existing?: boolean }).existing) {
      /* El relay contesta igual exista o no el correo, para no delatar quién
         tiene cuenta. Aquí sí se puede decir la verdad útil: el correo ya
         tiene cuenta, entra en vez de crearla. */
      throw new Error("Ese correo ya tiene una cuenta. Entra con tu contraseña.");
    }
    await this.adoptar(respuesta);
  }

  async login(email: string, password: string, remember = true): Promise<void> {
    await this.adoptar(await loginAccount(email, password, remember));
  }

  /** Estrena una sesión: guardar, escuchar, y ponerse al día. */
  async adoptar(sesion: AccountSession): Promise<void> {
    this.session = sesion;
    saveSession(sesion);
    this.emit({ phase: "working", email: sesion.email, message: "Trayendo tus datos…" });
    this.escuchar();
    await this.syncNow();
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
    this.emit({ phase: "ready", email: renovada.email, message: "Contraseña cambiada. Las demás sesiones se cerraron." });
  }

  /** Crea una invitación a un espacio y devuelve su enlace. */
  async invite(profileId: string, label: string): Promise<{ enlace: string; venceEl: number }> {
    const sesion = this.session;
    if (!sesion) throw new Error("Entra a tu cuenta para poder invitar.");
    /* Se sincroniza ANTES: el relay sólo deja invitar a un espacio que ya
       tiene documento, y uno recién creado todavía no ha subido. Sin esto el
       botón fallaba justo en el caso más común, que es invitar al crearlo. */
    await this.syncNow();
    const invitacion = await createInvitation(sesion.token, profileId, label);
    return { enlace: invitationLink(invitacion.token), venceEl: invitacion.expiresAt };
  }

  /** Acepta una invitación y deja el espacio visible en este aparato. */
  async acceptInvitation(codigo: string): Promise<string> {
    const sesion = this.session;
    if (!sesion) throw new Error("Entra a tu cuenta para aceptar la invitación.");
    const aceptada = await acceptInvitation(sesion.token, codigo);
    /* Dar de alta el perfil en el registro local es lo que hace que se VEA.
       Sin esto el documento baja, se guarda y no aparece en ningún selector,
       porque los selectores sólo muestran lo que el registro nombra. */
    store.adoptSharedProfile(aceptada.profileId, aceptada.label);
    /* Una corrida ya en vuelo bajó datos de ANTES de aceptar: se la espera y
       se lanza otra, que ya trae el espacio. */
    await this.syncNow();
    await this.syncNow();
    return aceptada.label;
  }

  /** Deja dicho por qué falló una invitación, en el mismo sitio donde la
   *  persona ya mira el estado de su cuenta. */
  reportInvitationFailure(mensaje: string): void {
    this.emit({ phase: "error", message: mensaje });
  }

  async logout(): Promise<void> {
    const sesion = this.session;
    /* Lo pendiente sube ANTES de soltar la sesión. La subida va con retardo
       para no mandar una petición por tecla; cerrar sesión dentro de esa
       ventana tiraba el cambio a la basura sin decir nada, y es exactamente
       lo que pasó al renombrar un perfil y salir enseguida. Si la red falla,
       se sale igual: quedarse dentro por no poder subir sería peor. */
    if (sesion && this.temporizador) {
      clearTimeout(this.temporizador);
      this.temporizador = undefined;
      await this.syncNow().catch(() => {});
    }
    this.desuscribir?.();
    this.desuscribir = undefined;
    this.session = undefined;
    clearSession();
    this.emit({ phase: "anonymous", email: undefined, message: undefined, lastSyncedAt: undefined });
    // Se avisa al servidor después de soltar la sesión local: si la red falla,
    // aquí ya estás fuera, que es lo que pediste.
    if (sesion) await logoutAccount(sesion.token).catch(() => {});
  }

  private escuchar(): void {
    this.desuscribir?.();
    this.desuscribir = store.subscribe(() => this.programarSubida());
  }

  private programarSubida(): void {
    if (!this.session) return;
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => { void this.syncNow(); }, RETARDO_SUBIDA);
  }

  async syncNow(): Promise<void> {
    if (this.enVuelo) return this.enVuelo;
    const corrida = this.ejecutar().finally(() => { if (this.enVuelo === corrida) this.enVuelo = null; });
    this.enVuelo = corrida;
    return corrida;
  }

  private async ejecutar(): Promise<void> {
    const sesion = this.session;
    if (!sesion) return;
    if (navigator.onLine === false) {
      this.emit({ phase: "offline", message: "Sin conexión. Lo registrado aquí sube en cuanto vuelva." });
      return;
    }
    this.emit({ phase: "working", message: "Sincronizando…" });
    try {
      // 1 · Bajar y fundir. Siempre antes de subir.
      const remoto = await fetchRemote(sesion.token);
      const locales = new Map<string, ProfileDocument>();
      for (const perfil of store.getSnapshot().registry.profiles) {
        const documento = store.documentOf(perfil.id);
        if (documento) locales.set(perfil.id, documento);
      }
      const fundidos = mergeRemoteIntoLocal(locales, remoto.documents);
      /* El registro se FUNDE, no se impone. Reemplazarlo entero borraba en
         silencio cualquier cambio de este aparato que no hubiera subido
         todavía —el nombre de un perfil, su foto— y así fue como «Gonzalo»
         volvió a llamarse «Personal» al reentrar. */
      const fundidoSinCompartidos = remoto.registry
        ? mergeRegistries(store.getSnapshot().registry, remoto.registry)
        : store.getSnapshot().registry;
      // Lo compartido con esta cuenta lo repone el permiso del servidor.
      const conCompartidos = ensureSharedProfiles(fundidoSinCompartidos, remoto.documents);
      const registroFundido = remoto.registry || conCompartidos !== fundidoSinCompartidos ? conCompartidos : undefined;
      for (const { profileId, document } of fundidos) {
        if (!store.adoptRemoteDocument(profileId, document, registroFundido)) {
          /* Si lo que bajó no se puede aplicar, NO se sube nada: subir sobre un
             documento que no se aceptó es la forma de perder datos. Y el aviso
             tiene que decir lo que de verdad pasa —que lo de este aparato sigue
             aquí y sin subir—, porque antes se enseñaba el reparo técnico solo
             («las reservas superan el saldo») y parecía una nota de presupuesto
             mientras el sync llevaba horas detenido. */
          const reparo = store.getSnapshot().notice?.message;
          throw new Error(`Lo que bajó de tu cuenta no se pudo aplicar, así que no se subió nada: lo de este aparato sigue aquí.${reparo ? ` El motivo: ${reparo}` : ""}`);
        }
      }


      /* Y si la cuenta trae registro pero ningún documento, hay que aplicarlo
         igual: el bucle de arriba no se ejecuta y el nombre nuevo se quedaría
         sin entrar. */
      if (registroFundido && fundidos.length === 0) store.adoptRegistry(registroFundido);

      // 2 · Subir lo que hay ahora, ya fundido.
      const registro: Registry = store.getSnapshot().registry;
      const documentos = registro.profiles
        .map((perfil) => ({ perfil, documento: store.documentOf(perfil.id) }))
        .filter((entrada): entrada is { perfil: typeof registro.profiles[number]; documento: ProfileDocument } => Boolean(entrada.documento))
        .map(({ perfil, documento }) => ({ profileId: perfil.id, document: documento, updatedAt: documento.meta.updatedAt }));
      await pushRemote(sesion.token, { registry: registro, documents: documentos });

      this.emit({ phase: "ready", message: "Tus datos están al día.", lastSyncedAt: Date.now() });
    } catch (error) {
      const mensaje = mensajeParaLaPersona(error, "No se pudo sincronizar. Vuelve a intentarlo en un momento.");
      /* Una sesión caducada no es un error que el usuario pueda arreglar
         reintentando: se sale y se le pide entrar otra vez. */
      if (/sesión/i.test(mensaje)) {
        clearSession();
        this.session = undefined;
        this.emit({ phase: "anonymous", email: undefined, message: "Tu sesión venció. Entra otra vez." });
        return;
      }
      this.emit({ phase: "error", message: mensaje });
    }
  }
}

export const account = new AccountController();
