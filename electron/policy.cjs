"use strict";

/* Reglas del proceso principal que se pueden probar sin Electron (E11).
 *
 * - Las variables de desarrollo y de QA sólo valen en una app SIN empaquetar:
 *   en la instalada, un FLOWTRACKER_DEV_SERVER_URL en el entorno convertía en
 *   «confiable» cualquier origen para el puente que lee el llavero.
 * - Negar TODO permiso apagaba también las notificaciones, y los avisos de la
 *   app no llegaban nunca en escritorio. Se permiten sólo las notificaciones y
 *   sólo a la propia app. */

function devServerUrl(env, isPackaged) {
  return isPackaged ? undefined : env.FLOWTRACKER_DEV_SERVER_URL || undefined;
}

function qaMode(env, isPackaged) {
  return !isPackaged && env.FLOWTRACKER_QA === "1";
}

function smokeMode(env, isPackaged) {
  return !isPackaged && env.FLOWTRACKER_SMOKE === "1";
}

function allowPermission(permission, requestingUrl, isTrustedRendererUrl) {
  return permission === "notifications" && Boolean(requestingUrl) && isTrustedRendererUrl(requestingUrl);
}

/* Las acciones de la cuenta que llevan un identificador en la ruta, o que se
   sumaron después de las primeras: cortar otras sesiones, borrar la cuenta,
   anular una invitación, quitar a alguien de la casa o salir de ella. Sin esto
   Ajustes › Cuenta las rechazaba en la app de escritorio, justo las que hacen
   falta cuando se pierde un teléfono. Lista cerrada: método y ruta exactos. */
const ID = "[A-Za-z0-9_-]{1,128}";
const ACCOUNT_ACTIONS = [
  ["POST", /^\/sessions\/revoke-others$/],
  ["GET", /^\/sessions$/],
  ["GET", /^\/revisions$/],
  // Los avisos (ADR-0015). Aquí se usa la lista de pagos: pagar en la computadora retira el aviso del iPhone.
  ["GET", /^\/push$/],
  ["POST", /^\/push(\/(delete|agenda))?$/],
  ["GET", new RegExp(`^/copies/${ID}(/\\d{4}-\\d{2}-\\d{2})?$`)],
  ["DELETE", new RegExp(`^/sessions/${ID}$`)],
  ["POST", /^\/me\/delete$/],
  ["GET", /^\/invitations\/received$/],
  ["DELETE", new RegExp(`^/invitations/${ID}$`)],
  ["DELETE", new RegExp(`^/shares/${ID}$`)],
  ["DELETE", new RegExp(`^/shares/${ID}/members/${ID}$`)]
];

function allowAccountAction(method, accountPath) {
  return typeof accountPath === "string" && ACCOUNT_ACTIONS.some(([m, ruta]) => m === method && ruta.test(accountPath));
}

module.exports = { allowAccountAction, devServerUrl, qaMode, smokeMode, allowPermission };
