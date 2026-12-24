/* Lo que la puerta necesita saber de ESTE aparato (2026-12-21).
 *
 * En el iPhone, Safari y la app de la pantalla de inicio no comparten nada: ni
 * sesión, ni invitación, ni lo escrito a medias. Aquí se decide si toca
 * ofrecer la instalación, si esta persona ya entró alguna vez y si quedó un
 * código de verificación por escribir. */

import { CLAVE_DUENO } from "./localWipe";

export interface Ventana { userAgent: string; platform?: string; maxTouchPoints?: number; standalone?: boolean }

const ventana = (): Ventana => {
  const nav = (typeof navigator === "undefined" ? { userAgent: "" } : navigator) as Navigator & { standalone?: boolean };
  const enModoApp = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches;
  return { userAgent: nav.userAgent ?? "", platform: nav.platform, maxTouchPoints: nav.maxTouchPoints, standalone: nav.standalone === true || enModoApp };
};

/** ¿Está abierta desde su ícono y no dentro del navegador? */
export const abiertaComoApp = (v: Ventana = ventana()): boolean => v.standalone === true;

/** iPhone o iPad en Safari, que es donde "Agregar a pantalla de inicio" sigue
 *  los pasos que se escriben. El iPad se presenta como Mac con pantalla táctil;
 *  Chrome y los navegadores de otras apps en iOS se nombran aparte. */
export const puedeInstalarEnIphone = (v: Ventana = ventana()): boolean => {
  if (abiertaComoApp(v)) return false;
  const esIos = /iPhone|iPod|iPad/.test(v.userAgent) || (v.platform === "MacIntel" && (v.maxTouchPoints ?? 0) > 1);
  return esIos && /Safari\//.test(v.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|DuckDuckGo|FBAN|FBAV|Instagram/.test(v.userAgent);
};

/** «iPhone», «iPad» o «aparato»: solo lo que se sabe con certeza. */
export const nombreDelAparato = (conEste = false, v: Ventana = ventana()): string => {
  const nombre = /iPhone|iPod/.test(v.userAgent) ? "iPhone"
    : /iPad/.test(v.userAgent) || (v.platform === "MacIntel" && (v.maxTouchPoints ?? 0) > 1) ? "iPad" : "aparato";
  return conEste ? `este ${nombre}` : nombre;
};

/* Fuera del prefijo `flowtracker.` a propósito: cerrar sesión borra lo de la
   cuenta, y esto no es de la cuenta, sólo dice que aquí ya entró alguien. */
const CLAVE_CONOCIDO = "flowtracker-device.known";

export function marcarAparatoConocido(): void {
  try { localStorage.setItem(CLAVE_CONOCIDO, "1"); } catch { /* sin sitio: la próxima vez se ofrecerá crear la cuenta */ }
}

export function aparatoConocido(): boolean {
  try { return localStorage.getItem(CLAVE_CONOCIDO) != null || localStorage.getItem(CLAVE_DUENO) != null; } catch { return true; }
}

/* El código de verificación por escribir. Al ir al correo a buscarlo, iOS puede
   cerrar la app: volvía a la pantalla de entrada, con el correo en blanco y el
   código sin dónde ponerse. Se guarda el correo, nunca la contraseña, y dura lo
   mismo que el código en el servidor (`VERIFY_MINUTES`). */
const CLAVE_VERIFICANDO = "flowtracker.v3.account.verifying";
export const MINUTOS_DEL_CODIGO = 15;

export interface VerificacionPendiente { email: string; remember: boolean }

export function guardarVerificacion(pendiente: VerificacionPendiente, ahora = Date.now()): void {
  try {
    localStorage.setItem(CLAVE_VERIFICANDO, JSON.stringify({ email: pendiente.email.trim(), remember: pendiente.remember, expiresAt: ahora + MINUTOS_DEL_CODIGO * 60_000 }));
  } catch { /* sin sitio: funciona como antes, sólo mientras la app siga abierta */ }
}

export function verificacionPendiente(ahora = Date.now()): VerificacionPendiente | null {
  try {
    const dato = JSON.parse(localStorage.getItem(CLAVE_VERIFICANDO) ?? "null") as { email?: unknown; remember?: unknown; expiresAt?: unknown } | null;
    if (!dato || typeof dato.email !== "string" || !dato.email || typeof dato.expiresAt !== "number") return null;
    if (dato.expiresAt <= ahora) { olvidarVerificacion(); return null; }
    return { email: dato.email, remember: dato.remember !== false };
  } catch { return null; }
}

export function olvidarVerificacion(): void {
  try { localStorage.removeItem(CLAVE_VERIFICANDO); } catch { /* nada que limpiar */ }
}
