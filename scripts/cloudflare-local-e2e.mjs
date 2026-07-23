import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { bytesToBase64Url, capabilityHash, sha256Base64Url } from "../worker/relay/util.js";

const root = process.cwd();
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const wranglerPrefix = ["--yes", "wrangler@4.113.0"];
const temporary = await mkdtemp(path.join(tmpdir(), "flowtracker-cloudflare-local-"));
const configPath = path.join(temporary, "wrangler.jsonc");
const persistencePath = path.join(temporary, "state");
const provisioningSecret = "flowtracker-local-e2e-provisioning-only";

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

function runWrangler(args, { quiet = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(npx, [...wranglerPrefix, ...args], {
      cwd: root,
      env: { ...process.env, NO_COLOR: "1" },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) {
        if (!quiet && stdout.trim()) process.stdout.write(stdout);
        resolve({ stdout, stderr });
        return;
      }
      reject(new Error(`Wrangler terminó con código ${code}.\n${stdout}\n${stderr}`));
    });
  });
}

async function waitForHealth(origin, child, output) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (child.exitCode != null) {
      throw new Error(`Wrangler terminó antes de iniciar.\n${output()}`);
    }
    try {
      const response = await fetch(`${origin}/api/sync/v1/health`, {
        headers: { Origin: origin },
        signal: AbortSignal.timeout(750)
      });
      if (response.status === 200) return response;
    } catch {
      // The local Worker is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`El Worker local no respondió a tiempo.\n${output()}`);
}

const requestJson = async (origin, pathname, init = {}) => {
  const response = await fetch(`${origin}${pathname}`, {
    ...init,
    headers: {
      Origin: origin,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers
    }
  });
  const body = response.status === 204 ? null : await response.json();
  return { response, body };
};

let dev;
try {
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const config = {
    $schema: relativeToConfig(path.join(root, "node_modules", "wrangler", "config-schema.json")),
    name: "flowtracker-local-e2e",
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

  const migrationArgs = [
    "d1", "migrations", "apply", "flowtracker-sync",
    "--local", "--config", configPath, "--persist-to", persistencePath
  ];
  await runWrangler(migrationArgs, { quiet: true });
  await runWrangler(migrationArgs, { quiet: true });
  await runWrangler([
    "deploy", "--dry-run", "--config", configPath,
    "--outdir", path.join(temporary, "dry-run")
  ], { quiet: true });

  const devOutput = [];
  dev = spawn(npx, [...wranglerPrefix,
    "dev", "--local", "--ip", "127.0.0.1", "--port", String(port),
    "--config", configPath, "--persist-to", persistencePath
  ], {
    cwd: root,
    env: { ...process.env, NO_COLOR: "1" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  dev.stdout.on("data", (chunk) => devOutput.push(chunk.toString()));
  dev.stderr.on("data", (chunk) => devOutput.push(chunk.toString()));

  const health = await waitForHealth(origin, dev, () => devOutput.join(""));
  const healthHeaders = {
    protocol: health.headers.get("x-flowtracker-sync-protocol"),
    cacheControl: health.headers.get("cache-control")
  };
  if (healthHeaders.protocol !== "1" || !healthHeaders.cacheControl?.split(",").map((value) => value.trim()).includes("no-store")) {
    throw new Error(`El health local no expuso los headers del protocolo: ${JSON.stringify(healthHeaders)}`);
  }

  const spa = await fetch(`${origin}/gastos/movimientos`, {
    headers: { Accept: "text/html" }
  });
  if (spa.status !== 200 || !(await spa.text()).includes('<div id="root"></div>')) {
    throw new Error("El fallback SPA no sobrevivió al empaquetado de Cloudflare.");
  }

  const workspaceId = "workspace_local_d1_123456";
  const deviceId = "device_local_d1_123456789";
  const readToken = "read_" + "r".repeat(43);
  const writeToken = "write_" + "w".repeat(43);
  const adminToken = "admin_" + "a".repeat(43);
  const provision = await requestJson(origin, "/api/sync/v1/workspaces", {
    method: "POST",
    headers: { "X-FlowTracker-Provisioning": provisioningSecret },
    body: JSON.stringify({
      workspaceId,
      readTokenHash: await capabilityHash(readToken),
      writeTokenHash: await capabilityHash(writeToken),
      adminTokenHash: await capabilityHash(adminToken),
      currentKeyVersion: 1
    })
  });
  if (provision.response.status !== 201) throw new Error(`Falló la provisión local: ${JSON.stringify(provision.body)}`);

  const plaintext = "Cena ficticia local D1";
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plaintext)
  ));
  const opaquePayload = new Uint8Array(iv.byteLength + encrypted.byteLength);
  opaquePayload.set(iv);
  opaquePayload.set(encrypted, iv.byteLength);
  const event = {
    eventId: "event_local_d1_123456789",
    deviceId,
    stamp: { wallTime: Date.now(), counter: 0, deviceId },
    deviceSequence: 1,
    keyVersion: 1,
    ciphertext: bytesToBase64Url(opaquePayload),
    contentHash: await sha256Base64Url(opaquePayload),
    signature: "s".repeat(86)
  };
  const push = () => requestJson(origin, `/api/sync/v1/workspaces/${workspaceId}/events`, {
    method: "POST",
    headers: { Authorization: `Bearer ${writeToken}` },
    body: JSON.stringify({ events: [event] })
  });
  const firstPush = await push();
  const duplicatePush = await push();
  if (firstPush.response.status !== 200 || firstPush.body.accepted[0] !== event.eventId
    || duplicatePush.body.duplicates[0] !== event.eventId) {
    throw new Error("El push local no fue idempotente.");
  }

  const denied = await requestJson(origin, `/api/sync/v1/workspaces/${workspaceId}/events?after=0&limit=10`, {
    headers: { Authorization: "Bearer invalid-token" }
  });
  if (denied.response.status !== 401) throw new Error("El relay aceptó una capability inválida.");

  const pull = await requestJson(origin, `/api/sync/v1/workspaces/${workspaceId}/events?after=0&limit=10`, {
    headers: { Authorization: `Bearer ${readToken}` }
  });
  if (pull.response.status !== 200 || pull.body.events.length !== 1 || pull.body.nextCursor !== 1) {
    throw new Error("El pull incremental local no recuperó el evento.");
  }

  const crossOrigin = await fetch(`${origin}/api/sync/v1/health`, {
    headers: { Origin: "https://example.invalid" }
  });
  if (crossOrigin.status !== 403) throw new Error("El relay local permitió un origen externo.");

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
  ) throw new Error("El relay local no aceptó el origen exacto de Electron.");

  if (dev.exitCode == null) dev.kill("SIGTERM");
  await new Promise((resolve) => dev.once("exit", resolve));
  dev = undefined;

  const databaseDump = await runWrangler([
    "d1", "execute", "flowtracker-sync", "--local",
    "--config", configPath, "--persist-to", persistencePath,
    "--command", "SELECT ciphertext, content_hash, signature FROM sync_events LIMIT 1",
    "--json"
  ], { quiet: true });
  if (databaseDump.stdout.includes(plaintext)) throw new Error("D1 local expuso contenido financiero en texto claro.");

  console.log(JSON.stringify({
    result: "passed",
    runtime: "wrangler-local-d1",
    migrationReapply: "passed",
    deployDryRun: "passed",
    health: "passed",
    spaFallback: "passed",
    invalidCapability: "rejected",
    crossOrigin: "rejected",
    electronOrigin: "allowed",
    idempotentPush: "passed",
    plaintextVisibleToD1: false
  }, null, 2));
} finally {
  if (dev && dev.exitCode == null) {
    dev.kill("SIGTERM");
    await new Promise((resolve) => dev.once("exit", resolve));
  }
  await rm(temporary, { recursive: true, force: true });
}
