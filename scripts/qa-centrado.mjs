/* Auditoría de centrado (2026-12-12, Gonzalo: «qué manía de no centrar las cosas»).
 * Para cada botón, pastilla, selector, insignia o icono en caja de 22 rutas (y,
 * con HOJAS=1, de hasta 5 hojas por ruta) en PC, iPhone y iPad:
 *   1. toma la pantalla dos veces, con y sin tinta (texto transparente, iconos
 *      ocultos); la diferencia es la tinta real, y su caja se compara con el
 *      centro del botón;
 *   2. para el texto, el centro óptico es la mitad entre la altura de mayúscula
 *      y la línea base (no cuentan acentos ni descendentes).
 * Falla si algo pide centrado horizontal y se corre >1 px, o si el texto se
 * corre >2.5 px en vertical (por tinta y por métrica a la vez: la letra de
 * Linux no es la de Apple, y bajo eso la medida vertical del texto es ruido).
 * Un emoji o el dibujo de una categoría (`Glifo`) no es simétrico: se le aceptan 1.5 px.
 * Lo que toca el filo de su caja (recortado por un carril que se desliza) no cuenta. Las filas alineadas a la izquierda por diseño van
 * en DISENO. Lo que ya estaba corrido vive en lineas-base/centrado.json.
 *   node scripts/qa-centrado.mjs [baseUrl]   (SOLO=desk,iphone,ipad  RUTAS=…  HOJAS=1) */
import { chromium } from "./lib/navegador.mjs";
import { fijarFecha, sembrarSesion } from "./lib/qa-session.mjs";
import { contraLineaBase } from "./lib/linea-base.mjs";
import { PNG } from "pngjs";
import fs from "node:fs";
const base = process.argv[2] ?? process.env.BASE ?? "http://127.0.0.1:5173";
const RUTAS = (process.env.RUTAS || "inicio,movimientos/todos,movimientos/gastos,plan/presupuesto,plan/proximos,plan/fijos,plan/metas,deudas/tarjetas,deudas/cuotas,deudas/prestamos,cuentas/resumen,cuentas/medios,categorias,analisis/gastos,analisis/flujo,analisis/patrimonio,analisis/informe,settings/cuenta,settings/moneda,settings/apariencia,settings/perfiles,settings/datos-respaldo").split(",");
const V = { desk:{viewport:{width:1440,height:2400}}, iphone:{viewport:{width:393,height:2600},isMobile:true,hasTouch:true}, ipad:{viewport:{width:820,height:2600},isMobile:true,hasTouch:true} };
const solo = process.env.SOLO?.split(",");
const S = 2;
const HIDE = `*,*::before,*::after{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important;text-decoration-color:transparent!important}svg,img,canvas,video{visibility:hidden!important}`;
const CAND = (rootSel) => {
  const root = rootSel ? document.querySelector(rootSel) : document; if (!root) return [];
  const out = []; const seen = new Set();
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 6 && r.height > 6 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const sel = "button, a, [role=tab], [role=switch], .avatar, [class*=chip], [class*=pill], [class*=badge], [class*=count], [class*=tile], [class*=icon], [class*=seal], [class*=sello], [class*=emoji], [class*=tag], [class*=dot]";
  for (const e of root.querySelectorAll(sel)) {
    if (!vis(e)) continue; const r = e.getBoundingClientRect();
    if (r.width > 360 || r.height > 64) continue;
    const cs = getComputedStyle(e); if (cs.visibility === "hidden" || +cs.opacity < .2) continue;
    const boxy = (cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent") || parseFloat(cs.borderTopWidth) > 0 || cs.backgroundImage !== "none" || /button|tab|switch/.test(e.getAttribute("role") || e.tagName.toLowerCase());
    if (!boxy) continue;
    if (!e.textContent.trim() && !e.querySelector("svg,img")) continue;
    // ¿pide centrado horizontal?
    const disp = cs.display; const flex = /flex|grid/.test(disp);
    let wantX = cs.textAlign === "center" || (flex && (cs.justifyContent === "center" || cs.justifyItems === "center"));
    const pl = parseFloat(cs.paddingLeft), pr = parseFloat(cs.paddingRight);
    if (flex && !/center/.test(cs.justifyContent + cs.justifyItems)) wantX = false;
    if (!wantX && Math.abs(pl - pr) < .5) { // ¿abraza su contenido?
      const rg = document.createRange(); rg.selectNodeContents(e); const cr = rg.getBoundingClientRect();
      if (cr.width > 0 && Math.abs(r.width - parseFloat(cs.borderLeftWidth)*2 - pl - pr - cr.width) < 2) wantX = true;
    }
    const bl = parseFloat(cs.borderLeftWidth), bt = parseFloat(cs.borderTopWidth);
    const rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.height / 2);
    const cls = (e.className && typeof e.className === "string" ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : "");
    const k = e.tagName.toLowerCase() + cls;
    let cut = false; // dentro de un carril que se desliza o se desvanece y no cabe entero
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
      const acs = getComputedStyle(a);
      if (/auto|scroll|hidden/.test(acs.overflowX) || (acs.maskImage && acs.maskImage !== "none") || (acs.webkitMaskImage && acs.webkitMaskImage !== "none")) {
        const ar = a.getBoundingClientRect(); if (r.left < ar.left + 24 || r.right > ar.right - 24) { cut = true; break; }
      }
    }
    let opt = null;
    const tn = [...e.querySelectorAll("*"), e].flatMap((n) => [...n.childNodes].filter((c) => c.nodeType === 3 && c.textContent.trim()));
    if (tn.length) {
      const lines = new Set(); let top = 1e9, bot = -1e9, best = null;
      for (const t of tn) { const rg = document.createRange(); rg.selectNodeContents(t); for (const q of rg.getClientRects()) { if (q.width < 1) continue; lines.add(Math.round(q.top)); if (!best || q.height > best.q.height) best = { q, t }; } }
      if (best && lines.size === 1) {
        const tcs = getComputedStyle(best.t.parentElement); const cv = (window.__cv ??= document.createElement("canvas").getContext("2d"));
        cv.font = `${tcs.fontStyle} ${tcs.fontWeight} ${tcs.fontSize} ${tcs.fontFamily}`;
        const m = cv.measureText("H"); const asc = m.fontBoundingBoxAscent, des = m.fontBoundingBoxDescent;
        const q = best.q; const base = q.top + (q.height - (asc + des)) / 2 + asc;
        const capTop = base - m.actualBoundingBoxAscent;
        opt = +(((capTop + base) / 2) - (r.top + r.height / 2)).toFixed(2);
      }
    }
    out.push({ cut, emoji: /^\p{Extended_Pictographic}/u.test(e.textContent.trim()) || Boolean(e.querySelector("svg.glifo")), opt, k, t: e.textContent.trim().replace(/\s+/g, " ").slice(0, 30), x: r.left, y: r.top, w: r.width, h: r.height, wantX, b: Math.max(bl, bt), rad,
      multi: e.getClientRects().length > 1 || (e.textContent.trim() && r.height > parseFloat(cs.lineHeight || "20") * 1.9 + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)) });
  }
  return out;
};
const dec = (buf) => PNG.sync.read(buf);
async function medir(p, v, r, rootSel) {
    const cands = await p.evaluate(CAND, rootSel);
    if (!cands.length) return;
    const A = dec(await p.screenshot());
    const h = await p.addStyleTag({ content: HIDE });
    await p.waitForTimeout(80);
    const B = dec(await p.screenshot());
    await h.evaluate((n) => n.remove());

    for (const c of cands) {
      const ins = c.b + 1; // fuera el borde
      const x0 = Math.ceil((c.x + ins) * S), x1 = Math.floor((c.x + c.w - ins) * S), y0 = Math.ceil((c.y + ins) * S), y1 = Math.floor((c.y + c.h - ins) * S);
      let mnx = 1e9, mny = 1e9, mxx = -1, mxy = -1, n = 0;
      for (let y = Math.max(0,y0); y < Math.min(A.height,y1); y++) for (let x = Math.max(0,x0); x < Math.min(A.width,x1); x++) {
        const i = (y * A.width + x) * 4;
        const d = Math.abs(A.data[i]-B.data[i]) + Math.abs(A.data[i+1]-B.data[i+1]) + Math.abs(A.data[i+2]-B.data[i+2]);
        if (d > 60) { n++; if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (y < mny) mny = y; if (y > mxy) mxy = y; }
      }
      if (n < 6) continue;
      const cx = (mnx + mxx + 1) / 2 / S, cy = (mny + mxy + 1) / 2 / S;
      const dx = +(cx - (c.x + c.w / 2)).toFixed(2), dy = +(cy - (c.y + c.h / 2)).toFixed(2);
      // ¿la tinta toca el filo? (recortada o desbordada)
      const clip = mnx <= x0 + 1 || mxx >= x1 - 2 || mny <= y0 + 1 || mxy >= y1 - 2;
      all.push({ v, r, ...c, dx, dy, clip, inkH: +((mxy - mny + 1) / S).toFixed(1) });
    }
}
const b = await chromium.launch();
const all = [];
for (const [v,o] of Object.entries(V)) {
  if (solo && !solo.includes(v)) continue;
  const ctx = await b.newContext({ ...o, deviceScaleFactor:S, reducedMotion:"reduce", timezoneId:"America/Lima" });
  await fijarFecha(ctx); await sembrarSesion(ctx); const p = await ctx.newPage();
  await p.goto(base+"/#lab/data",{waitUntil:"networkidle"});
  await p.getByRole("button", { name: /Cargar demo completa/ }).click();
  await p.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await p.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await p.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  for (const r of RUTAS) {
    await p.goto(`${base}/#${r}`,{waitUntil:"networkidle"}); await p.waitForTimeout(800);
    await p.mouse.move(1, 1);
    await p.addStyleTag({ content: "*{transition:none!important;animation:none!important}" });
    await medir(p, v, r, null);
    if (process.env.HOJAS) {
      const n = await p.locator("main [aria-haspopup='dialog']:visible").count();
      for (let k = 0; k < Math.min(n, 5); k++) {
        const t = p.locator("main [aria-haspopup='dialog']:visible").nth(k);
        let label = "";
        try { label = ((await t.getAttribute("aria-label")) || (await t.textContent()) || "").trim().slice(0, 24); await t.click({ timeout: 2000 }); } catch { continue; }
        await p.waitForTimeout(800); await p.mouse.move(1,1);
        await medir(p, v, r + " [" + label + "]", ".detail-sheet, .movement-dialog, [role=dialog]");
        await p.keyboard.press("Escape"); await p.waitForTimeout(400);
        if (await p.locator(".detail-sheet, .movement-dialog").count()) { await p.goto(`${base}/#${r}`, { waitUntil: "networkidle" }); await p.waitForTimeout(500); await p.addStyleTag({ content: "*{transition:none!important;animation:none!important}" }); }
      }
    }
  }
  await ctx.close();
}
await b.close();
fs.writeFileSync(process.env.OUT || "qa-centrado.json", JSON.stringify(all, null, 1));
const DISENO = /^(a\.|a$|button\.nav-subtab|button\.is-text-only|button\.category-board-head|button\.category-fila|button\.donut-legend-button|button\.danger-row|button\.tx-head|button\.home-digest-row|button\.lg\.chart-legend-toggle|div\.movement-chips|span\.house-account-net)/;
const bad = all.filter((f) => !DISENO.test(f.k) && !f.clip && !f.cut && ((f.wantX && Math.abs(f.dx) > (f.emoji ? 1.5 : 1)) || (f.opt !== null ? Math.abs(f.opt) > 2.5 && Math.abs(f.dy) > 2.5 : (!f.multi && Math.abs(f.dy) > 1.25))));
const agg = {};
for (const f of bad) { const k = f.k; (agg[k] ??= { n: 0, ex: [] }).n++; if (agg[k].ex.length < 4) agg[k].ex.push(`${f.v}/${f.r} «${f.t}» ${f.w|0}x${f.h|0} dx${f.dx} dy${f.dy} opt${f.opt}${f.wantX?"":" (x libre)"}`); }
for (const [k, x] of Object.entries(agg).sort((a, b) => b[1].n - a[1].n)) console.log(x.n, k, "|", x.ex.join(" ; "));
console.log("medidos", all.length, "fuera", bad.length);
const nuevos = contraLineaBase("centrado", bad.map((f) => `${f.v} ${f.r} ${f.k}`));
if (nuevos.length) { console.error(`\nDescentrado nuevo:\n${nuevos.join("\n")}`); process.exitCode = 1; }
