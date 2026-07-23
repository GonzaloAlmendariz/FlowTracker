import { spawn } from "node:child_process";
import electronPath from "electron";

const port = process.env.PORT || "4173";
const url = `http://127.0.0.1:${port}`;
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";

let viteProcess = null;
let electronProcess = null;
let shuttingDown = false;

function stop(signal = "SIGTERM") {
  if (shuttingDown) return;
  shuttingDown = true;
  if (electronProcess && !electronProcess.killed) electronProcess.kill(signal);
  if (viteProcess && !viteProcess.killed) viteProcess.kill(signal);
}

process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));

async function inspectServer() {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1_000) });
    const body = await response.text();
    const isFlowTrackerVite = body.includes("<title>FlowTracker</title>") && body.includes('src="/@vite/client"');
    return response.ok && isFlowTrackerVite ? "flowtracker" : "other";
  } catch {
    return "unreachable";
  }
}

async function startVite() {
  const currentServer = await inspectServer();
  if (currentServer === "flowtracker") {
    console.log(`✓ Reutilizando FlowTracker que ya está disponible en ${url}.`);
    return;
  }
  if (currentServer === "other") {
    throw new Error(`El puerto ${port} está ocupado por otro servicio que no es Vite de FlowTracker. Ciérralo o define otro PORT.`);
  }

  viteProcess = spawn(npmCommand, ["run", "dev", "--", "--strictPort"], {
    stdio: "inherit",
    env: { ...process.env, PORT: port }
  });

  for (let attempt = 0; attempt < 100; attempt += 1) {
    if ((await inspectServer()) === "flowtracker") return;
    if (viteProcess.exitCode !== null) {
      throw new Error(`Vite terminó antes de iniciar (código ${viteProcess.exitCode}).`);
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`FlowTracker no respondió en ${url}.`);
}

try {
  await startVite();
  electronProcess = spawn(electronPath, ["."], {
    stdio: "inherit",
    env: { ...process.env, FLOWTRACKER_DEV_SERVER_URL: url }
  });
  electronProcess.on("exit", (code) => {
    stop();
    process.exitCode = code ?? 0;
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  stop();
  process.exitCode = 1;
}
