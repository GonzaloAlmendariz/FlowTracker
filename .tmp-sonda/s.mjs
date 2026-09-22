import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { sembrarSesion } from "../scripts/lib/qa-session.mjs";
const b = await chromium.launch();
const doc = JSON.parse(readFileSync("/tmp/suyo.json", "utf8"));
const c = await b.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true });
await sembrarSesion(c);
await c.addInitScript((d) => { const t2 = Date.now();
  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: d.profileId, profiles: [{ id: d.profileId, name: "Gonzalo", kind: "personal", currency: "PEN", locale: "es-PE", createdAt: t2, updatedAt: t2 }] }));
  localStorage.setItem(`flowtracker.v3.profile.${d.profileId}`, JSON.stringify(d)); }, doc);
const p = await c.newPage();
const errores = []; p.on("pageerror", e => errores.push(e.message));
for (const r of process.argv.slice(2)) {
  await p.goto(`http://127.0.0.1:4202/#${r}`, { waitUntil: "networkidle" }); await p.waitForTimeout(1300);
  console.log(`===== ${r} =====`);
  console.log(await p.evaluate(() => document.querySelector(".main-content")?.innerText ?? ""));
}
if (errores.length) console.log("ERRORES", errores);
await b.close();
