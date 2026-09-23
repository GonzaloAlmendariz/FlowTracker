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

import type { ProfileDocument, Registry } from "../data/model";
import { mergeDocuments } from "../sync/merge";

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

const recogerUno = (patron: RegExp, clave: string, destino: string): boolean => {
  const m = patron.exec(window.location.hash);
  if (!m) return false;
  try { sessionStorage.setItem(clave, m[1]); } catch { /* sin sitio: se pierde el código y se pide otro */ }
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${destino}`);
  return true;
};

const recoger = (): boolean =>
  recogerUno(/#cuenta\/nueva-clave\/([A-Za-z0-9_-]+)/, CLAVE_RESET, "#settings/cuenta")
  /* La invitación viaja por el mismo camino y tropieza con la misma piedra:
     el hash no es una ruta de la app, así que si no se recoge al arrancar el
     enrutador lo descarta y el enlace parece no hacer nada. */
  || recogerUno(/#invitacion\/([A-Za-z0-9_-]+)/, CLAVE_INVITACION, "#settings/perfiles");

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

export const saveSession = (sesion: AccountSession): void => {
  try {
    if (sesion.remember === false) {
      // Sin recordar: muere con el navegador, y no queda rastro en localStorage.
      localStorage.removeItem(CLAVE_SESION);
      sessionStorage.setItem(CLAVE_SESION, JSON.stringify(sesion));
    } else {
      sessionStorage.removeItem(CLAVE_SESION);
      localStorage.setItem(CLAVE_SESION, JSON.stringify(sesion));
    }
  } catch { /* sin sitio: se sigue sin sesión guardada */ }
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

async function pedir<T>(ruta: string, init: RequestInit = {}, token?: string): Promise<T> {
  const response = await fetch(`${base()}${ruta}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers
    }
  });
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
  } catch {
    throw new Error(response.ok
      ? "No se pudo contactar con el servidor: la respuesta no vino de la API."
      : "No se pudo contactar con el servidor.");
  }
  if (!response.ok) {
    /* El mensaje del servidor es el que se enseña: está escrito para que lo
       lea una persona y traducirlo aquí sólo lo empeoraría. */
    throw new Error((cuerpo as { error?: { message?: string } }).error?.message ?? "No se pudo contactar con el servidor.");
  }
  return cuerpo as T;
}

export const registerAccount = (email: string, password: string, remember = true) =>
  pedir<AccountSession & { existing?: boolean }>("/register", { method: "POST", body: JSON.stringify({ email, password, remember }) })
    .then((sesion) => ({ ...sesion, remember }));

export const loginAccount = (email: string, password: string, remember = true) =>
  pedir<AccountSession>("/login", { method: "POST", body: JSON.stringify({ email, password, remember }) })
    .then((sesion) => ({ ...sesion, remember }));

export const logoutAccount = (token: string) => pedir<void>("/logout", { method: "POST" }, token);

/** Cambiar la contraseña sabiendo la actual. Devuelve una sesión nueva:
 *  el servidor echa a las demás, incluida la que hizo la petición. */
export const changePassword = (token: string, current: string, password: string) =>
  pedir<AccountSession>("/password", { method: "POST", body: JSON.stringify({ current, password }) }, token);

export const requestPasswordReset = (email: string) =>
  pedir<{ ok: true }>("/reset", { method: "POST", body: JSON.stringify({ email, origin: window.location.origin }) });

export const confirmPasswordReset = (token: string, password: string) =>
  pedir<AccountSession>("/reset/confirm", { method: "POST", body: JSON.stringify({ token, password }) });

// ---- invitar a un espacio compartido (ADR-0010 Enmienda 1) ---------------------

export interface Invitacion { token: string; label: string; expiresAt: number }
export interface InvitacionAceptada { profileId: string; label: string; sharedFrom?: string }

export const createInvitation = (token: string, profileId: string, label: string) =>
  pedir<Invitacion>("/invitations", { method: "POST", body: JSON.stringify({ profileId, label }) }, token);

export const acceptInvitation = (token: string, invitation: string) =>
  pedir<InvitacionAceptada>("/invitations/accept", { method: "POST", body: JSON.stringify({ token: invitation }) }, token);

export const invitationLink = (token: string): string =>
  `${window.location.origin}/#invitacion/${token}`;

export function takeInvitationToken(): string {
  try { return sessionStorage.getItem(CLAVE_INVITACION) ?? ""; } catch { return ""; }
}
export function clearInvitationToken(): void {
  try { sessionStorage.removeItem(CLAVE_INVITACION); } catch { /* nada que limpiar */ }
}

export const fetchRemote = (token: string) => pedir<RemoteData>("/data", {}, token);

export const pushRemote = (token: string, payload: { registry: Registry; documents: { profileId: string; document: ProfileDocument; updatedAt: number }[] }) =>
  pedir<{ saved: { profileId: string; revision: number }[] }>("/data", { method: "POST", body: JSON.stringify(payload) }, token);

/** Funde lo remoto con lo local, documento a documento.
 *
 *  Un documento que sólo está en la nube entra tal cual —es un aparato nuevo
 *  bajando lo suyo—. Uno que está en los dos se funde con `mergeDocuments`,
 *  que es la misma regla que ya gobierna el sync entre aparatos: por registro
 *  y por marca de tiempo, sin que gane «el último que habló». */
export function mergeRemoteIntoLocal(
  locales: Map<string, ProfileDocument>,
  remotos: RemoteData["documents"]
): { profileId: string; document: ProfileDocument }[] {
  const salida: { profileId: string; document: ProfileDocument }[] = [];
  for (const remoto of remotos) {
    const local = locales.get(remoto.profileId);
    salida.push({
      profileId: remoto.profileId,
      document: local ? mergeDocuments(local, remoto.document) : remoto.document
    });
  }
  return salida;
}
