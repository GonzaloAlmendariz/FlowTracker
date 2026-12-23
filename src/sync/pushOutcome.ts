/* Lo que el relay rechazó al subir (Y1).
 *
 * `engine.run()` devuelve los eventos rechazados, pero nadie los miraba: el
 * libro dejaba de subir y la pantalla seguía diciendo «Cambios al día». Esto
 * convierte los rechazos en una frase para la persona; `null` si todo entró. */
import type { SyncRunResult } from "../collaboration/syncEngine";

const MOTIVOS: Record<string, string> = {
  "payload-too-large": "El perfil es demasiado grande para enviarlo.",
  "sequence-gap": "Los cambios de este aparato están incompletos.",
  "device-sequence-fork": "Este aparato envió dos veces el mismo cambio. Ocurre con dos pestañas abiertas.",
  "broken-device-chain": "Los cambios de este aparato no coinciden con los del servidor.",
  "stale-key": "Este aparato usa una clave anterior.",
  "content-hash-mismatch": "Un cambio llegó dañado al servidor."
};

export function motivoDeRechazo(result: Pick<SyncRunResult, "pushRejected">): string | null {
  if (!result.pushRejected.length) return null;
  const codigos = [...new Set(result.pushRejected.map((r) => r.code))];
  const frases = codigos.map((codigo) => MOTIVOS[codigo] ?? `El servidor rechazó un cambio (${codigo}).`);
  return `No se pudieron enviar los cambios de este aparato: ${frases.join(" ")} Los registros se conservan aquí.`;
}

/** El «al día» dice la verdad: si quedaron cambios de otro aparato esperando
    (reloj adelantado, un eslabón que aún no llega), se nombran (Y2). */
export function mensajeAlDia(base: string, enEspera: number): string {
  if (!enEspera) return base;
  const cuantos = enEspera === 1 ? "1 cambio de otro aparato espera" : `${enEspera} cambios de otro aparato esperan`;
  return `${base} ${cuantos} para aplicarse. Se reintenta de forma automática.`;
}
