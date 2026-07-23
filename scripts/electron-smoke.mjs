import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import electronPath from "electron";

const userData = await mkdtemp(path.join(tmpdir(), "flowtracker-electron-smoke-"));
const executablePath = process.argv[2] || electronPath;

try {
  const result = await new Promise((resolve, reject) => {
    let stdout = "";
    const child = spawn(executablePath, process.argv[2] ? [] : ["."], {
      stdio: ["inherit", "pipe", "pipe"],
      env: {
        ...process.env,
        FLOWTRACKER_SMOKE: "1",
        FLOWTRACKER_SMOKE_USER_DATA: userData
      }
    });
    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      stdout += text;
      process.stdout.write(text);
    });
    child.stderr.on("data", (chunk) => process.stderr.write(chunk));
    child.once("error", reject);
    child.once("exit", (code) => resolve({ exitCode: code ?? 1, stdout }));
  });
  if (result.exitCode !== 0 || !result.stdout.includes("FLOWTRACKER_ELECTRON_SMOKE ")) {
    if (result.exitCode === 0) console.error("Electron terminó sin completar la prueba de runtime.");
    process.exitCode = result.exitCode || 1;
  }
} finally {
  await rm(userData, { recursive: true, force: true });
}
