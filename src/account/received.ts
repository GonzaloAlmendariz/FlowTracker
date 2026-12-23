/* Las invitaciones que esperan a esta cuenta en el servidor.
 *
 * Quien abre el enlace en Safari y luego instala la app la perdía: son dos
 * almacenes distintos. Con entrar con el correo invitado, la app la encuentra.
 * "Ahora no" se recuerda en este aparato y no vuelve a interrumpir; la
 * invitación sigue en Ajustes › Perfiles hasta que venza. */
import type { InvitacionRecibida } from "./session";

const CLAVE_LUEGO = "flowtracker.v3.account.invitations-later";

export function invitacionesParaLuego(): string[] {
  try {
    const lista: unknown = JSON.parse(localStorage.getItem(CLAVE_LUEGO) ?? "[]");
    return Array.isArray(lista) ? lista.filter((id): id is string => typeof id === "string") : [];
  } catch { return []; }
}

export function dejarParaLuego(id: string): void {
  try { localStorage.setItem(CLAVE_LUEGO, JSON.stringify([...invitacionesParaLuego().filter((otra) => otra !== id), id].slice(-20))); } catch { /* se volverá a preguntar */ }
}

/** La que toca preguntar ahora, si hay alguna. */
export const invitacionPorPreguntar = (recibidas: InvitacionRecibida[], luego: string[], ahora = Date.now()): InvitacionRecibida | undefined =>
  recibidas.find((inv) => inv.expiresAt > ahora && !luego.includes(inv.id));
