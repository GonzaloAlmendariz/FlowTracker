/* Web Push con WebCrypto, sin dependencias: cifrar el aviso para un aparato
 * (RFC 8291, aes128gcm) y firmar la petición (VAPID, RFC 8292). El servicio de
 * avisos (Apple, Google, Mozilla o Microsoft) lo entrega y no puede leerlo. */
import { base64UrlToBytes, bytesToBase64Url } from "./util.js";

const enc = new TextEncoder();
const CURVA = { name: "ECDH", namedCurve: "P-256" };
const FIRMA = { name: "ECDSA", namedCurve: "P-256" };

const unir = (...partes) => {
  const salida = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let en = 0;
  for (const parte of partes) { salida.set(parte, en); en += parte.length; }
  return salida;
};

const hkdf = async (salt, secreto, info, largo) => {
  const clave = await crypto.subtle.importKey("raw", secreto, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, clave, largo * 8));
};

/** Los servicios de avisos de los navegadores. El aparato dice a qué dirección
 *  mandarle, y el servidor sólo escribe en éstas: si no, cualquiera con cuenta
 *  podría hacer que llamara a otra parte. */
const SERVICIOS = [/^web\.push\.apple\.com$/, /\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

export function direccionValida(endpoint, env = {}) {
  if (typeof endpoint !== "string" || endpoint.length > 1024) return false;
  let url;
  try { url = new URL(endpoint); } catch { return false; }
  // El relay de pruebas locales, el mismo que devuelve los códigos del correo.
  if (env.ACCOUNT_DEV_CODES === "1" && url.hostname === "127.0.0.1") return true;
  return url.protocol === "https:" && !url.port && !url.username && SERVICIOS.some((s) => s.test(url.hostname));
}

/** ¿Tienen forma de claves de un aparato? */
export function clavesValidas(p256dh, auth) {
  try {
    const publica = base64UrlToBytes(p256dh);
    return publica.length === 65 && publica[0] === 4 && base64UrlToBytes(auth).length === 16;
  } catch { return false; }
}

export async function crearLlaves() {
  const par = await crypto.subtle.generateKey(FIRMA, true, ["sign", "verify"]);
  return {
    publicKey: bytesToBase64Url(new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey))),
    privateJwk: JSON.stringify(await crypto.subtle.exportKey("jwk", par.privateKey))
  };
}

/** `prueba` fija la sal y el par efímero, sólo para el ejemplo del RFC. */
export async function cifrar(texto, { p256dh, auth }, prueba) {
  const delAparato = base64UrlToBytes(p256dh);
  const salt = prueba?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const par = prueba?.par ?? await crypto.subtle.generateKey(CURVA, true, ["deriveBits"]);
  const publica = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const compartido = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "ECDH", public: await crypto.subtle.importKey("raw", delAparato, CURVA, false, []) }, par.privateKey, 256));
  const ikm = await hkdf(base64UrlToBytes(auth), compartido, unir(enc.encode("WebPush: info\0"), delAparato, publica), 32);
  const clave = await crypto.subtle.importKey("raw", await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  // Un solo registro: el 2 final dice que es el último.
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, clave, unir(enc.encode(texto), Uint8Array.of(2))));
  return unir(salt, Uint8Array.of(0, 0, 16, 0, publica.length), publica, cifrado);
}

/* Apple pide no renovar la firma más de una vez por hora: se guarda mientras
   viva este Worker. */
const FIRMA_DURA_MS = 12 * 3_600_000;
const firmas = new Map();

export async function autorizacion(endpoint, llaves, contacto, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const clave = `${llaves.publicKey}|${aud}|${contacto}`;
  const previa = firmas.get(clave);
  if (previa && previa.vence - now > 3_600_000 && previa.vence - now <= FIRMA_DURA_MS) return previa.valor;
  const vence = now + FIRMA_DURA_MS;
  const parte = (valor) => bytesToBase64Url(enc.encode(JSON.stringify(valor)));
  const cuerpo = `${parte({ typ: "JWT", alg: "ES256" })}.${parte({ aud, exp: Math.floor(vence / 1000), sub: contacto })}`;
  const privada = await crypto.subtle.importKey("jwk", JSON.parse(llaves.privateJwk), FIRMA, false, ["sign"]);
  const firma = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privada, enc.encode(cuerpo)));
  const valor = `vapid t=${cuerpo}.${bytesToBase64Url(firma)}, k=${llaves.publicKey}`;
  firmas.set(clave, { valor, vence });
  return valor;
}

/** Manda un aviso a un aparato. Devuelve el estado que contestó el servicio, o
 *  0 si no contestó. */
export async function enviarA(aparato, mensaje, llaves, { ttl, urgency = "normal", now = Date.now() }) {
  try {
    const respuesta = await fetch(aparato.endpoint, {
      method: "POST",
      headers: {
        Authorization: await autorizacion(aparato.endpoint, llaves, aparato.origin, now),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(ttl),
        Urgency: urgency
      },
      body: await cifrar(JSON.stringify(mensaje), aparato),
      signal: AbortSignal.timeout(10_000)
    });
    if (!respuesta.ok) console.error("aviso rechazado", respuesta.status, new URL(aparato.endpoint).hostname, (await respuesta.text()).slice(0, 200));
    return respuesta.status;
  } catch (error) {
    console.error("aviso sin respuesta", error?.message);
    return 0;
  }
}
