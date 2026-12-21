/* Cuentas: identidad, sesiones y reposición de contraseña (ADR-0010).
 *
 * Lo que este módulo NO hace, y es deliberado: guardar la contraseña. Guarda
 * un verificador derivado con PBKDF2-SHA256, su sal y las iteraciones usadas.
 * Las iteraciones van en la fila y no en una constante para poder subir el
 * coste el día que haga falta sin invalidar lo ya guardado.
 *
 * Y lo que tampoco hace: contar intentos por IP. Una IP compartida castigaría
 * a inocentes y no protege la cuenta que se quiere proteger; el contador va
 * por correo.
 */

import { bytesToBase64Url, base64UrlToBytes, secureEqual } from "./util.js";

export const PBKDF2_ITERATIONS = 210_000;
/* Cloudflare Workers RECHAZA un `deriveBits` con más de 100 000 iteraciones:
   «Pbkdf2 failed: iteration counts above 100000 are not supported». No es una
   recomendación, es un error, y sólo aparece en el borde —`wrangler dev
   --local` no lo aplica, así que las 18 pruebas del relay y el e2e completo
   pasaban en verde mientras el alta devolvía 500 en producción.

   El coste declarado en ADR-0010 no baja por un límite de la plataforma: se
   satisface en tramos encadenados, cada uno dentro de lo permitido, pasando
   la salida de uno como entrada del siguiente. El trabajo que tiene que hacer
   quien ataque sigue siendo la suma de los tramos. Las iteraciones TOTALES se
   siguen guardando en la fila, así que verificar reproduce el mismo troceado
   y una cuenta creada con otro coste se sigue validando. */
const PBKDF2_MAX_POR_TRAMO = 100_000;
const SESSION_DAYS = 45;
/* «Recordarme y no cerrar sesión» (Gonzalo, antes del deploy): una sesión
   recordada dura un año; una que no, un día —y el aparato la guarda sólo
   mientras el navegador siga abierto—. */
const REMEMBERED_DAYS = 365;
const UNREMEMBERED_DAYS = 1;
const RESET_MINUTES = 30;
export const MAX_FAILURES = 8;
export const BLOCK_MINUTES = 15;

const randomToken = (bytes = 32) => bytesToBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));

/** El correo es la identidad, así que sólo puede haber una forma de escribirlo. */
export const normalizeEmail = (value) => String(value ?? "").trim().toLocaleLowerCase("en-US");

export const emailIsValid = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) && value.length <= 254;

/** Ocho caracteres es poco, y por eso el verificador es caro y hay bloqueo por
 *  intentos. Pedir símbolos obligatorios empuja a la gente a `Password1!`, que
 *  es peor que una frase larga. */
export const passwordIsValid = (value) => typeof value === "string" && value.length >= 8 && value.length <= 400;

/* Las que prueba primero quien adivina: las más repetidas en filtraciones
   públicas, sus versiones en castellano y el nombre de la app. Se comparan sin
   mayúsculas y sin lo que se suele pegar al final («Contraseña123!»). */
const COMUNES = new Set(["password", "passw0rd", "contrasena", "contraseña", "clave", "miclave", "clavesecreta", "secreto", "qwerty", "qwertyuiop", "asdfghjkl", "qazwsx", "qazwsxedc", "iloveyou", "teamo", "tequiero", "bienvenido", "bienvenida", "welcome", "admin", "administrador", "usuario", "futbol", "football", "baseball", "princesa", "princess", "superman", "batman", "pokemon", "dragon", "monkey", "sunshine", "whatever", "letmein", "abcdefgh", "abcdefghi", "peru", "perulima", "lima", "alianzalima", "alianza", "universitario", "flowtracker", "flow", "tracker", "casita"]);

const esFila = (texto) => {
  // Todo igual, o de uno en uno para arriba o para abajo: 11111111, 12345678, abcdefgh, 98765432.
  const pasos = new Set([...texto].slice(1).map((c, i) => c.charCodeAt(0) - texto.charCodeAt(i)));
  return pasos.size === 1 && [0, 1, -1].includes([...pasos][0]);
};

/** Qué tiene de malo una contraseña NUEVA, dicho para la persona; `null` si
 *  sirve. Sólo al elegirla: quien ya tiene una corta o común sigue entrando. */
export function passwordProblem(value, email = "") {
  if (!passwordIsValid(value)) return "La contraseña necesita al menos 8 caracteres.";
  const texto = value.normalize("NFC").toLocaleLowerCase("es-PE").trim();
  const base = texto.replace(/[\d\W_]+$/u, "").replace(/^[\d\W_]+/u, "");
  const usuario = String(email).split("@")[0].toLocaleLowerCase("es-PE");
  const facil = "Esa contraseña es fácil de adivinar. Prueba con tres o cuatro palabras que no vayan juntas.";
  if (/^\d+$/.test(texto) && texto.length < 12) return facil;
  if (esFila(texto) || new Set(texto).size < 4 || /^(?:1234567890?|0123456789|0987654321)+\d*$/.test(texto)) return facil;
  if (COMUNES.has(texto) || (texto.length < 16 && COMUNES.has(base))) return facil;
  if (texto === email.toLocaleLowerCase("es-PE") || (usuario.length >= 4 && (base === usuario || texto === usuario))) return "La contraseña no puede ser tu propio correo.";
  return null;
}

/** De qué aparato viene una sesión, en palabras y sin más detalle que ése: es
 *  lo que Ajustes muestra para reconocer el teléfono perdido. */
export function deviceLabel(userAgent) {
  const ua = String(userAgent ?? "");
  const sistema = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android"
    : /Macintosh|Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux|CrOS/.test(ua) ? "Computadora" : null;
  if (!sistema) return null;
  if (/Electron\//.test(ua)) return `App de ${sistema}`;
  const navegador = /Edg(?:A|iOS)?\//.test(ua) ? "Edge" : /Firefox\/|FxiOS\//.test(ua) ? "Firefox" : /Chrome\/|CriOS\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  return navegador ? `${sistema}, ${navegador}` : sistema;
}

export async function derivePassword(password, saltB64, iterations) {
  const salt = saltB64 ? base64UrlToBytes(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const rounds = iterations ?? PBKDF2_ITERATIONS;
  let material = new TextEncoder().encode(password);
  for (let restantes = rounds; restantes > 0; restantes -= PBKDF2_MAX_POR_TRAMO) {
    const tramo = Math.min(restantes, PBKDF2_MAX_POR_TRAMO);
    const key = await crypto.subtle.importKey("raw", material, "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: tramo }, key, 256);
    material = new Uint8Array(bits);
  }
  return { hash: bytesToBase64Url(material), salt: bytesToBase64Url(salt), iterations: rounds };
}

export const hashToken = async (token) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return bytesToBase64Url(new Uint8Array(digest));
};

/** `remember`: `true` un año, `false` un día, ausente los 45 días de siempre
 *  (lo que usan la reposición de contraseña y las invitaciones). */
export const newSession = async (now, remember) => {
  const token = randomToken();
  const days = remember === true ? REMEMBERED_DAYS : remember === false ? UNREMEMBERED_DAYS : SESSION_DAYS;
  return { token, tokenHash: await hashToken(token), createdAt: now, expiresAt: now + days * 86_400_000 };
};

export const newReset = async (now) => {
  const token = randomToken();
  return { token, tokenHash: await hashToken(token), createdAt: now, expiresAt: now + RESET_MINUTES * 60_000 };
};

/** Comprueba una contraseña contra lo guardado, en tiempo constante. */
export async function passwordMatches(password, account) {
  const derived = await derivePassword(password, account.passwordSalt, account.passwordIterations);
  return secureEqual(derived.hash, account.passwordHash);
}

/* El código que llega al correo al crear la cuenta. Seis cifras porque se
   escribe a mano mirando otra pantalla; pocos intentos y vida corta porque
   seis cifras se adivinan si se deja probar sin freno. */
export const VERIFY_MINUTES = 15;
export const VERIFY_MAX_ATTEMPTS = 5;
/** Entre un envío y el siguiente: pedir otro código no debe servir para
 *  llenar el buzón de nadie. */
export const VERIFY_RESEND_SECONDS = 45;

export const newVerification = async (accountId, now) => {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  const code = String(n % 1_000_000).padStart(6, "0");
  return { code, codeHash: await hashToken(`${accountId}:${code}`), sentAt: now, expiresAt: now + VERIFY_MINUTES * 60_000 };
};

export const verificationMatches = async (accountId, code, verification) =>
  secureEqual(await hashToken(`${accountId}:${String(code ?? "").replace(/\D/g, "")}`), verification.codeHash);
