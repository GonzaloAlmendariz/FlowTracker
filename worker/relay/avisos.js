/* Avisos con la app cerrada (ADR-0015).
 *
 * Dos avisos, y ninguno lleva montos porque se leen con el teléfono bloqueado:
 * - «Devolución por aceptar», al momento en que quien la registró la sube.
 * - Los pagos por vencer, juntos en uno solo al día, a las 9:00 a. m. de Lima.
 *   Qué pagos y desde qué día lo calcula la app (`agendaDeAvisos`); aquí sólo se
 *   guarda esa lista, se escribe la frase del día y no se repite lo ya avisado. */
import { diaDe, diaValido } from "./documents.js";
import { emptyResponse, jsonResponse, readJson, bearerToken } from "./util.js";
import { hashToken } from "./accounts.js";
import { clavesValidas, crearLlaves, direccionValida, enviarA } from "./web-push.js";

/** El de `triggers.crons`: 14:00 UTC son las 9:00 en Lima, que no cambia de hora. */
export const CRON_DE_AVISOS = "0 14 * * *";
const DIA_MS = 86_400_000;
const MAX_AGENDA = 200;
const MAX_APARATOS = 10;
/** Una devolución más vieja ya no se avisa: se ve al abrir la app. */
const DEVOLUCION_RECIENTE_MS = 7 * DIA_MS;
/** Con los 10 s de límite de cada envío, los dos intentos caben en los 30 s que
 *  da `waitUntil` después de responder. */
const REINTENTO_MS = 5_000;

const fallo = (status, code, message) => Object.assign(new Error(message), { status, code });
const recortado = (valor, max) => {
  const texto = String(valor ?? "").replace(/\s+/g, " ").trim();
  return texto.length > max ? `${texto.slice(0, max - 1).trimEnd()}…` : texto;
};

async function llavesDe(store, now) {
  const guardadas = await store.pushKeys();
  if (guardadas) return guardadas;
  // Dos peticiones a la vez: vale la primera que se guardó.
  await store.addPushKeys(await crearLlaves(), now);
  return await store.pushKeys();
}

/** Fallas que pasan: sin respuesta, demasiados envíos o el servicio caído. */
const esPasajera = (estado) => estado === 0 || estado === 429 || estado >= 500;

/** A todos los aparatos de una cuenta. ¿Le llegó a alguno?
 *
 *  Lo ya avisado se anota por cuenta y no por aparato: sin el segundo intento, al
 *  que falló cuando otro sí lo recibió no le llegaba nunca. Si el primero llegó y
 *  se perdió la respuesta, el mismo `tag` reemplaza el aviso en vez de sumar otro. */
async function avisar(store, accountId, { title, body, tag, ruta }, opciones, now) {
  const aparatos = await store.pushSubscriptionsOf(accountId, now);
  if (!aparatos.length) return false;
  const llaves = await llavesDe(store, now);
  const enviar = async (aparato) => {
    /* El formato declarativo de WebKit: el iPhone puede mostrarlo sin despertar
       la app, y donde no se conoce lo lee `public/sw.js`. */
    const mensaje = { web_push: 8030, notification: { title, body, tag, lang: "es-PE", navigate: `${aparato.origin}/${ruta}` } };
    const estado = await enviarA(aparato, mensaje, llaves, { ...opciones, now });
    // El aparato quitó el permiso o borró la app: no se le escribe más.
    if (estado === 404 || estado === 410) await store.deletePushSubscription(accountId, aparato.endpoint);
    return estado;
  };
  const estados = await Promise.all(aparatos.map(enviar));
  const pendientes = aparatos.filter((_, i) => esPasajera(estados[i]));
  if (pendientes.length) {
    await new Promise((listo) => setTimeout(listo, REINTENTO_MS));
    estados.push(...await Promise.all(pendientes.map(enviar)));
  }
  return estados.some((estado) => estado >= 200 && estado < 300);
}

// ---- devoluciones ------------------------------------------------------------

const perfiles = (registro) => {
  try { const lista = JSON.parse(registro?.payload ?? "null")?.profiles; return Array.isArray(lista) ? lista.filter((p) => p && typeof p === "object") : []; }
  catch { return []; }
};

/** Después de subir un libro: si trae devoluciones que esperan respuesta, se
 *  avisa a quien tiene que aceptarlas. Sólo cuando las sube OTRA persona: quien
 *  sube su propio pendiente ya lo está viendo. */
export async function avisarDevoluciones(store, { duenoId, profileId, documento, subidoPor }, now) {
  const pendientes = (Array.isArray(documento?.refundNotices) ? documento.refundNotices : []).filter((n) => n && typeof n === "object"
    && typeof n.id === "string" && n.id.length <= 128 && n.deletedAt == null && !n.answer && now - Number(n.createdAt) < DEVOLUCION_RECIENTE_MS);
  if (!pendientes.length) return;
  const shares = (await store.sharesOwnedBy(duenoId)).filter((s) => s.profileId === profileId);
  if (!shares.length) return;
  const delDueno = perfiles(await store.registry(duenoId));
  const nombreDe = async (id) => {
    const share = shares.find((s) => (s.houseProfileId ?? s.localProfileId) === id);
    if (!share) return delDueno.find((p) => p.id === id)?.name;
    return perfiles(await store.registry(share.memberAccountId)).find((p) => p.id === share.localProfileId)?.name ?? share.memberName;
  };
  for (const aviso of pendientes) {
    const share = shares.find((s) => (s.houseProfileId ?? s.localProfileId) === aviso.toProfileId);
    const paraId = share?.memberAccountId ?? (delDueno.some((p) => p.id === aviso.toProfileId && !p.remote) ? duenoId : null);
    if (!paraId || paraId === subidoPor || !(await store.pushSubscriptionsOf(paraId, now)).length) continue;
    const clave = `devolucion:${aviso.id}`;
    if (!await store.claimPushSent(paraId, clave, now)) continue;
    const de = recortado(await nombreDe(aviso.fromProfileId), 40) || "tu contacto";
    const llego = await avisar(store, paraId, {
      title: "Devolución por aceptar",
      body: `A ${de}, por ${recortado(aviso.label, 60) || "un gasto"}.`,
      tag: clave, ruta: "#inicio/resumen"
    }, { ttl: 3 * 86_400, urgency: "high" }, now);
    // Ningún servicio lo recibió: se intenta con la próxima subida.
    if (!llego) await store.releasePushSent(paraId, clave);
  }
}

// ---- los pagos del día ---------------------------------------------------------

const MESES = ["ene.", "feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago.", "set.", "oct.", "nov.", "dic."];
const fechaCorta = (dia) => `${Number(dia.slice(8, 10))} ${MESES[Number(dia.slice(5, 7)) - 1]}`;

/** La frase se escribe el día que sale: «mañana» calculado ayer sería falso. */
export function textoDelDia(items, hoy) {
  const vistos = new Set();
  const orden = [...items].sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.label.localeCompare(b.label))
    // Una tarjeta en soles y dólares son dos pagos con el mismo nombre y fecha.
    .filter((i) => !vistos.has(`${i.label}|${i.dueOn}`) && vistos.add(`${i.label}|${i.dueOn}`));
  const faltan = (dia) => Math.round((Date.parse(dia) - Date.parse(hoy)) / DIA_MS);
  const cuando = (dia) => { const n = faltan(dia); return n < 0 ? `venció el ${fechaCorta(dia)}` : n === 0 ? "hoy" : n === 1 ? "mañana" : `el ${fechaCorta(dia)}`; };
  const vencidos = orden.some((i) => faltan(i.dueOn) < 0);
  const n = orden.length;
  const visibles = n > 4 ? orden.slice(0, 3) : orden;
  return {
    title: n === 1 ? (vencidos ? "Pago pendiente" : "Pago por vencer") : `${n} pagos ${vencidos ? "pendientes" : "por vencer"}`,
    body: [...visibles.map((i) => `${i.label}: ${cuando(i.dueOn)}`), ...(n > visibles.length ? [`Y ${n - visibles.length} más`] : [])].join("\n")
  };
}

/** La tarea de las 9:00 a. m. Una persona que falla no deja sin aviso a la otra. */
export async function avisarPagosDelDia(store, now) {
  const hoy = diaDe(now);
  for (const { accountId, items } of await store.pushAgendas(now)) {
    try {
      const tocan = items.filter((i) => i.date <= hoy);
      if (!tocan.length) continue;
      const avisados = await store.pushSentAmong(accountId, tocan.map((i) => i.id));
      const nuevos = tocan.filter((i) => !avisados.has(i.id));
      const delDia = `dia:${hoy}`;
      if (!nuevos.length || !await store.claimPushSent(accountId, delDia, now)) continue;
      const llego = await avisar(store, accountId, { ...textoDelDia(nuevos, hoy), tag: `pagos:${hoy}`, ruta: "#plan/proximos" }, { ttl: 12 * 3_600 }, now);
      if (llego) await store.markPushSent(accountId, nuevos.map((i) => i.id), now);
      else await store.releasePushSent(accountId, delDia);
    } catch (error) { console.error("avisos del día", error?.message); }
  }
}

// ---- rutas ---------------------------------------------------------------------

const agendaValida = (items) => {
  if (!Array.isArray(items) || items.length > MAX_AGENDA) throw fallo(400, "invalid-agenda", "La lista de avisos no es válida.");
  return items.map((i) => {
    if (!i || typeof i.id !== "string" || !i.id || i.id.length > 300 || !diaValido(i.date) || !diaValido(i.dueOn) || typeof i.label !== "string") {
      throw fallo(400, "invalid-agenda", "La lista de avisos no es válida.");
    }
    return { id: i.id, date: i.date, dueOn: i.dueOn, label: recortado(i.label, 60) };
  });
};

export async function handleAvisosRoute(request, env, store, parts, sesionDe) {
  if (parts[1] !== "push") return null;
  const now = Date.now();
  const m = request.method;
  if (m === "GET" && parts.length === 2) {
    await sesionDe(request, store);
    return jsonResponse(request, env, { publicKey: (await llavesDe(store, now)).publicKey });
  }
  if (m === "POST" && parts.length === 2) {
    const sesion = await sesionDe(request, store);
    const body = await readJson(request);
    if (!direccionValida(body.endpoint, env) || !clavesValidas(body.p256dh, body.auth)) throw fallo(400, "invalid-subscription", "Este navegador no permite avisos.");
    const aparato = { endpoint: body.endpoint, p256dh: body.p256dh, auth: body.auth, origin: new URL(request.url).origin };
    const propio = (await store.pushSubscriptionsOf(sesion.accountId, now)).filter((s) => s.endpoint !== body.endpoint);
    if (propio.length >= MAX_APARATOS) throw fallo(409, "too-many-devices", "Se alcanzó el máximo de aparatos con avisos.");
    await store.putPushSubscription(sesion.accountId, await hashToken(bearerToken(request)), aparato, now);
    /* Al encender el interruptor sale un aviso en ese momento: confirma que el
       camino entero funciona sin esperar al primer pago. */
    if (body.confirm !== true) return emptyResponse(request, env);
    const estado = await enviarA(aparato, {
      web_push: 8030,
      notification: { title: "Avisos activados", body: "Pagos por vencer y devoluciones por aceptar.", tag: "avisos", lang: "es-PE", navigate: `${aparato.origin}/#settings/avisos` }
    }, await llavesDe(store, now), { ttl: 600, urgency: "high", now });
    if (estado >= 200 && estado < 300) return emptyResponse(request, env);
    await store.deletePushSubscription(sesion.accountId, aparato.endpoint);
    throw fallo(502, "push-rejected", "No se pudieron activar los avisos. Inténtalo de nuevo.");
  }
  if (m === "POST" && parts[2] === "delete" && parts.length === 3) {
    const sesion = await sesionDe(request, store);
    const body = await readJson(request);
    if (typeof body.endpoint === "string") await store.deletePushSubscription(sesion.accountId, body.endpoint);
    // Sin aparatos con avisos, la lista de pagos no se queda guardada.
    if (!(await store.pushSubscriptionsOf(sesion.accountId, now)).length) await store.deletePushAgenda(sesion.accountId);
    return emptyResponse(request, env);
  }
  if (m === "POST" && parts[2] === "agenda" && parts.length === 3) {
    const sesion = await sesionDe(request, store);
    const items = agendaValida((await readJson(request)).items);
    /* La sube cualquier aparato de la cuenta: pagar desde la PC tiene que
       retirar el aviso del iPhone. */
    const stored = (await store.pushSubscriptionsOf(sesion.accountId, now)).length > 0;
    if (stored) await store.putPushAgenda(sesion.accountId, items, now);
    return jsonResponse(request, env, { stored });
  }
  return null;
}
