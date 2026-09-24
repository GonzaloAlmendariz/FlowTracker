/* Una cuenta, dos navegadores: el recorrido que ADR-0010 promete.
 *
 * Contesta la pregunta que motivó todo: «¿qué pasa si se borran los datos de
 * mi navegador?». Aquí se borran A PROPÓSITO y se comprueba que volver a
 * entrar los devuelve.
 *
 * El correo de reposición se captura con un servidor de mentira, porque lo
 * que importa no es que un proveedor externo funcione sino que el enlace que
 * mandamos sirva exactamente una vez.
 *
 *     npm run build && node scripts/accounts-e2e.mjs
 */
const correosEnviados = [];
let correoPuerto = 0;
const correoUrl = () => `http://127.0.0.1:${correoPuerto}`;

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import { handleSyncRequest, isSyncPath } from "../worker/relay/protocol.js";
import { MemoryRelayStore } from "../worker/relay/memory-store.js";

const root = process.cwd();
const dist = path.join(root, "dist");
const relay = new MemoryRelayStore();
const provisioningSecret = "flowtracker-accounts-e2e-secret";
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
        SYNC_ALLOWED_ORIGINS: origin,
        MAIL_API_KEY: "prueba", MAIL_FROM: "hola@flowtracker.test", MAIL_API_URL: `${correoUrl()}/emails`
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

/* El buzón de mentira: recoge lo que el relay intenta enviar. */
const buzon = createServer(async (incoming, outgoing) => {
  const chunks = [];
  for await (const chunk of incoming) chunks.push(chunk);
  correosEnviados.push(JSON.parse(Buffer.concat(chunks).toString() || "{}"));
  outgoing.writeHead(200, { "Content-Type": "application/json" });
  outgoing.end("{}");
});
await new Promise((resolve) => buzon.listen(0, "127.0.0.1", resolve));
correoPuerto = buzon.address().port;

const browser = await chromium.launch({ headless: true });
const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed: Boolean(passed), evidence });

/** La puerta: sin sesión es lo único que existe (ADR-0010). */
const abrirLaPuerta = async (page) => {
  await page.goto(`${origin}/`, { waitUntil: "networkidle" });
  await page.locator(".account-gate").waitFor({ state: "visible", timeout: 15000 });
};
/** Ajustes › Cuenta, que ya sólo se alcanza estando dentro. */
const abrirAjustesDeCuenta = async (page) => {
  await page.evaluate(() => { location.hash = "settings/cuenta"; });
  await page.locator(".account-settings").waitFor({ state: "visible", timeout: 15000 });
};
/** El alta ya no entra sola: el correo trae seis cifras (Gonzalo: «nunca
 *  tuve un código de validación»). Se leen del buzón de mentira. */
const confirmarCodigo = async (page, email) => {
  await page.getByRole("button", { name: "Confirmar y entrar" }).waitFor({ state: "visible", timeout: 15000 });
  const correo = [...correosEnviados].reverse().find((c) => (c.to ?? []).includes(email) && /código/i.test(c.subject ?? ""));
  const codigo = correo?.text?.match(/\b(\d{6})\b/)?.[1] ?? "";
  await page.getByLabel("Código").fill(codigo);
  await page.getByRole("button", { name: "Confirmar y entrar" }).click();
  return codigo;
};
const registrarGasto = async (page, descripcion, monto) => {
  await page.evaluate(() => { location.hash = "movimientos/gastos"; });
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Añadir movimiento" }).first().click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByRole("radio", { name: /Gasto/ }).first().click();
  await dialogo.getByPlaceholder("Ej. mercado semanal").fill(descripcion);
  await dialogo.getByLabel("Monto en soles").fill(monto);
  await dialogo.getByRole("button", { name: /Guardar gasto/ }).click();
  await page.waitForTimeout(700);
};

try {
  // 1 · Gonzalo crea su cuenta en su Safari y registra algo.
  const safari = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const suyo = await safari.newPage();
  const errores = [];
  suyo.on("pageerror", (e) => errores.push(e.message));
  await abrirLaPuerta(suyo);
  /* Lo que él pidió con todas las letras: «no deberías tener nada al alcance
     disponible hasta que no te registres». Se comprueba por hash, que es el
     camino por el que alguien llegaría sin querer. */
  await suyo.evaluate(() => { location.hash = "movimientos/gastos"; });
  await suyo.waitForTimeout(500);
  const sinEntrar = await suyo.evaluate(() => ({
    puerta: Boolean(document.querySelector(".account-gate")),
    producto: Boolean(document.querySelector(".app-shell") || document.querySelector(".main-content"))
  }));
  record("accounts-e2e-sin-sesion-no-hay-app", sinEntrar.puerta && !sinEntrar.producto, sinEntrar);

  await suyo.getByRole("button", { name: "Crear una cuenta" }).click();
  await suyo.getByLabel("Correo").fill("gonzalo@ejemplo.pe");
  await suyo.getByLabel("Contraseña", { exact: true }).fill("una-clave-bien-larga");
  await suyo.getByRole("button", { name: "Crear cuenta" }).click();
  /* Sin el código no hay sesión: la cuenta existe pero no entra. */
  await suyo.getByRole("button", { name: "Confirmar y entrar" }).waitFor({ state: "visible", timeout: 15000 });
  const sinCodigo = await suyo.evaluate(() => ({ sesion: Boolean(localStorage.getItem("flowtracker.v3.account")), puerta: Boolean(document.querySelector(".account-gate")) }));
  const codigoEnviado = await confirmarCodigo(suyo, "gonzalo@ejemplo.pe");
  record("accounts-e2e-el-alta-pide-el-codigo-del-correo", !sinCodigo.sesion && sinCodigo.puerta && /^\d{6}$/.test(codigoEnviado), { ...sinCodigo, codigoEnviado: Boolean(codigoEnviado) });
  await suyo.waitForTimeout(2500);
  await abrirAjustesDeCuenta(suyo);
  const entrado = await suyo.evaluate(() => document.querySelector(".account-settings")?.innerText ?? "");
  record("accounts-e2e-registro-deja-sesion", /gonzalo@ejemplo\.pe/.test(entrado), { extracto: entrado.replace(/\n+/g, " | ").slice(0, 160) });

  await registrarGasto(suyo, "Cena de prueba", "38,90");
  await suyo.evaluate(() => { location.hash = "settings/cuenta"; });
  await suyo.waitForTimeout(400);
  await suyo.getByRole("button", { name: "Sincronizar ahora" }).click();
  await suyo.waitForTimeout(2000);


  // 2 · El caso que motivó todo: se borra el navegador.
  await safari.clearCookies();
  /* Borrar sólo `localStorage` NO es borrar el navegador: `hydrateFromDexie`
     repone desde IndexedDB al arrancar, así que la prueba pasaba en verde
     leyendo su propia copia local y nunca llegó a preguntarle nada al
     servidor. El espejo de Dexie se borra también. */
  await suyo.evaluate(async () => {
    localStorage.clear();
    const bases = (await indexedDB.databases?.()) ?? [];
    await Promise.all(bases.map((b) => b.name && new Promise((listo) => {
      const p = indexedDB.deleteDatabase(b.name);
      p.onsuccess = p.onerror = p.onblocked = () => listo(undefined);
    })));
  });
  await suyo.reload({ waitUntil: "networkidle" });
  await suyo.waitForTimeout(800);
  const trasBorrar = await suyo.evaluate(() => ({
    veiaElGasto: (document.querySelector(".main-content")?.innerText ?? "").includes("Cena de prueba"),
    puerta: Boolean(document.querySelector(".account-gate"))
  }));
  record("accounts-e2e-borrado-deja-el-navegador-vacio", trasBorrar.veiaElGasto === false && trasBorrar.puerta, trasBorrar);

  // 3 · Entra de nuevo y sus datos vuelven.
  await abrirLaPuerta(suyo);
  await suyo.getByLabel("Correo").fill("gonzalo@ejemplo.pe");
  await suyo.getByLabel("Contraseña", { exact: true }).fill("una-clave-bien-larga");
  await suyo.getByRole("button", { name: "Entrar" }).click();
  await suyo.waitForTimeout(3000);
  await suyo.evaluate(() => { location.hash = "movimientos/gastos"; });
  await suyo.waitForTimeout(900);
  const recuperado = await suyo.evaluate(() => document.querySelector(".main-content")?.innerText ?? "");
  record("accounts-e2e-volver-a-entrar-devuelve-los-datos", /Cena de prueba/.test(recuperado), { extracto: recuperado.replace(/\n+/g, " | ").slice(0, 240) });


  // 4 · Y desde OTRO navegador, los mismos datos.
  const windows = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const otro = await windows.newPage();
  otro.on("pageerror", (e) => errores.push(e.message));
  await abrirLaPuerta(otro);
  await otro.getByLabel("Correo").fill("gonzalo@ejemplo.pe");
  await otro.getByLabel("Contraseña", { exact: true }).fill("una-clave-bien-larga");
  await otro.getByRole("button", { name: "Entrar" }).click();
  await otro.waitForTimeout(3000);
  await otro.evaluate(() => { location.hash = "movimientos/gastos"; });
  await otro.waitForTimeout(900);
  const enElOtro = await otro.evaluate(() => document.querySelector(".main-content")?.innerText ?? "");
  record("accounts-e2e-otro-navegador-ve-lo-mismo", /Cena de prueba/.test(enElOtro), { extracto: enElOtro.replace(/\n+/g, " | ").slice(0, 200) });

  /* 4c · Lo que reportó Gonzalo el 2026-09-20: «cambié mi perfil y le puse
     Gonzalo, cerré sesión y cuando volví a entrar volvió a ser Personal».
     Dos causas: la subida va con retardo y cerrar sesión no la vaciaba, y el
     registro de perfiles se reemplazaba entero en vez de fundirse. Se hace
     por la interfaz real y SIN esperar el retardo, que es donde estaba el
     agujero. */
  await suyo.evaluate(() => { location.hash = "settings/perfiles"; });
  await suyo.waitForTimeout(700);
  await suyo.locator(".profile-list-row").first().click();
  await suyo.getByRole("button", { name: /^Renombrar / }).first().click();
  const campo = suyo.getByRole("textbox", { name: /^Nuevo nombre de / });
  await campo.fill("Gonzalo");
  await campo.press("Enter");
  await suyo.waitForTimeout(400);
  await abrirAjustesDeCuenta(suyo);
  await suyo.getByRole("button", { name: "Cerrar sesión" }).click();
  await suyo.locator(".account-gate").waitFor({ state: "visible", timeout: 15000 });
  /* En el servidor, JUSTO al salir y antes de volver a entrar. Es lo único
     que sujeta el vaciado de lo pendiente: la subida va con retardo de 4 s,
     y sin vaciarla al cerrar sesión el nombre nuevo se queda en este aparato
     y nunca llega a la cuenta. Medido después de reentrar no se distingue,
     porque al entrar se sube el registro fundido y tapa el agujero. */
  const cuentas = [...relay.cuentas().values()];
  const registroAlSalir = cuentas.length === 1 ? await relay.registry(cuentas[0].accountId) : null;
  const nombresAlSalir = registroAlSalir ? JSON.parse(registroAlSalir.payload).profiles.map((p) => p.name) : [];
  record("accounts-e2e-cerrar-sesion-sube-lo-pendiente", nombresAlSalir.includes("Gonzalo"), { nombresAlSalir });

  await suyo.getByLabel("Correo").fill("gonzalo@ejemplo.pe");
  await suyo.getByLabel("Contraseña", { exact: true }).fill("una-clave-bien-larga");
  await suyo.getByRole("button", { name: "Entrar" }).click();
  await suyo.waitForTimeout(3000);
  await suyo.evaluate(() => { location.hash = "settings/perfiles"; });
  await suyo.waitForTimeout(900);
  const trasVolver = await suyo.evaluate(async () => {
    const sesion = JSON.parse(localStorage.getItem("flowtracker.v3.account") ?? "null");
    const j = await (await fetch("/api/sync/v1/accounts/data", { headers: { Authorization: `Bearer ${sesion?.token}` } })).json();
    return {
      enPantalla: document.querySelector(".profiles-panel")?.innerText?.includes("Gonzalo") ?? false,
      enElRegistro: (JSON.parse(localStorage.getItem("flowtracker.v3.registry") ?? "null")?.profiles ?? []).map((p) => p.name),
      // Y EN LA CUENTA. Sin esto, la fusión sola dejaba el check en verde
      // aunque el nombre nunca subiera: el otro aparato seguiría viendo
      // «Personal» y nada lo diría.
      enLaCuenta: (j.registry?.profiles ?? []).map((p) => p.name)
    };
  });
  record("accounts-e2e-el-nombre-del-perfil-sobrevive-a-cerrar-sesion",
    trasVolver.enPantalla && trasVolver.enElRegistro.includes("Gonzalo") && trasVolver.enLaCuenta.includes("Gonzalo"),
    trasVolver);

  // 5 · Y la reposición por correo, que es lo que él eligió.
  await otro.evaluate(() => { location.hash = "settings/cuenta"; });
  await otro.waitForTimeout(600);
  await otro.getByRole("button", { name: "Cerrar sesión" }).click();
  await otro.waitForTimeout(800);
  await otro.getByRole("button", { name: "Olvidé mi contraseña" }).click();
  await otro.getByLabel("Correo").fill("gonzalo@ejemplo.pe");
  await otro.getByRole("button", { name: "Enviarme el enlace" }).click();
  await otro.waitForTimeout(1500);
  const enlace = (correosEnviados.at(-1)?.text ?? "").match(/#cuenta\/nueva-clave\/[A-Za-z0-9_-]+/)?.[0];
  /* 4b · El caso que le toca a ÉL el día que esto se publique: su navegador
     YA tiene datos —los de antes de que existiera la cuenta— y ahora se
     encuentra la puerta. Crear la cuenta tiene que SUBIR lo que ya había, no
     empezar de cero: la primera sincronización baja (vacío), funde y sube.
     Si esto se rompiera, alguien pierde su historial justo al registrarse. */
  const viejo = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const conDatos = await viejo.newPage();
  conDatos.on("pageerror", (e) => errores.push(e.message));
  await conDatos.goto(`${origin}/`, { waitUntil: "networkidle" });
  await conDatos.evaluate(() => {
    const t = Date.now();
    const doc = {
      profileId: "p-viejo", movements: [{ kind: "expense", id: "mov-viejo", amountMinor: 12300, currency: "PEN",
        date: new Date().toISOString().slice(0, 10), note: "Gasto de antes", categoryId: "c-viejo",
        behavior: "flexible", paymentMethod: "debit", accountId: "a-viejo", createdAt: t, updatedAt: t }],
      accounts: [{ id: "a-viejo", name: "Cuenta de antes", kind: "bank", currency: "PEN", openingBalanceMinor: 50000, colorRole: "accounts", iconKey: "account", updatedAt: t }],
      creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [],
      incomeSources: [], categories: [{ id: "c-viejo", name: "Antes", kind: "expense", colorRole: "expense", iconKey: "home", updatedAt: t }],
      categoryGroups: [], recurringRules: [],
      preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: t },
      meta: { updatedAt: t, schemaVersion: 3 }
    };
    localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: "p-viejo",
      profiles: [{ id: "p-viejo", name: "Yo de antes", kind: "personal", currency: "PEN", locale: "es-PE", createdAt: t, updatedAt: t }] }));
    localStorage.setItem("flowtracker.v3.profile.p-viejo", JSON.stringify(doc));
  });
  await conDatos.reload({ waitUntil: "networkidle" });
  await conDatos.locator(".account-gate").waitFor({ state: "visible", timeout: 15000 });
  await conDatos.getByRole("button", { name: "Crear una cuenta" }).click();
  await conDatos.getByLabel("Correo").fill("rocco@ejemplo.pe");
  await conDatos.getByLabel("Contraseña", { exact: true }).fill("su-clave-bien-larga");
  await conDatos.getByRole("button", { name: "Crear cuenta" }).click();
  await confirmarCodigo(conDatos, "rocco@ejemplo.pe");
  await conDatos.waitForTimeout(3000);
  await conDatos.evaluate(() => { location.hash = "movimientos/gastos"; });
  await conDatos.waitForTimeout(900);
  const subioLoViejo = await conDatos.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem("flowtracker.v3.account") ?? "null");
    const j = await (await fetch("/api/sync/v1/accounts/data", { headers: { Authorization: `Bearer ${s?.token}` } })).json();
    return {
      enPantalla: (document.querySelector(".main-content")?.innerText ?? "").includes("Gasto de antes"),
      enElServidor: (j.documents ?? []).some((d) => (d.document?.movements ?? []).some((m) => m.note === "Gasto de antes"))
    };
  });
  record("accounts-e2e-al-registrarte-sube-lo-que-ya-tenias", subioLoViejo.enPantalla && subioLoViejo.enElServidor, subioLoViejo);
  await viejo.close();

  record("accounts-e2e-el-correo-lleva-un-enlace", Boolean(enlace), { enviados: correosEnviados.length, enlace: enlace?.slice(0, 40) });

  if (enlace) {
    await otro.goto(`${origin}/${enlace}`, { waitUntil: "networkidle" });
    await otro.waitForTimeout(900);
    await otro.getByRole("textbox", { name: "Contraseña nueva" }).fill("otra-clave-bien-larga");
    await otro.getByRole("button", { name: "Guardar y entrar" }).click();
    await otro.waitForTimeout(2500);
    await otro.evaluate(() => { location.hash = "movimientos/gastos"; });
    await otro.waitForTimeout(900);
    const trasReponer = await otro.evaluate(() => document.querySelector(".main-content")?.innerText ?? "");
    record("accounts-e2e-tras-reponer-los-datos-siguen", /Cena de prueba/.test(trasReponer), { extracto: trasReponer.replace(/\n+/g, " | ").slice(0, 200) });
  }

  /* 6 · Rocco entra al espacio compartido por un enlace (ADR-0010 Enmienda 1).
     Es la prueba de la que depende que Rocco exista en el producto: dos
     cuentas distintas, dos navegadores distintos, y un enlace. */
  const deGonzalo = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const gonzalo = await deGonzalo.newPage();
  gonzalo.on("pageerror", (e) => errores.push(e.message));
  await abrirLaPuerta(gonzalo);
  await gonzalo.getByRole("button", { name: "Crear una cuenta" }).click();
  await gonzalo.getByLabel("Correo").fill("dueno@ejemplo.pe");
  await gonzalo.getByLabel("Contraseña", { exact: true }).fill("una-clave-bien-larga");
  await gonzalo.getByRole("button", { name: "Crear cuenta" }).click();
  await confirmarCodigo(gonzalo, "dueno@ejemplo.pe");
  await gonzalo.waitForTimeout(2500);

  // Crea el espacio compartido e invita POR CORREO.
  await gonzalo.evaluate(() => { location.hash = "settings/perfiles"; });
  await gonzalo.waitForTimeout(700);
  await gonzalo.getByRole("button", { name: /Nuevo perfil/ }).click();
  await gonzalo.locator(".detail-sheet input").first().fill("Hogar");
  await gonzalo.getByRole("radio", { name: /Compartido/ }).click();
  await gonzalo.getByRole("button", { name: "Crear perfil" }).click();
  await gonzalo.waitForTimeout(1200);
  await gonzalo.getByRole("button", { name: /^Hogar Casa/ }).click();
  await gonzalo.getByRole("button", { name: /^Invitar a alguien a Hogar$/ }).click();
  await gonzalo.getByLabel("Nombre", { exact: true }).fill("Rocco");
  await gonzalo.getByLabel(/^Correo/).fill("invitado@ejemplo.pe");
  // Su perfil sigue llamándose «Personal»: sin su nombre, la invitación
  // llegaba firmada «Personal te invitó a Hogar».
  await gonzalo.getByRole("button", { name: "Enviar invitación" }).click();
  const pideSuNombre = /tu nombre/i.test(await gonzalo.locator(".invite-form").innerText());
  await gonzalo.getByLabel(/^Tu nombre/).fill("Gonzalo");
  await gonzalo.getByRole("button", { name: "Enviar invitación" }).click();
  await gonzalo.locator(".invite-done input").waitFor({ state: "visible", timeout: 20000 });
  const enlaceInvitacion = await gonzalo.locator(".invite-done input").inputValue();
  // Sin hoja de compartir del sistema, WhatsApp con el mensaje ya escrito.
  const salida = await gonzalo.evaluate(() => ({
    compartir: [...document.querySelectorAll(".invite-done button")].some((b) => b.textContent === "Compartir"),
    whatsapp: document.querySelector('.invite-done a[href^="https://wa.me/"]')?.getAttribute("href") ?? null
  }));
  record("accounts-e2e-invitacion-se-envia-por-whatsapp",
    salida.compartir || Boolean(salida.whatsapp && decodeURIComponent(salida.whatsapp).includes(enlaceInvitacion)), salida);
  const correoInvitacion = correosEnviados.find((c) => (c.to ?? []).includes("invitado@ejemplo.pe"));
  record("accounts-e2e-la-invitacion-sale-por-correo",
    /#invitacion\/[A-Za-z0-9_-]+$/.test(enlaceInvitacion) && Boolean(correoInvitacion?.text?.includes(enlaceInvitacion))
      && /te invitó a «Hogar»/.test(correoInvitacion?.subject ?? "")
      && /Invitación enviada a invitado@ejemplo\.pe/.test(await gonzalo.locator(".invite-status").innerText()),
    { enlaceInvitacion: enlaceInvitacion.slice(-32), asunto: correoInvitacion?.subject });

  // Rocco, su propia cuenta en su propio navegador, abre el enlace del correo.
  const deRocco = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const rocco = await deRocco.newPage();
  rocco.on("pageerror", (e) => errores.push(e.message));
  const pedidosDeRocco = [];
  rocco.on("request", (r) => { if (r.url().includes("/accounts/data")) pedidosDeRocco.push(Date.now()); });
  await rocco.goto(enlaceInvitacion, { waitUntil: "networkidle" });
  await rocco.locator(".account-gate").waitFor({ state: "visible", timeout: 15000 });
  await rocco.locator(".gate-invite").waitFor({ state: "visible", timeout: 15000 });
  const puertaInvitado = {
    tarjeta: await rocco.locator(".gate-invite").innerText(),
    correo: await rocco.getByLabel("Correo").inputValue()
  };
  record("accounts-e2e-el-invitado-ve-a-que-lo-invitan", pideSuNombre && /Gonzalo te invitó a Hogar/.test(puertaInvitado.tarjeta) && puertaInvitado.correo === "invitado@ejemplo.pe", puertaInvitado);
  await rocco.getByLabel("Contraseña", { exact: true }).fill("la-clave-de-rocco");
  await rocco.getByRole("button", { name: "Crear cuenta" }).click();
  await confirmarCodigo(rocco, "invitado@ejemplo.pe");
  await rocco.waitForTimeout(4000);
  const enCasaDeRocco = await rocco.evaluate(() => {
    const reg = JSON.parse(localStorage.getItem("flowtracker.v3.registry") ?? "null");
    const hogar = reg?.profiles?.find((p) => p.name === "Hogar");
    return {
      perfiles: (reg?.profiles ?? []).map((p) => `${p.name}:${p.kind}${p.remote ? ":remote" : ""}`),
      abierto: reg?.profiles?.find((p) => p.id === reg.activeProfileId)?.name,
      integrantes: (hogar?.linkedProfileIds ?? []).length,
      selector: Boolean(document.querySelector(".profile-hub")),
      aviso: document.querySelector(".toast-notice, [role=status]")?.textContent ?? ""
    };
  });
  /* Directo a la casa, con la casa sabiendo que hay dos personas. Antes la
     aceptaba y veía una casa sin nadie. */
  record("accounts-e2e-el-invitado-entra-directo-a-la-casa-con-sus-integrantes",
    enCasaDeRocco.abierto === "Hogar" && !enCasaDeRocco.selector && enCasaDeRocco.integrantes === 2
      && enCasaDeRocco.perfiles.some((p) => p.startsWith("Hogar:shared")) && enCasaDeRocco.perfiles.some((p) => p.endsWith(":remote")),
    enCasaDeRocco);

  // Gonzalo se entera de que Rocco entró.
  await gonzalo.reload({ waitUntil: "networkidle" });
  await gonzalo.waitForTimeout(3000);
  const delDueno = await gonzalo.evaluate(() => (JSON.parse(localStorage.getItem("flowtracker.v3.registry") ?? "null")?.profiles ?? []).map((p) => `${p.name}:${p.kind}${p.remote ? ":remote" : ""}`));
  record("accounts-e2e-el-dueno-ve-quien-entro", delDueno.includes("Rocco:personal:remote"), { delDueno });

  /* «El refresh de la data se hace casi cada segundo» (Gonzalo). Sin tocar
     nada, la app no tiene por qué volver a preguntarle al servidor. */
  const antes = pedidosDeRocco.length;
  await rocco.waitForTimeout(12000);
  record("accounts-e2e-sin-tocar-nada-no-sincroniza", pedidosDeRocco.length - antes === 0, { pedidosEn12s: pedidosDeRocco.length - antes });
  await deGonzalo.close();
  await deRocco.close();

  record("accounts-e2e-sin-errores", errores.length === 0, [...new Set(errores)].slice(0, 3));
} finally {
  await browser.close();
  server.close();
  buzon.close();
}

const failed = checks.filter((c) => !c.passed);
console.log(JSON.stringify({ result: failed.length ? "failed" : "passed", checks }, null, 2));
if (failed.length) process.exit(1);
