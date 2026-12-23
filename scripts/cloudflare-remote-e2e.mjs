import { spawn } from "node:child_process";
import { formularioEntero } from "./lib/formulario-entero.mjs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { _electron as electron } from "playwright";
import { chromium } from "./lib/navegador.mjs";
import { sembrarSesion, abrirConexionPorCodigo } from "./lib/qa-session.mjs";

const root = process.cwd();
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const wranglerPrefix = ["--yes", "wrangler@4.113.0"];
const originInput = process.argv[2]?.trim() ?? "";
const provisioningSecret = process.env.FLOWTRACKER_REMOTE_PROVISIONING_SECRET?.trim() ?? "";
const wranglerConfig = path.resolve(process.env.FLOWTRACKER_REMOTE_WRANGLER_CONFIG ?? "wrangler.jsonc");
const temporary = await mkdtemp(path.join(tmpdir(), "flowtracker-cloudflare-remote-"));
const userDataPath = path.join(temporary, "electron-user-data");
const backupPath = path.join(temporary, "flowtracker-sync-backup.sql");
const restoreConfigPath = path.join(temporary, "wrangler-restore.jsonc");
const restorePersistencePath = path.join(temporary, "restored-d1");
const screenshotDirectory = path.join(tmpdir(), "flowtracker-cloudflare-remote-ui-qa");
const fictitiousExpense = "Prueba remota ficticia E2E";

let origin;
try {
  const parsed = new URL(originInput);
  if (parsed.protocol !== "https:" || parsed.origin !== originInput || parsed.pathname !== "/") {
    throw new Error("invalid-origin");
  }
  origin = parsed.origin;
} catch {
  throw new Error("Uso: npm run qa:cloudflare-remote -- https://worker.example (origen HTTPS exacto).");
}
if (provisioningSecret.length < 32) {
  throw new Error("FLOWTRACKER_REMOTE_PROVISIONING_SECRET no está definido o es demasiado corto.");
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env: { ...process.env, NO_COLOR: "1", ...options.env },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }
      reject(new Error(`${command} terminó con código ${code}.\n${stdout}\n${stderr}`));
    });
  });
}

const runWrangler = (args) => run(npx, [...wranglerPrefix, ...args]);

async function launchDesktop() {
  const app = await electron.launch({
    args: ["."],
    env: {
      ...process.env,
      FLOWTRACKER_QA: "1",
      FLOWTRACKER_QA_USER_DATA: userDataPath,
      FLOWTRACKER_QA_SYNC_ORIGIN: origin,
      ...(process.env.FLOWTRACKER_REMOTE_USE_KEYCHAIN === "1"
        ? {}
        : { FLOWTRACKER_QA_PROVISIONING_SECRET: provisioningSecret })
    }
  });
  const page = await app.firstWindow();
  await page.waitForSelector("#root > *");
  return { app, page };
}

async function readDesktopAdmin(page) {
  return page.evaluate(async () => {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("flowtracker-personal-sync");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const get = request.result.transaction("configs").objectStore("configs").get("active");
        get.onerror = () => reject(get.error);
        get.onsuccess = () => {
          const config = get.result;
          request.result.close();
          resolve(config ? {
            workspaceId: config.capabilities.workspaceId,
            adminToken: config.capabilities.adminToken,
            relayUrl: config.relayUrl
          } : null);
        };
      };
    });
  });
}

async function inspectDesktopDelivery(page) {
  return page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("flowtracker-personal-sync");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    const read = (storeName, key) => new Promise((resolve, reject) => {
      const request = database.transaction(storeName).objectStore(storeName).get(key);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    const config = await read("configs", "active");
    const replica = config ? await read("replicas", config.capabilities.workspaceId) : null;
    if (!config || !replica) {
      database.close();
      return { configured: Boolean(config), replica: Boolean(replica) };
    }
    const pullResponse = await fetch(`${config.relayUrl}/api/sync/v1/workspaces/${encodeURIComponent(config.capabilities.workspaceId)}/events?after=0&limit=100`, {
      headers: { Authorization: `Bearer ${config.capabilities.readToken}` },
      cache: "no-store"
    });
    const pullBody = await pullResponse.json().catch(() => null);
    let retryPush = null;
    if (!(pullBody?.events?.length) && replica.outbox?.length) {
      const events = replica.outbox.map(({ workspaceId: _workspaceId, ...event }) => event);
      const pushResponse = await fetch(`${config.relayUrl}/api/sync/v1/workspaces/${encodeURIComponent(config.capabilities.workspaceId)}/events`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.capabilities.writeToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ events }),
        cache: "no-store"
      });
      retryPush = { status: pushResponse.status, body: await pushResponse.json().catch(() => null) };
    }
    database.close();
    return {
      configured: true,
      replica: { cursor: replica.cursor, outbox: replica.outbox?.length ?? null, lastQueuedUpdatedAt: replica.lastQueuedUpdatedAt },
      pull: { status: pullResponse.status, events: pullBody?.events?.length ?? null },
      retryPush
    };
  });
}

async function cleanupWorkspace(cleanup) {
  if (!cleanup) return;
  await fetch(`${cleanup.relayUrl}/api/sync/v1/workspaces/${encodeURIComponent(cleanup.workspaceId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${cleanup.adminToken}` },
    cache: "no-store"
  }).catch(() => {});
}

async function waitForProvisioningSecret() {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const response = await fetch(`${origin}/api/sync/v1/workspaces`, {
      method: "POST",
      headers: {
        Origin: "flowtracker://app",
        "Content-Type": "application/json",
        "X-FlowTracker-Provisioning": provisioningSecret
      },
      body: "{}",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000)
    });
    const payload = await response.json().catch(() => null);
    if (response.status === 400 && payload?.error?.code === "invalid-workspace") return;
    if (response.status !== 401 || payload?.error?.code !== "invalid-provisioning-secret") {
      throw new Error(`El preflight de aprovisionamiento respondió ${response.status}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error("El secreto temporal no se propagó al relay remoto dentro de 45 segundos.");
}

let browser;
let desktop;
let cleanup;
try {
  await mkdir(screenshotDirectory, { recursive: true });
  await run(npm, ["run", "build"], { env: { FLOWTRACKER_SYNC_ORIGIN: origin } });

  const health = await fetch(`${origin}/api/sync/v1/health`, {
    headers: { Origin: origin },
    signal: AbortSignal.timeout(10_000)
  });
  if (
    health.status !== 200
    || health.headers.get("x-flowtracker-sync-protocol") !== "1"
    || !health.headers.get("cache-control")?.includes("no-store")
  ) throw new Error("El health remoto no cumple el contrato.");

  const deepRoute = await fetch(`${origin}/gastos/movimientos`, {
    headers: { Accept: "text/html" },
    signal: AbortSignal.timeout(10_000)
  });
  if (deepRoute.status !== 200 || !(await deepRoute.text()).includes('<div id="root"></div>')) {
    throw new Error("El fallback SPA remoto no respondió correctamente.");
  }

  const deniedOrigin = await fetch(`${origin}/api/sync/v1/health`, {
    headers: { Origin: "https://example.invalid" },
    signal: AbortSignal.timeout(10_000)
  });
  if (deniedOrigin.status !== 403) throw new Error("El relay remoto aceptó un origen no autorizado.");

  const electronPreflight = await fetch(`${origin}/api/sync/v1/health`, {
    method: "OPTIONS",
    headers: {
      Origin: "flowtracker://app",
      "Access-Control-Request-Method": "GET"
    },
    signal: AbortSignal.timeout(10_000)
  });
  if (
    electronPreflight.status !== 204
    || electronPreflight.headers.get("access-control-allow-origin") !== "flowtracker://app"
  ) throw new Error("El relay remoto no autorizó el origen exacto de Electron.");

  await waitForProvisioningSecret();

  desktop = await launchDesktop();
  let lastDesktopRelayHeaders;
  const desktopErrors = [];
  desktop.page.on("pageerror", (error) => desktopErrors.push(error.stack ?? error.message));
  desktop.page.on("request", (request) => {
    if (request.url().startsWith(`${origin}/api/sync/`)) {
      lastDesktopRelayHeaders = request.allHeaders().catch(() => ({}));
    }
  });
  const runtimePolicy = await desktop.page.evaluate(async (relayOrigin) => {
    const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content") ?? "";
    const response = await fetch(`${relayOrigin}/api/sync/v1/health`);
    return { pageOrigin: location.origin, health: response.status, csp };
  }, origin);
  const observedElectronOrigin = (await lastDesktopRelayHeaders)?.origin ?? null;
  if (
    runtimePolicy.pageOrigin !== "flowtracker://app"
    || runtimePolicy.health !== 200
    || observedElectronOrigin !== "flowtracker://app"
    || !runtimePolicy.csp.includes(`connect-src 'self' ${origin}`)
  ) throw new Error(`Política Electron remota inválida: ${JSON.stringify({ ...runtimePolicy, observedElectronOrigin })}`);

  await desktop.page.evaluate(() => { window.location.hash = "#settings/datos-respaldo"; });
  await abrirConexionPorCodigo(desktop.page);
  await desktop.page.getByRole("button", { name: "Preparar mi teléfono" }).click();
  const pairing = desktop.page.getByLabel("Enlace privado de emparejamiento");
  await pairing.waitFor({ state: "attached" });
  const pairingUrl = await pairing.inputValue();
  if (!pairingUrl.startsWith(`${origin}/#captura/pair/`)) throw new Error("El enlace remoto no usa el origen público.");
  await desktop.page.waitForFunction(() => {
    const image = document.querySelector(".personal-sync-qr img");
    return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
  });
  cleanup = await readDesktopAdmin(desktop.page);
  if (!cleanup) throw new Error("No se pudo preparar la limpieza del workspace ficticio.");
  const desktopDelivery = await inspectDesktopDelivery(desktop.page);
  if (!(desktopDelivery.pull?.events >= 1)) {
    throw new Error(`Electron no entregó el snapshot inicial al relay remoto: ${JSON.stringify(desktopDelivery)}`);
  }
  if (desktopErrors.length) throw new Error(`Errores en Electron remoto: ${JSON.stringify(desktopErrors)}`);
  await desktop.app.close();
  desktop = undefined;

  browser = await chromium.launch({ headless: true });
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await sembrarSesion(phone);
  const phonePage = await phone.newPage();
  const phoneErrors = [];
  phonePage.on("pageerror", (error) => phoneErrors.push(error.stack ?? error.message));
  await phonePage.goto(pairingUrl, { waitUntil: "networkidle" });
  try {
    await phonePage.getByRole("heading", { name: "Registra y continúa" }).waitFor();
  } catch (error) {
    const syncDiagnostic = await phonePage.evaluate(async () => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open("flowtracker-personal-sync");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
      const read = (storeName, key) => new Promise((resolve, reject) => {
        const request = database.transaction(storeName).objectStore(storeName).get(key);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
      const config = await read("configs", "active");
      const replica = config ? await read("replicas", config.capabilities.workspaceId) : null;
      let pull = null;
      if (config) {
        const response = await fetch(`${config.relayUrl}/api/sync/v1/workspaces/${encodeURIComponent(config.capabilities.workspaceId)}/events?after=0&limit=100`, {
          headers: { Authorization: `Bearer ${config.capabilities.readToken}` },
          cache: "no-store"
        });
        const body = await response.json().catch(() => null);
        pull = { status: response.status, events: Array.isArray(body?.events) ? body.events.length : null, cursor: body?.cursor ?? null };
      }
      database.close();
      return {
        configured: Boolean(config),
        replica: replica ? { cursor: replica.cursor, hydrated: replica.hydrated, outbox: replica.outbox?.length ?? null } : null,
        pull
      };
    });
    throw new Error(`El teléfono remoto no completó el emparejamiento: ${JSON.stringify({
      url: phonePage.url().slice(0, origin.length + 80),
      body: (await phonePage.locator("body").innerText()).slice(0, 1_000),
      runtimeErrors: phoneErrors,
      syncDiagnostic
    })}`, { cause: error });
  }
  await phonePage.getByText("Al día", { exact: true }).waitFor();
  await phonePage.getByRole("button", { name: /Gasto Dinero que sale/ }).click();
  await formularioEntero(phonePage);
  const dialog = phonePage.getByRole("dialog", { name: "Nuevo gasto" });
  await dialog.getByPlaceholder("Ej. mercado semanal").fill(fictitiousExpense);
  await dialog.getByLabel("Monto en soles").fill("29,40");
  await dialog.getByRole("button", { name: "Guardar gasto" }).click();
  await phonePage.getByRole("button", { name: "Sincronizar cambios ahora" }).click();
  await phonePage.getByText("Al día", { exact: true }).waitFor();
  if (phoneErrors.length) throw new Error(`Errores en teléfono remoto: ${JSON.stringify(phoneErrors)}`);

  desktop = await launchDesktop();
  await desktop.page.waitForFunction((note) => {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith("flowtracker.v3.profile."))
      .some((key) => {
        const value = localStorage.getItem(key);
        if (!value) return false;
        try {
          return JSON.parse(value).movements?.some((movement) => movement.note === note && movement.deletedAt == null);
        } catch {
          return false;
        }
      });
  }, fictitiousExpense, { timeout: 20_000 });
  await desktop.page.evaluate(() => { window.location.hash = "#gastos/movimientos"; });
  await desktop.page.getByText(fictitiousExpense, { exact: true }).waitFor();
  await desktop.page.screenshot({ path: path.join(screenshotDirectory, "remote-desktop-converged.png"), fullPage: true });

  const remoteRows = await runWrangler([
    "d1", "execute", "flowtracker-sync", "--remote",
    "--config", wranglerConfig,
    "--command", "SELECT ciphertext, content_hash, signature FROM sync_events",
    "--json"
  ]);
  if (remoteRows.stdout.includes(fictitiousExpense)) throw new Error("D1 remoto expuso el gasto ficticio en texto claro.");

  await runWrangler([
    "d1", "export", "flowtracker-sync", "--remote", "-y",
    "--config", wranglerConfig, "--output", backupPath
  ]);
  const backupSql = await readFile(backupPath, "utf8");
  if (!backupSql.includes("sync_events") || backupSql.includes(fictitiousExpense)) {
    throw new Error("El backup D1 remoto no es válido o contiene texto financiero.");
  }

  const restoreConfig = {
    name: "flowtracker-restore-drill",
    compatibility_date: "2026-07-22",
    d1_databases: [{
      binding: "SYNC_DB",
      database_name: "flowtracker-sync",
      database_id: "00000000-0000-0000-0000-000000000000"
    }]
  };
  await writeFile(restoreConfigPath, `${JSON.stringify(restoreConfig, null, 2)}\n`, { mode: 0o600 });
  await runWrangler([
    "d1", "execute", "flowtracker-sync", "--local", "--yes",
    "--config", restoreConfigPath, "--persist-to", restorePersistencePath,
    "--file", backupPath
  ]);
  const restored = await runWrangler([
    "d1", "execute", "flowtracker-sync", "--local",
    "--config", restoreConfigPath, "--persist-to", restorePersistencePath,
    "--command", "SELECT (SELECT COUNT(*) FROM sync_workspaces) AS workspaces, (SELECT COUNT(*) FROM sync_events) AS events",
    "--json"
  ]);
  const restoredCounts = JSON.parse(restored.stdout)?.[0]?.results?.[0];
  if (!(restoredCounts?.workspaces >= 1) || !(restoredCounts?.events >= 1)) {
    throw new Error(`El drill de restauración D1 no recuperó filas: ${JSON.stringify(restoredCounts)}`);
  }

  await desktop.page.evaluate(() => { window.location.hash = "#settings/datos-respaldo"; });
  await abrirConexionPorCodigo(desktop.page);
  await desktop.page.getByRole("button", { name: "Desconectar teléfono" }).click();
  await desktop.page.getByRole("button", { name: "Desconectar", exact: true }).click();
  await desktop.page.getByRole("button", { name: "Preparar mi teléfono" }).waitFor();
  cleanup = undefined;

  await phonePage.getByRole("button", { name: "Sincronizar cambios ahora" }).click();
  await phonePage.getByText("El workspace remoto no existe.").waitFor();
  const phoneRetainedExpense = await phonePage.getByText(fictitiousExpense, { exact: true }).count();
  if (!phoneRetainedExpense) throw new Error("El teléfono perdió el gasto ficticio después de la revocación.");

  const finalRows = await runWrangler([
    "d1", "execute", "flowtracker-sync", "--remote",
    "--config", wranglerConfig,
    "--command", "SELECT (SELECT COUNT(*) FROM sync_workspaces) AS workspaces, (SELECT COUNT(*) FROM sync_events) AS events",
    "--json"
  ]);
  const finalCounts = JSON.parse(finalRows.stdout)?.[0]?.results?.[0];
  if (finalCounts?.workspaces !== 0 || finalCounts?.events !== 0) {
    throw new Error(`La prueba remota dejó filas: ${JSON.stringify(finalCounts)}`);
  }

  await desktop.app.close();
  desktop = undefined;
  await phone.close();
  await browser.close();
  browser = undefined;

  console.log(JSON.stringify({
    result: "passed",
    origin,
    health: "passed",
    deepSpaRoute: "passed",
    crossOrigin: "rejected",
    electronOrigin: observedElectronOrigin,
    automaticSyncAfterDesktopReopen: true,
    automaticDesktopProvisioning: true,
    desktopProvisioningCredential: process.env.FLOWTRACKER_REMOTE_USE_KEYCHAIN === "1" ? "macOS Keychain" : "isolated QA environment",
    pairingUrlLength: pairingUrl.length,
    qrRenderedLocally: true,
    remoteD1PlaintextVisible: false,
    remoteBackupExport: "passed",
    localRestoreFromRemoteBackup: restoredCounts,
    remoteRevocation: "passed",
    remoteRowsAfterCleanup: finalCounts,
    screenshotDirectory
  }, null, 2));
} finally {
  if (desktop) await desktop.app.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  await cleanupWorkspace(cleanup);
  await rm(temporary, { recursive: true, force: true });
}
