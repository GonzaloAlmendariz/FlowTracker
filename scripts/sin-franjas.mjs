#!/usr/bin/env node
/* Regla de diseño (Gonzalo, 2026-12-12): ningún bloque se marca con una franja
 * de color más gruesa a la izquierda o a la derecha. Recorre cada ruta en
 * escritorio y teléfono, con el material publicado y con vidrio, y falla si
 * encuentra un borde lateral ≥ 2 px distinto de los otros, una sombra interior
 * desplazada a un lado o un ::before/::after de 2-6 px de ancho a lo alto.
 *   node scripts/sin-franjas.mjs [baseUrl]
 *   RUTAS=plan/metas,categorias node scripts/sin-franjas.mjs [baseUrl] */
import { chromium } from "./lib/navegador.mjs";
import { sembrarSesion } from "./lib/qa-session.mjs";
const BASE = process.argv[2] ?? "http://127.0.0.1:5173";
const RUTAS = process.env.RUTAS?.split(",") ?? ["inicio/resumen","inicio/gasto","inicio/ingreso","inicio/calendario","movimientos/todos","movimientos/gastos","movimientos/ingresos","movimientos/reembolsos","movimientos/por-anotar","plan/presupuesto","plan/proximos","plan/fijos","plan/metas","deudas/tarjetas","deudas/cuotas","deudas/prestamos","deudas/evolucion","cuentas/resumen","cuentas/medios","categorias","analisis","analisis/tendencias","analisis/patrones-gasto","analisis/ritmo-fechas","analisis/reportes","settings/cuenta","settings/moneda","settings/apariencia","settings/perfiles","settings/datos-respaldo","lab/vidrio"];
const browser = await chromium.launch();
const found = new Map();
for (const mat of ["actual", "vidrio"]) for (const [w, h] of [[1440, 1000], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(w < 600 ? { isMobile: true, hasTouch: true } : {}) });
  await sembrarSesion(ctx);
  await ctx.addInitScript((m) => { if (m !== "actual") localStorage.setItem("flowtracker.material", m); }, mat);
  const p = await ctx.newPage();
  await p.goto(BASE + "/#lab/data", { waitUntil: "networkidle" });
  await p.getByRole("button", { name: /Cargar demo completa/ }).click();
  await p.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await p.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await p.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  for (const r of RUTAS) {
    await p.goto(BASE + "/#" + r, { waitUntil: "networkidle" }); await p.waitForTimeout(300);
    const hits = await p.evaluate(() => {
      const out = [];
      const desc = (e) => e.tagName.toLowerCase() + (e.className && typeof e.className === "string" ? "." + e.className.trim().split(/\s+/).slice(0, 3).join(".") : "");
      const opaque = (c) => c && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(c);
      for (const e of document.querySelectorAll("body *")) {
        const r = e.getBoundingClientRect(); if (r.width < 40 || r.height < 16) continue;
        const cs = getComputedStyle(e);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        for (const side of ["Left", "Right"]) {
          const wv = parseFloat(cs["border" + side + "Width"]); const other = parseFloat(cs.borderTopWidth);
          if (wv >= 2 && wv > other && opaque(cs["border" + side + "Color"]) && cs["border" + side + "Style"] !== "none") out.push(desc(e) + " border-" + side.toLowerCase() + " " + wv + "px");
        }
        const sh = cs.boxShadow;
        if (sh && sh !== "none") for (const part of sh.split(/,(?![^(]*\))/)) { if (!/inset/.test(part)) continue; const n = (part.replace(/rgba?\([^)]*\)|color-mix\([^)]*\)/g, "").match(/-?\d+(?:\.\d+)?px/g) || []).map(parseFloat); if (n.length >= 2 && Math.abs(n[0]) >= 2 && n[1] === 0 && (n[2] ?? 0) === 0 && (n[3] ?? 0) === 0 && !/rgba\(\d+, \d+, \d+, 0\)/.test(part)) out.push(desc(e) + " inset-shadow-x " + n[0]); }
        for (const pseudo of ["::before", "::after"]) {
          const ps = getComputedStyle(e, pseudo);
          if (ps.content === "none" || ps.display === "none") continue;
          const pw = parseFloat(ps.width), ph = parseFloat(ps.height);
          if (ps.position === "absolute" && pw >= 2 && pw <= 6 && ph >= Math.max(16, r.height * 0.6) && opaque(ps.backgroundColor)) out.push(desc(e) + pseudo + " bar " + pw + "x" + Math.round(ph));
        }
      }
      return [...new Set(out)];
    });
    for (const hit of hits) { const k = hit; if (!found.has(k)) found.set(k, new Set()); found.get(k).add(`${mat}-${w}:${r}`); }
  }
  await ctx.close();
}
await browser.close();
for (const [k, v] of found) console.error(k, "  ←", [...v].slice(0, 3).join(", "), v.size > 3 ? `(+${v.size - 3})` : "");
if (found.size) { console.error(`\n${found.size} bloques con franja de acento a un lado (regla de diseño 2026-12-12).`); process.exit(1); }
console.log(`ok · ${RUTAS.length} rutas × escritorio/teléfono × actual/vidrio sin franjas de acento a un lado`);
