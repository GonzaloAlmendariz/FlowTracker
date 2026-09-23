/* Los caminos de una cuenta: alta, entrada, salida, documentos y reposición.
 *
 * Tres decisiones que se notan leyendo y conviene justificar:
 *
 * 1. **Alta y reposición contestan lo mismo exista o no el correo.** Si «ese
 *    correo no está registrado» fuera una respuesta distinta, cualquiera
 *    podría averiguar quién usa esto probando direcciones.
 * 2. **Cambiar la contraseña cierra todas las sesiones.** Si alguien entró con
 *    la vieja, cambiarla tiene que echarlo; si no, cambiarla no sirve de nada
 *    justo cuando más falta hace.
 * 3. **El documento se guarda si es más nuevo que el guardado**, comparando el
 *    `updatedAt` del propio documento y no el reloj del servidor. Dos aparatos
 *    con relojes distintos son la norma, no la excepción.
 */

import { emptyResponse, jsonResponse, readJson, bearerToken } from "./util.js";
import {
  derivePassword, emailIsValid, hashToken, isBlocked, newReset, newSession,
  nextAttempt, normalizeEmail, passwordIsValid, passwordMatches
} from "./accounts.js";
import { sendResetEmail } from "./mail.js";

const fallo = (status, code, message) => Object.assign(new Error(message), { status, code });
const idNuevo = () => crypto.randomUUID().replace(/-/g, "");
const ahora = () => Date.now();

/** El documento entero cabe de sobra en el límite de petición que ya existe,
 *  pero se comprueba aquí para dar un motivo que se entienda. */
const MAX_DOC_CHARS = 900_000;

async function sesionDe(request, store) {
  const token = bearerToken(request);
  if (!token) throw fallo(401, "missing-session", "Hace falta iniciar sesión.");
  const sesion = await store.sessionByHash(await hashToken(token), ahora());
  if (!sesion) throw fallo(401, "invalid-session", "La sesión venció o no es válida.");
  return sesion;
}

async function registrar(request, env, store) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  if (!emailIsValid(email)) throw fallo(400, "invalid-email", "Ese correo no parece válido.");
  if (!passwordIsValid(body.password)) throw fallo(400, "weak-password", "La contraseña necesita al menos 8 caracteres.");

  const derived = await derivePassword(body.password);
  const accountId = idNuevo();
  const creada = await store.createAccount({
    accountId, email, passwordHash: derived.hash, passwordSalt: derived.salt,
    passwordIterations: derived.iterations, createdAt: ahora()
  });
  /* Mismo cuerpo exista o no la cuenta: distinguirlos convierte el alta en un
     detector de quién está registrado. Quien ya tiene cuenta lo descubre al
     entrar, que es donde corresponde. */
  if (!creada) return jsonResponse(request, env, { ok: true, existing: true }, 200);

  const sesion = await newSession(ahora(), body.remember !== false);
  await store.createSession(accountId, sesion);
  return jsonResponse(request, env, { token: sesion.token, email, expiresAt: sesion.expiresAt }, 201);
}

async function entrar(request, env, store) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const intento = await store.attempt(email);
  if (isBlocked(intento, ahora())) throw fallo(429, "too-many-attempts", "Demasiados intentos. Espera unos minutos.");

  const cuenta = await store.accountByEmail(email);
  const ok = Boolean(cuenta) && typeof body.password === "string" && await passwordMatches(body.password, cuenta);
  await store.saveAttempt(email, nextAttempt(intento, ahora(), ok));
  if (!ok) throw fallo(401, "invalid-credentials", "Correo o contraseña incorrectos.");

  const sesion = await newSession(ahora(), body.remember !== false);
  await store.createSession(cuenta.accountId, sesion);
  return jsonResponse(request, env, { token: sesion.token, email, expiresAt: sesion.expiresAt });
}

async function salir(request, env, store) {
  const token = bearerToken(request);
  if (token) await store.deleteSession(await hashToken(token));
  return emptyResponse(request, env);
}

async function quienSoy(request, env, store) {
  const sesion = await sesionDe(request, store);
  const cuenta = await store.accountById(sesion.accountId);
  if (!cuenta) throw fallo(401, "invalid-session", "La sesión venció o no es válida.");
  return jsonResponse(request, env, { email: cuenta.email, expiresAt: sesion.expiresAt });
}

async function bajar(request, env, store) {
  const sesion = await sesionDe(request, store);
  const [documentos, registro, compartidos] = await Promise.all([
    store.documents(sesion.accountId), store.registry(sesion.accountId), store.sharesFor(sesion.accountId)
  ]);
  const salida = documentos.map((d) => ({ profileId: d.profileId, document: JSON.parse(d.payload), updatedAt: d.documentUpdatedAt, revision: d.revision }));
  /* Y los que se ven por invitación. Viven en la fila de SU DUEÑO, no
     duplicados aquí: compartir es permiso sobre un documento, no una copia.
     `sharedFrom` dice de quién es, para que la app pueda decirlo. */
  for (const share of compartidos) {
    if (salida.some((d) => d.profileId === share.profileId)) continue;
    const doc = await store.documentOf(share.ownerAccountId, share.profileId);
    if (!doc) continue;
    /* Con su NOMBRE, sacado del registro de su dueño: el cliente vuelve a
       dar de alta el espacio con esto cada vez que falte en su registro (ver
       `ensureSharedProfiles`), y sin nombre aparecería como uno genérico. */
    const registroDelDueno = await store.registry(share.ownerAccountId);
    const label = registroDelDueno ? (JSON.parse(registroDelDueno.payload).profiles ?? []).find((p) => p.id === share.profileId)?.name : undefined;
    salida.push({ profileId: doc.profileId, document: JSON.parse(doc.payload), updatedAt: doc.documentUpdatedAt, revision: doc.revision, sharedFrom: share.ownerEmail, ...(label ? { label } : {}) });
  }
  return jsonResponse(request, env, {
    registry: registro ? JSON.parse(registro.payload) : null,
    documents: salida
  });
}

async function subir(request, env, store) {
  const sesion = await sesionDe(request, store);
  const body = await readJson(request);
  if (!Array.isArray(body.documents)) throw fallo(400, "invalid-payload", "Falta la lista de documentos.");

  const guardados = [];
  for (const entrada of body.documents) {
    if (typeof entrada?.profileId !== "string" || !entrada.profileId) throw fallo(400, "invalid-payload", "Un documento no dice de qué perfil es.");
    const texto = JSON.stringify(entrada.document ?? null);
    if (texto === "null") throw fallo(400, "invalid-payload", "Un documento llegó vacío.");
    if (texto.length > MAX_DOC_CHARS) throw fallo(413, "document-too-large", "Ese perfil es demasiado grande para subirlo de una vez.");
    const updatedAt = Number(entrada.updatedAt ?? 0);
    if (!Number.isFinite(updatedAt)) throw fallo(400, "invalid-payload", "Un documento no dice cuándo se actualizó.");
    /* Un perfil compartido se escribe en la fila de su DUEÑO. Guardarlo bajo
       la cuenta de quien invita crearía una segunda copia y los dos libros se
       irían separando sin que nadie lo note. */
    const dueno = (await store.shareOwnerOf(sesion.accountId, entrada.profileId)) ?? sesion.accountId;
    const revision = await store.putDocument(dueno, entrada.profileId, texto, updatedAt, ahora());
    guardados.push({ profileId: entrada.profileId, revision });
  }
  if (body.registry) await store.putRegistry(sesion.accountId, JSON.stringify(body.registry), ahora());
  return jsonResponse(request, env, { saved: guardados });
}

async function pedirReposicion(request, env, store) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const cuenta = emailIsValid(email) ? await store.accountByEmail(email) : null;
  if (cuenta) {
    const reset = await newReset(ahora());
    await store.createReset(cuenta.accountId, reset);
    const base = String(body.origin ?? "").trim() || new URL(request.url).origin;
    await sendResetEmail(env, { to: email, link: `${base}/#cuenta/nueva-clave/${reset.token}` });
  }
  /* Misma respuesta exista o no la cuenta, por lo mismo que en el alta. El
     coste es que quien se equivoque de correo espera un mensaje que no llega;
     la alternativa es regalar la lista de quién usa esto. */
  return jsonResponse(request, env, { ok: true });
}

async function cambiarClave(request, env, store) {
  const body = await readJson(request);
  if (!passwordIsValid(body.password)) throw fallo(400, "weak-password", "La contraseña necesita al menos 8 caracteres.");
  if (typeof body.token !== "string" || !body.token) throw fallo(400, "invalid-token", "Falta el código del enlace.");
  const reset = await store.consumeReset(await hashToken(body.token), ahora());
  if (!reset) throw fallo(400, "invalid-token", "Ese enlace ya se usó o venció. Pide otro.");

  await store.setPassword(reset.accountId, await derivePassword(body.password), ahora());
  // Quien tuviera sesión con la contraseña vieja se cae: es el sentido de cambiarla.
  await store.deleteSessionsOf(reset.accountId);
  const cuenta = await store.accountById(reset.accountId);
  await store.saveAttempt(cuenta.email, { failures: 0, blockedUntil: null });
  const sesion = await newSession(ahora());
  await store.createSession(reset.accountId, sesion);
  return jsonResponse(request, env, { token: sesion.token, email: cuenta.email, expiresAt: sesion.expiresAt });
}

const INVITACION_HORAS = 72;

/** Invitar a otra persona a un perfil.
 *
 *  Sólo se puede invitar a un perfil del que ya se tiene documento: sin eso
 *  cualquiera podría repartir invitaciones a ids ajenos y sembrar accesos que
 *  nadie concedió. El código se guarda hasheado y sirve UNA vez. */
async function invitar(request, env, store) {
  const sesion = await sesionDe(request, store);
  const body = await readJson(request);
  const profileId = String(body.profileId ?? "");
  const label = String(body.label ?? "").trim().slice(0, 80) || "un espacio compartido";
  if (!profileId) throw fallo(400, "invalid-payload", "Falta decir a qué espacio invitas.");
  if (!await store.documentOf(sesion.accountId, profileId)) {
    throw fallo(403, "not-your-profile", "Sólo puedes invitar a un espacio tuyo que ya esté sincronizado.");
  }
  const invitacion = await newSession(ahora());
  const expiresAt = ahora() + INVITACION_HORAS * 3_600_000;
  await store.createInvitation({
    tokenHash: invitacion.tokenHash, ownerAccountId: sesion.accountId, profileId, label,
    createdAt: ahora(), expiresAt
  });
  return jsonResponse(request, env, { token: invitacion.token, label, expiresAt }, 201);
}

/** Aceptar una invitación: la cuenta que la abre gana acceso al perfil. */
async function aceptarInvitacion(request, env, store) {
  const sesion = await sesionDe(request, store);
  const body = await readJson(request);
  if (typeof body.token !== "string" || !body.token) throw fallo(400, "invalid-token", "Falta el código de la invitación.");
  const invitacion = await store.consumeInvitation(await hashToken(body.token), ahora());
  if (!invitacion) throw fallo(400, "invalid-token", "Esa invitación ya se usó o venció. Pide otra.");
  /* Invitarse a uno mismo no es un error que valga la pena gritar, pero
     tampoco se registra una compartición consigo mismo. */
  if (invitacion.ownerAccountId !== sesion.accountId) {
    await store.addShare(invitacion.ownerAccountId, invitacion.profileId, sesion.accountId, ahora());
  }
  const dueno = await store.accountById(invitacion.ownerAccountId);
  return jsonResponse(request, env, { profileId: invitacion.profileId, label: invitacion.label, sharedFrom: dueno?.email });
}

/** Cambiar la contraseña sabiendo la actual.
 *
 *  Es distinto de la reposición por correo: aquí la persona ya está dentro, y
 *  pide la actual porque una sesión abierta en un aparato prestado no debe
 *  bastar para quedarse con la cuenta. Igual que en la reposición, cambiarla
 *  echa a todas las demás sesiones; ésta se renueva para no auto-expulsarse. */
async function cambiarClaveDesdeDentro(request, env, store) {
  const sesion = await sesionDe(request, store);
  const body = await readJson(request);
  if (!passwordIsValid(body.password)) throw fallo(400, "weak-password", "La contraseña necesita al menos 8 caracteres.");
  const cuenta = await store.accountById(sesion.accountId);
  if (!cuenta) throw fallo(401, "invalid-session", "La sesión venció o no es válida.");
  if (typeof body.current !== "string" || !await passwordMatches(body.current, cuenta)) {
    throw fallo(401, "invalid-credentials", "La contraseña actual no coincide.");
  }
  await store.setPassword(sesion.accountId, await derivePassword(body.password), ahora());
  await store.deleteSessionsOf(sesion.accountId);
  const nueva = await newSession(ahora());
  await store.createSession(sesion.accountId, nueva);
  return jsonResponse(request, env, { token: nueva.token, email: cuenta.email, expiresAt: nueva.expiresAt });
}

/** Devuelve la respuesta, o `null` si la ruta no es de cuentas. */
export async function handleAccountRoute(request, env, store, parts) {
  if (parts[0] !== "accounts") return null;
  const m = request.method;
  if (m === "POST" && parts[1] === "register" && parts.length === 2) return await registrar(request, env, store);
  if (m === "POST" && parts[1] === "login" && parts.length === 2) return await entrar(request, env, store);
  if (m === "POST" && parts[1] === "logout" && parts.length === 2) return await salir(request, env, store);
  if (m === "GET" && parts[1] === "me" && parts.length === 2) return await quienSoy(request, env, store);
  if (m === "GET" && parts[1] === "data" && parts.length === 2) return await bajar(request, env, store);
  if (m === "POST" && parts[1] === "data" && parts.length === 2) return await subir(request, env, store);
  if (m === "POST" && parts[1] === "password" && parts.length === 2) return await cambiarClaveDesdeDentro(request, env, store);
  if (m === "POST" && parts[1] === "invitations" && parts.length === 2) return await invitar(request, env, store);
  if (m === "POST" && parts[1] === "invitations" && parts[2] === "accept" && parts.length === 3) return await aceptarInvitacion(request, env, store);
  if (m === "POST" && parts[1] === "reset" && parts.length === 2) return await pedirReposicion(request, env, store);
  if (m === "POST" && parts[1] === "reset" && parts[2] === "confirm" && parts.length === 3) return await cambiarClave(request, env, store);
  return null;
}
