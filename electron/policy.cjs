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

module.exports = { devServerUrl, qaMode, smokeMode, allowPermission };
