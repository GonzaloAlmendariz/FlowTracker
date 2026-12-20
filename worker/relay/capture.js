/* El buzón de Atajos (ADR-0012, guía en docs/atajos-ios.md).
 *
 * FlowTracker en el iPhone es una web instalada: no puede tener una acción
 * propia en Atajos ni recibir un enlace con datos de forma confiable (abrir
 * una URL desde Atajos abre Safari, que no comparte el almacenamiento con la
 * app de la pantalla de inicio). Lo que sí puede un atajo, sin abrir nada, es
 * «Obtener contenido de URL». Así que el gasto viaja por aquí:
 *
 *   atajo ──POST /capture (clave del buzón)──▶ buzón ──▶ la app lo recoge
 *   al abrirse y lo muestra en Inicio › Por revisar ──▶ Anotar o Descartar.
 *
 * Tres decisiones que conviene leer antes de tocar esto:
 *
 * 1. **Nada de aquí toca un saldo.** El disparador de Wallet a veces llega
 *    tarde o se dispara con un pago rechazado; por eso el buzón guarda una
 *    propuesta y es la persona, en la app, quien la convierte en gasto.
 * 2. **La clave del buzón no es la sesión.** Va pegada dentro de un atajo, que
 *    se comparte o se respalda sin pensarlo. Sólo deja ESCRIBIR en el buzón y
 *    LEER la lista de categorías del atajo; no abre la cuenta ni sus datos. Se
 *    cambia o se apaga desde Ajustes › Cuenta.
 * 3. **El monto se valida aquí sin intentar ser contable.** Lo justo para que
 *    el atajo reciba un «no entendí el monto» en el momento; la lectura exacta
 *    en céntimos la hace la app con `parseMoneyToMinor`, la única puerta de
 *    entrada de montos, al anotarlo en la moneda de la cuenta elegida.
 */

import { bearerToken, bytesToBase64Url, emptyResponse, jsonResponse, readJson } from "./util.js";
import { hashToken } from "./accounts.js";

const fallo = (status, code, message) => Object.assign(new Error(message), { status, code });

/** Lo que el buzón guarda como mucho por cuenta. Lleno, el atajo recibe un
 *  aviso claro en vez de seguir acumulando lo que nadie abre. */
export const CAPTURE_MAX_PENDING = 300;
/** Lo que nadie miró en este tiempo se va en la limpieza diaria. */
export const CAPTURE_RETENTION_DAYS = 60;
/** Lo mismo dentro de esta ventana es un disparo repetido, no otro gasto. */
export const CAPTURE_REPEAT_WINDOW_MS = 2 * 60_000;
/** Categorías que el atajo ofrece en su lista de un toque. */
export const CAPTURE_MAX_CATEGORIES = 12;

const LARGOS = Object.freeze({ monto: 40, comercio: 120, tarjeta: 80, medio: 40, categoria: 80, nota: 200 });

/* Lo que se escribió con letras o con símbolo. «S/», «soles» y «PEN» son lo
   mismo; «$» solo se lee como dólar, que es como lo muestra Wallet cuando la
   moneda no es la de la región. */
const MONEDAS = [
  [/^(?:pen|s\/\.?|soles?|nuevos soles)$/i, "PEN"],
  [/^(?:usd|us\$|\$|d[oó]lar(?:es)?)$/i, "USD"],
  [/^(?:eur|€|euros?)$/i, "EUR"]
];
const SIMBOLO_INICIAL = /^(S\/\.?|US\$|\$|€|PEN|USD|EUR)\s*/i;
const SIMBOLO_FINAL = /\s*(S\/\.?|US\$|\$|€|PEN|USD|EUR|soles?|d[oó]lares)$/i;

const monedaDe = (texto) => {
  const limpio = String(texto ?? "").trim();
  if (!limpio) return null;
  for (const [patron, codigo] of MONEDAS) if (patron.test(limpio)) return codigo;
  return null;
};

/** Texto de una persona: sin caracteres de control, sin espacios de sobra y
 *  con tope. Vacío o ausente se omite; demasiado largo es un error, no un
 *  recorte callado. */
const texto = (valor, campo) => {
  if (valor == null) return undefined;
  if (typeof valor !== "string" && typeof valor !== "number") throw fallo(400, "invalid-field", `El campo «${campo}» debe ser texto.`);
  // eslint-disable-next-line no-control-regex
  const limpio = String(valor).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!limpio) return undefined;
  if (limpio.length > LARGOS[campo]) throw fallo(400, "field-too-long", `El campo «${campo}» es demasiado largo.`);
  return limpio;
};

const fechaValida = (valor) => {
  if (valor == null || valor === "") return undefined;
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) throw fallo(400, "invalid-date", "La fecha debe ir como AAAA-MM-DD.");
  const [y, m, d] = valor.split("-").map(Number);
  const real = new Date(Date.UTC(y, m - 1, d));
  if (real.getUTCFullYear() !== y || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) throw fallo(400, "invalid-date", "Esa fecha no existe.");
  return valor;
};

/** El monto tal como lo mandó el atajo, limpio de símbolos, y la moneda si el
 *  símbolo la decía. Devuelve el texto (no un número): la conversión exacta a
 *  céntimos es de la app. */
export function leerMonto(valor) {
  if (typeof valor === "number") {
    if (!Number.isFinite(valor) || valor <= 0 || valor > 100_000_000) throw fallo(400, "invalid-amount", "No entendí el monto: debe ser mayor que cero.");
    return { monto: String(valor), moneda: null };
  }
  const crudo = texto(valor, "monto");
  if (!crudo) throw fallo(400, "missing-amount", "Falta el monto.");
  let resto = crudo.replace(/\u00a0/g, " ");
  let moneda = null;
  const inicio = SIMBOLO_INICIAL.exec(resto);
  if (inicio) { moneda = monedaDe(inicio[1]); resto = resto.slice(inicio[0].length); }
  const fin = SIMBOLO_FINAL.exec(resto);
  if (fin) { moneda = moneda ?? monedaDe(fin[1]); resto = resto.slice(0, fin.index); }
  resto = resto.trim();
  if (!/^[\d.,\s']+$/.test(resto) || !/[1-9]/.test(resto)) throw fallo(400, "invalid-amount", "No entendí el monto: debe ser un número mayor que cero.");
  return { monto: resto, moneda };
}

/** El cuerpo que manda el atajo, ya revisado. Las claves van en castellano
 *  porque son las que la persona escribe en Atajos. */
export function normalizarCaptura(body) {
  const { monto, moneda: delSimbolo } = leerMonto(body.monto);
  const explicita = body.moneda == null || body.moneda === "" ? null : monedaDe(body.moneda);
  if (body.moneda != null && body.moneda !== "" && !explicita) throw fallo(400, "invalid-currency", "La moneda debe ser PEN, USD o EUR.");
  const captura = {
    monto,
    moneda: explicita ?? delSimbolo ?? undefined,
    comercio: texto(body.comercio, "comercio"),
    tarjeta: texto(body.tarjeta, "tarjeta"),
    medio: texto(body.medio, "medio"),
    categoria: texto(body.categoria, "categoria"),
    nota: texto(body.nota, "nota"),
    fecha: fechaValida(body.fecha)
  };
  return Object.fromEntries(Object.entries(captura).filter(([, v]) => v !== undefined));
}

const nuevoId = () => crypto.randomUUID().replace(/-/g, "");
const nuevaClave = () => `fta_${bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)))}`;

async function claveDe(request, store) {
  const token = bearerToken(request);
  if (!token) throw fallo(401, "missing-capture-key", "Falta la clave del buzón de FlowTracker.");
  const clave = await store.captureKeyByHash(await hashToken(token));
  if (!clave) throw fallo(401, "invalid-capture-key", "Esa clave del buzón ya no sirve. Crea otra en Ajustes › Cuenta.");
  return clave;
}

const describir = (captura) => [captura.moneda ? `${captura.moneda} ${captura.monto}` : captura.monto, captura.comercio ? `en ${captura.comercio}` : null]
  .filter(Boolean).join(" ");

/** POST /capture: el atajo deja un gasto. */
async function recibir(request, env, store) {
  const { accountId } = await claveDe(request, store);
  const captura = normalizarCaptura(await readJson(request));
  const ahora = Date.now();
  const payload = JSON.stringify(captura);
  /* Wallet a veces dispara dos veces el mismo pago, y Atajos reintenta si la
     red se corta después de que el servidor ya guardó. Lo mismo, de nuevo y
     en menos de dos minutos, es el mismo gasto: se contesta con el que ya
     estaba en vez de guardar otro. */
  const previo = await store.recentCaptureId(accountId, payload, ahora - CAPTURE_REPEAT_WINDOW_MS);
  if (previo) {
    return jsonResponse(request, env, { ok: true, id: previo, repetido: true, mensaje: `Ya estaba en FlowTracker: ${describir(captura)}.` });
  }
  const id = nuevoId();
  const guardado = await store.addCaptureItem(accountId, { id, payload, receivedAt: ahora }, CAPTURE_MAX_PENDING);
  if (!guardado) throw fallo(429, "inbox-full", "El buzón está lleno. Abre FlowTracker y revisa lo pendiente.");
  await store.touchCaptureKey(accountId, ahora);
  return jsonResponse(request, env, { ok: true, id, mensaje: `Listo para revisar en FlowTracker: ${describir(captura)}.` }, 201);
}

/** GET /capture/categories: la lista de un toque del atajo. */
async function categoriasDelAtajo(request, env, store) {
  const { categories } = await claveDe(request, store);
  return jsonResponse(request, env, { categorias: categories });
}

/** Lo de la clave y del buzón visto desde dentro de la cuenta. `sesion` ya
 *  viene comprobada por account-routes. */
export async function handleCaptureAccountRoute(request, env, store, parts, sesionDe) {
  const m = request.method;
  if (parts[1] === "capture-key" && parts.length === 2) {
    const sesion = await sesionDe(request, store);
    if (m === "GET") {
      const actual = await store.captureKeyOf(sesion.accountId);
      return jsonResponse(request, env, actual
        ? { active: true, createdAt: actual.createdAt, lastUsedAt: actual.lastUsedAt ?? null, categories: actual.categories }
        : { active: false });
    }
    if (m === "POST") {
      const clave = nuevaClave();
      const ahora = Date.now();
      await store.putCaptureKey(sesion.accountId, await hashToken(clave), ahora);
      return jsonResponse(request, env, { key: clave, createdAt: ahora }, 201);
    }
    if (m === "DELETE") {
      await store.deleteCaptureKey(sesion.accountId);
      return emptyResponse(request, env);
    }
  }
  /* La app de escritorio sólo sabe pedir GET y POST al relay (preload de
     Electron): por eso cada DELETE tiene su gemelo en POST «…/delete». */
  if (m === "POST" && parts[1] === "capture-key" && parts[2] === "delete" && parts.length === 3) {
    const sesion = await sesionDe(request, store);
    await store.deleteCaptureKey(sesion.accountId);
    return emptyResponse(request, env);
  }
  if (m === "POST" && parts[1] === "capture-key" && parts[2] === "categories" && parts.length === 3) {
    const sesion = await sesionDe(request, store);
    const body = await readJson(request);
    if (!Array.isArray(body.categories)) throw fallo(400, "invalid-categories", "Se esperaba una lista de categorías.");
    const limpias = [...new Set(body.categories.map((nombre) => {
      if (typeof nombre !== "string") throw fallo(400, "invalid-categories", "Cada categoría debe ser texto.");
      return texto(nombre, "categoria");
    }).filter(Boolean))].slice(0, CAPTURE_MAX_CATEGORIES);
    await store.setCaptureCategories(sesion.accountId, limpias);
    return emptyResponse(request, env);
  }
  if (parts[1] === "captures") {
    const sesion = await sesionDe(request, store);
    if (m === "GET" && parts.length === 2) {
      const filas = await store.captureItems(sesion.accountId);
      const items = filas.map((fila) => {
        try { return { id: fila.id, receivedAt: fila.receivedAt, ...JSON.parse(fila.payload) }; } catch { return null; }
      }).filter(Boolean);
      return jsonResponse(request, env, { items });
    }
    if ((m === "DELETE" && parts.length === 3) || (m === "POST" && parts.length === 4 && parts[3] === "delete")) {
      /* Quien lo borra es quien lo anota: si dos aparatos tocan «Anotar» a la
         vez, sólo el que de verdad lo sacó del buzón recibe el 204. El otro
         recibe 404 y no escribe nada, o el gasto quedaría dos veces. */
      const borrado = await store.deleteCaptureItem(sesion.accountId, parts[2]);
      if (!borrado) throw fallo(404, "capture-gone", "Ese gasto ya se anotó o se descartó desde otro aparato.");
      return emptyResponse(request, env);
    }
  }
  return null;
}

/** Las rutas que usa el atajo, sin sesión: la clave del buzón es la capability. */
export async function handleCaptureRoute(request, env, store, parts) {
  if (parts[0] !== "capture") return null;
  if (request.method === "POST" && parts.length === 1) return await recibir(request, env, store);
  if (request.method === "GET" && parts.length === 2 && parts[1] === "categories") return await categoriasDelAtajo(request, env, store);
  throw fallo(404, "route-not-found", "Ruta del buzón desconocida.");
}
