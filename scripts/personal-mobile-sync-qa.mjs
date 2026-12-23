import { chromium } from "./lib/navegador.mjs";
import { formularioEntero } from "./lib/formulario-entero.mjs";
import { readFileSync } from "node:fs";
import { sembrarSesion } from "./lib/qa-session.mjs";

// El nombre de la caché lo decide el service worker; aquí sólo se lee.
const SHELL_CACHE = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8").match(/const CACHE = "([^"]+)"/)[1];

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
await sembrarSesion(context);

await context.addInitScript(async () => {
  if (!globalThis.crypto?.subtle || location.protocol === "about:" || sessionStorage.getItem("flowtracker.mobileQaSeeded") === "1") return;
  const workspaceId = "workspace_mobile_123456789";
  const deviceId = "phone_device_123456789012";
  const personId = "person_mobile_12345678901";
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const [privateJwk, publicJwk] = await Promise.all([
    crypto.subtle.exportKey("jwk", pair.privateKey),
    crypto.subtle.exportKey("jwk", pair.publicKey)
  ]);
  const signingPrivateKey = await crypto.subtle.importKey("jwk", privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const workspaceKey = await crypto.subtle.importKey("raw", crypto.getRandomValues(new Uint8Array(32)), { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const now = Date.now() - 1000;
  const capabilities = {
    workspaceId,
    readToken: "r".repeat(43),
    writeToken: "w".repeat(43),
    adminToken: "a".repeat(43),
    capabilityEpoch: 1,
    currentKeyVersion: 1
  };
  const directory = {
    people: [{ id: personId, displayName: "Personal móvil", signingPublicKey: JSON.stringify(publicJwk), createdAt: now }],
    devices: [{ id: deviceId, personId, label: "Teléfono · captura", signingPublicKey: JSON.stringify(publicJwk), encryptionPublicKey: "personal-sync-v1", authorizedAt: now }],
    workspaces: [{ id: workspaceId, name: "Personal móvil", kind: "personal", lifecycle: "active", currency: "PEN", keyVersion: 1, createdAt: now, updatedAt: now, memberships: [{ personId, role: "owner", addedAt: now, addedByPersonId: personId }] }]
  };
  const config = {
    id: "active",
    protocol: 1,
    relayUrl: location.origin,
    logicalProfileId: "profile-mobile-qa",
    profileName: "Personal móvil",
    personId,
    deviceId,
    role: "phone-capture",
    capabilities,
    workspaceKey,
    signingPrivateKey,
    signingPublicJwks: { [deviceId]: publicJwk },
    directory,
    deviceRoles: { [deviceId]: "phone-capture" }
  };
  const replica = {
    id: workspaceId,
    workspaceId,
    cursor: 0,
    checkpoint: { acceptedEventIds: [], deviceHeads: {} },
    outbox: [],
    clock: { wallTime: 0, counter: 0, deviceId },
    nextDeviceSequence: 1,
    lastQueuedUpdatedAt: 0,
    hydrated: true
  };
  await new Promise((resolve, reject) => {
    const request = indexedDB.open("flowtracker-personal-sync");
    request.onupgradeneeded = () => {
      request.result.createObjectStore("configs", { keyPath: "id" });
      request.result.createObjectStore("replicas", { keyPath: "id" });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const transaction = request.result.transaction(["configs", "replicas"], "readwrite");
      transaction.objectStore("configs").put(config);
      transaction.objectStore("replicas").put(replica);
      transaction.oncomplete = () => { sessionStorage.setItem("flowtracker.mobileQaSeeded", "1"); request.result.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    };
  });
});

const page = await context.newPage();
const runtimeErrors = [];
const failedRequests = [];
page.on("pageerror", (error) => runtimeErrors.push(error.stack ?? error.message));
page.on("requestfailed", (request) => failedRequests.push({ url: request.url(), error: request.failure()?.errorText }));

try {
  await page.goto(`${baseUrl}/#captura`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Registra y continúa" }).waitFor();
  // The seeded profile has one account. Add a second existing account to exercise the
  // phone's transfer boundary without exposing account creation in the mobile UI.
  const addedAccount = await page.evaluate(() => {
    const profileKey = Object.keys(localStorage).find((key) => key.startsWith("flowtracker.v3.profile."));
    if (!profileKey) return false;
    const documentValue = JSON.parse(localStorage.getItem(profileKey));
    if (documentValue.accounts.filter((account) => account.deletedAt == null && !account.archived).length >= 2) return false;
    const source = documentValue.accounts.find((account) => account.deletedAt == null && !account.archived);
    if (!source) return false;
    const now = Date.now();
    documentValue.accounts.push({ ...source, id: "account-mobile-qa-second", name: "Ahorro móvil QA", openingBalanceMinor: 0, updatedAt: now });
    documentValue.meta.updatedAt = now;
    localStorage.setItem(profileKey, JSON.stringify(documentValue));
    return true;
  });
  if (addedAccount) {
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Registra y continúa" }).waitFor();
  }
  const cachedOfflineShell = await page.evaluate(async (shellCache) => {
    if (!("serviceWorker" in navigator)) throw new Error("service-worker-unavailable");
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error("service-worker-not-controlling")), 5000);
        navigator.serviceWorker.addEventListener("controllerchange", () => {
          window.clearTimeout(timeout);
          resolve();
        }, { once: true });
      });
    }
    const cache = await caches.open(shellCache);
    return (await cache.keys()).map((request) => new URL(request.url).pathname);
  }, SHELL_CACHE);
  if (!cachedOfflineShell.some((path) => path.endsWith(".js")) || !cachedOfflineShell.some((path) => path.endsWith(".css"))) {
    throw new Error(`offline-shell-incomplete: ${JSON.stringify(cachedOfflineShell)}`);
  }
  await context.setOffline(true);

  await page.getByRole("button", { name: /Gasto Dinero que sale/ }).click();
  await formularioEntero(page);
  const movementDialog = page.getByRole("dialog", { name: "Nuevo gasto" });
  await movementDialog.getByPlaceholder("Ej. mercado semanal").fill("Almuerzo móvil");
  await movementDialog.getByLabel("Monto en soles").fill("24,50");
  await movementDialog.getByRole("button", { name: "Guardar gasto" }).click();
  await page.getByText("Almuerzo móvil", { exact: true }).waitFor();
  await page.getByText(/Sin conexión\. Puedes seguir registrando/).waitFor();

  await page.getByRole("button", { name: "Editar Almuerzo móvil" }).click();
  const editDialog = page.getByRole("dialog", { name: "Editar gasto" });
  await editDialog.getByPlaceholder("Ej. mercado semanal").fill("Almuerzo móvil editado");
  await editDialog.getByRole("button", { name: "Guardar cambios" }).click();
  await page.getByText("Almuerzo móvil editado", { exact: true }).waitFor();

  const transferAction = page.getByRole("button", { name: /Transferencia Entre tus cuentas/ });
  if (await transferAction.count()) {
    await transferAction.click();
    const transferDialog = page.getByRole("dialog", { name: "Nueva transferencia" });
    await transferDialog.getByLabel("Cuenta de origen").click();
    await page.getByRole("option", { name: /Efectivo · PEN/ }).click();
    await transferDialog.getByLabel("Cuenta de destino").click();
    await page.getByRole("option", { name: /Cuenta sueldo .* PEN/ }).click();
    await transferDialog.getByLabel(/Monto ·/).fill("10,00");
    await transferDialog.getByRole("button", { name: "Guardar transferencia" }).click();
    await page.waitForTimeout(150);
    if (await transferDialog.isVisible()) {
      throw new Error(`transfer-save: ${JSON.stringify({ text: await transferDialog.innerText(), selects: await transferDialog.locator("[role='combobox']").evaluateAll((nodes) => nodes.map((node) => ({ label: node.getAttribute("aria-label"), text: node.textContent }))) })}`);
    }
    await transferDialog.waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Transferencias" }).click();
    await page.getByText(/→/).first().waitFor();
  }

  await page.getByRole("button", { name: "Movimientos" }).click();
  await page.getByRole("button", { name: "Eliminar Almuerzo móvil editado" }).click();
  await page.getByRole("button", { name: "Eliminar", exact: true }).click();
  await page.getByText("Almuerzo móvil editado", { exact: true }).waitFor({ state: "detached" });

  await page.waitForTimeout(300);
  const evidence = await page.evaluate(async () => {
    const controls = [...document.querySelectorAll("button, input, textarea, [role='combobox']")]
      .map((node) => {
        const rect = node.getBoundingClientRect();
        return { label: node.getAttribute("aria-label") || node.textContent?.trim(), width: rect.width, height: rect.height };
      })
      .filter((item) => item.width > 0 && item.height > 0);
    const undersized = controls.filter((item) => item.width < 44 || item.height < 44);
    const selectedCaptureTab = document.querySelector('.capture-tabs button[aria-current="page"]');
    const selectedCaptureTabStyle = selectedCaptureTab ? getComputedStyle(selectedCaptureTab) : null;
    const profileKey = Object.keys(localStorage).find((key) => key.startsWith("flowtracker.v3.profile."));
    const documentValue = profileKey ? JSON.parse(localStorage.getItem(profileKey)) : null;
    const replica = await new Promise((resolve, reject) => {
      const request = indexedDB.open("flowtracker-personal-sync");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const get = request.result.transaction("replicas").objectStore("replicas").get("workspace_mobile_123456789");
        get.onsuccess = () => resolve(get.result);
        get.onerror = () => reject(get.error);
      };
    });
    return {
      width: document.documentElement.scrollWidth,
      viewport: innerWidth,
      serviceWorkerControlled: Boolean(navigator.serviceWorker?.controller),
      undersized,
      selectedCaptureTabMaterial: selectedCaptureTabStyle ? {
        label: selectedCaptureTab.textContent?.trim(),
        backgroundImage: selectedCaptureTabStyle.backgroundImage,
        foreground: selectedCaptureTabStyle.color,
        border: selectedCaptureTabStyle.borderColor,
        borderRadius: selectedCaptureTabStyle.borderRadius,
        shadow: selectedCaptureTabStyle.boxShadow
      } : null,
      liveTransfers: documentValue?.movements.filter((movement) => movement.kind === "transfer" && movement.deletedAt == null).length ?? 0,
      deletedMobileExpense: documentValue?.movements.some((movement) => movement.note === "Almuerzo móvil editado" && movement.deletedAt != null) ?? false,
      pending: replica?.outbox?.length ?? 0,
      hasAdminCopy: document.body.innerText.includes("Nueva cuenta") || document.body.innerText.includes("Presupuesto") || document.body.innerText.includes("Ajustes")
    };
  });

  if (runtimeErrors.filter(Boolean).length) throw new Error(`runtime-errors: ${JSON.stringify(runtimeErrors)}`);
  if (evidence.width > evidence.viewport) throw new Error(`horizontal-overflow: ${JSON.stringify(evidence)}`);
  if (evidence.undersized.length) throw new Error(`undersized-controls: ${JSON.stringify(evidence.undersized)}`);
  if (
    !evidence.selectedCaptureTabMaterial
    || evidence.selectedCaptureTabMaterial.backgroundImage === "none"
    || evidence.selectedCaptureTabMaterial.foreground !== "rgb(255, 253, 247)"
    || Number.parseFloat(evidence.selectedCaptureTabMaterial.borderRadius) < 999
    || !evidence.selectedCaptureTabMaterial.shadow.includes("inset")
  ) throw new Error(`capture-tabs-primary-material: ${JSON.stringify(evidence.selectedCaptureTabMaterial)}`);
  if (!evidence.serviceWorkerControlled || !evidence.deletedMobileExpense || evidence.pending < 1 || evidence.hasAdminCopy) throw new Error(`mobile-scope-or-persistence: ${JSON.stringify(evidence)}`);

  // A normal browser tab must remain usable after an offline reload; installation
  // is optional. This also proves the encrypted outbox survives page lifetime.
  await page.reload({ waitUntil: "domcontentloaded" });
  try {
    await page.getByRole("heading", { name: "Registra y continúa" }).waitFor({ timeout: 8000 });
  } catch (cause) {
    const diagnostics = await page.evaluate(async (shellCache) => ({
      body: document.body.innerText,
      controller: Boolean(navigator.serviceWorker?.controller),
      cacheKeys: "caches" in globalThis ? await caches.keys() : [],
      cachedRequests: "caches" in globalThis
        ? (await (await caches.open(shellCache)).keys()).map((request) => request.url)
        : []
    }), SHELL_CACHE);
    throw new Error(`offline-reload: ${JSON.stringify({ diagnostics, failedRequests, runtimeErrors, cause: String(cause) })}`);
  }
  await page.getByText(/Sin conexión\. Puedes seguir registrando/).waitFor();
  await page.getByRole("button", { name: "Transferencias" }).click();
  await page.getByText(/→/).first().waitFor();
  const failedStaticAssets = failedRequests.filter(({ url }) => /\/(?:assets|generated|icons)\//.test(new URL(url).pathname));
  if (failedStaticAssets.length) throw new Error(`offline-static-assets: ${JSON.stringify(failedStaticAssets)}`);
  evidence.offlineReload = true;
  evidence.failedStaticAssets = failedStaticAssets;

  const screenshotPath = "/tmp/flowtracker-mobile-sync-qa/capture-crud-390x844.png";
  const dismiss = page.getByRole("button", { name: "Cerrar notificación" });
  if (await dismiss.count()) await dismiss.click();
  await page.getByRole("button", { name: "Transferencias" }).click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: screenshotPath, fullPage: true });
  console.log(JSON.stringify({ result: "passed", screenshotPath, evidence }, null, 2));
} finally {
  await context.setOffline(false);
  await browser.close();
}
