#!/usr/bin/env node
/* Animaciones del motor de vidrio, cuadro por cuadro (plan 2027, fase 2;
 * Gonzalo, 2026-12-11: «no estás validando algunas animaciones y cómo se ve»).
 * Para cada tipo de botón con motor graba reposo, paso del puntero, presión,
 * arrastre y suelta, y arma una hoja por ruta y variante en qa-vidrio/anim.
 *   node scripts/vidrio-animaciones.mjs [baseUrl]
 *   RUTAS=categorias CENSO_SOLO=desk node scripts/vidrio-animaciones.mjs */
import { chromium } from "./lib/navegador.mjs";
import fs from "node:fs";
import path from "node:path";
import { sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:5173";
const out = path.resolve("qa-vidrio/anim");
fs.mkdirSync(out, { recursive: true });
const RUTAS = process.env.RUTAS?.split(",") ?? ["movimientos/todos", "categorias", "deudas/tarjetas", "plan/fijos", "settings/perfiles", "inicio/gasto"];
const VARIANTES = {
  desk: { viewport: { width: 1440, height: 900 } },
  deskdark: { viewport: { width: 1440, height: 900 }, colorScheme: "dark" },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  dark: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: "dark" }
};
/* Un botón de cada tipo; el primero visible y entero en pantalla. */
const TIPOS = [".month-step", ".month-label", ".button-primary, .pill-button.primary", ".button-secondary", ".pill-button:not(.primary)", ".chip", ".scope-chip", ".icon-button", ".select-button", ".carousel-arrow", ".plan-step", ".floating-add", ".sidebar-add", ".bottom-nav.touch-nav"];
const FRAMES = [
  ["reposo", async () => {}],
  ["pasa 120", async (p, b) => { await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(120); }],
  ["pasa 500", async (p) => { await p.waitForTimeout(380); }],
  ["presiona 80", async (p) => { await p.mouse.down(); await p.waitForTimeout(80); }],
  ["presiona 300", async (p) => { await p.waitForTimeout(220); }],
  ["arrastra", async (p, b) => { await p.mouse.move(b.x + b.width / 2 + 36, b.y + b.height / 2 + 14, { steps: 5 }); await p.waitForTimeout(120); }],
  ["suelta 100", async (p, b) => { await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(100); }],
  ["suelta 600", async (p) => { await p.waitForTimeout(500); }],
  ["sale 700", async (p) => { await p.mouse.move(5, 5); await p.waitForTimeout(700); }]
];
const solo = process.env.CENSO_SOLO?.split(",");
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const resumen = [];
for (const [variante, options] of Object.entries(VARIANTES)) {
  if (solo && !solo.includes(variante)) continue;
  const context = await browser.newContext({ ...options, deviceScaleFactor: 2, timezoneId: "America/Lima" });
  await context.clock.setFixedTime(new Date("2026-12-11T12:00:00-05:00"));
  await sembrarSesion(context);
  await context.addInitScript(() => { try { localStorage.setItem("flowtracker.material", "motor"); } catch {} });
  const page = await context.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  /* Se graba la animación, no la acción: ningún clic llega a abrir nada. */
  await page.evaluate(() => document.addEventListener("click", (e) => { e.preventDefault(); e.stopImmediatePropagation(); }, true));
  for (const ruta of RUTAS) {
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1800);
    for (const tipo of TIPOS) {
      const handle = await page.evaluateHandle((sel) => [...document.querySelectorAll(sel)].find((e) => {
        if (!("glassHost" in e.dataset)) return false;
        const r = e.getBoundingClientRect();
        /* El + y la barra de abajo viven pegados al borde: se graban ahí. */
        const fijo = e.matches(".floating-add, .bottom-nav");
        return r.width > 4 && r.top > 70 && r.bottom < innerHeight - (fijo ? 0 : 90) && r.left >= 0 && r.right <= innerWidth;
      }) ?? null, tipo);
      const el = handle.asElement();
      if (!el) continue;
      const b = await el.boundingBox();
      const pad = 34;
      const clip = { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: Math.min(b.width + pad * 2, 420), height: b.height + pad * 2 };
      clip.height = Math.min(clip.height, (options.viewport.height) - clip.y);
      const nombre = `${variante}__${ruta.replace("/", "-")}__${tipo.replace(/[^a-z-]+/gi, "_").replace(/^_|_$/g, "")}`;
      const listo = await el.evaluate((e) => "glassReady" in e.dataset);
      const archivos = [];
      for (const [etiqueta, paso] of FRAMES) {
        await paso(page, b);
        const f = path.join(out, `${nombre}__${archivos.length}.png`);
        await page.screenshot({ path: f, clip });
        archivos.push([etiqueta, f]);
      }
      resumen.push({ variante, ruta, tipo, listo, archivos });
    }
  }
  if (errores.length) console.error(variante, errores.slice(0, 3));
  await context.close();
}
await browser.close();
fs.writeFileSync(path.join(out, "resumen.json"), JSON.stringify(resumen, null, 1));
console.log(`${resumen.length} botones grabados, ${resumen.filter((r) => !r.listo).length} sin motor listo`);
