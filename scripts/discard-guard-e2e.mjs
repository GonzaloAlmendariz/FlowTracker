/* U8.9 · Un clic en el fondo cerraba el diálogo de un movimiento sin
 * preguntar, aunque tuviera algo escrito. Esta prueba: editar sin tocar y
 * clic fuera → cierra; cambiar el monto y clic fuera → pregunta; «Conservar»
 * deja lo escrito; «Descartar» cierra.
 *
 *     npm run build && node scripts/discard-guard-e2e.mjs
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "./lib/navegador.mjs";
import { handleSyncRequest, isSyncPath } from "../worker/relay/protocol.js";
import { MemoryRelayStore } from "../worker/relay/memory-store.js";
import { sembrarSesion } from "./lib/qa-session.mjs";

const root = process.cwd();
const dist = path.join(root, "dist");
const relay = new MemoryRelayStore();
const provisioningSecret = "flowtracker-recovery-e2e-secret";
const mime = new Map([
  [".html", "text/html; charset=utf-8"], [".js", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"], [".json", "application/json; charset=utf-8"],
  [".webmanifest", "application/manifest+json"], [".svg", "image/svg+xml"],
  [".png", "image/png"], [".woff2", "font/woff2"]
]);

const bodyOf = async (request) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return chunks.length ? Buffer.concat(chunks) : undefined;
};

const server = createServer(async (incoming, outgoing) => {
  try {
    const origin = `http://${incoming.headers.host}`;
    const url = new URL(incoming.url ?? "/", origin);
    /* Las cuentas no son lo que mide esta prueba: con el relay de verdad el
       token de QA se rechaza y la app cerraría la sesión (ver el e2e del hogar). */
    if (url.pathname.startsWith("/api/sync/v1/accounts")) {
      outgoing.writeHead(503, { "Content-Type": "application/json" });
      outgoing.end(JSON.stringify({ error: "accounts-unavailable-in-e2e" }));
      return;
    }
    if (isSyncPath(url.pathname)) {
      const body = await bodyOf(incoming);
      const request = new Request(url, {
        method: incoming.method,
        headers: incoming.headers,
        ...(body ? { body, duplex: "half" } : {})
      });
      const response = await handleSyncRequest(request, {
        SYNC_PROVISIONING_SECRET: provisioningSecret,
        SYNC_ALLOWED_ORIGINS: origin
      }, relay);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
      return;
    }

    const relative = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    let target = path.resolve(dist, `.${relative}`);
    if (!target.startsWith(`${dist}${path.sep}`)) throw new Error("path-outside-dist");
    try {
      if (!(await stat(target)).isFile()) throw new Error("not-file");
    } catch {
      target = path.join(dist, "index.html");
    }
    outgoing.writeHead(200, {
      "Content-Type": mime.get(path.extname(target)) ?? "application/octet-stream",
      "Cache-Control": "no-store"
    });
    outgoing.end(await readFile(target));
  } catch (error) {
    outgoing.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    outgoing.end(error instanceof Error ? error.message : "server-error");
  }
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
if (!address || typeof address === "string") throw new Error("No se pudo iniciar el relay local.");
const origin = `http://127.0.0.1:${address.port}`;
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 932 } });
await sembrarSesion(ctx);
await ctx.addInitScript(() => {
  if (localStorage.getItem("flowtracker.v3.registry")) return;
  const now = Date.now(); const hoy = new Date().toISOString().slice(0, 10); const id = "p";
  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: id, profiles: [{ id, name: "Gonzalo", kind: "personal", currency: "PEN", locale: "es-PE", createdAt: now, updatedAt: now }] }));
  localStorage.setItem(`flowtracker.v3.profile.${id}`, JSON.stringify({ profileId: id, creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [], categoryGroups: [], recurringRules: [], householdPlan: [], householdAgreements: [],
    accounts: [{ id: "a", name: "Sueldo", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 500000, openingAsOf: hoy, colorRole: "savings", iconKey: "bank", updatedAt: now }],
    categories: [{ id: "c", name: "Comida", colorRole: "food", iconKey: "food", updatedAt: now }],
    movements: [{ kind: "expense", id: "g", amountMinor: 3890, date: hoy, paymentMethod: "debit", behavior: "flexible", accountId: "a", categoryId: "c", note: "Cena de prueba", createdAt: now, updatedAt: now }],
    preferences: { motion: false, compact: false, startDayOfMonth: 1, updatedAt: now }, meta: { updatedAt: now, schemaVersion: 3 } }));
});
const page = await ctx.newPage();
const out = {};
try {
  const fondo = () => page.mouse.click(8, 8);
  const editar = async () => { await page.getByRole("button", { name: "Editar Cena de prueba" }).first().click(); await page.locator(".movement-dialog").waitFor(); await page.waitForTimeout(300); };
  await page.goto(`${origin}/#inicio/gasto`, { waitUntil: "networkidle" });
  await editar();
  await fondo(); await page.waitForTimeout(400);
  out.sinTocarCierra = (await page.locator(".movement-dialog").count()) === 0;
  await editar();
  await page.getByLabel("Monto en soles").fill("99,00");
  await fondo(); await page.waitForTimeout(300);
  out.conCambiosPregunta = (await page.locator(".movement-dialog").count()) === 1 && (await page.getByText("¿Descartar los cambios?").count()) === 1;
  await page.getByRole("button", { name: "Conservar" }).click(); await page.waitForTimeout(200);
  out.conservarSigue = (await page.locator(".movement-dialog").count()) === 1 && (await page.getByLabel("Monto en soles").inputValue()) === "99,00";
  await fondo(); await page.waitForTimeout(200);
  await page.getByRole("button", { name: "Descartar" }).click(); await page.waitForTimeout(400);
  out.descartarCierra = (await page.locator(".movement-dialog").count()) === 0;
} catch (e) { out.error = String(e).slice(0, 300); }
await browser.close(); server.close();
console.log(JSON.stringify(out));
process.exit(out.sinTocarCierra && out.conCambiosPregunta && out.conservarSigue && out.descartarCierra ? 0 : 1);
