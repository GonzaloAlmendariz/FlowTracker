#!/usr/bin/env node
/* Auditoría del material de vidrio (plan 2027, fase 2): recorre cada ruta con
 * material=vidrio y lista las superficies que siguen OPACAS (fondo sólido
 * grande), lo que conserva versalitas y la letra vieja. Es la prueba de «no
 * queda nada con el estilo viejo».
 *   node scripts/vidrio-auditoria.mjs [baseUrl] */
import { chromium } from "./lib/navegador.mjs";
import { sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:5173";
const RUTAS = process.env.RUTAS?.split(",") ?? [
  "inicio/resumen", "inicio/gasto", "inicio/ingreso", "inicio/calendario",
  "movimientos/todos", "movimientos/gastos", "movimientos/ingresos", "movimientos/por-anotar",
  "plan/presupuesto", "plan/proximos", "plan/fijos", "plan/metas",
  "deudas/tarjetas", "deudas/cuotas", "deudas/prestamos", "deudas/evolucion",
  "cuentas/resumen", "cuentas/medios", "categorias", "analisis",
  "settings/menu", "settings/cuenta", "settings/perfiles", "settings/iphone", "settings/moneda", "settings/avisos", "settings/apariencia", "settings/datos-respaldo"
];
const VARIANTES = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  desk: { viewport: { width: 1440, height: 900 } },
  dark: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: "dark" },
  deskdark: { viewport: { width: 1440, height: 900 }, colorScheme: "dark" }
};
const solo = process.env.CENSO_SOLO?.split(",");
const browser = await chromium.launch();
const hallazgos = new Map();
for (const [variante, options] of Object.entries(VARIANTES)) {
  if (solo && !solo.includes(variante)) continue;
  const context = await browser.newContext({ ...options, deviceScaleFactor: 1, reducedMotion: "reduce", timezoneId: "America/Lima" });
  await context.clock.setFixedTime(new Date("2026-12-11T12:00:00-05:00"));
  await sembrarSesion(context);
  await context.addInitScript(() => { try { localStorage.setItem("flowtracker.material", "vidrio"); } catch {} });
  const page = await context.newPage();
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  for (const ruta of RUTAS) {
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    const found = await page.evaluate(() => {
      const out = [];
      const alpha = (c) => { const s = c.match(/\/\s*([\d.]+)\s*\)$/); if (s) return parseFloat(s[1]); const m = c.match(/rgba\([^)]*,\s*([\d.]+)\)$/); if (m) return parseFloat(m[1]); return /^(rgb|color)\(/.test(c) ? 1 : 0; };
      for (const el of document.querySelectorAll("body *")) {
        if (el.closest("svg, canvas, .vidrio-lab, .fluidez-meter, .vista-previa-strip")) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        const r = el.getBoundingClientRect();
        if (r.width * r.height < 2500 || r.width < 2 || r.height < 2) continue;
        const name = el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 3).join(".") : "");
        const a = alpha(cs.backgroundColor);
        const img = cs.backgroundImage !== "none" && !cs.backgroundImage.includes("gradient");
        if (a >= 0.85 && !img) out.push(["opaco", name, cs.backgroundColor]);
        if (cs.textTransform === "uppercase" && el.textContent.trim()) out.push(["versalitas", name, ""]);
        if (/Montserrat/.test(cs.fontFamily.split(",")[0])) out.push(["letra", name, ""]);
      }
      for (const el of document.querySelectorAll("body *")) {
        const cs = getComputedStyle(el);
        if (cs.textTransform === "uppercase" && el.childElementCount === 0 && el.textContent.trim() && el.getClientRects().length) out.push(["versalitas", el.tagName.toLowerCase() + "." + String(el.className).trim().split(/\s+/).slice(0, 2).join("."), ""]);
        if (/^"?Montserrat/.test(cs.fontFamily) && el.childElementCount === 0 && el.textContent.trim() && el.getClientRects().length) out.push(["letra", el.tagName.toLowerCase() + "." + String(el.className).trim().split(/\s+/).slice(0, 2).join("."), ""]);
      }
      /* Contraste aproximado: la tinta contra el fondo compuesto de sus
         ancestros; donde todo es translúcido, contra el fondo del tema. */
      const parse = (c) => {
        const m = c.match(/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?\)/);
        if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] === undefined ? 1 : +m[4]];
        const n = c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
        if (n) return [+n[1], +n[2], +n[3], n[4] === undefined ? 1 : +n[4]];
        return [0, 0, 0, 0];
      };
      const dark = document.documentElement.dataset.theme === "dark";
      const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      for (const el of document.querySelectorAll("body *")) {
        if (el.closest("svg, .vidrio-lab, .fluidez-meter")) continue;
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (!own || !el.getClientRects().length) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || +cs.opacity === 0) continue;
        const layers = [];
        let e = el;
        while (e && e !== document.documentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] >= 0.99) break; e = e.parentElement; }
        let bg = dark ? [22, 28, 22] : [222, 228, 214];
        for (const c of layers.reverse()) bg = bg.map((v, i) => v * (1 - c[3]) + c[i] * c[3]);
        const fgc = parse(cs.color);
        const fg = fgc.slice(0, 3).map((v, i) => v * fgc[3] + bg[i] * (1 - fgc[3]));
        const [a, b] = [lum(fg), lum(bg)];
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < 3) out.push(["contraste", el.tagName.toLowerCase() + "." + String(el.className).trim().split(/\s+/).slice(0, 2).join("."), `${ratio.toFixed(2)} «${el.textContent.trim().slice(0, 24)}»`]);
      }
      return out;
    });
    for (const [tipo, name, extra] of found) {
      const k = `${tipo}\t${name}\t${extra}`;
      const v = hallazgos.get(k) ?? new Set();
      v.add(`${variante}:${ruta}`);
      hallazgos.set(k, v);
    }
  }
  await context.close();
}
await browser.close();
const filas = [...hallazgos].sort();
for (const [k, v] of filas) console.log(`${k}\t${v.size}\t${[...v].slice(0, 3).join(" ")}`);
console.log(`\n${filas.length} hallazgos`);
