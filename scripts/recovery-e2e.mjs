/* Y6 · Perder la laptop y volver con el código, de punta a punta.
 *
 * Un navegador activa la sincronización y guarda el código; OTRO navegador,
 * limpio —como un equipo nuevo—, pega el código y tiene que ver el libro.
 * El relay corre en proceso (MemoryRelayStore): sin wrangler ni credenciales.
 *
 *     npm run build && node scripts/recovery-e2e.mjs
 */
import { createServer } from "node:http";
import { formularioEntero } from "./lib/formulario-entero.mjs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "./lib/navegador.mjs";
import { handleSyncRequest, isSyncPath } from "../worker/relay/protocol.js";
import { MemoryRelayStore } from "../worker/relay/memory-store.js";
import { sembrarSesion, abrirConexionPorCodigo } from "./lib/qa-session.mjs";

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
const errores = [];
const laptop = await browser.newContext({ viewport: { width: 1440, height: 932 } });
await sembrarSesion(laptop);
/* El libro de la laptop: un perfil «Gonzalo» con una cuenta y un gasto que se
   reconocen al volver. Sólo la primera vez: el script corre en cada carga. */
await laptop.addInitScript(() => {
  if (localStorage.getItem("flowtracker.v3.registry")) return;
  const now = Date.now();
  const hoy = new Date().toISOString().slice(0, 10);
  const id = "perfil-gonzalo";
  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: id,
    profiles: [{ id, name: "Gonzalo", kind: "personal", currency: "PEN", locale: "es-PE", createdAt: now, updatedAt: now }] }));
  localStorage.setItem(`flowtracker.v3.profile.${id}`, JSON.stringify({
    profileId: id, creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [],
    categoryGroups: [], recurringRules: [], householdPlan: [], householdAgreements: [],
    accounts: [{ id: "cuenta-ahorro", name: "Ahorro recuperable", kind: "bank", liquidity: "sueldo", currency: "PEN",
      openingBalanceMinor: 500000, openingAsOf: hoy, colorRole: "savings", iconKey: "bank", updatedAt: now }],
    categories: [{ id: "cat-comida", name: "Comida", colorRole: "food", iconKey: "food", updatedAt: now }],
    movements: [{ kind: "expense", id: "gasto-recuperable", amountMinor: 3890, date: hoy, paymentMethod: "debit",
      behavior: "flexible", accountId: "cuenta-ahorro", categoryId: "cat-comida", description: "Cena recuperable", createdAt: now, updatedAt: now }],
    preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now },
    meta: { updatedAt: now, schemaVersion: 3 }
  }));
});
const laptopPage = await laptop.newPage();
laptopPage.on("pageerror", (error) => errores.push(`laptop:${error.message}`));
const checks = [];
const record = (id, passed, evidence = {}) => checks.push({ id, passed: Boolean(passed), evidence });

try {
  // 1 · La laptop activa y enseña el código una sola vez.
  await laptopPage.goto(`${origin}/#settings/datos-respaldo`, { waitUntil: "networkidle" });
  await abrirConexionPorCodigo(laptopPage);
  await laptopPage.getByText("Activación avanzada", { exact: true }).click();
  await laptopPage.getByLabel("Dirección del servicio").fill(origin);
  await laptopPage.getByLabel("Código de activación avanzada").fill(provisioningSecret);
  await laptopPage.getByRole("button", { name: "Preparar con código" }).click();
  const codigoEnPantalla = laptopPage.locator(".recovery-code code");
  await codigoEnPantalla.waitFor();
  const codigo = (await codigoEnPantalla.innerText()).trim();
  await laptopPage.getByRole("button", { name: "Ya lo guardé fuera de la laptop" }).click();
  await laptopPage.getByLabel("Enlace privado de emparejamiento").waitFor({ state: "attached" });
  record("recovery-e2e-bóveda-en-el-relay", (relay.vaults?.size ?? 0) === 1, { bóvedas: relay.vaults?.size ?? 0 });
  const bóveda = JSON.stringify([...(relay.vaults?.values() ?? [])]);
  record("recovery-e2e-el-relay-no-lee-nada", !bóveda.includes("Cena recuperable") && !bóveda.includes(codigo) && !bóveda.includes("Gonzalo"));

  /* F4 · Con la bóveda en el relay, Ajustes no avisa nada. Una activación de antes
     de Y6 (la misma config SIN la marca) tiene que decir que su código no recupera
     desde otro equipo, en vez de prometerlo. */
  const aviso = laptopPage.getByText("con él no se recupera desde otro equipo");
  record("recovery-e2e-activación-nueva-sin-aviso", (await aviso.count()) === 0);
  const quitarMarca = (valor) => laptopPage.evaluate((poner) => new Promise((resolve, reject) => {
    const abrir = indexedDB.open("flowtracker-personal-sync");
    abrir.onerror = () => reject(abrir.error);
    abrir.onsuccess = () => {
      const tx = abrir.result.transaction("configs", "readwrite");
      const configs = tx.objectStore("configs");
      const leer = configs.get("active");
      leer.onsuccess = () => {
        const config = leer.result;
        if (poner === undefined) delete config.recoveryVaultDeposited; else config.recoveryVaultDeposited = poner;
        configs.put(config);
      };
      tx.oncomplete = () => { abrir.result.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }), valor);
  await quitarMarca(undefined);
  await laptopPage.reload({ waitUntil: "networkidle" });
  await aviso.first().waitFor({ timeout: 5000 }).catch(() => {});
  record("recovery-e2e-activación-vieja-lo-dice", (await aviso.count()) === 1);
  await quitarMarca(true);

  // 2 · La laptop se pierde. Un equipo nuevo, sin nada, sólo con el código.
  await laptop.close();
  const nuevo = await browser.newContext({ viewport: { width: 1440, height: 932 } });
  await sembrarSesion(nuevo);
  const nuevoPage = await nuevo.newPage();
  nuevoPage.on("pageerror", (error) => errores.push(`nuevo:${error.message}`));
  await nuevoPage.goto(`${origin}/#settings/datos-respaldo`, { waitUntil: "networkidle" });
  await abrirConexionPorCodigo(nuevoPage);

  // Un código equivocado se dice, no se rompe nada.
  await nuevoPage.getByText("¿Perdiste la laptop? Recupera con tu código", { exact: true }).click();
  await nuevoPage.getByLabel("Código de recuperación").fill(`FTRK1-${"A".repeat(43)}`);
  await nuevoPage.getByRole("button", { name: "Recuperar" }).click();
  await nuevoPage.getByText(/No hay un respaldo para ese código/).waitFor({ timeout: 10_000 });
  record("recovery-e2e-código-equivocado-se-dice", true);

  await nuevoPage.getByLabel("Código de recuperación").fill(`  ${codigo}\n`);
  await nuevoPage.getByRole("button", { name: "Recuperar" }).click();
  await nuevoPage.getByText("Cambios al día.", { exact: true }).waitFor({ timeout: 20_000 });

  await nuevoPage.goto(`${origin}/#gastos/movimientos`, { waitUntil: "networkidle" });
  await nuevoPage.waitForTimeout(600);
  const gastos = await nuevoPage.evaluate(() => document.querySelector(".main-content")?.innerText ?? "");
  record("recovery-e2e-el-libro-vuelve", /38[.,]90/.test(gastos), { extracto: gastos.replace(/\n+/g, " | ").slice(0, 400) });
  await nuevoPage.goto(`${origin}/#cuentas`, { waitUntil: "networkidle" });
  await nuevoPage.waitForTimeout(400);
  const cuentas = await nuevoPage.evaluate(() => document.querySelector(".main-content")?.innerText ?? "");
  record("recovery-e2e-las-cuentas-vuelven", /Ahorro recuperable/.test(cuentas), { extracto: cuentas.replace(/\n+/g, " | ").slice(0, 300) });

  /* 3 · El equipo restaurado sigue sincronizando: registra algo nuevo y el
     relay lo acepta encadenado tras el último evento de la laptop perdida
     (con la misma identidad; si volviera a la secuencia 1 sería un fork). */
  const eventosAntes = [...relay.events.values()][0]?.length ?? 0;
  await nuevoPage.goto(`${origin}/#gastos/movimientos`, { waitUntil: "networkidle" });
  await nuevoPage.getByRole("button", { name: "Añadir movimiento" }).first().click();
  await formularioEntero(nuevoPage);
  const dialogo = nuevoPage.getByRole("dialog", { name: "Nuevo gasto" });
  await dialogo.getByPlaceholder("Ej. mercado semanal").fill("Después de recuperar");
  await dialogo.getByLabel("Monto en soles").fill("12,00");
  await dialogo.getByRole("button", { name: "Guardar gasto" }).click();
  await dialogo.waitFor({ state: "detached" });
  await nuevoPage.goto(`${origin}/#settings/datos-respaldo`, { waitUntil: "networkidle" });
  await abrirConexionPorCodigo(nuevoPage);
  await nuevoPage.getByRole("button", { name: "Sincronizar ahora" }).click();
  await nuevoPage.waitForTimeout(800);
  const estado = await nuevoPage.locator(".personal-sync-settings").innerText();
  const eventos = [...relay.events.values()][0] ?? [];
  const propios = eventos.filter((e) => e.deviceId === eventos[0]?.deviceId).map((e) => e.deviceSequence);
  record("recovery-e2e-sigue-sincronizando",
    /Cambios al día/.test(estado) && !/No se pudo|rechaz/i.test(estado) && eventos.length > eventosAntes && new Set(propios).size === propios.length,
    { estado: estado.replace(/\n+/g, " | ").slice(0, 200), eventosAntes, eventosDespués: eventos.length, secuencias: propios });
  record("recovery-e2e-sin-errores", errores.length === 0, errores);
  await nuevo.close();
} catch (error) {
  record("recovery-e2e-recorrido", false, { error: error instanceof Error ? error.message : String(error), errores });
} finally {
  await browser.close();
  server.close();
}
const passed = checks.every((c) => c.passed);
console.log(JSON.stringify({ result: passed ? "passed" : "failed", checks }, null, 2));
process.exit(passed ? 0 : 1);
