import {
  LIMITS,
  bearerToken,
  capabilityHash,
  corsHeaders,
  emptyResponse,
  errorResponse,
  hashIsValid,
  jsonResponse,
  opaqueIdIsValid,
  readJson,
  responseHeaders,
  secureEqual
} from "./util.js";
import { validatePublicEnvelope } from "./rules.js";
import { handleAccountRoute } from "./account-routes.js";
import { handleCaptureRoute } from "./capture.js";

export const SYNC_BASE_PATH = "/api/sync/v1";
export const isSyncPath = (pathname) => pathname === SYNC_BASE_PATH || pathname.startsWith(`${SYNC_BASE_PATH}/`);

const requestError = (status, code, message) => Object.assign(new Error(message), { status, code });

async function authorize(request, store, workspaceId, kind) {
  const token = bearerToken(request);
  if (!token) throw requestError(401, "missing-capability", "Falta la capability de sincronización.");
  const workspace = await store.workspace(workspaceId);
  if (!workspace) throw requestError(404, "workspace-not-found", "El workspace remoto no existe.");
  const expected = workspace[`${kind}TokenHash`];
  const supplied = await capabilityHash(token);
  if (!secureEqual(expected, supplied)) throw requestError(401, "invalid-capability", "La capability no es válida.");
  return workspace;
}

const parseRoute = (pathname) => pathname.slice(SYNC_BASE_PATH.length).split("/").filter(Boolean).map((parte) => {
  try {
    return decodeURIComponent(parte);
  } catch {
    // Un escape roto es una ruta que no existe, no un fallo interno.
    throw requestError(400, "invalid-path", "Ruta inválida.");
  }
});
const positiveInt = (value, fallback, max) => {
  if (value == null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > max) throw requestError(400, "invalid-pagination", "Cursor o límite inválido.");
  return parsed;
};

async function provision(request, env, store) {
  const supplied = request.headers.get("x-flowtracker-provisioning") ?? "";
  if (!env.SYNC_PROVISIONING_SECRET || !secureEqual(supplied, env.SYNC_PROVISIONING_SECRET)) {
    throw requestError(401, "invalid-provisioning-secret", "No se puede provisionar el workspace.");
  }
  const body = await readJson(request);
  if (!opaqueIdIsValid(body.workspaceId) || !hashIsValid(body.readTokenHash)
    || !hashIsValid(body.writeTokenHash) || !hashIsValid(body.adminTokenHash)
    || !Number.isSafeInteger(body.currentKeyVersion ?? 1) || (body.currentKeyVersion ?? 1) < 1) {
    throw requestError(400, "invalid-workspace", "Contrato de workspace inválido.");
  }
  const created = await store.createWorkspace({
    workspaceId: body.workspaceId,
    readTokenHash: body.readTokenHash,
    writeTokenHash: body.writeTokenHash,
    adminTokenHash: body.adminTokenHash,
    currentKeyVersion: body.currentKeyVersion ?? 1,
    createdAt: Date.now()
  });
  if (!created) throw requestError(409, "workspace-exists", "El workspace remoto ya existe.");
  return jsonResponse(request, env, { workspaceId: body.workspaceId, capabilityEpoch: 1, currentKeyVersion: body.currentKeyVersion ?? 1 }, 201);
}

async function push(request, env, store, workspaceId) {
  await authorize(request, store, workspaceId, "write");
  const body = await readJson(request);
  if (!Array.isArray(body.events) || body.events.length < 1 || body.events.length > LIMITS.maxPushEvents) {
    throw requestError(400, "invalid-batch", `El lote debe contener entre 1 y ${LIMITS.maxPushEvents} eventos.`);
  }
  const events = [];
  const rejected = [];
  for (const raw of body.events) {
    const result = await validatePublicEnvelope(raw);
    if (result.ok) events.push(result.event);
    else rejected.push({ eventId: typeof raw?.eventId === "string" ? raw.eventId : null, code: result.code });
  }
  const stored = events.length ? await store.pushEvents(workspaceId, events, Date.now()) : { accepted: [], duplicates: [], rejected: [] };
  const response = { ...stored, rejected: [...rejected, ...stored.rejected] };
  return jsonResponse(request, env, response, response.rejected.length ? 409 : 200);
}

async function pull(request, env, store, workspaceId, url) {
  await authorize(request, store, workspaceId, "read");
  const after = positiveInt(url.searchParams.get("after"), 0, Number.MAX_SAFE_INTEGER);
  const limit = positiveInt(url.searchParams.get("limit"), LIMITS.defaultPullEvents, LIMITS.maxPullEvents);
  return jsonResponse(request, env, await store.pullEvents(workspaceId, after, Math.max(1, limit)));
}

async function acknowledge(request, env, store, workspaceId) {
  await authorize(request, store, workspaceId, "read");
  const body = await readJson(request);
  if (!opaqueIdIsValid(body.deviceId) || !Number.isSafeInteger(body.cursor) || body.cursor < 0) {
    throw requestError(400, "invalid-ack", "Ack inválido.");
  }
  await store.acknowledge(workspaceId, body.deviceId, body.cursor, Date.now());
  return emptyResponse(request, env);
}

async function rotate(request, env, store, workspaceId) {
  await authorize(request, store, workspaceId, "admin");
  const body = await readJson(request);
  if (!Number.isSafeInteger(body.expectedEpoch) || body.expectedEpoch < 1
    || !Number.isSafeInteger(body.currentKeyVersion) || body.currentKeyVersion < 1
    || !hashIsValid(body.readTokenHash) || !hashIsValid(body.writeTokenHash) || !hashIsValid(body.adminTokenHash)) {
    throw requestError(400, "invalid-rotation", "Rotación inválida.");
  }
  const capabilityEpoch = await store.rotateCapabilities(workspaceId, body.expectedEpoch, {
    readTokenHash: body.readTokenHash,
    writeTokenHash: body.writeTokenHash,
    adminTokenHash: body.adminTokenHash,
    currentKeyVersion: body.currentKeyVersion,
    updatedAt: Date.now()
  });
  if (!capabilityEpoch) throw requestError(409, "rotation-conflict", "El epoch o la versión de clave cambió.");
  return jsonResponse(request, env, { capabilityEpoch, currentKeyVersion: body.currentKeyVersion });
}

async function remove(request, env, store, workspaceId) {
  await authorize(request, store, workspaceId, "admin");
  await store.deleteWorkspace(workspaceId);
  return emptyResponse(request, env);
}

const MAX_VAULT_CHARS = 64 * 1024;

async function depositVault(request, env, store, workspaceId) {
  await authorize(request, store, workspaceId, "admin");
  const body = await readJson(request);
  if (!hashIsValid(body.lookupId) || typeof body.vault !== "string" || !body.vault) {
    throw requestError(400, "invalid-vault", "El sobre de recuperación no tiene la forma esperada.");
  }
  if (body.vault.length > MAX_VAULT_CHARS) throw requestError(413, "vault-too-large", "El sobre de recuperación es demasiado grande.");
  await store.putRecoveryVault(workspaceId, body.lookupId, body.vault, Date.now());
  return emptyResponse(request, env);
}

async function recoverVault(request, env, store, lookupId) {
  // Mal formado o inexistente responden igual: no se confirma nada a quien tantea.
  const encontrado = hashIsValid(lookupId) ? await store.recoveryVault(lookupId) : null;
  if (!encontrado) throw requestError(404, "vault-not-found", "No hay un sobre de recuperación para ese código.");
  return jsonResponse(request, env, encontrado);
}

export async function handleSyncRequest(request, env, store) {
  try {
    const url = new URL(request.url);
    if (!isSyncPath(url.pathname)) return null;
    // Fail before parsing/auth so a disallowed web origin cannot probe endpoint behavior.
    corsHeaders(request, env);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: responseHeaders(request, env, {
        "Access-Control-Allow-Headers": "Authorization, Content-Type, X-FlowTracker-Provisioning",
        "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
        "Access-Control-Max-Age": "600"
      }) });
    }
    const parts = parseRoute(url.pathname);
    if (request.method === "GET" && parts.length === 1 && parts[0] === "health") {
      return jsonResponse(request, env, { status: "ok", protocol: 1 });
    }
    /* Las cuentas (ADR-0010) cuelgan del mismo prefijo y del mismo CORS. Se
       resuelven antes que los workspaces porque no comparten nada con ellos:
       ni capability, ni ruta, ni modelo de confianza. */
    const deCuenta = await handleAccountRoute(request, env, store, parts);
    if (deCuenta) return deCuenta;
    /* El atajo del iPhone escribe en el buzón con su propia clave (ADR-0012). */
    const delAtajo = await handleCaptureRoute(request, env, store, parts);
    if (delAtajo) return delAtajo;
    if (request.method === "POST" && parts.length === 1 && parts[0] === "workspaces") return await provision(request, env, store);
    /* El sobre de recuperación se pide sin capability: el lookupId, derivado
       del código de 256 bits, ES la capability (Y6). */
    if (request.method === "GET" && parts[0] === "recovery" && parts.length === 2) return await recoverVault(request, env, store, parts[1]);
    if (parts[0] !== "workspaces" || !opaqueIdIsValid(parts[1])) throw requestError(404, "route-not-found", "Ruta de sincronización desconocida.");
    const workspaceId = parts[1];
    if (request.method === "POST" && parts[2] === "events" && parts.length === 3) return await push(request, env, store, workspaceId);
    if (request.method === "GET" && parts[2] === "events" && parts.length === 3) return await pull(request, env, store, workspaceId, url);
    if (request.method === "POST" && parts[2] === "acks" && parts.length === 3) return await acknowledge(request, env, store, workspaceId);
    if (request.method === "POST" && parts[2] === "capabilities" && parts[3] === "rotate" && parts.length === 4) return await rotate(request, env, store, workspaceId);
    if (request.method === "POST" && parts[2] === "recovery" && parts.length === 3) return await depositVault(request, env, store, workspaceId);
    if (request.method === "DELETE" && parts.length === 2) return await remove(request, env, store, workspaceId);
    throw requestError(404, "route-not-found", "Ruta de sincronización desconocida.");
  } catch (error) {
    return errorResponse(request, env, error);
  }
}
