"use strict";

const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { app, BrowserWindow, Menu, ipcMain, net, protocol, session, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const APP_SCHEME = "flowtracker";
const APP_HOST = "app";
const PRODUCTION_SYNC_ORIGIN = "https://flowtracker-private.flowtracker-gonzalo.workers.dev";
const KEYCHAIN_SERVICE = "FlowTracker Personal Sync";
const KEYCHAIN_ACCOUNT = "com.flowtracker.desktop";
const policy = require("./policy.cjs");
// Sólo sin empaquetar: en la app instalada, el entorno no cambia en quién se confía (policy.cjs).
const DEV_SERVER_URL = policy.devServerUrl(process.env, app.isPackaged);
const SMOKE_MODE = policy.smokeMode(process.env, app.isPackaged);
const QA_MODE = policy.qaMode(process.env, app.isPackaged);
const execFileAsync = promisify(execFile);

if (SMOKE_MODE && process.env.FLOWTRACKER_SMOKE_USER_DATA) {
  app.setPath("userData", process.env.FLOWTRACKER_SMOKE_USER_DATA);
}
if (QA_MODE && process.env.FLOWTRACKER_QA_USER_DATA) {
  app.setPath("userData", process.env.FLOWTRACKER_QA_USER_DATA);
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: false
    }
  }
]);

let mainWindow = null;
let smokeFinished = false;

function appRoot() {
  return app.getAppPath();
}

function rendererRoot() {
  return path.join(appRoot(), "dist");
}

function resolveRendererPath(requestUrl) {
  const url = new URL(requestUrl);
  if (url.protocol !== `${APP_SCHEME}:` || url.host !== APP_HOST) return null;

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  } catch {
    return null;
  }

  const root = path.resolve(rendererRoot());
  const candidate = path.resolve(root, `.${decodedPath}`);
  if (candidate !== root && !candidate.startsWith(`${root}${path.sep}`)) return null;
  return candidate;
}

async function registerAppProtocol() {
  await protocol.handle(APP_SCHEME, async (request) => {
    const filePath = resolveRendererPath(request.url);
    if (!filePath) return new Response("Not found", { status: 404 });

    try {
      return await net.fetch(pathToFileURL(filePath).toString());
    } catch {
      return new Response("Not found", { status: 404 });
    }
  });
}

function isTrustedRendererUrl(target) {
  try {
    const url = new URL(target);
    if (DEV_SERVER_URL) return url.origin === new URL(DEV_SERVER_URL).origin;
    return url.protocol === `${APP_SCHEME}:` && url.host === APP_HOST;
  } catch {
    return false;
  }
}

function configuredSyncOrigin() {
  if (QA_MODE && process.env.FLOWTRACKER_QA_SYNC_ORIGIN) {
    const url = new URL(process.env.FLOWTRACKER_QA_SYNC_ORIGIN);
    const localHttp = url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
    if (url.origin !== process.env.FLOWTRACKER_QA_SYNC_ORIGIN || (!localHttp && url.protocol !== "https:")) {
      throw new Error("El origen de QA de sincronización no es válido.");
    }
    return url.origin;
  }
  return PRODUCTION_SYNC_ORIGIN;
}

function isCapabilityHash(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

function validatedProvisionRequest(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("La solicitud de conexión no es válida.");
  }
  const { relayUrl, workspace } = payload;
  if (relayUrl !== configuredSyncOrigin()) {
    throw new Error("La dirección de sincronización no pertenece a FlowTracker.");
  }
  if (!workspace || typeof workspace !== "object" || Array.isArray(workspace)) {
    throw new Error("La solicitud de conexión no incluye un espacio válido.");
  }
  const keys = Object.keys(workspace).sort();
  const expectedKeys = ["adminTokenHash", "currentKeyVersion", "readTokenHash", "workspaceId", "writeTokenHash"];
  if (keys.length !== expectedKeys.length || keys.some((key, index) => key !== expectedKeys[index])) {
    throw new Error("La solicitud de conexión contiene datos inesperados.");
  }
  if (
    typeof workspace.workspaceId !== "string"
    || workspace.workspaceId.length < 16
    || workspace.workspaceId.length > 128
    || !/^[A-Za-z0-9_-]+$/.test(workspace.workspaceId)
    || !isCapabilityHash(workspace.readTokenHash)
    || !isCapabilityHash(workspace.writeTokenHash)
    || !isCapabilityHash(workspace.adminTokenHash)
    || !Number.isSafeInteger(workspace.currentKeyVersion)
    || workspace.currentKeyVersion < 1
  ) {
    throw new Error("La solicitud de conexión no supera la validación de seguridad.");
  }
  return { relayUrl, workspace };
}

async function provisioningSecret() {
  if (QA_MODE && process.env.FLOWTRACKER_QA_PROVISIONING_SECRET) {
    return process.env.FLOWTRACKER_QA_PROVISIONING_SECRET;
  }
  if (process.platform !== "darwin") {
    throw new Error("La conexión automática todavía requiere FlowTracker para macOS.");
  }
  try {
    const { stdout } = await execFileAsync("/usr/bin/security", [
      "find-generic-password",
      "-w",
      "-s", KEYCHAIN_SERVICE,
      "-a", KEYCHAIN_ACCOUNT
    ], {
      encoding: "utf8",
      timeout: 10_000,
      maxBuffer: 4_096,
      windowsHide: true
    });
    const secret = stdout.trim();
    if (secret.length < 32 || secret.length > 256) throw new Error("invalid-keychain-secret");
    return secret;
  } catch {
    throw new Error("FlowTracker no encontró su credencial segura en el llavero de este Mac. Reinstala la app o vuelve a configurar la conexión.");
  }
}

function installPersonalSyncBridge() {
  ipcMain.handle("flowtracker:provision-personal-sync", async (event, payload) => {
    if (!isTrustedRendererUrl(event.senderFrame?.url ?? event.sender.getURL())) {
      return { ok: false, status: 403, code: "renderer-forbidden", message: "La ventana no está autorizada." };
    }
    try {
      const request = validatedProvisionRequest(payload);
      const secret = await provisioningSecret();
      const response = await net.fetch(`${request.relayUrl}/api/sync/v1/workspaces`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Origin": `${APP_SCHEME}://${APP_HOST}`,
          "X-FlowTracker-Provisioning": secret
        },
        body: JSON.stringify(request.workspace),
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer"
      });
      if (response.ok) return { ok: true, status: response.status };
      try {
        const body = await response.json();
        return {
          ok: false,
          status: response.status,
          code: typeof body?.error?.code === "string" ? body.error.code : "provision-failed",
          message: typeof body?.error?.message === "string" ? body.error.message : "No se pudo preparar la conexión."
        };
      } catch {
        return { ok: false, status: response.status, code: "provision-failed", message: "No se pudo preparar la conexión." };
      }
    } catch (error) {
      return {
        ok: false,
        status: 500,
        code: "desktop-provision-failed",
        message: error instanceof Error ? error.message : "No se pudo preparar la conexión."
      };
    }
  });
}

/* La cuenta, desde la app de escritorio (ADR-0010). La ventana vive en
   `flowtracker://app` —o en el servidor de Vite en desarrollo—, donde no hay
   API: pedir `/api/sync/v1/accounts/login` a su propio origen devolvía «Not
   found» y la puerta decía «No se pudo contactar con el servidor» (Gonzalo,
   2026-09-23). Las peticiones de la cuenta pasan por aquí hacia el relay
   publicado, con el origen de la app, que el relay ya autoriza. */
/* El buzón de Atajos (ADR-0012) va por aquí también: la clave y lo que llegó.
   Sus borrados son POST «…/delete» porque este puente sólo lleva GET y POST. */
const ACCOUNT_PATH = /^\/(register|login|logout|me|data|password|verify(\/resend)?|invitations(\/(accept|preview))?|reset(\/confirm)?|capture-key(\/(delete|categories|total|summary))?|captures(\/[A-Za-z0-9_-]{1,64}\/delete)?)$/;

function installAccountBridge() {
  ipcMain.handle("flowtracker:account-request", async (event, payload) => {
    if (!isTrustedRendererUrl(event.senderFrame?.url ?? event.sender.getURL())) {
      return { status: 403, body: JSON.stringify({ error: { code: "renderer-forbidden", message: "La ventana no está autorizada." } }) };
    }
    const { path: accountPath, method, body, token } = payload ?? {};
    const basica = typeof accountPath === "string" && ACCOUNT_PATH.test(accountPath) && (method === "GET" || method === "POST");
    if (!basica && !policy.allowAccountAction(method, accountPath)) {
      return { status: 400, body: JSON.stringify({ error: { code: "invalid-request", message: "La petición a la cuenta no es válida." } }) };
    }
    if ((body != null && typeof body !== "string") || (token != null && typeof token !== "string")) {
      return { status: 400, body: JSON.stringify({ error: { code: "invalid-request", message: "La petición a la cuenta no es válida." } }) };
    }
    try {
      const response = await net.fetch(`${configuredSyncOrigin()}/api/sync/v1/accounts${accountPath}`, {
        method,
        headers: {
          "Origin": `${APP_SCHEME}://${APP_HOST}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        ...(body ? { body } : {}),
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer"
      });
      return { status: response.status, body: response.status === 204 ? "" : await response.text() };
    } catch {
      return { status: 503, body: JSON.stringify({ error: { code: "offline", message: "Sin conexión con el servidor. Revisa tu internet y vuelve a intentarlo." } }) };
    }
  });
}

function openExternalHttps(target) {
  try {
    const url = new URL(target);
    if (url.protocol === "https:") void shell.openExternal(url.toString());
  } catch {
    // Invalid and untrusted URLs are intentionally ignored.
  }
}

function installApplicationMenu() {
  const template = [
    ...(process.platform === "darwin"
      ? [{
          label: app.name,
          submenu: [
            { role: "about" },
            { type: "separator" },
            { role: "services" },
            { type: "separator" },
            { role: "hide" },
            { role: "hideOthers" },
            { role: "unhide" },
            { type: "separator" },
            { role: "quit" }
          ]
        }]
      : []),
    { label: "Editar", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
    { label: "Ver", submenu: [{ role: "reload" }, { role: "forceReload" }, { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }] },
    { label: "Ventana", submenu: [{ role: "minimize" }, { role: "zoom" }, ...(process.platform === "darwin" ? [{ type: "separator" }, { role: "front" }] : [{ role: "close" }])] }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function finishSmokeTest(payload, exitCode) {
  if (!SMOKE_MODE || smokeFinished) return;
  smokeFinished = true;
  const line = exitCode === 0 ? "FLOWTRACKER_ELECTRON_SMOKE" : "FLOWTRACKER_ELECTRON_SMOKE_ERROR";
  console.log(`${line} ${JSON.stringify(payload)}`);
  app.exit(exitCode);
}

async function createWindow() {
  const win = new BrowserWindow({
    title: "FlowTracker",
    width: 1440,
    height: 932,
    minWidth: 1024,
    minHeight: 641,
    show: false,
    backgroundColor: "#F2F0E6",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: true
    }
  });

  mainWindow = win;
  win.once("ready-to-show", () => {
    if (!SMOKE_MODE) win.show();
  });
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalHttps(url);
    return { action: "deny" };
  });
  if (SMOKE_MODE) {
    win.webContents.on("console-message", (details) => {
      console.error(`FLOWTRACKER_RENDERER_CONSOLE ${details.level} ${details.message}`);
    });
  }
  win.webContents.on("will-navigate", (event, url) => {
    if (!isTrustedRendererUrl(url)) {
      event.preventDefault();
      openExternalHttps(url);
    }
  });
  win.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedUrl, isMainFrame) => {
    if (isMainFrame) finishSmokeTest({ errorCode, errorDescription, url: validatedUrl }, 1);
  });
  win.webContents.on("did-finish-load", async () => {
    if (!SMOKE_MODE) return;
    try {
      let result = null;
      for (let attempt = 0; attempt < 100; attempt += 1) {
        result = await win.webContents.executeJavaScript(`({
          title: document.title,
          rootMounted: Boolean(document.querySelector('#root')?.children.length),
          desktopBridge: window.flowTrackerDesktop?.isElectron === true,
          protocol: location.protocol,
          bodyTextLength: document.body.innerText.length,
          windowSize: ${JSON.stringify(win.getSize())}
        })`);
        if (result.rootMounted && result.bodyTextLength > 0) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const expectedProtocol = DEV_SERVER_URL ? new URL(DEV_SERVER_URL).protocol : `${APP_SCHEME}:`;
      const passed = result?.title === "FlowTracker" && result.rootMounted && result.desktopBridge && result.protocol === expectedProtocol && result.bodyTextLength > 0 && result.windowSize?.[0] === 1440 && result.windowSize?.[1] === 932;
      finishSmokeTest(result ?? { message: "No se pudo inspeccionar el renderer." }, passed ? 0 : 1);
    } catch (error) {
      finishSmokeTest({ message: error instanceof Error ? error.message : String(error) }, 1);
    }
  });

  if (DEV_SERVER_URL) await win.loadURL(DEV_SERVER_URL);
  else await win.loadURL(`${APP_SCHEME}://${APP_HOST}/index.html`);
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId("com.flowtracker.desktop");
    // Sin empaquetar el Dock mostraba el ícono de Electron; el lanzador de desarrollo es el de uso diario.
    if (!app.isPackaged && process.platform === "darwin") {
      app.dock?.setIcon(path.join(__dirname, "assets", "FlowTracker-1024.png"));
    }
    // Todo negado salvo las notificaciones de la propia app: sin ellas los avisos no llegaban.
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) =>
      callback(policy.allowPermission(permission, details?.requestingUrl || webContents?.getURL?.(), isTrustedRendererUrl)));
    installPersonalSyncBridge();
  installAccountBridge();
    if (SMOKE_MODE) {
      session.defaultSession.webRequest.onErrorOccurred({ urls: [`${APP_SCHEME}://*/*`] }, (details) => {
        if (!smokeFinished && details.error !== "net::ERR_ABORTED") {
          console.error(`FLOWTRACKER_RENDERER_REQUEST_ERROR ${details.error} ${details.url}`);
        }
      });
    }
    installApplicationMenu();
    if (!DEV_SERVER_URL) await registerAppProtocol();
    await createWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) void createWindow();
    });
  }).catch((error) => {
    finishSmokeTest({ message: error instanceof Error ? error.message : String(error) }, 1);
    if (!SMOKE_MODE) {
      console.error(error);
      app.quit();
    }
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
