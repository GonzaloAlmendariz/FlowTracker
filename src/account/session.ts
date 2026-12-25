/* La cuenta, desde el navegador (ADR-0010).
 *
 * Lo que cambia respecto al sync anterior: ya no hay clave de espacio ni
 * sobres sellados. Hay una sesión, y el servidor guarda los documentos tal
 * cual. El precio está aceptado y escrito en el ADR; aquí sólo se implementa.
 *
 * El token de sesión vive en `localStorage` y no en una cookie porque la app
 * y el relay comparten origen pero la app es estática: una cookie de sesión
 * obligaría a marcarla desde el servidor en cada respuesta y no aporta nada
 * frente a XSS, que en una app sin contenido de terceros no es el riesgo
 * dominante.
 *
 * Y lo más importante de este archivo: **subir nunca pisa lo que no se ha
 * bajado**. La nube es una copia, no la fuente; el documento local manda y se
 * funde con el remoto por las mismas reglas que ya usa el sync entre
 * aparatos.
 */

import { ajustarReloj } from "../lib/reloj";
import type { ResumenDelMes } from "../data/captures";
import type { Profile, ProfileDocument, Registry } from "../data/model";
import type { AvisoDePago } from "../lib/reminders";
import { mergeDocuments } from "../sync/merge";
import { translateHouseholdPeople, type PersonMap } from "../sync/household/people";
import { deviceOwnerId } from "../data/ownership";
import { marcarAparatoConocido } from "./device";

const CLAVE_SESION = "flowtracker.v3.account";

export interface AccountSession {
  token: string;
  email: string;
  expiresAt: number;
  /** «Mantener la sesión iniciada». Sin recordar, la sesión vive en
   *  `sessionStorage` y se va al cerrar el navegador. Ausente = recordada. */
  remember?: boolean;
}

export interface RemoteData {
  registry: Registry | null;
  /** `sharedFrom`: el correo del dueño cuando el documento se ve por
   *  invitación; `label`: su nombre en el registro del dueño. */
  documents: { profileId: string; document: ProfileDocument; updatedAt: number; revision: number; sharedFrom?: string; label?: string }[];
  /** Quién está en cada casa, según el servidor (ver `reconcileHouses`). */
  houses?: HouseInfo[];
}

/** Una casa vista desde esta cuenta. `owned`: es tuya y `members` son quienes
 *  entraron por invitación. Si no, `members` son todos sus integrantes con los
 *  identificadores del libro, `me` es el tuyo en el libro y `meLocal` el de
 *  tu propio perfil personal. */
export interface HouseInfo {
  profileId: string;
  owned?: boolean;
  me?: string;
  meLocal?: string;
  members: { id: string; name: string; email?: string; avatar?: string }[];
}

/** La casa, tal como la dice el servidor, en el registro de este aparato.
 *
 *  Sin esto Rocco aceptaba la invitación y veía una casa SIN INTEGRANTES —el
 *  registro de su aparato nunca supo quién era Gonzalo— y Gonzalo seguía
 *  viendo el perfil personal de Rocco como si fuera un libro suyo. Ahora:
 *  - cada integrante que no vive en este aparato entra como perfil `remote`
 *    (se nombra, no se abre);
 *  - el perfil personal propio queda como integrante de la casa;
 *  - y si el libro te nombraba con OTRO identificador —el lugar que la casa
 *    ya te daba antes de invitarte—, la traducción queda en `personMap`,
 *    que el sync aplica en la frontera (ver `translateSharedIn`).
 *
 *  Devuelve el MISMO objeto si no hay nada que cambiar: el que llama compara
 *  por identidad para saber si tiene que guardar. */
export function reconcileHouses(registry: Registry, houses: HouseInfo[] = [], now = Date.now()): Registry {
  let profiles = registry.profiles;
  let changed = false;
  const put = (next: Profile) => {
    profiles = profiles.some((p) => p.id === next.id) ? profiles.map((p) => (p.id === next.id ? next : p)) : [...profiles, next];
    changed = true;
  };
  for (const house of houses) {
    const casa = profiles.find((p) => p.id === house.profileId && p.kind === "shared");
    if (!casa) continue;
    const yoLocal = !house.owned ? house.meLocal : undefined;
    const aLocal = (id: string) => (yoLocal && id === house.me ? yoLocal : id);
    const dueno = deviceOwnerId(registry);
    const miembros = house.members.filter((m) => m.id).map((m) => ({ ...m, local: aLocal(m.id) }));

    for (const m of miembros) {
      if (m.local === yoLocal || m.local === dueno) continue;
      const existente = profiles.find((p) => p.id === m.local);
      if (!existente) {
        put({ id: m.local, name: m.name.trim() || "Integrante", ...(m.avatar ? { avatar: m.avatar } : {}), kind: "personal", remote: true, currency: casa.currency, locale: casa.locale, createdAt: now, updatedAt: now });
      } else if (house.owned && existente.kind === "personal" && !existente.remote) {
        /* El lugar que la casa ya le daba a esa persona lo ocupó su cuenta:
           desde aquí se nombra, ya no se abre. */
        put({ ...existente, remote: true, updatedAt: now });
      } else if (existente.remote && ((m.name.trim() && existente.name !== m.name.trim()) || (m.avatar && existente.avatar !== m.avatar))) {
        /* Su nombre y su foto son los que ella se puso, no los del día en que
           entró: se renuevan en cada bajada. */
        put({ ...existente, name: m.name.trim() || existente.name, ...(m.avatar ? { avatar: m.avatar } : {}), updatedAt: now });
      }
    }

    const actual = profiles.find((p) => p.id === casa.id)!;
    const enlazados = [...new Set([...(actual.linkedProfileIds ?? []), ...miembros.map((m) => m.local), ...(yoLocal ? [yoLocal] : [])])];
    const mapa: PersonMap | undefined = yoLocal && house.me && yoLocal !== house.me ? { [yoLocal]: house.me } : undefined;
    const mismosEnlaces = enlazados.length === (actual.linkedProfileIds ?? []).length;
    const mismoMapa = JSON.stringify(mapa ?? null) === JSON.stringify(actual.personMap ?? null);
    if (!mismosEnlaces || !mismoMapa) {
      const { personMap: _viejo, ...sinMapa } = actual;
      put({ ...sinMapa, linkedProfileIds: enlazados, ...(mapa ? { personMap: mapa } : {}), updatedAt: now });
    }
  }
  return changed ? { ...registry, profiles } : registry;
}

/** Quiénes entraron a tus casas y ya no tienen acceso. Solo con lo que dijo el
 *  servidor: sin haber sincronizado, nadie figura como fuera. */
export function peopleWithoutAccess(registry: Registry, houses: HouseInfo[] | undefined): { house: Profile; person: Profile }[] {
  if (!houses) return [];
  return registry.profiles.filter((house) => house.kind === "shared" && !house.sharedFrom && house.detachedAt == null).flatMap((house) => {
    const dentro = new Set(houses.find((entry) => entry.owned && entry.profileId === house.id)?.members.map((member) => member.id));
    return (house.linkedProfileIds ?? []).flatMap((id) => {
      const person = registry.profiles.find((profile) => profile.id === id);
      return person?.remote && !dentro.has(id) ? [{ house, person }] : [];
    });
  });
}

/** El libro compartido, de los identificadores de la casa a los de este
 *  aparato (`hacia: "local"`) o al revés (`"casa"`). Sin `personMap` no toca
 *  nada: el dueño y quien entró sin lugar previo usan los mismos. */
export function translateSharedIn(document: ProfileDocument, profile: Profile | undefined, hacia: "local" | "casa"): ProfileDocument {
  const mapa = profile?.personMap;
  if (!mapa || !Object.keys(mapa).length) return document;
  const sentido: PersonMap = hacia === "casa" ? mapa : Object.fromEntries(Object.entries(mapa).map(([local, casa]) => [casa, local]));
  return translateHouseholdPeople(document, sentido);
}

/** Lo que el SERVIDOR dice que compartieron con esta cuenta, manda.
 *
 *  El espacio compartido se daba de alta una sola vez, al aceptar, y cualquier
 *  sincronización que guardara un registro sin él —la que corre al entrar, u
 *  otra pestaña abierta— lo borraba para siempre: el enlace ya se había usado.
 *  Así el permiso que guarda el servidor lo repone en cada sincronización. */
export function ensureSharedProfiles(registry: Registry, documents: RemoteData["documents"]): Registry {
  const faltan = documents.filter((d) => d.sharedFrom && !registry.profiles.some((p) => p.id === d.profileId));
  if (!faltan.length) return registry;
  const t = Date.now();
  const currency = registry.profiles[0]?.currency ?? "PEN";
  return {
    ...registry,
    profiles: [...registry.profiles, ...faltan.map((d) => ({
      id: d.profileId, name: d.label?.trim() || "Espacio compartido", kind: "shared" as const,
      currency, locale: "es-PE", createdAt: t, updatedAt: t
    }))]
  };
}

/** ¿Sigues en cada casa a la que entraste? Lo dice el servidor: lo que comparten
 *  contigo llega con `sharedFrom`, y una casa que llegaba así y dejó de llegar
 *  es una de la que ya no formas parte.
 *
 *  Sin esto, al salir (o si te quitaban) la casa seguía contando como tuya: la
 *  app intentaba subirla, el servidor respondía «conflicto» y volvía a
 *  intentarlo sin parar, y tras recargar la guardaba como un libro propio con el
 *  mismo identificador, que impedía aceptar otra invitación a la misma casa. */
export function reconcileMembership(registry: Registry, documents: RemoteData["documents"], now = Date.now()): { registry: Registry; left: Profile[] } {
  const compartidos = new Map(documents.filter((d) => d.sharedFrom).map((d) => [d.profileId, d.sharedFrom!]));
  const left: Profile[] = [];
  let changed = false;
  const profiles = registry.profiles.map((profile) => {
    if (profile.kind !== "shared") return profile;
    const dueno = compartidos.get(profile.id);
    if (dueno) {
      if (profile.sharedFrom === dueno && profile.detachedAt == null) return profile;
      changed = true;
      const { detachedAt: _fuera, ...dentro } = profile;
      return { ...dentro, sharedFrom: dueno };
    }
    if (!profile.sharedFrom || profile.detachedAt != null) return profile;
    changed = true;
    left.push(profile);
    return { ...profile, detachedAt: now };
  });
  return { registry: changed ? { ...registry, profiles } : registry, left };
}

const base = () => `${window.location.origin}/api/sync/v1/accounts`;

const CLAVE_RESET = "flowtracker.v3.account.reset";
const CLAVE_INVITACION = "flowtracker.v3.account.invitation";

/** Recoge el código del enlace del correo y lo saca de la barra.
 *
 *  El enlace apunta a `#cuenta/nueva-clave/<código>`, que no es una ruta de
 *  la app: si no se recoge al arrancar, el enrutador lo descarta y la
 *  pantalla de contraseña nueva no llega a montarse nunca. Se guarda en
 *  `sessionStorage` —muere al cerrar la pestaña— y se limpia la barra, porque
 *  un código de un solo uso no debe quedarse en el historial. */
export const RESET_EVENT = "flowtracker:reset-token";
/** Un aviso de la cuenta para enseñar como toast dentro de la app. */
export const AVISO_EVENT = "flowtracker:aviso-cuenta";

export interface AvisoCuenta { message: string; tone?: "error" | "info"; enterProfile?: boolean; /** El aviso nombra un cambio recién guardado: lleva «Deshacer». */ undo?: boolean; /** Lo que repone «Deshacer» cuando el cambio no vive en el libro, como un voucher. */ onUndo?: () => void }
/* El aviso ESPERA a que la app lo recoja: aceptar una invitación puede
   terminar antes de que la app termine de cargar, y un evento sin nadie
   escuchando se pierde —con él, el «Ya formas parte de…» y la orden de
   entrar directo a la casa—. */
let avisoPendiente: AvisoCuenta | null = null;
export function publishAviso(aviso: AvisoCuenta): void {
  avisoPendiente = aviso;
  window.dispatchEvent(new CustomEvent(AVISO_EVENT));
}
export const peekAviso = (): AvisoCuenta | null => avisoPendiente;
export function takeAviso(): AvisoCuenta | null {
  const aviso = avisoPendiente;
  avisoPendiente = null;
  return aviso;
}

const recogerUno = (patron: RegExp, clave: string, destino: string, almacen: "session" | "local" = "session"): boolean => {
  const m = patron.exec(window.location.hash);
  if (!m) return false;
  try { (almacen === "local" ? localStorage : sessionStorage).setItem(clave, m[1]); } catch { /* sin sitio: se pierde el código y se pide otro */ }
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${destino}`);
  return true;
};

const recoger = (): boolean =>
  recogerUno(/#cuenta\/nueva-clave\/([A-Za-z0-9_-]+)/, CLAVE_RESET, "#settings/cuenta")
  /* La invitación viaja por el mismo camino y tropieza con la misma piedra:
     el hash no es una ruta de la app, así que si no se recoge al arrancar el
     enrutador lo descarta y el enlace parece no hacer nada. */
  || recogerUno(/#invitacion\/([A-Za-z0-9_-]+)/, CLAVE_INVITACION, "#inicio", "local");

export function captureResetToken(): void {
  recoger();
  /* Y también al cambiar el hash. Si la app YA está abierta en esa pestaña,
     abrir el enlace del correo no recarga nada: sólo cambia el hash, el
     módulo no se vuelve a evaluar y el código se perdía sin decir nada. Pasa
     de verdad, no sólo en la prueba: basta tener la pestaña abierta. */
  window.addEventListener("hashchange", () => {
    /* El mismo aviso sirve para los dos códigos —contraseña e invitación—:
       lo que hay que comunicar es «llegó uno», y cada pantalla mira el suyo. */
    if (recoger()) window.dispatchEvent(new CustomEvent(RESET_EVENT));
  });
}

export function takeResetToken(): string {
  try {
    const token = sessionStorage.getItem(CLAVE_RESET) ?? "";
    return token;
  } catch {
    return "";
  }
}

export function clearResetToken(): void {
  try { sessionStorage.removeItem(CLAVE_RESET); } catch { /* nada que limpiar */ }
}

export function loadSession(): AccountSession | undefined {
  try {
    const raw = localStorage.getItem(CLAVE_SESION) ?? sessionStorage.getItem(CLAVE_SESION);
    if (!raw) return undefined;
    const sesion = JSON.parse(raw) as AccountSession;
    // Una sesión vencida es peor que ninguna: deja la app creyendo que hay
    // cuenta y fallando en cada petición.
    if (!sesion?.token || (sesion.expiresAt ?? 0) < Date.now()) return undefined;
    return sesion;
  } catch {
    return undefined;
  }
}

/** ¿Hay una sesión guardada a la que se le acabó el plazo? */
export function sesionVencida(): boolean {
  try {
    const raw = localStorage.getItem(CLAVE_SESION) ?? sessionStorage.getItem(CLAVE_SESION);
    return Boolean(raw) && ((JSON.parse(raw!) as AccountSession).expiresAt ?? 0) < Date.now();
  } catch { return false; }
}

export const saveSession = (sesion: AccountSession): void => {
  try {
    if (sesion.remember === false) {
      // Sin recordar: muere con el navegador, y no queda rastro en localStorage.
      localStorage.removeItem(CLAVE_SESION);
      sessionStorage.setItem(CLAVE_SESION, JSON.stringify(sesion));
    } else {
      sessionStorage.removeItem(CLAVE_SESION);
      localStorage.setItem(CLAVE_SESION, JSON.stringify(sesion));
      marcarAparatoConocido();
    }
  } catch { /* sin sitio: se sigue sin sesión guardada */ }
};

/** La sesión sin recordar es solo de esta ventana; la recordada es de todas. */
export const olvidarSesionDeLaVentana = (): void => {
  try { sessionStorage.removeItem(CLAVE_SESION); } catch { /* nada que limpiar */ }
};

export const clearSession = (): void => {
  try { localStorage.removeItem(CLAVE_SESION); sessionStorage.removeItem(CLAVE_SESION); } catch { /* nada que limpiar */ }
};

/* El mensaje que se le puede ENSEÑAR a una persona.
 *
 * `pedir` construye sus fallos con `new Error(...)` y el servidor escribe los
 * suyos para que los lea alguien, así que ésos se muestran tal cual. Todo lo
 * demás —un `TypeError` por iterar un campo ausente, un fallo de red crudo—
 * es del código hablando consigo mismo: en Ajustes › Cuenta llegó a leerse
 * «t is not iterable», con el nombre de variable minificado, como el estado
 * de la cuenta de Gonzalo. El detalle técnico va a la consola, que es donde
 * sirve, y la pantalla dice una frase que alguien escribió.
 *
 * La distinción es por `name`: los nuestros son `Error` a secas; los del
 * motor son `TypeError`, `RangeError` y compañía. */
export function mensajeParaLaPersona(causa: unknown, cuandoNoSeSabe: string): string {
  if (causa instanceof Error && causa.name === "Error" && causa.message) return causa.message;
  console.error("fallo interno, no se enseña", causa);
  return cuandoNoSeSabe;
}

/** Cuánto se espera una respuesta. Sin límite, una conexión que se abre y no
 *  contesta dejaba la app en «Sincronizando» sin subir nada más. Un libro grande
 *  por una señal lenta dispone de más tiempo: 1 s por cada 10 KB. */
const ESPERA_MS = 30_000;
export const limiteDe = (cuerpo: unknown): number => ESPERA_MS + (typeof cuerpo === "string" ? Math.ceil(cuerpo.length / 10) : 0);
const seAgoto = (causa: unknown): boolean => causa instanceof Error && (causa.name === "TimeoutError" || causa.name === "AbortError");
const sinConexion = () => Object.assign(new Error("No hay conexión con tu cuenta en este momento."), { code: "offline" });

/** En la app de escritorio la ventana no tiene API en su propio origen: la
 *  petición la lleva el proceso principal al relay publicado. */
async function enviar(ruta: string, init: RequestInit, token?: string): Promise<Response> {
  const escritorio = window.flowTrackerDesktop?.accountRequest;
  if (escritorio) {
    const r = await escritorio({ path: ruta, method: init.method === "POST" || init.method === "DELETE" ? init.method : "GET", ...(typeof init.body === "string" ? { body: init.body } : {}), ...(token ? { token } : {}) });
    return new Response(r.status === 204 || !r.body ? null : r.body, { status: r.status, headers: { "Content-Type": "application/json" } });
  }
  return fetch(`${base()}${ruta}`, {
    ...init,
    // Un navegador anterior a 2022 no la conoce: ahí sigue sin límite.
    signal: AbortSignal.timeout?.(limiteDe(init.body)),
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers
    }
  });
}

async function pedir<T>(ruta: string, init: RequestInit = {}, token?: string): Promise<T> {
  let response: Response;
  const pedido = Date.now();
  try {
    response = await enviar(ruta, init, token);
    ajustarReloj(response, pedido);
  } catch (causa) {
    /* Con la señal a medias el navegador dice que hay red y la petición muere
       igual. No es un problema de la cuenta: lo registrado está guardado aquí. */
    console.warn("sin respuesta del servidor", causa);
    throw sinConexion();
  }
  if (response.status === 204) return undefined as T;
  /* Un 200 que NO trae JSON no es una respuesta vacía: es que no se habló
     con la API. Devolver `{}` en ese caso hacía que el código siguiera como
     si el servidor hubiera contestado, y el primer `for … of` sobre un campo
     ausente reventaba con «t is not iterable» — un mensaje de JavaScript, con
     el nombre de variable minificado, impreso en Ajustes › Cuenta como el
     estado de su cuenta. Pasa siempre que algo devuelve HTML donde se
     esperaba la API: un portal cautivo, un proxy, o el servidor de vista
     previa que no monta el worker. */
  let cuerpo: unknown;
  try {
    cuerpo = await response.json();
  } catch (causa) {
    // La respuesta empezó y se quedó a medias.
    if (seAgoto(causa)) throw sinConexion();
    throw new Error(response.ok
      /* En palabras de todos los días: «API» no le dice nada a nadie. */
      ? "No se pudo conectar con FlowTracker. Revisa tu internet e inténtalo de nuevo."
      : "No se pudo contactar con el servidor.");
  }
  if (!response.ok) {
    /* El mensaje del servidor es el que se enseña: está escrito para que lo
       lea una persona y traducirlo aquí sólo lo empeoraría. */
    const fallo = (cuerpo as { error?: { message?: string; code?: string; devCode?: string } }).error;
    /* El `code` viaja con el error para que la puerta sepa, por ejemplo, que
       falta confirmar el correo y cambie de pantalla en vez de sólo avisar. */
    throw Object.assign(new Error(fallo?.message ?? "No se pudo contactar con el servidor."), { code: fallo?.code, devCode: fallo?.devCode });
  }
  return cuerpo as T;
}

/** El alta ya no da sesión: devuelve `verify` y el código sale por correo.
 *  (`devCode` sólo existe en el relay de pruebas locales.) */
export const registerAccount = (email: string, password: string, remember = true) =>
  pedir<{ verify?: true; email?: string; devCode?: string }>("/register", { method: "POST", body: JSON.stringify({ email, password, remember }) });

/** El código del correo abre la primera sesión. */
export const verifyEmail = (email: string, code: string, remember = true) =>
  pedir<AccountSession>("/verify", { method: "POST", body: JSON.stringify({ email, code, remember }) })
    .then((sesion) => ({ ...sesion, remember }));

export const resendVerification = (email: string) =>
  pedir<{ ok: true; devCode?: string }>("/verify/resend", { method: "POST", body: JSON.stringify({ email }) });

export const loginAccount = (email: string, password: string, remember = true) =>
  pedir<AccountSession>("/login", { method: "POST", body: JSON.stringify({ email, password, remember }) })
    .then((sesion) => ({ ...sesion, remember }));

export const logoutAccount = (token: string) => pedir<void>("/logout", { method: "POST" }, token);

/** Borrar la cuenta y todo lo suyo del servidor. Pide la contraseña actual. */
export const deleteAccount = (token: string, password: string) =>
  pedir<{ ok: true }>("/me/delete", { method: "POST", body: JSON.stringify({ password }) }, token);

export interface InvitacionPendiente { id: string; profileId: string; label: string; inviteeEmail: string | null; inviteeName: string | null; createdAt: number; expiresAt: number }

/** Las invitaciones que mandaste y siguen vivas. */
export const listInvitations = (token: string) =>
  pedir<{ invitations: InvitacionPendiente[] }>("/invitations", {}, token);

export interface InvitacionRecibida { id: string; label: string; inviterName: string | null; inviterEmail: string | null; inviteeName: string | null; expiresAt: number }

/** Las que esperan a esta cuenta por su correo. El `id` no es el código del enlace. */
export const listReceivedInvitations = (token: string) =>
  pedir<{ invitations: InvitacionRecibida[] }>("/invitations/received", {}, token);

/** Anular una invitación mandada: el enlace deja de servir. */
export const cancelInvitation = (token: string, id: string) =>
  pedir<{ ok: true }>(`/invitations/${encodeURIComponent(id)}`, { method: "DELETE" }, token);

/** El dueño quita de su casa a quien entró por invitación (se nombra por su
 *  lugar en la casa, `HouseInfo.members[].id`). */
export const removeHouseMember = (token: string, profileId: string, memberId: string) =>
  pedir<{ ok: true }>(`/shares/${encodeURIComponent(profileId)}/members/${encodeURIComponent(memberId)}`, { method: "DELETE" }, token);

/** Quien entró por invitación sale de esa casa. */
export const leaveHouse = (token: string, profileId: string) =>
  pedir<{ ok: true }>(`/shares/${encodeURIComponent(profileId)}`, { method: "DELETE" }, token);

/** Cerrar las sesiones de los demás aparatos; la que lo pide sigue abierta. */
export const revokeOtherSessions = (token: string) =>
  pedir<{ ok: true }>("/sessions/revoke-others", { method: "POST", body: "{}" }, token);

/** Un aparato con la sesión abierta en esta cuenta. `id` lo cierra; no sirve
 *  para entrar. */
export interface AparatoConectado { id: string; device: string | null; createdAt: number; lastSeenAt: number; current: boolean }

export const listSessions = (token: string) =>
  pedir<{ sessions: AparatoConectado[] }>("/sessions", {}, token);

export const closeSession = (token: string, id: string) =>
  pedir<{ ok: true }>(`/sessions/${encodeURIComponent(id)}`, { method: "DELETE" }, token);

/** Una copia de cómo estaba un perfil: `dia` la nombra al pedirla, `storedAt`
 *  es cuándo se guardó lo que contiene. */
export interface CopiaAnterior { dia: string; storedAt: number }

export const listCopies = (token: string, profileId: string) =>
  pedir<{ copies: CopiaAnterior[] }>(`/copies/${encodeURIComponent(profileId)}`, {}, token);

export const fetchCopy = (token: string, profileId: string, dia: string) =>
  pedir<{ storedAt: number; document: ProfileDocument }>(`/copies/${encodeURIComponent(profileId)}/${encodeURIComponent(dia)}`, {}, token);

/** Cambiar la contraseña sabiendo la actual. Devuelve una sesión nueva:
 *  el servidor echa a las demás, incluida la que hizo la petición. */
export const changePassword = (token: string, current: string, password: string) =>
  pedir<AccountSession>("/password", { method: "POST", body: JSON.stringify({ current, password }) }, token);

export const requestPasswordReset = (email: string) =>
  pedir<{ ok: true }>("/reset", { method: "POST", body: JSON.stringify({ email, origin: origenDeEnlaces() }) });

export const confirmPasswordReset = (token: string, password: string) =>
  pedir<AccountSession>("/reset/confirm", { method: "POST", body: JSON.stringify({ token, password }) });

// ---- invitar a un espacio compartido (ADR-0010 Enmienda 1) ---------------------

/** El origen de los enlaces que se mandan. La app de escritorio vive en
 *  `flowtracker://`, que nadie más puede abrir: ahí se usa la web. */
const origenDeEnlaces = () => (window.flowTrackerDesktop || !/^https?:$/.test(window.location.protocol) ? __FLOWTRACKER_SYNC_ORIGIN__ : window.location.origin);

export interface Invitacion { token: string; label: string; expiresAt: number; link: string; /** El único correo que puede aceptarla. */ forEmail?: string; emailedTo?: string; emailError?: string }
export interface InvitacionAceptada { profileId: string; label: string; sharedFrom?: string; houseProfileId?: string; memberName?: string }
export interface VistaInvitacion { label: string; inviterName?: string | null; inviterEmail?: string | null; inviteeName?: string | null; inviteeEmail?: string | null; expiresAt: number }
export interface DatosInvitacion { profileId: string; label: string; email?: string; /** `false`: atada al correo, pero la manda quien invita. */ sendEmail?: boolean; inviteeName?: string; inviterName?: string; memberProfileId?: string }

export const createInvitation = (token: string, datos: DatosInvitacion) =>
  pedir<Invitacion>("/invitations", { method: "POST", body: JSON.stringify({ ...datos, origin: origenDeEnlaces() }) }, token);

export const previewInvitation = (invitation: string) =>
  pedir<VistaInvitacion>("/invitations/preview", { method: "POST", body: JSON.stringify({ token: invitation }) });

/** Con el código del enlace, o con el `id` de una que espera a esta cuenta. */
export const acceptInvitation = (token: string, invitation: string | { id: string }, localProfileId?: string, localName?: string) =>
  pedir<InvitacionAceptada>("/invitations/accept", { method: "POST", body: JSON.stringify({ ...(typeof invitation === "string" ? { token: invitation } : { invitationId: invitation.id }), localProfileId, localName }) }, token);

export const invitationLink = (token: string): string =>
  `${origenDeEnlaces()}/#invitacion/${token}`;

/* La invitación espera en `localStorage`, no en `sessionStorage`: entre abrir
   el enlace y aceptarla ahora hay que ir al correo a buscar el código de
   verificación, y en el teléfono eso a veces abre otra pestaña. */
export function takeInvitationToken(): string {
  try { return localStorage.getItem(CLAVE_INVITACION) ?? sessionStorage.getItem(CLAVE_INVITACION) ?? ""; } catch { return ""; }
}
export function clearInvitationToken(): void {
  try { localStorage.removeItem(CLAVE_INVITACION); sessionStorage.removeItem(CLAVE_INVITACION); } catch { /* nada que limpiar */ }
}

/** Qué revisión tiene hoy cada documento en el servidor, sin bajar ninguno. */
export const fetchRevisions = (token: string) => pedir<{ revisions: { profileId: string; revision: number }[] }>("/revisions", {}, token);

export const fetchRemote = (token: string) => pedir<RemoteData>("/data", {}, token);

/** `baseRevision`: la revisión que este aparato leyó; si en el servidor ya hay
    otra, no se escribe y vuelve en `conflicts` (Y4). */
export const pushRemote = (token: string, payload: { registry?: Registry; documents: { profileId: string; document: ProfileDocument; updatedAt: number; baseRevision?: number }[] }) =>
  pedir<{ saved: { profileId: string; revision: number }[]; conflicts?: { profileId: string; revision: number }[] }>("/data", { method: "POST", body: JSON.stringify(payload) }, token);

/** Funde lo remoto con lo local, documento a documento.
 *
 *  Un documento que sólo está en la nube entra tal cual —es un aparato nuevo
 *  bajando lo suyo—. Uno que está en los dos se funde con `mergeDocuments`,
 *  que es la misma regla que ya gobierna el sync entre aparatos: por registro
 *  y por marca de tiempo, sin que gane «el último que habló». */
export function mergeRemoteIntoLocal(
  locales: Map<string, ProfileDocument>,
  remotos: RemoteData["documents"],
  now = Date.now()
): { profileId: string; document: ProfileDocument }[] {
  const salida: { profileId: string; document: ProfileDocument }[] = [];
  for (const remoto of remotos) {
    const local = locales.get(remoto.profileId);
    salida.push({
      profileId: remoto.profileId,
      document: local ? mergeDocuments(local, remoto.document, now) : remoto.document
    });
  }
  return salida;
}

// ---- el buzón de Atajos (ADR-0012) -----------------------------------------------

/** Lo que se sabe de la clave del buzón de esta cuenta. */
export interface EstadoBuzon { active: boolean; createdAt?: number; lastUsedAt?: number | null; categories?: string[]; total?: boolean }

/** La dirección a la que el atajo manda los gastos. En la app de escritorio
 *  es la web publicada, la misma que usan los enlaces de invitación. */
export const direccionDelBuzon = (): string => `${origenDeEnlaces()}/api/sync/v1/capture`;

export const captureKeyStatus = (token: string) => pedir<EstadoBuzon>("/capture-key", {}, token);
export const createCaptureKey = (token: string) => pedir<{ key: string; createdAt: number }>("/capture-key", { method: "POST" }, token);
/* POST «…/delete» y no DELETE: la app de escritorio sólo lleva GET y POST. */
export const deleteCaptureKey = (token: string) => pedir<void>("/capture-key/delete", { method: "POST" }, token);
export const setCaptureCategories = (token: string, categories: string[]) =>
  pedir<void>("/capture-key/categories", { method: "POST", body: JSON.stringify({ categories }) }, token);
/** Encender o apagar el total del mes que muestra el atajo (ADR-0012, 13). */
export const setCaptureTotal = (token: string, activo: boolean, resumen?: ResumenDelMes) =>
  pedir<void>("/capture-key/total", { method: "POST", body: JSON.stringify({ activo, resumen }) }, token);
/** Lo que va del mes. El servidor lo guarda sólo si el total está encendido. */
export const setCaptureSummary = (token: string, resumen: ResumenDelMes) =>
  pedir<void>("/capture-key/summary", { method: "POST", body: JSON.stringify({ resumen }) }, token);
export const fetchCaptures = (token: string) => pedir<unknown>("/captures", {}, token);
export const discardCapture = (token: string, id: string) =>
  pedir<void>(`/captures/${encodeURIComponent(id)}/delete`, { method: "POST" }, token);

// ---- avisos con la app cerrada (ADR-0015) ------------------------------------------

export interface AparatoConAvisos { endpoint: string; p256dh: string; auth: string }

export const fetchPushKey = (token: string) => pedir<{ publicKey: string }>("/push", {}, token);
/** `confirm`: manda en el momento un aviso que confirma que todo funciona. */
export const registerPush = (token: string, aparato: AparatoConAvisos, confirm = false) =>
  pedir<void>("/push", { method: "POST", body: JSON.stringify({ ...aparato, confirm }) }, token);
export const deletePush = (token: string, endpoint: string) =>
  pedir<void>("/push/delete", { method: "POST", body: JSON.stringify({ endpoint }) }, token);
/** `stored: false`: ningún aparato de la cuenta tiene avisos y no se guardó. */
export const pushAgenda = (token: string, items: AvisoDePago[]) =>
  pedir<{ stored: boolean }>("/push/agenda", { method: "POST", body: JSON.stringify({ items }) }, token);
