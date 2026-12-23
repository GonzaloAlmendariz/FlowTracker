/* Los dos códigos que se pasan de mano en mano.
 *
 * El intercambio va por copiar y pegar, no por el relay, y es una decisión de
 * alcance: añadir endpoints de handshake al Worker es el coste grande de esta
 * función, y no hace falta para dos personas que se ven todos los días.
 *
 * Qué lleva cada uno, que es lo que importa:
 *   · el código de PETICIÓN sólo tiene mitades públicas —la identidad de quien
 *     entra y sus claves públicas—; su propia forma impide que se le cuele un
 *     secreto por descuido (`JoinOffer`).
 *   · el código de RESPUESTA lleva la clave del espacio SELLADA contra el
 *     dispositivo que pidió entrar, y los tokens del relay cifrados bajo esa
 *     misma clave. Interceptarlo no sirve: sin la clave privada de ese
 *     teléfono, que nunca salió de él, no se abre nada.
 */

import { base64UrlToBytes, bytesToBase64Url, text, utf8 } from "../../collaboration/encoding";
import type { HouseholdGrantEnvelope, HouseholdJoinCode } from "./types";

const comprimir = async (bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> => {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

const descomprimir = async (bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> => {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

/** El prefijo no es decoración: distingue de un vistazo el código que se pide
 *  del que se devuelve, y evita que alguien pegue uno donde va el otro. */
const PREFIJO_PETICION = "casa1.";
const PREFIJO_RESPUESTA = "casa2.";

const codificar = async (prefijo: string, valor: unknown): Promise<string> =>
  prefijo + bytesToBase64Url(await comprimir(utf8(JSON.stringify(valor))));

const decodificar = async <T>(prefijo: string, valor: string, queEs: string): Promise<T> => {
  const limpio = valor.trim();
  if (!limpio.startsWith(prefijo)) {
    throw new Error(`El texto no es ${queEs}. Revisa que hayas copiado el código completo.`);
  }
  try {
    return JSON.parse(text(await descomprimir(base64UrlToBytes(limpio.slice(prefijo.length))))) as T;
  } catch {
    throw new Error(`El código está incompleto o cambió al copiarlo.`);
  }
};

export const encodeJoinCode = (code: HouseholdJoinCode): Promise<string> => codificar(PREFIJO_PETICION, code);
export const encodeGrantCode = (envelope: HouseholdGrantEnvelope): Promise<string> => codificar(PREFIJO_RESPUESTA, envelope);

export async function decodeJoinCode(value: string): Promise<HouseholdJoinCode> {
  const code = await decodificar<HouseholdJoinCode>(PREFIJO_PETICION, value, "un código de acceso a la casa");
  if (code.protocol !== 1 || !code.request?.offer?.person?.id || !code.request.offer.device?.encryptionPublicKey) {
    throw new Error("El código de acceso está incompleto.");
  }
  return code;
}

export async function decodeGrantCode(value: string): Promise<HouseholdGrantEnvelope> {
  const envelope = await decodificar<HouseholdGrantEnvelope>(PREFIJO_RESPUESTA, value, "un código de respuesta de la casa");
  if (!envelope.grant?.workspaceId || !envelope.grant.sealedKey || !envelope.sealedCapabilities || !envelope.sharedProfileId) {
    throw new Error("El código de respuesta está incompleto.");
  }
  return envelope;
}

export const looksLikeJoinCode = (value: string): boolean => value.trim().startsWith(PREFIJO_PETICION);
export const looksLikeGrantCode = (value: string): boolean => value.trim().startsWith(PREFIJO_RESPUESTA);
