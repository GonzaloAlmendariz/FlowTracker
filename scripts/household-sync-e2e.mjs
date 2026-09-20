/* La casa en dos aparatos, de punta a punta y con el relay de verdad.
 *
 * Es la única prueba que contesta la pregunta que importa: ¿ve Rocco lo que
 * Gonzalo registró en la casa? Las pruebas unitarias cubren el sellado y la
 * verificación de firmas; ésta cubre que además esté todo cableado, que la
 * interfaz haga los cuatro pasos y que el documento llegue entero.
 *
 * El relay corre EN PROCESO (`MemoryRelayStore`), así que no hace falta
 * wrangler ni credenciales.
 *
 *     npm run build && node scripts/household-sync-e2e.mjs
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import { handleSyncRequest, isSyncPath } from "../worker/relay/protocol.js";
import { MemoryRelayStore } from "../worker/relay/memory-store.js";

const root = process.cwd();
const dist = path.join(root, "dist");
const relay = new MemoryRelayStore();
const provisioningSecret = "flowtracker-household-sync-e2e-secret";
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

/* Semilla: cada aparato con su propio juego de perfiles. La casa de Gonzalo
   trae un gasto; la de Rocco está vacía, y eso es lo que hace visible el
   resultado. */
const semilla = (conGasto) => {
  const now = Date.now();
  const hoy = new Date().toISOString().slice(0, 10);
  const sufijo = conGasto ? "g" : "r";
  const yo = `yo-${sufijo}`;
  const otro = `otro-${sufijo}`;
  const doc = {
    profileId: `casa-${sufijo}`, movements: [], creditCards: [], loans: [], paymentInstruments: [],
    savingsGoals: [], savingsAllocations: [], incomeSources: [], categoryGroups: [], recurringRules: [],
    householdPlan: [], householdAgreements: [],
    accounts: [{ id: `comun-${sufijo}`, name: "Cuenta común", kind: "bank", liquidity: "sueldo", currency: "PEN",
      openingBalanceMinor: 250000, openingAsOf: hoy, colorRole: "savings", iconKey: "bank",
      holderProfileIds: [`yo-${sufijo}`, `otro-${sufijo}`], updatedAt: now }],
    categories: [{ id: `cat-${sufijo}`, name: "Mercado", colorRole: "food", iconKey: "food", updatedAt: now }],
    preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now },
    meta: { updatedAt: now, schemaVersion: 3 }
  };
  if (conGasto) {
    /* `paidBy` es lo que de verdad ejerce la traducción de personas: sin él,
       el único identificador local que cruza es el de los titulares, y el
       saneamiento del receptor lo tapa. Con él, si la traducción falla, Rocco
       ve el gasto atribuido a alguien que en su aparato no existe. */
    doc.movements.push({ kind: "expense", id: "gasto-de-la-casa", amountMinor: 24500, date: hoy,
      paymentMethod: "debit", behavior: "flexible", accountId: `comun-${sufijo}`, categoryId: `cat-${sufijo}`,
      paidBy: yo, description: "Mercado de la casa", createdAt: now, updatedAt: now });
  }
  /* Cada aparato con sus propios perfiles, y la casa enlazando a los dos: es
     como está de verdad, y es lo que hace visible que los identificadores son
     LOCALES —los de Gonzalo no existen en el aparato de Rocco—. */
  const persona = (id, name) => ({ id, name, kind: "personal", currency: "PEN", locale: "es-PE", createdAt: now, updatedAt: now });
  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: `casa-${sufijo}`,
    profiles: [
      persona(yo, conGasto ? "Gonzalo" : "Rocco"),
      persona(otro, conGasto ? "Rocco" : "Gonzalo"),
      { id: `casa-${sufijo}`, name: "La casa", kind: "shared", currency: "PEN", locale: "es-PE",
        linkedProfileIds: [yo, otro], createdAt: now, updatedAt: now }
    ] }));
  for (const id of [yo, otro]) {
    localStorage.setItem(`flowtracker.v3.profile.${id}`, JSON.stringify({
      ...doc, profileId: id, movements: [], accounts: [], categories: [], householdAgreements: [], householdPlan: []
    }));
  }
  localStorage.setItem(`flowtracker.v3.profile.casa-${sufijo}`, JSON.stringify(doc));
};

const browser = await chromium.launch({ headless: true });
const equipoDeGonzalo = await browser.newContext({ viewport: { width: 1440, height: 932 } });
const telefonoDeRocco = await browser.newContext({ viewport: { width: 390, height: 844 } });
await equipoDeGonzalo.addInitScript(semilla, true);
await telefonoDeRocco.addInitScript(semilla, false);
const gonzalo = await equipoDeGonzalo.newPage();
const rocco = await telefonoDeRocco.newPage();
const runtimeErrors = [];
gonzalo.on("pageerror", (error) => runtimeErrors.push(`gonzalo:${error.message}`));
rocco.on("pageerror", (error) => runtimeErrors.push(`rocco:${error.message}`));
rocco.on("console", (m) => { if (m.text().startsWith("[SONDA]")) console.log("ROCCO", m.text()); });

const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed: Boolean(passed), evidence });
/* `App.tsx:200` abre el selector de perfil en CADA montaje cuando hay más de
   un perfil, así que con la semilla realista aparece siempre y hay que
   descartarlo antes de llegar a Ajustes. */
const abrir = async (page) => {
  await page.goto(`${origin}/#settings/telefono`, { waitUntil: "networkidle" });
  const elegir = page.getByRole("button", { name: /Continuar con La casa/ });
  if (await elegir.count()) {
    await elegir.first().evaluate((node) => node.click());
    await page.waitForFunction(() => !document.querySelector(".profile-hub"));
    await page.evaluate(() => { location.hash = "settings/telefono"; });
  }
  await page.locator(".household-sync").waitFor({ state: "visible", timeout: 15000 });
};

try {
  // 1 · Gonzalo crea el espacio de la casa.
  await abrir(gonzalo);
  await gonzalo.getByLabel("Tu nombre").fill("Gonzalo");
  await gonzalo.getByLabel("Cuál de tus perfiles eres tú").selectOption({ label: "Gonzalo" });
  await gonzalo.getByLabel("Dirección del servidor").fill(origin);
  await gonzalo.getByLabel("Código de activación avanzada").fill(provisioningSecret);
  await gonzalo.getByRole("button", { name: "Crear el espacio" }).click();
  const recuperacion = gonzalo.locator(".recovery-code code");
  await recuperacion.waitFor({ state: "visible", timeout: 20000 });
  const codigoRecuperacion = (await recuperacion.innerText()).trim();
  record("household-e2e-recovery-code-shown-once", codigoRecuperacion.length > 20, { largo: codigoRecuperacion.length });
  await gonzalo.getByRole("button", { name: "Ya lo guardé fuera del equipo" }).click();

  // 2 · Rocco genera su código desde su teléfono.
  await abrir(rocco);
  await rocco.getByLabel("Tu nombre").fill("Rocco");
  await rocco.getByLabel("Cuál de tus perfiles eres tú").selectOption({ label: "Rocco" });
  await rocco.getByRole("button", { name: "Generar mi código para entrar" }).click();
  const suCodigo = rocco.locator(".household-sync-code .recovery-code code");
  await suCodigo.waitFor({ state: "visible", timeout: 15000 });
  const codigoPeticion = (await suCodigo.innerText()).trim();
  record("household-e2e-join-code-carries-no-secret",
    codigoPeticion.startsWith("casa1.") && !codigoPeticion.includes("signingPrivate"), { prefijo: codigoPeticion.slice(0, 6) });

  // 3 · Gonzalo lo admite y le devuelve la respuesta.
  await gonzalo.locator(".household-sync-invite textarea").fill(codigoPeticion);
  await gonzalo.getByRole("button", { name: "Sumar a la casa" }).click();
  const respuesta = gonzalo.locator(".household-sync-invite .recovery-code code");
  await respuesta.waitFor({ state: "visible", timeout: 15000 });
  const codigoRespuesta = (await respuesta.innerText()).trim();
  record("household-e2e-grant-code-returned", codigoRespuesta.startsWith("casa2."), { prefijo: codigoRespuesta.slice(0, 6) });

  // 4 · Rocco entra.
  await rocco.locator(".household-sync-code textarea").fill(codigoRespuesta);
  await rocco.getByRole("button", { name: "Entrar a la casa" }).click();
  await rocco.waitForTimeout(2500);
  console.log("ESTADO ROCCO:", await rocco.evaluate(() => document.querySelector(".household-sync")?.innerText.replace(/\n+/g, " | ").slice(0, 400)));
  console.log("ESTADO GONZALO:", await gonzalo.evaluate(() => document.querySelector(".household-sync")?.innerText.replace(/\n+/g, " | ").slice(0, 400)));
  // Forzar una puesta al día explícita en los dos, por si el orden importó.
  for (const [quien, page] of [["gonzalo", gonzalo], ["rocco", rocco]]) {
    const boton = page.getByRole("button", { name: /Poner al día ahora/ });
    if (await boton.count()) { await boton.first().click(); await page.waitForTimeout(2000); }
    console.log("TRAS SYNC", quien, await page.evaluate(() => document.querySelector(".household-sync-limit")?.parentElement?.innerText.replace(/\n+/g, " | ").slice(0, 200)));
  }
  await rocco.waitForTimeout(1200);

  // 5 · Y ve el gasto que Gonzalo había registrado en la casa.
  await rocco.evaluate(() => { location.hash = "gastos/movimientos"; });
  await rocco.waitForTimeout(900);
  const loQueVeRocco = await rocco.evaluate(() => document.querySelector(".main-content")?.innerText ?? "");
  /* Se afirma sobre lo que la pantalla de Rocco dibuja de verdad: el importe,
     la cuenta de la que salió y que haya UN gasto. La descripción no aparece
     en esa lista —manda el nombre de la categoría—, así que comprobarla era
     comprobar otra cosa. */
  await rocco.evaluate(() => { location.hash = "hogar/resumen"; });
  await rocco.waitForTimeout(800);
  const enLaCasa = await rocco.evaluate(() => document.querySelector(".main-content")?.innerText ?? "");
  /* La prueba de que la traducción de personas sirve: el gasto lo pagó el
     perfil `yo-g` de Gonzalo, que en el aparato de Rocco no existe. Si llega
     sin traducir, la casa no sabe quién pagó y lo cuenta como no atribuido. */
  record("household-e2e-rocco-knows-gonzalo-paid",
    /Gonzalo/.test(enLaCasa) && !/no dice por dónde se pagó/.test(enLaCasa),
    { extracto: enLaCasa.replace(/\n+/g, " | ").slice(0, 320) });

  record("household-e2e-rocco-sees-the-house-expense",
    /−S\/\s*245[.,]00/.test(loQueVeRocco) && /Cuenta común/.test(loQueVeRocco) && /1 gasto/.test(loQueVeRocco),
    { extracto: loQueVeRocco.replace(/\n+/g, " | ").slice(0, 700) });

  // El estado de la casa vive en Ajustes, que es donde hay que leerlo.
  await rocco.evaluate(() => { location.hash = "settings/telefono"; });
  await rocco.waitForTimeout(700);
  const ambos = await rocco.evaluate(() => document.querySelector(".household-sync-state")?.innerText ?? "");
  record("household-e2e-both-are-listed", /Gonzalo/.test(ambos) && /Rocco/.test(ambos), { estado: ambos.replace(/\n+/g, " | ").slice(0, 200) });

  console.log("RELAY:", JSON.stringify({ espacios: [...relay.workspaces.keys()], eventos: [...relay.events.values()].flat().length }));
  console.log("REPLICA ROCCO:", await rocco.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open("flowtracker-household-sync"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const leer = (tabla) => new Promise((res) => { const t = db.transaction(tabla).objectStore(tabla).getAll(); t.onsuccess = () => res(t.result); });
    const [configs, replicas] = [await leer("configs"), await leer("replicas")];
    return JSON.stringify({ sharedProfileId: configs[0]?.sharedProfileId, ws: configs[0]?.capabilities?.workspaceId,
      cursor: replicas[0]?.cursor, outbox: replicas[0]?.outbox?.length, docActivo: JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId });
  }));
  console.log("REPLICA GONZALO:", await gonzalo.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open("flowtracker-household-sync"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const leer = (tabla) => new Promise((res) => { const t = db.transaction(tabla).objectStore(tabla).getAll(); t.onsuccess = () => res(t.result); });
    const [configs, replicas] = [await leer("configs"), await leer("replicas")];
    return JSON.stringify({ sharedProfileId: configs[0]?.sharedProfileId, cursor: replicas[0]?.cursor, outbox: replicas[0]?.outbox?.length, seq: replicas[0]?.nextDeviceSequence });
  }));
  record("household-e2e-no-runtime-errors", runtimeErrors.length === 0, runtimeErrors.slice(0, 3));
} finally {
  await browser.close();
  server.close();
}

const failed = checks.filter((c) => !c.passed);
console.log(JSON.stringify({ result: failed.length ? "failed" : "passed", checks }, null, 2));
if (failed.length) process.exit(1);
