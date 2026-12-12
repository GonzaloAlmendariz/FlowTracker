import { chromium } from "@playwright/test";
import { formularioEntero } from "./lib/formulario-entero.mjs";
import { sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true });
const checks = [];
const assert = (condition, id, evidence) => {
  checks.push({ id, passed: Boolean(condition), evidence });
  if (!condition) throw new Error(`${id}: ${JSON.stringify(evidence)}`);
};

async function loadDemo(page) {
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
}

async function openExpense(page) {
  await page.goto(`${baseUrl}/#gastos/movimientos`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Añadir gasto" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  return dialog;
}

try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await sembrarSesion(context);
  const page = await context.newPage();
  const runtimeErrors = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  await loadDemo(page);
  let dialog = await openExpense(page);

  const geometry = await dialog.locator(":is(button, input, [role='combobox'], [role='radio'])").evaluateAll((nodes) => nodes
    .map((node) => {
      const rect = node.getBoundingClientRect();
      return { name: node.getAttribute("aria-label") || node.textContent?.trim(), width: rect.width, height: rect.height };
    })
    .filter((item) => item.width > 0 && item.height > 0));
  const undersized = geometry.filter((item) => item.width < 44 || item.height < 44);
  assert(undersized.length === 0, "phone-targets-44", { undersized });

  await dialog.getByRole("button", { name: "Guardar gasto" }).click();
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
  await formularioEntero(page);
  assert(await dialog.locator('.form-error[role="alert"]').count() === 1, "phone-invalid-summary", {
    focus: await page.evaluate(() => document.activeElement?.getAttribute("placeholder")),
    invalid: await dialog.locator('[aria-invalid="true"]').count()
  });

  await dialog.getByRole("button", { name: "Fecha del movimiento" }).click();
  const popover = page.locator(".datefield-pop");
  await popover.waitFor();
  const popoverRect = await popover.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left, innerWidth, innerHeight };
  });
  assert(popoverRect.top >= 0 && popoverRect.left >= 0 && popoverRect.right <= popoverRect.innerWidth && popoverRect.bottom <= popoverRect.innerHeight, "phone-date-collision", popoverRect);
  await page.keyboard.press("Escape");

  await dialog.getByPlaceholder("Ej. mercado semanal").fill("Fallo de cuota QA");
  await dialog.getByLabel("Monto en soles").fill("10,00");
  // Un gasto nuevo ya no trae categoría puesta: se elige, como lo haría la persona.
  await dialog.locator(".subcategory-grid [role='radio']").first().click();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("flowtracker.")) throw new DOMException("Quota exceeded", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await dialog.getByRole("button", { name: "Guardar gasto" }).click();
  const saveAlert = dialog.locator(".submission-error");
  await saveAlert.waitFor();
  // El aviso se hace visible un frame antes de recibir el foco (la app lo mueve
  // dentro de un requestAnimationFrame), así que leerlo al instante era una
  // carrera: ganaba o perdía según la máquina. Esperarlo sigue fallando si el
  // foco nunca llega, que es lo que esta comprobación existe para vigilar.
  await saveAlert.evaluate((node) => new Promise((resolve, reject) => {
    if (node === document.activeElement) return resolve();
    const timer = setTimeout(() => reject(new Error("el aviso de guardado nunca recibió el foco")), 2000);
    node.addEventListener("focus", () => { clearTimeout(timer); resolve(); }, { once: true });
  })).catch(() => {});
  const failure = {
    dialogOpen: await dialog.isVisible(),
    description: await dialog.getByPlaceholder("Ej. mercado semanal").inputValue(),
    amount: await dialog.getByLabel("Monto en soles").inputValue(),
    focused: await saveAlert.evaluate((node) => node === document.activeElement),
    falselyAdded: await page.getByText("Fallo de cuota QA", { exact: true }).count()
  };
  assert(failure.dialogOpen && failure.description === "Fallo de cuota QA" && failure.amount === "10,00" && failure.focused && failure.falselyAdded === 0, "phone-save-failure-recovery", failure);
  assert(runtimeErrors.length === 0, "phone-runtime-errors", runtimeErrors);
  await context.close();

  const zoomContext = await browser.newContext({ viewport: { width: 320, height: 568 } });
  await sembrarSesion(zoomContext);
  const zoomPage = await zoomContext.newPage();
  await loadDemo(zoomPage);
  await zoomPage.evaluate(() => {
    document.documentElement.dataset.textZoom = "high";
    document.documentElement.style.fontSize = "51.2px";
  });
  dialog = await openExpense(zoomPage);
  const zoom = await zoomPage.evaluate(() => {
    const body = document.querySelector(".dialog-body");
    const rail = document.querySelector(".sidebar");
    return {
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: innerWidth,
      dialogClientWidth: body?.clientWidth,
      dialogScrollWidth: body?.scrollWidth,
      sidebarDisplay: rail ? getComputedStyle(rail).display : "missing"
    };
  });
  assert(zoom.documentWidth <= zoom.viewportWidth && zoom.dialogScrollWidth <= zoom.dialogClientWidth && zoom.sidebarDisplay === "none", "phone-320-percent-reflow", zoom);
  await zoomContext.close();

  const darkContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await sembrarSesion(darkContext);
  const darkPage = await darkContext.newPage();
  await loadDemo(darkPage);
  await darkPage.goto(`${baseUrl}/#settings/apariencia`, { waitUntil: "networkidle" });
  const themeToggle = darkPage.getByRole("switch", { name: "Activar tema oscuro" });
  if (await themeToggle.getAttribute("aria-checked") !== "true") await themeToggle.click();
  await darkPage.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await darkPage.goto(`${baseUrl}/#gastos/movimientos`, { waitUntil: "networkidle" });
  dialog = await openExpense(darkPage);
  await dialog.getByRole("button", { name: "Guardar gasto" }).click();
  await formularioEntero(darkPage);
  const darkContrast = await darkPage.evaluate(() => {
    const rgb = (value) => {
      if (/^#[\da-f]{6}$/i.test(value)) return [1, 3, 5].map((index) => Number.parseInt(value.slice(index, index + 2), 16));
      const numbers = value.match(/[\d.]+/g)?.map(Number) ?? [];
      if (value.startsWith("color(srgb")) return numbers.slice(0, 3).map((item) => item * 255);
      return numbers.slice(0, 3);
    };
    const luminance = (value) => rgb(value).map((item) => item / 255).map((item) => item <= .04045 ? item / 12.92 : ((item + .055) / 1.055) ** 2.4).reduce((sum, item, index) => sum + item * [.2126, .7152, .0722][index], 0);
    const ratio = (foreground, background) => {
      const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
      return (light + .05) / (dark + .05);
    };
    const root = getComputedStyle(document.documentElement);
    const paper = root.getPropertyValue("--color-surface-paper").trim();
    const outflow = root.getPropertyValue("--color-data-outflow").trim();
    const samples = [
      ["expense", document.querySelector(".signed-amount.expense"), paper],
      ["validation", document.querySelector(".form-error"), paper],
      ["selected-expense", document.querySelector(".movement-switch button.selected.expense"), outflow]
    ].map(([name, node, background]) => ({ name, foreground: node ? getComputedStyle(node).color : "", background, ratio: node ? ratio(getComputedStyle(node).color, background) : 0 }));
    return { samples, theme: document.documentElement.dataset.theme };
  });
  assert(darkContrast.theme === "dark" && darkContrast.samples.every((sample) => sample.ratio >= 4.5), "dark-semantic-contrast", darkContrast);
  await darkContext.close();
} finally {
  await browser.close();
}

console.log(JSON.stringify({ result: "passed", checks }, null, 2));
