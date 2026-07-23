import { cp, mkdir } from "node:fs/promises";
import { basename, resolve } from "node:path";

const root = process.cwd();
const workerDirectory = resolve(root, "dist/server");

await mkdir(workerDirectory, { recursive: true });
await cp(resolve(root, "worker/index.js"), resolve(workerDirectory, "index.js"));
await cp(resolve(root, "worker/relay"), resolve(workerDirectory, "relay"), {
  recursive: true,
  filter: (source) => basename(source) !== "__tests__"
});
