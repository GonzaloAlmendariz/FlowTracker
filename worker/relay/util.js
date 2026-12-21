const enc = new TextEncoder();
const BASE64URL = /^[A-Za-z0-9_-]+$/;

export const LIMITS = Object.freeze({
  requestBytes: 1024 * 1024,
  /** Sólo la subida de documentos de la cuenta, que lleva un perfil entero. */
  documentRequestBytes: 5 * 1024 * 1024,
  maxPushEvents: 100,
  maxPullEvents: 500,
  defaultPullEvents: 100,
  maxCiphertextBytes: 256 * 1024
});

export const bytesToBase64Url = (bytes) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
};

export const base64UrlToBytes = (value) => {
  if (typeof value !== "string" || !BASE64URL.test(value)) throw new Error("invalid-base64url");
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
};

export async function sha256Base64Url(value) {
  const bytes = typeof value === "string" ? enc.encode(value) : value;
  return bytesToBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}

export async function capabilityHash(token) {
  return sha256Base64Url(`flowtracker-sync-capability-v1:${token}`);
}

export const opaqueIdIsValid = (value) => typeof value === "string" && value.length >= 16 && value.length <= 128 && BASE64URL.test(value);
export const hashIsValid = (value) => typeof value === "string" && value.length === 43 && BASE64URL.test(value);
export const signatureIsValid = (value) => typeof value === "string" && value.length >= 64 && value.length <= 192 && BASE64URL.test(value);

export function secureEqual(a, b) {
  const left = enc.encode(String(a ?? ""));
  const right = enc.encode(String(b ?? ""));
  const length = Math.max(left.length, right.length);
  let mismatch = left.length ^ right.length;
  for (let index = 0; index < length; index += 1) mismatch |= (left[index] ?? 0) ^ (right[index] ?? 0);
  return mismatch === 0;
}

export const bearerToken = (request) => {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer ([A-Za-z0-9_-]{32,256})$/.exec(header);
  return match?.[1] ?? null;
};

export async function readJson(request, maxBytes = LIMITS.requestBytes) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) throw Object.assign(new Error("JSON requerido."), { status: 415, code: "json-required" });
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > maxBytes) throw Object.assign(new Error("Lo que se envió es demasiado grande."), { status: 413, code: "request-too-large" });
  const text = await request.text();
  if (text.length > maxBytes || enc.encode(text).byteLength > maxBytes) throw Object.assign(new Error("Lo que se envió es demasiado grande."), { status: 413, code: "request-too-large" });
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw Object.assign(new Error("JSON inválido."), { status: 400, code: "invalid-json" });
  }
  /* Todas las rutas esperan un objeto: `null` o una lista reventaban luego en
     `body.email` como un 500. */
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw Object.assign(new Error("Se esperaba un objeto JSON."), { status: 400, code: "invalid-json" });
  }
  return body;
}

export const allowedOrigins = (env) => String(env.SYNC_ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export function corsHeaders(request, env) {
  const origin = request.headers.get("origin");
  if (!origin) return {};
  const allowed = allowedOrigins(env);
  const requestOrigin = new URL(request.url).origin;
  if (origin !== requestOrigin && !allowed.includes(origin)) {
    throw Object.assign(new Error("Origen no autorizado."), { status: 403, code: "origin-forbidden" });
  }
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "false",
    Vary: "Origin"
  };
}

export function responseHeaders(request, env, extra = {}) {
  return {
    "Cache-Control": "no-store, max-age=0",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-FlowTracker-Sync-Protocol": "1",
    ...corsHeaders(request, env),
    ...extra
  };
}

export const jsonResponse = (request, env, value, status = 200, extra = {}) => new Response(
  JSON.stringify(value),
  { status, headers: responseHeaders(request, env, { "Content-Type": "application/json; charset=utf-8", ...extra }) }
);

/** Como `jsonResponse`, para un cuerpo que ya es JSON escrito. */
export const rawJsonResponse = (request, env, texto, status = 200) => new Response(
  texto,
  { status, headers: responseHeaders(request, env, { "Content-Type": "application/json; charset=utf-8" }) }
);

export const emptyResponse = (request, env, status = 204) => new Response(null, { status, headers: responseHeaders(request, env) });

export const errorResponse = (request, env, error) => {
  const status = Number(error?.status) || 500;
  const safeStatus = status >= 400 && status <= 599 ? status : 500;
  const code = typeof error?.code === "string" ? error.code : safeStatus === 500 ? "internal-error" : "request-failed";
  const message = safeStatus === 500 ? "No se pudo completar la operación de sincronización." : String(error?.message ?? "Solicitud rechazada.");
  /* El 500 se OCULTA a quien llama —un mensaje interno puede delatar la
     forma de la base— pero se ANOTA en el servidor. Sin esto, un fallo en
     producción llega como «no se pudo completar» y no queda rastro de qué
     pasó ni en `wrangler tail`: costó una hora de bisección a ciegas sobre
     un alta que fallaba. Sólo los 500; un 401 o un 400 son respuestas
     normales y llenarían el registro de ruido. */
  if (safeStatus === 500) {
    console.error("relay 500", new URL(request.url).pathname, String(error?.stack ?? error?.message ?? error));
  }
  /* `extra`: datos que acompañan a un rechazo legítimo — el código de prueba
     del relay local cuando la entrada pide confirmar el correo. */
  const extra = safeStatus !== 500 && error?.extra && typeof error.extra === "object" ? error.extra : {};
  try {
    return jsonResponse(request, env, { error: { code, message, ...extra } }, safeStatus);
  } catch {
    // In particular, an untrusted Origin must not make error handling throw again
    // or accidentally echo an Access-Control-Allow-Origin header.
    return new Response(JSON.stringify({ error: { code, message } }), {
      status: safeStatus,
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "Content-Type": "application/json; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "X-FlowTracker-Sync-Protocol": "1"
      }
    });
  }
};
