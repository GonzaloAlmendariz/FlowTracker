/* Lo que el relay rechazó al subir (Y1).
 *
 * `engine.run()` devuelve los eventos rechazados, pero nadie los miraba: el
 * libro dejaba de subir y la pantalla seguía diciendo «Cambios al día». Esto
 * convierte los rechazos en una frase para la persona; `null` si todo entró. */
import type { SyncRunResult } from "../collaboration/syncEngine";

const MOTIVOS: Record<string, string> = {
  "payload-too-large": "El libro es demasiado grande para enviarlo de una vez.",
  "sequence-gap": "La cadena de cambios de este aparato quedó incompleta.",
  "device-sequence-fork": "Este aparato envió dos cambios con el mismo número (¿dos pestañas a la vez?).",
  "broken-device-chain": "La cadena de cambios de este aparato no coincide con la del servidor.",
  "stale-key": "Este aparato usa una clave del espacio que ya cambió.",
  "content-hash-mismatch": "Un cambio llegó dañado al servidor."
};

export function motivoDeRechazo(result: Pick<SyncRunResult, "pushRejected">): string | null {
  if (!result.pushRejected.length) return null;
  const codigos = [...new Set(result.pushRejected.map((r) => r.code))];
  const frases = codigos.map((codigo) => MOTIVOS[codigo] ?? `El servidor rechazó un cambio (${codigo}).`);
  return `No se pudo subir lo de este aparato: ${frases.join(" ")} Lo registrado sigue aquí.`;
}

/** El «al día» dice la verdad: si quedaron cambios de otro aparato esperando
    (reloj adelantado, un eslabón que aún no llega), se nombran (Y2). */
export function mensajeAlDia(base: string, enEspera: number): string {
  if (!enEspera) return base;
  const cuantos = enEspera === 1 ? "1 cambio de otro aparato espera" : `${enEspera} cambios de otro aparato esperan`;
  return `${base} ${cuantos} para entrar (¿su reloj está adelantado?); se reintenta solo.`;
}
