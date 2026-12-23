import { spawn } from "node:child_process";
import { formularioEntero } from "./lib/formulario-entero.mjs";
import { createServer } from "node:net";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { _electron as electron } from "playwright";
import { chromium } from "./lib/navegador.mjs";
import { sembrarSesion, abrirConexionPorCodigo } from "./lib/qa-session.mjs";

const root = process.cwd();
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const wranglerPrefix = ["--yes", "wrangler@4.113.0"];
const temporary = await mkdtemp(path.join(tmpdir(), "flowtracker-electron-sync-"));
const configPath = path.join(temporary, "wrangler.jsonc");
const persistencePath = path.join(temporary, "state");
const userDataPath = path.join(temporary, "electron-user-data");
const screenshotDirectory = path.join(tmpdir(), "flowtracker-personal-sync-ui-qa");
const provisioningSecret = "flowtracker-electron-e2e-provisioning-only";
const fictitiousExpense = "Cena ficticia Electron D1";

const relativeToConfig = (target) => path.relative(temporary, target).split(path.sep).join("/");

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No se pudo reservar un puerto local.");
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env: { ...process.env, NO_COLOR: "1", ...options.env },
      stdio: options.live ? "inherit" : ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr?.on("data", (chunk) => { stderr += chunk.toString(); });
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

async function waitForHealth(origin, child, output) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (child.exitCode != null) throw new Error(`Wrangler terminó antes de iniciar.\n${output()}`);
    try {
      const response = await fetch(`${origin}/api/sync/v1/health`, {
        headers: { Origin: origin },
        signal: AbortSignal.timeout(750)
      });
      if (response.status === 200) return;
    } catch {
      // Wrangler is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`El Worker local no respondió a tiempo.\n${output()}`);
}

async function launchDesktop() {
  const app = await electron.launch({
    args: ["."],
    env: {
      ...process.env,
      FLOWTRACKER_QA: "1",
      FLOWTRACKER_QA_USER_DATA: userDataPath,
      FLOWTRACKER_QA_SYNC_ORIGIN: currentOrigin,
      FLOWTRACKER_QA_PROVISIONING_SECRET: provisioningSecret
    }
  });
  const page = await app.firstWindow();
  await page.waitForSelector("#root > *");
  return { app, page };
}

async function waitForRouteSettled(page) {
  await page.waitForFunction(() => {
    const body = document.querySelector(".page-frame-body");
    return body && Number.parseFloat(getComputedStyle(body).opacity) >= 0.999;
  });
}

let wrangler;
let browser;
let desktop;
let currentOrigin = "";
try {
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  currentOrigin = origin;
  const config = {
    $schema: relativeToConfig(path.join(root, "node_modules", "wrangler", "config-schema.json")),
    name: "flowtracker-electron-sync-e2e",
    main: relativeToConfig(path.join(root, "worker", "index.js")),
    compatibility_date: "2026-07-22",
    assets: {
      directory: relativeToConfig(path.join(root, "dist")),
      binding: "ASSETS",
      run_worker_first: ["/api/sync/*"]
    },
    d1_databases: [{
      binding: "SYNC_DB",
      database_name: "flowtracker-sync",
      database_id: "00000000-0000-0000-0000-000000000000",
      migrations_dir: relativeToConfig(path.join(root, "worker", "migrations"))
    }],
    vars: {
      SYNC_PROVISIONING_SECRET: provisioningSecret,
      SYNC_ALLOWED_ORIGINS: "flowtracker://app"
    }
  };
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  await mkdir(screenshotDirectory, { recursive: true });

  await run(npm, ["run", "build"], { env: { FLOWTRACKER_SYNC_ORIGIN: origin } });
  await runWrangler([
    "d1", "migrations", "apply", "flowtracker-sync",
    "--local", "--config", configPath, "--persist-to", persistencePath
  ]);

  const wranglerOutput = [];
  wrangler = spawn(npx, [...wranglerPrefix,
    "dev", "--local", "--ip", "127.0.0.1", "--port", String(port),
    "--config", configPath, "--persist-to", persistencePath
  ], {
    cwd: root,
    env: { ...process.env, NO_COLOR: "1" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  wrangler.stdout.on("data", (chunk) => wranglerOutput.push(chunk.toString()));
  wrangler.stderr.on("data", (chunk) => wranglerOutput.push(chunk.toString()));
  await waitForHealth(origin, wrangler, () => wranglerOutput.join(""));
  const electronPreflight = await fetch(`${origin}/api/sync/v1/health`, {
    method: "OPTIONS",
    headers: {
      Origin: "flowtracker://app",
      "Access-Control-Request-Method": "GET"
    }
  });
  if (
    electronPreflight.status !== 204
    || electronPreflight.headers.get("access-control-allow-origin") !== "flowtracker://app"
  ) throw new Error("Wrangler no respetó el allowlist exacto del origen Electron.");

  desktop = await launchDesktop();
  const desktopErrors = [];
  let lastDesktopRelayHeaders;
  desktop.page.on("pageerror", (error) => desktopErrors.push(error.stack ?? error.message));
  desktop.page.on("request", (request) => {
    if (request.url().startsWith(`${origin}/api/sync/`)) {
      lastDesktopRelayHeaders = request.allHeaders().catch(() => ({}));
    }
  });
  const runtimePolicy = await desktop.page.evaluate(async (relayOrigin) => {
    const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content") ?? "";
    const response = await fetch(`${relayOrigin}/api/sync/v1/health`);
    return {
      pageOrigin: location.origin,
      configuredRelay: relayOrigin,
      csp,
      health: response.status
    };
  }, origin);
  await desktop.page.waitForTimeout(50);
  const observedElectronOrigin = (await lastDesktopRelayHeaders)?.origin ?? null;
  if (
    runtimePolicy.pageOrigin !== "flowtracker://app"
    || runtimePolicy.health !== 200
    || observedElectronOrigin !== "flowtracker://app"
    || !runtimePolicy.csp.includes(`connect-src 'self' ${origin}`)
    || runtimePolicy.csp.includes("connect-src https:")
  ) throw new Error(`electron-runtime-policy:${JSON.stringify({ ...runtimePolicy, observedElectronOrigin })}`);

  await desktop.page.evaluate(() => { window.location.hash = "#settings/datos-respaldo"; });
  await abrirConexionPorCodigo(desktop.page);
  await desktop.page.getByRole("button", { name: "Preparar mi teléfono" }).waitFor();
  await waitForRouteSettled(desktop.page);
  if (await desktop.page.getByText("Código temporal de activación").count()) {
    throw new Error("La app instalada todavía expone la configuración de infraestructura.");
  }
  await desktop.page.screenshot({ path: path.join(screenshotDirectory, "desktop-sync-onboarding-empty.png"), fullPage: true });
  await desktop.page.setViewportSize({ width: 1280, height: 800 });
  await desktop.page.screenshot({ path: path.join(screenshotDirectory, "desktop-sync-onboarding-empty-1280x800.png"), fullPage: true });
  await desktop.page.setViewportSize({ width: 1440, height: 932 });
  await desktop.page.getByRole("button", { name: "Preparar mi teléfono" }).click();
  const pairing = desktop.page.getByLabel("Enlace privado de emparejamiento");
  await pairing.waitFor({ state: "attached" });
  const pairingUrl = await pairing.inputValue();
  if (!pairingUrl.startsWith(`${origin}/#captura/pair/`) || pairingUrl.startsWith("flowtracker:")) {
    throw new Error(`Enlace de emparejamiento no apto para teléfono: ${pairingUrl.slice(0, 80)}`);
  }
  await desktop.page.waitForFunction(() => {
    const image = document.querySelector(".personal-sync-qr img");
    return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
  });
  await desktop.page.screenshot({ path: path.join(screenshotDirectory, "desktop-sync-pairing-qr.png"), fullPage: true });
  if (desktopErrors.length) throw new Error(`desktop-runtime-errors:${JSON.stringify(desktopErrors)}`);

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
    throw new Error(`El teléfono local no completó el emparejamiento: ${JSON.stringify({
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
  await dialog.getByLabel("Monto en soles").fill("41,70");
  await dialog.getByRole("button", { name: "Guardar gasto" }).click();
  await phonePage.getByRole("button", { name: "Sincronizar cambios ahora" }).click();
  await phonePage.getByText("Al día", { exact: true }).waitFor();
  if (phoneErrors.length) throw new Error(`phone-runtime-errors:${JSON.stringify(phoneErrors)}`);

  desktop = await launchDesktop();
  const reopenedErrors = [];
  desktop.page.on("pageerror", (error) => reopenedErrors.push(error.stack ?? error.message));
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
  }, fictitiousExpense, { timeout: 15_000 });
  await desktop.page.evaluate(() => { window.location.hash = "#gastos/movimientos"; });
  await desktop.page.getByText(fictitiousExpense, { exact: true }).waitFor();
  await desktop.page.evaluate(() => { window.location.hash = "#settings/datos-respaldo"; });
  await abrirConexionPorCodigo(desktop.page);
  await desktop.page.getByText("Tu teléfono ya está conectado").waitFor();
  await waitForRouteSettled(desktop.page);
  await desktop.page.screenshot({ path: path.join(screenshotDirectory, "desktop-sync-active.png"), fullPage: true });
  if (reopenedErrors.length) throw new Error(`desktop-reopen-errors:${JSON.stringify(reopenedErrors)}`);

  const opaqueDump = await runWrangler([
    "d1", "execute", "flowtracker-sync", "--local",
    "--config", configPath, "--persist-to", persistencePath,
    "--command", "SELECT ciphertext, content_hash, signature FROM sync_events",
    "--json"
  ]);
  if (opaqueDump.stdout.includes(fictitiousExpense)) {
    throw new Error("D1 local expuso el gasto ficticio en texto claro antes de la revocación.");
  }

  await desktop.page.context().setOffline(true);
  await desktop.page.getByRole("button", { name: "Desconectar teléfono" }).click();
  if (await desktop.page.evaluate(() => document.activeElement?.textContent?.trim()) !== "Conservar") {
    throw new Error("La confirmación destructiva no enfocó primero la acción segura.");
  }
  await desktop.page.screenshot({ path: path.join(screenshotDirectory, "desktop-sync-revoke-confirmation.png"), fullPage: true });
  await desktop.page.getByRole("button", { name: "Desconectar", exact: true }).click();
  await desktop.page.getByText(/Conéctate a Internet.*claves locales/).waitFor();
  await desktop.page.waitForFunction(() => document.activeElement?.id === "revoke-personal-sync");
  await desktop.page.screenshot({ path: path.join(screenshotDirectory, "desktop-sync-offline-error.png"), fullPage: true });
  if (!(await desktop.page.getByRole("button", { name: "Sincronizar ahora" }).count())) {
    throw new Error("La revocación offline borró el estado local.");
  }
  await desktop.page.context().setOffline(false);

  await desktop.page.getByRole("button", { name: "Desconectar teléfono" }).click();
  await desktop.page.getByRole("button", { name: "Desconectar", exact: true }).click();
  await desktop.page.getByRole("button", { name: "Preparar mi teléfono" }).waitFor();
  await desktop.page.waitForFunction(() => document.activeElement?.id === "personal-sync-start");
  await desktop.page.screenshot({ path: path.join(screenshotDirectory, "desktop-sync-reset-complete.png"), fullPage: true });
  await desktop.page.evaluate(() => { window.location.hash = "#gastos/movimientos"; });
  await desktop.page.getByText(fictitiousExpense, { exact: true }).waitFor();

  await phonePage.getByRole("button", { name: "Sincronizar cambios ahora" }).click();
  await phonePage.getByText("El workspace remoto no existe.").waitFor();
  const phoneRetainedExpense = await phonePage.evaluate((note) => {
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
  }, fictitiousExpense);
  if (!phoneRetainedExpense) throw new Error("El teléfono perdió su documento local después de la revocación.");

  await desktop.page.evaluate(() => { window.location.hash = "#settings/datos-respaldo"; });
  await abrirConexionPorCodigo(desktop.page);
  await desktop.page.getByRole("button", { name: "Preparar mi teléfono" }).click();
  const replacementPairing = desktop.page.getByLabel("Enlace privado de emparejamiento");
  await replacementPairing.waitFor({ state: "attached" });
  const replacementPairingUrl = await replacementPairing.inputValue();
  if (!replacementPairingUrl.startsWith(`${origin}/#captura/pair/`) || replacementPairingUrl === pairingUrl) {
    throw new Error("La reactivación no creó un emparejamiento nuevo.");
  }
  await desktop.page.getByRole("button", { name: "Desconectar teléfono" }).click();
  await desktop.page.getByRole("button", { name: "Desconectar", exact: true }).click();
  await desktop.page.getByRole("button", { name: "Preparar mi teléfono" }).waitFor();

  await desktop.app.close();
  desktop = undefined;
  await phone.close();
  await browser.close();
  browser = undefined;
  wrangler.kill("SIGTERM");
  await new Promise((resolve) => wrangler.once("exit", resolve));
  wrangler = undefined;

  const databaseDump = await runWrangler([
    "d1", "execute", "flowtracker-sync", "--local",
    "--config", configPath, "--persist-to", persistencePath,
    "--command", "SELECT (SELECT COUNT(*) FROM sync_workspaces) AS workspaces, (SELECT COUNT(*) FROM sync_events) AS events",
    "--json"
  ]);
  if (databaseDump.stdout.includes(fictitiousExpense)) {
    throw new Error("D1 local expuso el gasto ficticio en texto claro.");
  }
  const counts = JSON.parse(databaseDump.stdout)?.[0]?.results?.[0];
  if (counts?.workspaces !== 0 || counts?.events !== 0) {
    throw new Error(`La revocación dejó filas remotas: ${JSON.stringify(counts)}`);
  }

  console.log(JSON.stringify({
    result: "passed",
    screenshots: screenshotDirectory,
    desktopOrigin: runtimePolicy.pageOrigin,
    exactRelayOrigin: origin,
    electronRequestOrigin: observedElectronOrigin,
    corsAllowedOrigin: electronPreflight.headers.get("access-control-allow-origin"),
    cspExactOrigin: true,
    phonePairingUsesHttpOrigin: true,
    automaticSyncAfterDesktopReopen: true,
    pairingCapabilityRetiredFromDesktopUi: true,
    pairingUrlLength: pairingUrl.length,
    qrRenderedLocally: true,
    offlineRevocationPreservedLocalKeys: true,
    remoteWorkspaceRevoked: true,
    desktopFinancialDataRetained: true,
    phoneFinancialDataRetained: phoneRetainedExpense,
    freshWorkspaceCanBeActivated: true,
    plaintextVisibleToD1: false
  }, null, 2));
} finally {
  if (desktop) await desktop.app.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  if (wrangler && wrangler.exitCode == null) {
    wrangler.kill("SIGTERM");
    await new Promise((resolve) => wrangler.once("exit", resolve));
  }
  await rm(temporary, { recursive: true, force: true });
}
