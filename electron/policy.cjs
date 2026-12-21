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

/* Lo que la ventana puede pedirle a la cuenta sobre la casa y las sesiones. Las
   pantallas existían y en la app de escritorio no hacían nada: quitar a alguien,
   salir de una casa y anular una invitación van con DELETE, que el puente
   convertía en GET, y las otras no estaban en la lista. */
const ID = "[A-Za-z0-9._~%-]{1,200}";
const RUTAS_DE_CUENTA = [
  ["GET", /^\/revisions$/],
  ["POST", /^\/me\/delete$/],
  ["POST", /^\/sessions\/revoke-others$/],
  ["DELETE", new RegExp(`^/invitations/${ID}$`)],
  ["DELETE", new RegExp(`^/shares/${ID}(/members/${ID})?$`)]
];
const isHouseAccountRequest = (method, accountPath) =>
  typeof accountPath === "string" && RUTAS_DE_CUENTA.some(([verb, ruta]) => verb === method && ruta.test(accountPath));

module.exports = {
  isHouseAccountRequest, devServerUrl, qaMode, smokeMode, allowPermission };
