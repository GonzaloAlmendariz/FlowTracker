/* U3 · El diálogo de edición abierto desde una hoja lateral quedaba DEBAJO de
 * ella (misma capa, la hoja portada después) y Escape cerraba la hoja en vez
 * del diálogo. Esta prueba abre Gasto › ciclo › categoría (dos hojas), pulsa
 * «Editar» y comprueba: que el centro del diálogo es del diálogo, que Escape
 * cierra sólo el diálogo, y que el siguiente Escape cierra sólo la hoja de arriba.
 *
 *     npm run build && node scripts/layers-e2e.mjs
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
  await page.goto(`${origin}/#inicio/gasto`, { waitUntil: "networkidle" });
  await page.locator("button.task-block").first().click();
  await page.locator(".detail-sheet button.category-row").first().click();
  await page.waitForTimeout(500);
  await page.locator(".detail-sheet").last().getByRole("button", { name: "Editar Cena de prueba" }).click();
  const dialogo = page.getByRole("dialog", { name: /Editar gasto/ });
  await dialogo.waitFor();
  await page.waitForTimeout(400);
  out.dialogoRecibeElClic = await page.evaluate(() => {
    const d = [...document.querySelectorAll('[role="dialog"]')].find((n) => /Editar gasto/.test(n.getAttribute("aria-label") ?? "") || /Editar gasto/.test(n.textContent ?? "") && n.classList.contains("movement-dialog"));
    const box = (d ?? document.querySelector(".movement-dialog")).getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + 40);
    return Boolean(hit?.closest(".movement-dialog"));
  });
  out.hojasAntes = await page.locator(".detail-sheet").count();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  out.escapeCierraElDialogo = (await page.locator(".movement-dialog").count()) === 0;
  out.hojasDespues = await page.locator(".detail-sheet").count();
  out.laHojaSigue = out.hojasDespues === out.hojasAntes;
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  out.segundoEscapeCierraSoloLaDeArriba = (await page.locator(".detail-sheet").count()) === out.hojasAntes - 1;
} catch (e) { out.error = String(e).slice(0, 400); }
await browser.close(); server.close();
console.log(JSON.stringify(out));
process.exit(out.dialogoRecibeElClic && out.escapeCierraElDialogo && out.laHojaSigue && out.segundoEscapeCierraSoloLaDeArriba ? 0 : 1);
