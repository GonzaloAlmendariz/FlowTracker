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
 * 3. **Un documento no pisa lo que no leyó.** El cliente sube encima de la
 *    `baseRevision` que bajó; si alguien escribió en medio, no se escribe y
 *    vuelve en `conflicts` para que el aparato funda y reintente (Y4). Un
 *    cliente viejo sin revisión sólo escribe si su `updatedAt` no es más viejo
 *    que el guardado (antes lo pisaba siempre).
 */

import { LIMITS, allowedOrigins, emptyResponse, jsonResponse, rawJsonResponse, readJson, bearerToken } from "./util.js";
import { diaValido } from "./documents.js";
import {
  BLOCK_MINUTES, MAX_FAILURES, PBKDF2_ITERATIONS, VERIFY_MAX_ATTEMPTS, VERIFY_RESEND_SECONDS,
  derivePassword, deviceLabel, emailIsValid, hashToken, newReset, newSession, newVerification,
  normalizeEmail, passwordMatches, passwordProblem, verificationMatches
} from "./accounts.js";
import { avisarDevoluciones, handleAvisosRoute } from "./avisos.js";
import { handleCaptureAccountRoute } from "./capture.js";
import { sendAccountExistsEmail, sendInvitationEmail, sendResetEmail, sendVerificationEmail } from "./mail.js";

const fallo = (status, code, message) => Object.assign(new Error(message), { status, code });
const idNuevo = () => crypto.randomUUID().replace(/-/g, "");
const ahora = () => Date.now();

/** Un perfil entero: unos diez mil movimientos. El tope cuida la memoria del
 *  Worker, que lee el perfil de una vez; se comprueba aquí para dar un motivo
 *  que se entienda. */
const MAX_DOC_CHARS = 3_000_000;
const VISTA_CADA_MS = 3_600_000;

async function sesionDe(request, store) {
  const token = bearerToken(request);
  if (!token) throw fallo(401, "missing-session", "Inicia sesión para continuar.");
  const sesion = await store.sessionByHash(await hashToken(token), ahora());
  if (!sesion) throw fallo(401, "invalid-session", "La sesión venció o no es válida.");
  /* Cuándo se usó cada aparato, para la lista de Ajustes. Una escritura por
     hora como mucho: la app sincroniza seguido. */
  if (ahora() - (sesion.lastSeenAt ?? 0) > VISTA_CADA_MS) await store.touchSession(await hashToken(token), ahora(), deviceLabel(request.headers.get("user-agent")));
  return sesion;
}

/** Abre una sesión y anota desde qué aparato. */
async function abrirSesion(request, store, accountId, remember) {
  const sesion = await newSession(ahora(), remember);
  await store.createSession(accountId, { ...sesion, device: deviceLabel(request.headers.get("user-agent")) });
  return sesion;
}

const exigirBuenaClave = (password, email) => {
  const problema = passwordProblem(password, email);
  if (problema) throw fallo(400, "weak-password", problema);
};

/** Comprobar la contraseña de quien ya está dentro, con el mismo freno que al
 *  entrar: una sesión abierta en un aparato ajeno no puede servir para probar
 *  contraseñas sin límite. Lleva su propia cuenta de intentos, para que
 *  equivocarse aquí no le cierre la entrada a los demás aparatos. */
const intentosDentro = (accountId) => `dentro:${accountId}`;
async function comprobarClaveActual(store, cuenta, password, mensaje) {
  const clave = intentosDentro(cuenta.accountId);
  if (!await store.claimLoginAttempt(clave, ahora(), MAX_FAILURES, BLOCK_MINUTES * 60_000)) {
    throw fallo(429, "too-many-attempts", "Demasiados intentos. Espera unos minutos.");
  }
  if (typeof password !== "string" || !await passwordMatches(password, cuenta)) throw fallo(401, "invalid-credentials", mensaje);
  await store.saveAttempt(clave, { failures: 0, blockedUntil: null });
}

/** Manda (o vuelve a mandar) el código de verificación.
 *
 *  Con `ACCOUNT_DEV_CODES=1` —sólo en el relay de pruebas locales— no se
 *  envía nada y el código vuelve en la respuesta: así los ensayos de dos
 *  navegadores recorren el alta entera sin un buzón de verdad. En producción
 *  la variable no existe y el código sólo viaja por correo. */
async function enviarCodigo(env, store, cuenta, { forzar = false } = {}) {
  const previa = await store.verification(cuenta.accountId);
  if (!forzar && previa && previa.expiresAt > ahora() && ahora() - previa.sentAt < VERIFY_RESEND_SECONDS * 1000) return {};
  const v = await newVerification(cuenta.accountId, ahora());
  await store.putVerification(cuenta.accountId, v);
  if (env.ACCOUNT_DEV_CODES === "1") return { devCode: v.code };
  await sendVerificationEmail(env, { to: cuenta.email, code: v.code });
  return {};
}

async function registrar(request, env, store) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  if (!emailIsValid(email)) throw fallo(400, "invalid-email", "Correo no válido.");
  exigirBuenaClave(body.password, email);

  const derived = await derivePassword(body.password);
  const accountId = idNuevo();
  const creada = await store.createAccount({
    accountId, email, passwordHash: derived.hash, passwordSalt: derived.salt,
    passwordIterations: derived.iterations, createdAt: ahora()
  });
  if (!creada) {
    /* Quien se dio de alta y no llegó a confirmar vuelve a pasar por aquí:
       con su misma contraseña se le manda otro código en vez de decirle que
       el correo «ya tiene cuenta» y dejarlo sin salida. */
    const existente = await store.accountByEmail(email);
    if (existente && !existente.emailVerifiedAt && await passwordMatches(body.password, existente)) {
      /* Sin `forzar`: con él, cada alta repetida traía un código nuevo con
         los intentos a cero y sin la espera, y seis cifras se agotaban. */
      const extra = await enviarCodigo(env, store, existente);
      return jsonResponse(request, env, { verify: true, email, ...extra }, 201);
    }
    /* Misma respuesta que un alta nueva: antes contestaba `existing` y el alta
       servía para averiguar quién tiene cuenta. La verdad útil —«ya tienes
       cuenta, entra»— le llega al dueño por correo, con el enlace para elegir
       otra contraseña (con la misma espera que la reposición). */
    if (existente) await mandarReposicion(request, env, store, existente, sendAccountExistsEmail, body);
    return jsonResponse(request, env, { verify: true, email }, 201);
  }

  /* La cuenta nace SIN sesión: primero se confirma que el correo es de quien
     la crea (Gonzalo: «nunca tuve un código de validación»). */
  const extra = await enviarCodigo(env, store, { accountId, email }, { forzar: true });
  return jsonResponse(request, env, { verify: true, email, ...extra }, 201);
}

const CUENTA_FICTICIA = { passwordSalt: "c2FsLWZpY3RpY2lhLWZsb3d0cmFja2Vy", passwordIterations: PBKDF2_ITERATIONS, passwordHash: "" };

async function entrar(request, env, store) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  /* Un «correo» que no lo es no puede ni existir como cuenta: se contesta
     como a cualquier fallo, sin guardar nada. Antes cada uno dejaba una fila
     del tamaño del texto enviado, y la base se llenaba sin cuenta. */
  if (!emailIsValid(email)) throw fallo(401, "invalid-credentials", "Correo o contraseña incorrectos.");
  /* El intento se reserva ANTES de probar la contraseña y de una sola vez:
     leerlo, probar (~40 ms) y escribirlo después dejaba que veinte intentos
     simultáneos se evaluaran todos y contaran uno. */
  if (!await store.claimLoginAttempt(email, ahora(), MAX_FAILURES, BLOCK_MINUTES * 60_000)) {
    throw fallo(429, "too-many-attempts", "Demasiados intentos. Espera unos minutos.");
  }

  const cuenta = await store.accountByEmail(email);
  /* Sin cuenta también se deriva, contra una ficticia: saltarse PBKDF2
     respondía en ~1 ms en vez de ~40 y el reloj delataba quién tiene cuenta. */
  const ok = typeof body.password === "string" && await passwordMatches(body.password, cuenta ?? CUENTA_FICTICIA) && Boolean(cuenta);
  if (ok) await store.saveAttempt(email, { failures: 0, blockedUntil: null });
  if (!ok) throw fallo(401, "invalid-credentials", "Correo o contraseña incorrectos.");

  if (!cuenta.emailVerifiedAt) {
    const extra = await enviarCodigo(env, store, cuenta);
    throw Object.assign(fallo(403, "email-unverified", "Falta confirmar tu correo. Te enviamos un código de seis cifras."), { extra });
  }

  const sesion = await abrirSesion(request, store, cuenta.accountId, body.remember !== false);
  return jsonResponse(request, env, { token: sesion.token, email, expiresAt: sesion.expiresAt });
}

/** Confirmar el correo con el código: aquí nace la primera sesión. */
async function verificar(request, env, store) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const cuenta = emailIsValid(email) ? await store.accountByEmail(email) : null;
  if (!cuenta) throw fallo(400, "invalid-code", "Código incorrecto.");
  if (cuenta.emailVerifiedAt) throw fallo(400, "already-verified", "Este correo ya está confirmado. Inicia sesión.");
  const v = await store.verification(cuenta.accountId);
  if (!v || v.expiresAt <= ahora()) throw fallo(400, "code-expired", "El código venció. Pide uno nuevo.");
  /* Se reserva el intento antes de comparar, igual que al entrar. */
  if (!await store.claimVerificationAttempt(cuenta.accountId, VERIFY_MAX_ATTEMPTS)) {
    throw fallo(429, "too-many-attempts", "Demasiados intentos con este código. Pide uno nuevo.");
  }
  if (!await verificationMatches(cuenta.accountId, body.code, v)) {
    throw fallo(400, "invalid-code", "Código incorrecto. Revisa el correo más reciente.");
  }
  await store.markVerified(cuenta.accountId, ahora());
  await store.deleteVerification(cuenta.accountId);
  const sesion = await abrirSesion(request, store, cuenta.accountId, body.remember !== false);
  return jsonResponse(request, env, { token: sesion.token, email: cuenta.email, expiresAt: sesion.expiresAt });
}

/** Pedir otro código. Contesta lo mismo haya cuenta o no. */
async function reenviarCodigo(request, env, store) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const cuenta = emailIsValid(email) ? await store.accountByEmail(email) : null;
  const extra = cuenta && !cuenta.emailVerifiedAt ? await enviarCodigo(env, store, cuenta) : {};
  return jsonResponse(request, env, { ok: true, ...extra });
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

/** Nombre y miembros de un perfil compartido, según el registro de su dueño.
 *
 *  Se lee al bajar los datos de OTRA cuenta, así que no se fía de la forma:
 *  un `profiles` que no era lista, o un nombre que no era texto, dejaba la
 *  bajada del otro en 500 para siempre. Lo que no tiene forma de perfil se
 *  ignora, y cada campo se lee sólo si es del tipo esperado. */
const perfilesDelRegistro = (registro) => {
  let crudo;
  try { crudo = registro ? JSON.parse(registro.payload)?.profiles : null; } catch { return []; }
  if (!Array.isArray(crudo)) return [];
  return crudo
    .filter((p) => p && typeof p === "object" && typeof p.id === "string")
    .map((p) => ({
      ...p,
      name: typeof p.name === "string" ? p.name : undefined,
      linkedProfileIds: Array.isArray(p.linkedProfileIds) ? p.linkedProfileIds.filter((id) => typeof id === "string") : undefined
    }));
};

/** La forma mínima de un registro que se acepta guardar: la misma que
 *  `perfilesDelRegistro` sabe leer. */
const registroValido = (registry) => {
  if (!registry || typeof registry !== "object" || Array.isArray(registry)) return false;
  if (registry.profiles === undefined) return true;
  if (!Array.isArray(registry.profiles) || registry.profiles.length > 100) return false;
  return registry.profiles.every((p) => p && typeof p === "object" && !Array.isArray(p)
    && typeof p.id === "string" && p.id.length > 0 && p.id.length <= 128
    && (p.name === undefined || typeof p.name === "string")
    && (p.avatar === undefined || p.avatar === null || typeof p.avatar === "string")
    && (p.linkedProfileIds === undefined || (Array.isArray(p.linkedProfileIds) && p.linkedProfileIds.every((id) => typeof id === "string"))));
};

/* La foto viaja como data URL dentro del registro. Un tope evita que una
   imagen desmedida infle cada bajada de todas las casas. */
const FOTO_MAX = 200_000;
const fotoDe = (perfil) => (typeof perfil?.avatar === "string" && perfil.avatar.length <= FOTO_MAX ? perfil.avatar : undefined);

/** Cómo se llama y cómo se ve HOY quien entró a una casa.
 *
 *  El nombre se guardaba una sola vez, al aceptar la invitación, con lo que su
 *  perfil decía en ese momento —casi siempre «Personal», el de fábrica—. Rocco
 *  se puso nombre y foto después y Casita lo seguía llamando «Personal», sin
 *  cara (Gonzalo, 2026-09-26). Se lee de SU registro en cada bajada. */
const integranteActual = async (store, share) => {
  const suyos = perfilesDelRegistro(await store.registry(share.memberAccountId));
  const suyo = suyos.find((p) => p.id === share.localProfileId) ?? suyos.find((p) => p.kind === "personal" && !p.remote);
  const nombre = suyo?.name?.trim();
  return { name: nombre || share.memberName || "Integrante", ...(fotoDe(suyo) ? { avatar: fotoDe(suyo) } : {}) };
};

async function bajar(request, env, store) {
  const sesion = await sesionDe(request, store);
  const [documentos, registro, compartidos, propios] = await Promise.all([
    store.documents(sesion.accountId), store.registry(sesion.accountId), store.sharesFor(sesion.accountId), store.sharesOwnedBy(sesion.accountId)
  ]);
  const salida = documentos.map((d) => ({ profileId: d.profileId, document: d.payload, updatedAt: d.documentUpdatedAt, revision: d.revision }));
  /* Quién está en cada casa. El libro compartido nombra a la gente con
     identificadores de perfil, pero QUIÉN es cada identificador lo sabía sólo
     el registro de cada aparato: Rocco aceptaba y veía una casa sin nadie, y
     Gonzalo nunca se enteraba de que Rocco había entrado. Ahora lo dice el
     servidor, que es el único que conoce a las dos cuentas. */
  const casas = [];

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
    const perfilesDueno = perfilesDelRegistro(await store.registry(share.ownerAccountId));
    const casa = perfilesDueno.find((p) => p.id === share.profileId);
    const label = casa?.name;
    salida.push({ profileId: doc.profileId, document: doc.payload, updatedAt: doc.documentUpdatedAt, revision: doc.revision, sharedFrom: share.ownerEmail, ...(label ? { label } : {}) });

    const miembros = (casa?.linkedProfileIds ?? []).map((id) => {
      const perfil = perfilesDueno.find((p) => p.id === id);
      return { id, name: perfil?.name ?? "Integrante", ...(fotoDe(perfil) ? { avatar: fotoDe(perfil) } : {}) };
    });
    for (const otro of (await store.sharesOwnedBy(share.ownerAccountId)).filter((s) => s.profileId === share.profileId && s.houseProfileId)) {
      const actual = await integranteActual(store, otro);
      const ya = miembros.find((m) => m.id === otro.houseProfileId);
      /* En el registro del dueño ese lugar es un perfil «remoto» con el nombre
         viejo: manda lo que la persona dice de sí misma. */
      if (ya) Object.assign(ya, actual);
      else miembros.push({ id: otro.houseProfileId, ...actual });
    }
    casas.push({ profileId: share.profileId, ...(share.houseProfileId ? { me: share.houseProfileId } : {}), ...(share.localProfileId ? { meLocal: share.localProfileId } : {}), members: miembros });
  }

  // Las casas propias: quién entró por invitación, y como quién.
  for (const share of propios) {
    if (!share.houseProfileId) continue;
    let casa = casas.find((c) => c.profileId === share.profileId && c.owned);
    if (!casa) { casa = { profileId: share.profileId, owned: true, members: [] }; casas.push(casa); }
    casa.members.push({ id: share.houseProfileId, ...(await integranteActual(store, share)), ...(share.memberEmail ? { email: share.memberEmail } : {}) });
  }

  /* Los documentos se devuelven tal como se guardaron: ya son JSON (los
     escribió `subir` con JSON.stringify), y leerlos para volver a escribirlos
     era casi todo el trabajo de cada bajada. */
  const textos = salida.map(({ document, ...resto }) => `${JSON.stringify(resto).slice(0, -1)},"document":${document}}`);
  return rawJsonResponse(request, env, `{"registry":${registro ? registro.payload : "null"},"documents":[${textos.join(",")}],"houses":${JSON.stringify(casas)}}`);
}

/** De quién es la fila de un perfil para esta cuenta: suya si la tiene, del
 *  dueño si le compartieron la casa, y suya si todavía no existe. */
const duenoDeFila = async (store, accountId, profileId) =>
  await store.revisionOf(accountId, profileId) != null ? accountId : (await store.shareOwnerOf(accountId, profileId)) ?? accountId;

/** De quién son las copias que pide y desde cuándo las puede ver: las de un
 *  perfil propio, todas; las de una casa ajena, desde que se entró en ella, para
 *  no enseñarle a alguien nuevo lo que ya se había borrado. */
async function copiasPara(request, store, profileId) {
  const sesion = await sesionDe(request, store);
  const dueno = await duenoDeFila(store, sesion.accountId, profileId);
  return { dueno, desde: dueno === sesion.accountId ? 0 : (await store.shareSince(sesion.accountId, profileId)) ?? Infinity };
}

/** Las copias de días anteriores. Sólo se leen: restaurar es una edición más,
 *  que hace la app. */
async function verCopias(request, env, store, profileId) {
  const { dueno, desde } = await copiasPara(request, store, profileId);
  return jsonResponse(request, env, { copies: (await store.copiesOf(dueno, profileId)).filter((c) => c.storedAt >= desde) });
}

async function verCopia(request, env, store, profileId, dia) {
  const { dueno, desde } = await copiasPara(request, store, profileId);
  const copia = diaValido(dia) ? await store.copyOf(dueno, profileId, dia) : null;
  if (!copia || copia.storedAt < desde) throw fallo(404, "copy-not-found", "Esa copia ya no está guardada.");
  return rawJsonResponse(request, env, `{"storedAt":${Number(copia.storedAt)},"document":${copia.payload}}`);
}

/** Qué revisión tiene cada documento que esta cuenta ve, sin mandar ninguno.
 *
 *  Con la casa abierta en los dos teléfonos, lo que uno anotaba no aparecía en
 *  el otro hasta que éste tocara algo. Preguntar seguido con `/data` baja todos
 *  los libros enteros cada vez; esto pesa unas decenas de bytes, y sólo si algo
 *  cambió se baja lo demás. */
async function revisiones(request, env, store) {
  const sesion = await sesionDe(request, store);
  return jsonResponse(request, env, { revisions: await store.visibleRevisions(sesion.accountId) });
}

async function subir(request, env, store, ctx) {
  const sesion = await sesionDe(request, store);
  const body = await readJson(request, LIMITS.documentRequestBytes);
  if (!Array.isArray(body.documents)) throw fallo(400, "invalid-payload", "Falta la lista de documentos.");
  if (body.registry && !registroValido(body.registry)) throw fallo(400, "invalid-registry", "La lista de perfiles no es válida.");

  const guardados = [];
  const conDevoluciones = [];
  const conflictos = [];
  for (const entrada of body.documents) {
    if (typeof entrada?.profileId !== "string" || !entrada.profileId) throw fallo(400, "invalid-payload", "Un documento no indica su perfil.");
    const texto = JSON.stringify(entrada.document ?? null);
    if (texto === "null") throw fallo(400, "invalid-payload", "Un documento llegó vacío.");
    if (texto.length > MAX_DOC_CHARS) throw fallo(413, "document-too-large", "Ese perfil es demasiado grande para subirlo de una vez.");
    const updatedAt = Number(entrada.updatedAt ?? 0);
    if (!Number.isFinite(updatedAt)) throw fallo(400, "invalid-payload", "Un documento no indica su fecha de actualización.");
    /* Un perfil compartido se escribe en la fila de su DUEÑO. Guardarlo bajo
       la cuenta de quien invita crearía una segunda copia y los dos libros se
       irían separando sin que nadie lo note. */
    /* Pero si la cuenta YA tiene una fila propia con ese id, manda la propia
       —como manda al leer—: si no, un id repetido desviaba el libro personal
       de alguien a la fila de otra cuenta. */
    const dueno = await duenoDeFila(store, sesion.accountId, entrada.profileId);
    const base = entrada.baseRevision;
    if (base != null && !(Number.isSafeInteger(base) && base >= 0)) throw fallo(400, "invalid-payload", "La revisión de un documento no es válida.");
    const revision = await store.putDocument(dueno, entrada.profileId, texto, updatedAt, ahora(), base ?? null);
    /* Alguien escribió desde lo que este aparato leyó: no se pisa. El cliente
       baja, funde y vuelve a subir con la revisión nueva (Y4). */
    if (revision == null) conflictos.push({ profileId: entrada.profileId, revision: (await store.revisionOf(dueno, entrada.profileId)) ?? 0 });
    else {
      guardados.push({ profileId: entrada.profileId, revision });
      if (entrada.document?.refundNotices?.length) conDevoluciones.push({ duenoId: dueno, profileId: entrada.profileId, documento: entrada.document, subidoPor: sesion.accountId });
    }
  }
  if (body.registry) await store.putRegistry(sesion.accountId, JSON.stringify(body.registry), ahora());
  /* El aviso va aparte: que tarde o falle no cambia lo que ya se guardó. */
  if (conDevoluciones.length) {
    const avisos = Promise.all(conDevoluciones.map((uno) => avisarDevoluciones(store, uno, ahora()))).catch((error) => console.error("aviso de devolución", error?.message));
    if (ctx?.waitUntil) ctx.waitUntil(avisos); else await avisos;
  }
  return jsonResponse(request, env, { saved: guardados, conflicts: conflictos });
}

const RESET_ESPERA_MS = 60_000;

/** Crea un enlace de reposición y lo manda con la plantilla dada, salvo que
 *  ya haya salido uno hace menos de un minuto. */
async function mandarReposicion(request, env, store, cuenta, enviar, body) {
  const ultimo = await store.latestResetAt(cuenta.accountId);
  if (ultimo != null && ahora() - ultimo < RESET_ESPERA_MS) return;
  // Un enlace nuevo apaga los anteriores: una llave viva de más no sirve a nadie.
  await store.invalidateResetsOf(cuenta.accountId, ahora());
  const reset = await newReset(ahora());
  await store.createReset(cuenta.accountId, reset);
  await enviar(env, { to: cuenta.email, link: `${origenDeEnlaces(request, env, body)}/#cuenta/nueva-clave/${reset.token}` });
}

async function pedirReposicion(request, env, store) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const cuenta = emailIsValid(email) ? await store.accountByEmail(email) : null;
  /* Un enlace por minuto como mucho: pedirlo en bucle mandaba un correo por
     llamada al buzón de cualquiera con cuenta. La respuesta no cambia. */
  if (cuenta) {
    /* Si el correo no sale, se anota y se contesta igual: un 502 sólo cuando
       la cuenta existe también delataba quién está registrado. */
    try { await mandarReposicion(request, env, store, cuenta, sendResetEmail, body); } catch (error) { console.error("reset-mail", error?.message); }
  }
  /* Misma respuesta exista o no la cuenta, por lo mismo que en el alta. El
     coste es que quien se equivoque de correo espera un mensaje que no llega;
     la alternativa es regalar la lista de quién usa esto. */
  return jsonResponse(request, env, { ok: true });
}

async function cambiarClave(request, env, store) {
  const body = await readJson(request);
  // Antes de gastar el enlace: con una clave rechazada, el mismo enlace sigue sirviendo.
  exigirBuenaClave(body.password);
  if (typeof body.token !== "string" || !body.token) throw fallo(400, "invalid-token", "Falta el código del enlace.");
  const reset = await store.consumeReset(await hashToken(body.token), ahora());
  if (!reset) throw fallo(400, "invalid-token", "Ese enlace ya se usó o venció. Pide otro.");

  await store.setPassword(reset.accountId, await derivePassword(body.password), ahora());
  await store.invalidateResetsOf(reset.accountId, ahora());
  // El enlace llegó a su buzón: el correo queda confirmado.
  const antes = await store.accountById(reset.accountId);
  if (antes && !antes.emailVerifiedAt) await store.markVerified(reset.accountId, ahora());
  // Quien tuviera sesión con la contraseña vieja se cae: es el sentido de cambiarla.
  await store.deleteSessionsOf(reset.accountId);
  const cuenta = await store.accountById(reset.accountId);
  await store.saveAttempt(cuenta.email, { failures: 0, blockedUntil: null });
  await store.saveAttempt(intentosDentro(reset.accountId), { failures: 0, blockedUntil: null });
  const sesion = await abrirSesion(request, store, reset.accountId);
  return jsonResponse(request, env, { token: sesion.token, email: cuenta.email, expiresAt: sesion.expiresAt });
}

const INVITACION_HORAS = 72;
const INVITACIONES_POR_DIA = 20;

/** Los textos que escribe quien invita viajan en un correo de FlowTracker:
 *  sin direcciones web ni dominios, para que no sirvan de anzuelo. */
const sinEnlaces = (valor) => valor
  .replace(/\b(?:https?:\/\/|www\.)\S*/gi, "")
  .replace(/\b[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b\S*/gi, "")
  .replace(/\s{2,}/g, " ")
  .trim();

/** El origen de los enlaces que salen por correo. El de la app manda si es
 *  web; si no lo es —la app de escritorio vive en `flowtracker://`—, el del
 *  propio servidor, que es donde vive la versión web.
 *
 *  Y sólo si el servidor lo reconoce —el suyo propio o uno de la lista
 *  permitida—: el enlace lleva la llave de la cuenta o de la casa, y un origen
 *  elegido por quien lo pide convertía un correo legítimo de FlowTracker en
 *  una entrega del código a cualquier página. */
const origenDeEnlaces = (request, env, body) => {
  const propio = new URL(request.url).origin;
  const pedido = String(body.origin ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(pedido)) return propio;
  return pedido === propio || allowedOrigins(env).includes(pedido) ? pedido : propio;
};

/** «r•••@gmail.com»: suficiente para reconocer el propio correo sin
 *  regalárselo entero a quien encuentre el enlace. */
const correoVelado = (email) => {
  const [usuario, dominio] = String(email).split("@");
  return dominio ? `${usuario.slice(0, 1)}•••@${dominio}` : "";
};

/** Invitar a otra persona a un perfil.
 *
 *  Sólo se puede invitar a un perfil del que ya se tiene documento: sin eso
 *  cualquiera podría repartir invitaciones a ids ajenos y sembrar accesos que
 *  nadie concedió. El código se guarda hasheado y sirve UNA vez.
 *
 *  Con correo, la invitación SALE: antes era un enlace que había que copiar y
 *  mandar a mano, y Gonzalo no sabía si a Rocco le había llegado algo. Y
 *  queda atada a ese correo: sólo esa cuenta puede aceptarla. */
async function invitar(request, env, store) {
  const sesion = await sesionDe(request, store);
  const body = await readJson(request);
  const profileId = String(body.profileId ?? "");
  const label = sinEnlaces(String(body.label ?? "")).slice(0, 80) || "un espacio compartido";
  if (!profileId) throw fallo(400, "invalid-payload", "Falta el espacio de la invitación.");
  if (await store.revisionOf(sesion.accountId, profileId) == null) {
    throw fallo(403, "not-your-profile", "Solo puedes invitar a un espacio tuyo que ya esté sincronizado.");
  }
  const inviteeEmail = body.email ? normalizeEmail(body.email) : null;
  if (inviteeEmail && !emailIsValid(inviteeEmail)) throw fallo(400, "invalid-email", "Correo no válido.");
  const propia = await store.accountById(sesion.accountId);
  if (inviteeEmail && inviteeEmail === propia?.email) throw fallo(400, "own-email", "Ese es tu propio correo. Escribe el de la persona que invitas.");
  const texto = (valor, max) => { const t = sinEnlaces(String(valor ?? "")).slice(0, max); return t || null; };
  /* Tope de invitaciones con correo: salen del remitente de FlowTracker, y
     sin él cualquier cuenta mandaba correos sin límite a quien quisiera. */
  if (inviteeEmail && await store.emailedInvitationsSince(sesion.accountId, ahora() - 86_400_000) >= INVITACIONES_POR_DIA) {
    throw fallo(429, "too-many-invitations", "Se alcanzó el máximo de invitaciones por hoy. El enlace se puede compartir por otro medio.");
  }

  const invitacion = await newSession(ahora());
  const expiresAt = ahora() + INVITACION_HORAS * 3_600_000;
  const registro = {
    tokenHash: invitacion.tokenHash, ownerAccountId: sesion.accountId, profileId, label,
    createdAt: ahora(), expiresAt, inviteeEmail,
    inviteeName: texto(body.inviteeName, 60), inviterName: texto(body.inviterName, 60),
    memberProfileId: texto(body.memberProfileId, 128)
  };
  await store.createInvitation(registro);

  const link = `${origenDeEnlaces(request, env, body)}/#invitacion/${invitacion.token}`;
  /* `sendEmail: false`: la invitación queda atada al correo, pero quien invita
     la manda por WhatsApp. Así también espera dentro de la app de esa persona. */
  const salida = { token: invitacion.token, label, expiresAt, link, ...(inviteeEmail ? { forEmail: inviteeEmail } : {}) };
  if (inviteeEmail && body.sendEmail !== false) {
    /* Si el correo no sale, la invitación NO se pierde: el enlace sigue
       sirviendo y la pantalla lo ofrece para mandarlo por otro medio. */
    try {
      await sendInvitationEmail(env, { to: inviteeEmail, inviter: registro.inviterName ?? propia?.email, inviterEmail: propia?.email, label, link, inviteeName: registro.inviteeName });
      salida.emailedTo = inviteeEmail;
    } catch (error) {
      salida.emailError = error?.message ?? "No se pudo enviar el correo.";
    }
  }
  return jsonResponse(request, env, salida, 201);
}

/** Ver a qué te invitan, sin gastar la invitación ni tener cuenta. */
async function verInvitacion(request, env, store) {
  const body = await readJson(request);
  if (typeof body.token !== "string" || !body.token) throw fallo(400, "invalid-token", "Falta el código de la invitación.");
  const inv = await store.invitationByHash(await hashToken(body.token), ahora());
  if (!inv) throw fallo(400, "invalid-token", "Esta invitación ya se usó o venció. Pide otra a quien te invitó.");
  const dueno = await store.accountById(inv.ownerAccountId);
  return jsonResponse(request, env, {
    label: inv.label,
    inviterName: inv.inviterName ?? dueno?.email ?? null,
    inviteeName: inv.inviteeName ?? null,
    // Completo: quien abre SU enlace ve SU correo ya escrito en el alta.
    inviteeEmail: inv.inviteeEmail ?? null,
    expiresAt: inv.expiresAt
  });
}

/** ¿El espacio que esta cuenta guarda con ese id es una copia de la casa a la
 *  que la invitan? Sólo si lo tiene como espacio compartido —nunca el libro
 *  personal— y si las dos listas de integrantes coinciden en alguien que no es
 *  ella: ese identificador sólo lo conoce quien estuvo en esa casa. */
async function esCopiaDeLaCasa(store, accountId, invitacion) {
  /* Nunca al revés: quien tiene la casa ORIGINAL no la pierde por aceptar la
     invitación de alguien que se quedó con una copia. Es la original si dio
     acceso a otros, si ya invitó a alguien o si nació en su cuenta: el id de un
     perfil es la hora en que se creó (`p-<ms>`), y en el registro de quien
     entró invitado esa casa es siempre posterior. */
  if ((await store.sharesOwnedBy(accountId)).some((s) => s.profileId === invitacion.profileId)) return false;
  if (await store.hasInvitedTo(accountId, invitacion.profileId)) return false;
  const mios = perfilesDelRegistro(await store.registry(accountId));
  const suyos = perfilesDelRegistro(await store.registry(invitacion.ownerAccountId));
  const copia = mios.find((p) => p.id === invitacion.profileId);
  const casa = suyos.find((p) => p.id === invitacion.profileId);
  // Guardado pero ya fuera de su lista de perfiles: no es el libro de nadie.
  if (mios.length && !copia) return true;
  if (copia?.kind !== "shared" || casa?.kind !== "shared") return false;
  const nacio = /^p-(\d+)$/.exec(copia.id);
  if (!nacio || !(Number(copia.createdAt) > Number(nacio[1]))) return false;
  const propios = new Set(mios.filter((p) => p.kind === "personal" && !p.remote).map((p) => p.id));
  const deLaCasa = new Set(casa.linkedProfileIds ?? []);
  return (copia.linkedProfileIds ?? []).some((id) => !propios.has(id) && deLaCasa.has(id));
}

/** Aceptar una invitación: la cuenta que la abre gana acceso al perfil, y
 *  la casa aprende quién es. */
async function aceptarInvitacion(request, env, store) {
  const sesion = await sesionDe(request, store);
  const body = await readJson(request);
  /* Con el código del enlace, o con el `id` que `invitacionesRecibidas` le dio
     a esta misma cuenta. El id solo no abre nada: exige ser el correo
     confirmado al que se invitó, y si no lo es contesta lo mismo que a una
     invitación que no existe. */
  const porId = typeof body.invitationId === "string" && body.invitationId ? body.invitationId : null;
  if (!porId && (typeof body.token !== "string" || !body.token)) throw fallo(400, "invalid-token", "Falta el código de la invitación.");
  const hash = porId ?? await hashToken(body.token);
  const vigente = await store.invitationByHash(hash, ahora());
  const cuenta = await store.accountById(sesion.accountId);
  if (!vigente || (porId && !esParaEstaCuenta(vigente, cuenta))) throw fallo(400, "invalid-token", "Esta invitación ya se usó o venció. Pide otra a quien te invitó.");
  /* Atada al correo al que se envió: un enlace reenviado por error no le da
     la casa a otra persona. Y NO se gasta, para que la persona correcta
     todavía pueda usarlo. */
  if (vigente.inviteeEmail && vigente.inviteeEmail !== cuenta?.email) {
    throw fallo(403, "wrong-account", `Esta invitación se envió a ${correoVelado(vigente.inviteeEmail)}. Entra con ese correo para aceptarla.`);
  }
  /* Quien ya tiene un espacio suyo con ese mismo id no puede sumarse a otro:
     los dos libros se confundirían, y es justo lo que un id conocido
     permitía para desviar el libro personal de alguien. Tampoco se gasta:
     el enlace sigue sirviendo si el choque se resuelve.
     La excepción es la copia que dejó esa MISMA casa: al quitar a alguien, su
     app la subía a su cuenta como propia, y desde entonces toda invitación
     nueva se rechazaba para siempre. */
  const chocaCon = vigente.ownerAccountId !== sesion.accountId ? await store.revisionOf(sesion.accountId, vigente.profileId) : null;
  if (chocaCon != null && !await esCopiaDeLaCasa(store, sesion.accountId, vigente)) {
    throw fallo(409, "profile-id-conflict", "Esta invitación coincide con un espacio tuyo. Pide una nueva a quien te invitó.");
  }
  const invitacion = await store.consumeInvitation(hash, ahora());
  if (!invitacion) throw fallo(400, "invalid-token", "Esta invitación ya se usó o venció. Pide otra a quien te invitó.");

  const localProfileId = typeof body.localProfileId === "string" && body.localProfileId.length <= 128 ? body.localProfileId : null;
  const houseProfileId = invitacion.memberProfileId ?? localProfileId;
  const memberName = invitacion.inviteeName ?? (String(body.localName ?? "").trim().slice(0, 60) || cuenta?.email?.split("@")[0] || "Integrante");
  /* Invitarse a uno mismo no es un error que valga la pena gritar, pero
     tampoco se registra una compartición consigo mismo. */
  if (invitacion.ownerAccountId !== sesion.accountId) {
    await store.addShare(invitacion.ownerAccountId, invitacion.profileId, sesion.accountId, ahora(), { houseProfileId, localProfileId, memberName });
    // Con la casa de verdad otra vez a la vista, la copia suelta sólo la taparía.
    if (chocaCon) await store.deleteDocument(sesion.accountId, invitacion.profileId);
  }
  /* Las repetidas de esa misma casa se gastan con ésta: si no, al salir de la
     casa la app volvería a ofrecer una vieja. */
  if (cuenta?.emailVerifiedAt) await store.consumeInvitationsFor(cuenta.email, invitacion.ownerAccountId, invitacion.profileId, ahora());
  const dueno = await store.accountById(invitacion.ownerAccountId);
  return jsonResponse(request, env, {
    profileId: invitacion.profileId, label: invitacion.label, sharedFrom: dueno?.email,
    ...(houseProfileId ? { houseProfileId } : {}), memberName
  });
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
  const cuenta = await store.accountById(sesion.accountId);
  if (!cuenta) throw fallo(401, "invalid-session", "La sesión venció o no es válida.");
  exigirBuenaClave(body.password, cuenta.email);
  await comprobarClaveActual(store, cuenta, body.current, "La contraseña actual no coincide.");
  await store.setPassword(sesion.accountId, await derivePassword(body.password), ahora());
  // Los enlaces de reposición pendientes se pidieron para la contraseña de antes.
  await store.invalidateResetsOf(sesion.accountId, ahora());
  await store.deleteSessionsOf(sesion.accountId);
  const nueva = await abrirSesion(request, store, sesion.accountId);
  return jsonResponse(request, env, { token: nueva.token, email: cuenta.email, expiresAt: nueva.expiresAt });
}

/** Devuelve la respuesta, o `null` si la ruta no es de cuentas. */
/** Cerrar las sesiones de los otros aparatos sin cambiar la contraseña: la
 *  laptop prestada, el teléfono perdido. La de quien lo pide sigue abierta. */
async function cerrarOtrasSesiones(request, env, store) {
  const sesion = await sesionDe(request, store);
  await store.deleteSessionsExcept(sesion.accountId, await hashToken(bearerToken(request)));
  return jsonResponse(request, env, { ok: true });
}

/** Los aparatos con la sesión abierta. El `id` es el hash guardado —no el
 *  token—: sirve para cerrarla, no para usarla. */
async function misSesiones(request, env, store) {
  const sesion = await sesionDe(request, store);
  const propia = await hashToken(bearerToken(request));
  const vivas = await store.sessionsOf(sesion.accountId, ahora());
  return jsonResponse(request, env, {
    sessions: vivas.map((s) => ({ id: s.tokenHash, device: s.device ?? null, createdAt: s.createdAt, lastSeenAt: s.lastSeenAt ?? s.createdAt, current: s.tokenHash === propia }))
  });
}

/** Cerrar la sesión de un aparato en particular. */
async function cerrarSesionDe(request, env, store, id) {
  const sesion = await sesionDe(request, store);
  if (!await store.deleteSessionOf(sesion.accountId, id)) throw fallo(404, "session-not-found", "Ese aparato ya no tenía la sesión abierta.");
  return jsonResponse(request, env, { ok: true });
}

/** Borrar la cuenta: pide la contraseña actual (una sesión abierta en un
 *  aparato prestado no debe bastar) y borra todo lo suyo del servidor. */
async function borrarCuenta(request, env, store) {
  const sesion = await sesionDe(request, store);
  const body = await readJson(request);
  const cuenta = await store.accountById(sesion.accountId);
  if (!cuenta) throw fallo(401, "invalid-session", "La sesión venció o no es válida.");
  await comprobarClaveActual(store, cuenta, body.password, "La contraseña no coincide.");
  await store.deleteAccount(sesion.accountId);
  return jsonResponse(request, env, { ok: true });
}

/** Las invitaciones que esta cuenta mandó y siguen vivas. El `id` es el
 *  hash guardado —no el código—: sirve para anularla, no para aceptarla. */
async function misInvitaciones(request, env, store) {
  const sesion = await sesionDe(request, store);
  const vivas = await store.pendingInvitationsOf(sesion.accountId, ahora());
  return jsonResponse(request, env, {
    invitations: vivas.map((i) => ({ id: i.tokenHash, profileId: i.profileId, label: i.label, inviteeEmail: i.inviteeEmail ?? null, inviteeName: i.inviteeName ?? null, createdAt: i.createdAt, expiresAt: i.expiresAt }))
  });
}

/** ¿La invitación va dirigida a esta cuenta? Sólo si se ató a un correo y esta
 *  cuenta lo CONFIRMÓ: un correo escrito y sin confirmar no prueba nada. */
const esParaEstaCuenta = (invitacion, cuenta) =>
  Boolean(invitacion.inviteeEmail && cuenta?.emailVerifiedAt && invitacion.inviteeEmail === cuenta.email);

/** Las invitaciones que esperan a esta cuenta. En el iPhone, Safari y la app
 *  de la pantalla de inicio no comparten nada: quien abría el enlace en Safari
 *  y luego instalaba la app perdía la invitación por el camino. Aquí la app la
 *  encuentra sola con entrar con ese correo. El `id` no es el código. */
async function invitacionesRecibidas(request, env, store) {
  const sesion = await sesionDe(request, store);
  const cuenta = await store.accountById(sesion.accountId);
  const invitations = [];
  if (cuenta?.emailVerifiedAt) {
    const vistas = new Set();
    for (const inv of await store.invitationsFor(cuenta.email, ahora())) {
      const casa = `${inv.ownerAccountId}:${inv.profileId}`;
      // De una misma casa, sólo la última; y ninguna de una en la que ya está.
      if (vistas.has(casa) || inv.ownerAccountId === sesion.accountId || !esParaEstaCuenta(inv, cuenta)) continue;
      vistas.add(casa);
      if (await store.shareOwnerOf(sesion.accountId, inv.profileId) === inv.ownerAccountId) continue;
      const dueno = await store.accountById(inv.ownerAccountId);
      if (!dueno) continue;
      invitations.push({ id: inv.tokenHash, label: inv.label, inviterName: inv.inviterName ?? dueno.email, inviterEmail: dueno.email, inviteeName: inv.inviteeName ?? null, expiresAt: inv.expiresAt });
    }
  }
  return jsonResponse(request, env, { invitations });
}

/** Anular una invitación mandada (al correo equivocado, o que ya no va). */
async function anularInvitacion(request, env, store, id) {
  const sesion = await sesionDe(request, store);
  if (!await store.cancelInvitation(sesion.accountId, id)) throw fallo(404, "invitation-not-found", "Esa invitación no existe o no es tuya.");
  return jsonResponse(request, env, { ok: true });
}

/** El dueño de una casa quita a quien entró por invitación. El miembro se
 *  nombra por su lugar en la casa (`houses[].members[].id`), que es lo que la
 *  app conoce. Desde ese momento ni la ve ni escribe en ella. */
async function quitarMiembro(request, env, store, profileId, houseProfileId) {
  const sesion = await sesionDe(request, store);
  const share = (await store.sharesOwnedBy(sesion.accountId))
    .find((s) => s.profileId === profileId && (s.houseProfileId === houseProfileId || s.localProfileId === houseProfileId));
  if (!share) throw fallo(404, "member-not-found", "Esa persona no está en esta casa.");
  await store.removeShare(sesion.accountId, profileId, share.memberAccountId);
  return jsonResponse(request, env, { ok: true });
}

/** Quien entró por invitación sale de la casa. Su copia local sigue en su
 *  aparato; en la cuenta deja de verla y de escribir en ella. */
async function salirDeCasa(request, env, store, profileId) {
  const sesion = await sesionDe(request, store);
  const dueno = await store.shareOwnerOf(sesion.accountId, profileId);
  if (!dueno) throw fallo(404, "share-not-found", "No formas parte de ese espacio.");
  await store.removeShare(dueno, profileId, sesion.accountId);
  return jsonResponse(request, env, { ok: true });
}

export async function handleAccountRoute(request, env, store, parts, ctx) {
  if (parts[0] !== "accounts") return null;
  /* El buzón de Atajos (ADR-0012): la clave y lo que llegó, vistos desde la cuenta. */
  const delBuzon = await handleCaptureAccountRoute(request, env, store, parts, sesionDe);
  if (delBuzon) return delBuzon;
  const deAvisos = await handleAvisosRoute(request, env, store, parts, sesionDe);
  if (deAvisos) return deAvisos;
  const m = request.method;
  if (m === "POST" && parts[1] === "register" && parts.length === 2) return await registrar(request, env, store);
  if (m === "POST" && parts[1] === "login" && parts.length === 2) return await entrar(request, env, store);
  if (m === "POST" && parts[1] === "verify" && parts.length === 2) return await verificar(request, env, store);
  if (m === "POST" && parts[1] === "verify" && parts[2] === "resend" && parts.length === 3) return await reenviarCodigo(request, env, store);
  if (m === "POST" && parts[1] === "logout" && parts.length === 2) return await salir(request, env, store);
  if (m === "GET" && parts[1] === "me" && parts.length === 2) return await quienSoy(request, env, store);
  if (m === "GET" && parts[1] === "data" && parts.length === 2) return await bajar(request, env, store);
  if (m === "GET" && parts[1] === "revisions" && parts.length === 2) return await revisiones(request, env, store);
  if (m === "POST" && parts[1] === "data" && parts.length === 2) return await subir(request, env, store, ctx);
  if (m === "GET" && parts[1] === "copies" && parts.length === 3) return await verCopias(request, env, store, parts[2]);
  if (m === "GET" && parts[1] === "copies" && parts.length === 4) return await verCopia(request, env, store, parts[2], parts[3]);
  if (m === "POST" && parts[1] === "me" && parts[2] === "delete" && parts.length === 3) return await borrarCuenta(request, env, store);
  if (m === "GET" && parts[1] === "invitations" && parts[2] === "received" && parts.length === 3) return await invitacionesRecibidas(request, env, store);
  if (m === "GET" && parts[1] === "invitations" && parts.length === 2) return await misInvitaciones(request, env, store);
  if (m === "DELETE" && parts[1] === "invitations" && parts.length === 3) return await anularInvitacion(request, env, store, parts[2]);
  if (m === "DELETE" && parts[1] === "shares" && parts.length === 5 && parts[3] === "members") return await quitarMiembro(request, env, store, parts[2], parts[4]);
  if (m === "DELETE" && parts[1] === "shares" && parts.length === 3) return await salirDeCasa(request, env, store, parts[2]);
  if (m === "GET" && parts[1] === "sessions" && parts.length === 2) return await misSesiones(request, env, store);
  if (m === "DELETE" && parts[1] === "sessions" && parts.length === 3) return await cerrarSesionDe(request, env, store, parts[2]);
  if (m === "POST" && parts[1] === "sessions" && parts[2] === "revoke-others" && parts.length === 3) return await cerrarOtrasSesiones(request, env, store);
  if (m === "POST" && parts[1] === "password" && parts.length === 2) return await cambiarClaveDesdeDentro(request, env, store);
  if (m === "POST" && parts[1] === "invitations" && parts.length === 2) return await invitar(request, env, store);
  if (m === "POST" && parts[1] === "invitations" && parts[2] === "preview" && parts.length === 3) return await verInvitacion(request, env, store);
  if (m === "POST" && parts[1] === "invitations" && parts[2] === "accept" && parts.length === 3) return await aceptarInvitacion(request, env, store);
  if (m === "POST" && parts[1] === "reset" && parts.length === 2) return await pedirReposicion(request, env, store);
  if (m === "POST" && parts[1] === "reset" && parts[2] === "confirm" && parts.length === 3) return await cambiarClave(request, env, store);
  return null;
}
