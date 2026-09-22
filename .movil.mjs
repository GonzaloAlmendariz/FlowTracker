import { chromium } from "@playwright/test";
import { sembrarSesion } from "./scripts/lib/qa-session.mjs";
const base = process.argv[2], ruta = process.argv[3] ?? "credito/resumen";
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await sembrarSesion(context);
await context.addInitScript(() => {
  const t = Date.now(), hoy = new Date().toISOString().slice(0, 10);
  const doc = {
    profileId: "p1", loans: [], savingsGoals: [], savingsAllocations: [], categoryGroups: [],
    accounts: [
      { id: "a1", name: "Cuenta soles", bankName: "BCP", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 4600, openingAsOf: hoy, colorRole: "income", iconKey: "bank", updatedAt: t },
      { id: "a2", name: "Cuenta sueldo", bankName: "Scotiabank", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 8298, openingAsOf: hoy, colorRole: "income", iconKey: "bank", updatedAt: t },
      { id: "a3", name: "Efectivo", kind: "cash", liquidity: "efectivo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: hoy, colorRole: "other", iconKey: "cash", updatedAt: t }
    ],
    creditCards: [
      { id: "oro", name: "Visa Oro", issuerName: "Scotiabank", currency: "PEN", currencies: ["PEN", "USD"], creditLineCurrency: "USD", creditLimitMinor: 55000, closingDay: 4, dueDay: 1, openingDebtMinor: 27374, openingDebtMinorByCurrency: { PEN: 27374, USD: 11274 }, openingAsOf: hoy, colorRole: "debt", iconKey: "card", updatedAt: t },
      { id: "plat", name: "Mastercard Platinum", issuerName: "Scotiabank", currency: "PEN", creditLimitMinor: 1100000, closingDay: 4, dueDay: 1, openingDebtMinor: 13079, openingAsOf: hoy, colorRole: "debt", iconKey: "card", updatedAt: t, openingInstallments: [{ id: "lav", label: "Lavadora", currency: "PEN", amountMinor: 75967, count: 3, startMonth: "2026-10" }] }
    ],
    paymentInstruments: [{ id: "inst-transfer", name: "Transferencia", kind: "transfer", accountId: "a2", colorRole: "other", iconKey: "bank", updatedAt: t }],
    incomeSources: [{ id: "src-salary", name: "Sueldo", updatedAt: t }],
    categories: [
      { id: "c-salud", name: "Salud", groupId: "g-yo", colorRole: "health", iconKey: "health", emoji: "🧍", updatedAt: t },
      { id: "c-transporte", name: "Transporte", groupId: "g-mover", colorRole: "transport", iconKey: "transport", emoji: "🚌", updatedAt: t },
      { id: "c-salidas", name: "Salidas", groupId: "g-disfrutar", colorRole: "leisure", iconKey: "leisure", emoji: "🎉", updatedAt: t }
    ],
    movements: [], recurringRules: [],
    preferences: { motion: true, compact: false, startDayOfMonth: 25, theme: "dark", manualFxRate: { base: "PEN", rates: { USD: 3.55 }, asOf: "2026-09-20" }, updatedAt: t },
    meta: { updatedAt: t, schemaVersion: 3 }
  };
  doc.categoryGroups = [
    { id: "g-yo", name: "Yo", emoji: "🧍", colorRole: "health", iconKey: "health", updatedAt: t },
    { id: "g-mover", name: "Moverme", emoji: "🚌", colorRole: "transport", iconKey: "transport", updatedAt: t },
    { id: "g-disfrutar", name: "Disfrutar", emoji: "🎉", colorRole: "leisure", iconKey: "leisure", updatedAt: t }
  ];
  try {
    localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: "p1", profiles: [{ id: "p1", name: "Gonzalo", kind: "personal", currency: "PEN", locale: "es-PE", createdAt: t, updatedAt: t }] }));
    localStorage.setItem("flowtracker.v3.profile.p1", JSON.stringify(doc));
  } catch { /* nada */ }
});
const page = await context.newPage();
const errores = []; page.on("pageerror", (e) => errores.push(e.message));
await page.goto(`${base}/#${ruta}`, { waitUntil: "networkidle" });
await page.waitForTimeout(1000);
/* Texto que se sale de su propia celda: `scrollWidth > clientWidth`. Es la
   señal determinista de «las letras se cruzan», que a ojo se discute. */
const apretados = await page.evaluate(() => {
  const malos = [];
  for (const n of document.querySelectorAll(".main-content *")) {
    if (n.children.length) continue;
    const t = (n.textContent ?? "").trim();
    if (!t) continue;
    if (n.scrollWidth > n.clientWidth + 1 && n.clientWidth > 0) {
      malos.push({ texto: t.slice(0, 28), caja: n.clientWidth, contenido: n.scrollWidth, clase: n.parentElement?.className?.toString?.().slice(0, 34) });
    }
  }
  return malos.slice(0, 10);
});
console.log("APRETADOS", JSON.stringify(apretados));
/* Separación REAL entre vecinos DE LA MISMA FILA: el hueco entre el texto de
   uno y el del siguiente. Un `gap` declarado no vale nada si el texto llena
   la columna de borde a borde, que es como «las letras se cruzan». Comparar
   elementos de filas distintas da huecos negativos enormes y no significa
   nada: hay que agrupar por la coordenada vertical. */
const juntos = await page.evaluate(() => {
  const medir = (sel) => [...document.querySelectorAll(sel)].map((fila) => {
    const hijos = [...fila.children].map((h) => {
      const rango = document.createRange(); rango.selectNodeContents(h);
      const t = rango.getBoundingClientRect();
      const r = h.getBoundingClientRect();
      return { texto: (h.textContent ?? "").trim().slice(0, 20), fila: Math.round(r.top), izq: Math.round(t.left), der: Math.round(t.right) };
    });
    const porFila = new Map();
    for (const h of hijos) porFila.set(h.fila, [...(porFila.get(h.fila) ?? []), h]);
    const huecos = [];
    for (const grupo of porFila.values()) {
      grupo.sort((a, b) => a.izq - b.izq);
      for (let i = 1; i < grupo.length; i += 1) huecos.push(grupo[i].izq - grupo[i - 1].der);
    }
    return { sel, ancho: Math.round(fila.getBoundingClientRect().width), columnas: porFila.size === hijos.length ? 1 : Math.round(hijos.length / porFila.size), huecoMin: huecos.length ? Math.min(...huecos) : null };
  });
  return [...medir(".shared-credit-line-values"), ...medir(".credit-figures")];
});
console.log("HUECOS", JSON.stringify(juntos));
/* De dónde salen los 150 px que se pierden entre el borde del teléfono y la
   cifra: cada nivel anidado cobra su padding, y nadie los suma. */
const cadena = await page.evaluate(() => {
  let n = document.querySelector(".shared-credit-line-values");
  const filas = [];
  while (n && n !== document.body) {
    const cs = getComputedStyle(n);
    filas.push({
      clase: (n.className?.toString?.() ?? n.tagName).slice(0, 34),
      ancho: Math.round(n.getBoundingClientRect().width),
      padding: `${cs.paddingLeft}/${cs.paddingRight}`,
      margen: `${cs.marginLeft}/${cs.marginRight}`
    });
    n = n.parentElement;
  }
  return filas;
});
console.log("CADENA", JSON.stringify(cadena, null, 1));
const desborde = await page.evaluate(() => {
  const malos = [];
  for (const n of document.querySelectorAll(".main-content *")) {
    const r = n.getBoundingClientRect();
    if (r.width > 0 && (r.right > innerWidth + 0.5 || r.left < -0.5)) malos.push({ c: n.className?.toString?.().slice(0, 40), izq: Math.round(r.left), der: Math.round(r.right) });
  }
  return { anchoDoc: document.documentElement.scrollWidth, ventana: innerWidth, fuera: malos.slice(0, 6) };
});
console.log(JSON.stringify({ desborde, errores }, null, 1));
const objetivo = process.argv[4]; if (objetivo) { const el = await page.locator(objetivo).first(); await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: `/tmp/movil-${ruta.replace(/\//g, "-")}.png` }); } else await page.screenshot({ path: `/tmp/movil-${ruta.replace(/\//g, "-")}.png`, fullPage: true });
await browser.close();
