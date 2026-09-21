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
}

export interface RemoteData {
  registry: Registry | null;
  documents: { profileId: string; document: ProfileDocument; updatedAt: number; revision: number }[];
}

const base = () => `${window.location.origin}/api/sync/v1/accounts`;

export function loadSession(): AccountSession | undefined {
  try {
    const raw = localStorage.getItem(CLAVE_SESION);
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
  try { localStorage.setItem(CLAVE_SESION, JSON.stringify(sesion)); } catch { /* sin sitio: se sigue sin sesión guardada */ }
};

export const clearSession = (): void => {
  try { localStorage.removeItem(CLAVE_SESION); } catch { /* nada que limpiar */ }
};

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
  const cuerpo = await response.json().catch(() => ({}));
  if (!response.ok) {
    /* El mensaje del servidor es el que se enseña: está escrito para que lo
       lea una persona y traducirlo aquí sólo lo empeoraría. */
    throw new Error((cuerpo as { error?: { message?: string } }).error?.message ?? "No se pudo contactar con el servidor.");
  }
  return cuerpo as T;
}

export const registerAccount = (email: string, password: string) =>
  pedir<AccountSession & { existing?: boolean }>("/register", { method: "POST", body: JSON.stringify({ email, password }) });

export const loginAccount = (email: string, password: string) =>
  pedir<AccountSession>("/login", { method: "POST", body: JSON.stringify({ email, password }) });

export const logoutAccount = (token: string) => pedir<void>("/logout", { method: "POST" }, token);

export const requestPasswordReset = (email: string) =>
  pedir<{ ok: true }>("/reset", { method: "POST", body: JSON.stringify({ email, origin: window.location.origin }) });

export const confirmPasswordReset = (token: string, password: string) =>
  pedir<AccountSession>("/reset/confirm", { method: "POST", body: JSON.stringify({ token, password }) });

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
