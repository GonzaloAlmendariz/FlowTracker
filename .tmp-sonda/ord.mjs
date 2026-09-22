import { chromium } from "@playwright/test";
import { sembrarSesion } from "../scripts/lib/qa-session.mjs";
const b = await chromium.launch();
const c = await b.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true });
await sembrarSesion(c);
const p = await c.newPage();
await p.goto("http://127.0.0.1:4202/#lab/data", { waitUntil: "networkidle" });
await p.getByRole("button", { name: /Cargar demo completa/ }).click();
await p.getByRole("button", { name: "Cargar demo", exact: true }).click();
await p.waitForTimeout(1200);

const orden = (sel, dentro) => p.evaluate(([s, d]) => [...document.querySelectorAll(s)].map((n) => (n.querySelector(d)?.textContent ?? n.innerText.split("\n")[0] ?? "").trim()), [sel, dentro]);

// 1) Presupuesto: poner un monto a una categoría y ver si la lista se reordena
await p.goto("http://127.0.0.1:4202/#gastos/presupuesto", { waitUntil: "networkidle" });
await p.waitForTimeout(1100);
const antesPpto = await orden(".budget-level", ".budget-level-identity strong, .budget-level-identity");
const fila = p.locator(".budget-level").nth(1);
const ajustar = fila.getByRole("button").last();
await ajustar.click().catch(() => {});
await p.waitForTimeout(400);
const campo = p.locator(".budget-level input").first();
if (await campo.count() > 0) {
  await campo.fill("250");
  await p.getByRole("button", { name: /^Guardar$/ }).first().click().catch(() => {});
  await p.waitForTimeout(700);
}
const despuesPpto = await orden(".budget-level", ".budget-level-identity strong, .budget-level-identity");
console.log(JSON.stringify({ ruta: "gastos/presupuesto", antes: antesPpto.slice(0,6), despues: despuesPpto.slice(0,6), igual: JSON.stringify(antesPpto) === JSON.stringify(despuesPpto) }, null, 1));

// 2) Medios: editar uno y ver si se mueve
await p.goto("http://127.0.0.1:4202/#cuentas/medios", { waitUntil: "networkidle" });
await p.waitForTimeout(1100);
const antesMed = await orden(".instrument-card, .instrument-row", "strong");
const editar = p.locator(".instrument-card, .instrument-row").nth(1).getByRole("button").last();
await editar.click().catch(() => {});
await p.waitForTimeout(500);
const guardar = p.getByRole("button", { name: /^Guardar/ }).first();
if (await guardar.count() > 0) { await guardar.click().catch(() => {}); await p.waitForTimeout(700); }
const despuesMed = await orden(".instrument-card, .instrument-row", "strong");
console.log(JSON.stringify({ ruta: "cuentas/medios", antes: antesMed.slice(0,6), despues: despuesMed.slice(0,6), igual: JSON.stringify(antesMed) === JSON.stringify(despuesMed) }, null, 1));
await b.close();
