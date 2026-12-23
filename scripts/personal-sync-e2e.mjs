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
const provisioningSecret = "flowtracker-personal-sync-e2e-secret";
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
const laptop = await browser.newContext({ viewport: { width: 1440, height: 932 } });
await sembrarSesion(laptop);
const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
await sembrarSesion(phone);
const laptopPage = await laptop.newPage();
const phonePage = await phone.newPage();
const runtimeErrors = [];
laptopPage.on("pageerror", (error) => runtimeErrors.push(`laptop:${error.stack ?? error.message}`));
phonePage.on("pageerror", (error) => runtimeErrors.push(`phone:${error.stack ?? error.message}`));

const syncLaptop = async () => {
  await laptopPage.goto(`${origin}/#settings/datos-respaldo`, { waitUntil: "networkidle" });
  await abrirConexionPorCodigo(laptopPage);
  const button = laptopPage.getByRole("button", { name: "Sincronizar ahora" });
  await button.click();
  await laptopPage.waitForTimeout(300);
  if (!(await laptopPage.getByText("Cambios al día.", { exact: true }).count())) {
    throw new Error(`sync-laptop:${JSON.stringify(await laptopPage.locator(".personal-sync-settings").innerText())}`);
  }
};

try {
  await laptopPage.goto(`${origin}/#settings/datos-respaldo`, { waitUntil: "networkidle" });
  await abrirConexionPorCodigo(laptopPage);
  await laptopPage.getByText("Activación avanzada", { exact: true }).click();
  await laptopPage.getByLabel("Dirección del servicio").fill(origin);
  await laptopPage.getByLabel("Código de activación avanzada").fill(provisioningSecret);
  await laptopPage.getByRole("button", { name: "Preparar con código" }).click();
  // El código de recuperación se enseña antes que nada, una sola vez.
  await laptopPage.getByRole("button", { name: "Ya lo guardé fuera de la laptop" }).click();
  const pairing = laptopPage.getByLabel("Enlace privado de emparejamiento");
  await pairing.waitFor({ state: "attached" });
  const pairingUrl = await pairing.inputValue();
  if (!pairingUrl.startsWith(`${origin}/#captura/pair/`)) throw new Error("pairing-link-not-private-fragment");

  await phonePage.goto(pairingUrl, { waitUntil: "networkidle" });
  await phonePage.getByRole("heading", { name: "Registra y continúa" }).waitFor();
  await phonePage.getByText("Al día", { exact: true }).waitFor();

  await phone.setOffline(true);
  await phonePage.getByRole("button", { name: /Gasto Dinero que sale/ }).click();
  await formularioEntero(phonePage);
  let dialog = phonePage.getByRole("dialog", { name: "Nuevo gasto" });
  await dialog.getByPlaceholder("Ej. mercado semanal").fill("Cena sincronizada");
  await dialog.getByLabel("Monto en soles").fill("38,90");
  await dialog.getByRole("button", { name: "Guardar gasto" }).click();
  await phonePage.getByRole("button", { name: "Editar Cena sincronizada" }).click();
  dialog = phonePage.getByRole("dialog", { name: "Editar gasto" });
  await dialog.getByPlaceholder("Ej. mercado semanal").fill("Cena sincronizada editada");
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();

  await phonePage.getByRole("button", { name: /Transferencia Entre tus cuentas/ }).click();
  const transferDialog = phonePage.getByRole("dialog", { name: "Nueva transferencia" });
  await transferDialog.getByLabel("Cuenta de origen").click();
  await phonePage.getByRole("option", { name: /Efectivo · PEN/ }).click();
  await transferDialog.getByLabel("Cuenta de destino").click();
  await phonePage.getByRole("option", { name: /(Mi cuenta|Cuenta sueldo) .* PEN/ }).click();
  await transferDialog.getByLabel(/Monto ·/).fill("15,00");
  await transferDialog.getByRole("button", { name: "Guardar transferencia" }).click();
  await transferDialog.waitFor({ state: "detached" });
  await phonePage.getByText(/pendientes/).waitFor();

  await phone.setOffline(false);
  await phonePage.getByRole("button", { name: "Sincronizar cambios ahora" }).click();
  await phonePage.getByText("Al día", { exact: true }).waitFor();
  await syncLaptop();
  await laptopPage.goto(`${origin}/#gastos/movimientos`, { waitUntil: "networkidle" });
  await laptopPage.getByText("Cena sincronizada editada", { exact: true }).waitFor();

  await phone.setOffline(true);
  await phonePage.getByRole("button", { name: "Movimientos" }).click();
  await phonePage.getByRole("button", { name: "Eliminar Cena sincronizada editada" }).click();
  await phonePage.getByRole("button", { name: "Eliminar", exact: true }).click();
  await phone.setOffline(false);
  await phonePage.getByRole("button", { name: "Sincronizar cambios ahora" }).click();
  await phonePage.getByText("Al día", { exact: true }).waitFor();
  await syncLaptop();
  await laptopPage.goto(`${origin}/#gastos/movimientos`, { waitUntil: "networkidle" });
  if (await laptopPage.getByText("Cena sincronizada editada", { exact: true }).count()) throw new Error("delete-did-not-converge");

  /* Una transferencia entre cuentas propias no se lista en Movimientos (es
     «fontanería», display.ts): la convergencia se comprueba en el libro de la
     laptop, que es lo que esta prueba afirma. */
  const transferVisible = await laptopPage.evaluate(() => {
    const reg = JSON.parse(localStorage.getItem("flowtracker.v3.registry") ?? "{}");
    const doc = JSON.parse(localStorage.getItem(`flowtracker.v3.profile.${reg.activeProfileId}`) ?? "{}");
    return (doc.movements ?? []).some((m) => m.kind === "transfer" && m.deletedAt == null && m.amountMinor === 1500);
  });
  if (!transferVisible) throw new Error("transfer-did-not-converge");
  if (runtimeErrors.filter(Boolean).length) throw new Error(`runtime-errors:${JSON.stringify(runtimeErrors)}`);

  console.log(JSON.stringify({
    result: "passed",
    workspaceEvents: relay.events.get([...relay.workspaces.keys()][0])?.length ?? 0,
    createdEditedDeleted: true,
    transferConverged: true,
    plaintextVisibleToRelay: JSON.stringify([...relay.events.values()]).includes("Cena sincronizada")
  }, null, 2));
} finally {
  await phone.setOffline(false).catch(() => {});
  await laptop.close();
  await phone.close();
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
