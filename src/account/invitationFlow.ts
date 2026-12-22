/* Canjear una invitación abierta con la sesión ya iniciada.
 *
 * Vive aparte de `Root` para poder probar el orden de los pasos sin montar
 * React. */
import type { VistaInvitacion } from "./session";

export interface PasosInvitacion {
  ver(codigo: string): Promise<VistaInvitacion>;
  confirmar(vista: VistaInvitacion): Promise<boolean>;
  aceptar(codigo: string): Promise<string>;
  avisar(mensaje: string, tono?: "error", entrar?: boolean): void;
  fallo(causa: unknown): string;
  limpiar(): void;
}

export type ResultadoInvitacion = "aceptada" | "rechazada" | "fallida";

/** La misma pregunta para una que esperaba a esta cuenta en el servidor: ya se
 *  sabe quién la manda, así que no hay código que leer ni que limpiar. */
export async function responderRecibida(vista: VistaInvitacion, pasos: Pick<PasosInvitacion, "confirmar" | "avisar" | "fallo"> & { aceptar(): Promise<string>; luego(): void }): Promise<ResultadoInvitacion> {
  try {
    if (!(await pasos.confirmar(vista))) { pasos.luego(); return "rechazada"; }
    const nombre = await pasos.aceptar();
    pasos.avisar(`Ya formas parte de ${nombre}.`, undefined, true);
    return "aceptada";
  } catch (causa) {
    pasos.avisar(pasos.fallo(causa), "error");
    return "fallida";
  }
}

/** Antes se aceptaba sola: abrir un enlace con la sesión iniciada sumaba a la
 *  persona a un espacio ajeno y le daba a quien invitó su correo, su nombre y
 *  su foto sin que lo dijera. Ahora se ve primero (quién invita y a qué), se
 *  pregunta, y sólo con un sí se acepta. El código se limpia pase lo que pase:
 *  si no, un enlace vencido reintentaría en cada arranque. */
export async function canjearInvitacion(codigo: string, pasos: PasosInvitacion): Promise<ResultadoInvitacion> {
  try {
    const vista = await pasos.ver(codigo);
    if (!(await pasos.confirmar(vista))) return "rechazada";
    const nombre = await pasos.aceptar(codigo);
    pasos.avisar(`Ya formas parte de ${nombre}.`, undefined, true);
    return "aceptada";
  } catch (causa) {
    pasos.avisar(pasos.fallo(causa), "error");
    return "fallida";
  } finally {
    pasos.limpiar();
  }
}
