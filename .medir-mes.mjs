import { chromium } from "@playwright/test";

/* El escenario de Gonzalo, tal como lo describió: ciclo que abre el 26, Renzo
 * con tope 500 y abono el 30, el alquiler por transferencia desde la común, los
 * servicios el 20, el mercado con Yape, una compra con la Visa, y Antonia que
 * toca este ciclo. */
const seed = () => {
  const now = Date.now();
  const iso = (d) => d.toISOString().slice(0, 10);
  const hoy = new Date();
  const abre = new Date(hoy); abre.setDate(26);
  if (hoy.getDate() < 26) abre.setMonth(abre.getMonth() - 1);
  const dia = (n) => { const d = new Date(abre); d.setDate(d.getDate() + n); return iso(d); };
  const profile = (id, name, kind, linked) => ({ id, name, kind, currency: "PEN", locale: "es-PE", linkedProfileIds: linked, createdAt: now, updatedAt: now });
  const blank = (id, startDay) => ({ profileId: id, movements: [], accounts: [], creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [], recurringRules: [], householdPlan: [], preferences: { motion: true, compact: false, startDayOfMonth: startDay, updatedAt: now }, meta: { updatedAt: now, schemaVersion: 3 } });

  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: "casa",
    profiles: [profile("yo", "Gonzalo", "personal"), profile("renzo", "Renzo", "personal"), profile("casa", "La casa", "shared", ["yo", "renzo"])] }));
  localStorage.setItem("flowtracker.v3.profile.renzo", JSON.stringify(blank("renzo", 1)));
  localStorage.setItem("flowtracker.v3.profile.yo", JSON.stringify({ ...blank("yo", 1),
    accounts: [{ id: "bcp", name: "Cuenta sueldo", bankName: "BCP", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 400000, openingAsOf: dia(0), colorRole: "income", iconKey: "bank", updatedAt: now }],
    creditCards: [{ id: "visa", name: "Visa BCP", currency: "PEN", closingDay: 20, dueDay: 5, creditLimitMinor: 800000, colorRole: "debt", iconKey: "card", updatedAt: now }] }));

  const grupos = [
    { id: "hg-vivienda", name: "Vivienda y servicios", colorRole: "housing", emoji: "\u{1F3E0}", sortOrder: 0, updatedAt: now },
    { id: "hg-alimentacion", name: "Alimentación", colorRole: "food", emoji: "\u{1F37D}", sortOrder: 1, updatedAt: now },
    { id: "hg-aseo", name: "Aseo y limpieza", colorRole: "services", emoji: "\u{1F9F9}", sortOrder: 2, updatedAt: now },
    { id: "hg-antonia", name: "Antonia", colorRole: "other", emoji: "\u{1F408}", sortOrder: 3, updatedAt: now }
  ];
  const cat = (id, name, groupId, colorRole, iconKey, emoji) => ({ id, name, groupId, colorRole, iconKey, emoji, updatedAt: now });
  const gasto = (id, amountMinor, date, categoryId, accountId, description, extra = {}) => ({
    kind: "expense", id, amountMinor, date, paymentMethod: "debit", paymentMedium: "debit",
    accountId, categoryId, description, behavior: "fixed", createdAt: now, updatedAt: now, ...extra });

  localStorage.setItem("flowtracker.v3.profile.casa", JSON.stringify({ ...blank("casa", 26),
    accounts: [
      { id: "comun", name: "Cuenta común", bankName: "BCP", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: dia(0), colorRole: "savings", iconKey: "bank", holderProfileIds: ["yo", "renzo"], updatedAt: now },
      { id: "caja", name: "Caja de la casa", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: dia(0), colorRole: "other", iconKey: "cash", holderProfileIds: ["yo", "renzo"], updatedAt: now }
    ],
    categoryGroups: grupos,
    categories: [
      cat("h-alquiler", "Alquiler", "hg-vivienda", "housing", "housing", "\u{1F3E0}"),
      cat("h-servicios", "Luz, agua e internet", "hg-vivienda", "services", "services", "\u{1F9FE}"),
      cat("h-mercado", "Mercado", "hg-alimentacion", "food", "food", "\u{1F955}"),
      cat("h-limpieza", "Limpieza", "hg-aseo", "services", "services", "\u{1F9F9}"),
      cat("h-antonia", "Comida de Antonia", "hg-antonia", "other", "other", "\u{1F408}")
    ],
    recurringRules: [
      { id: "r-alquiler", label: "Alquiler", type: "expense", amountMinor: 150000, cadence: "monthly", dueDay: 4, categoryId: "h-alquiler", accountId: "comun", paymentMethod: "debit", behavior: "fixed", startDate: dia(0), updatedAt: now },
      { id: "r-servicios", label: "Luz, agua e internet", type: "expense", amountMinor: 32000, cadence: "monthly", dueDay: 20, categoryId: "h-servicios", accountId: "comun", paymentMethod: "debit", behavior: "fixed", startDate: dia(0), updatedAt: now },
      { id: "r-antonia", label: "Comida de Antonia", type: "expense", amountMinor: 8900, cadence: "monthly", dueDay: 10, categoryId: "h-antonia", accountId: "comun", paymentMethod: "debit", behavior: "fixed", startDate: dia(0), updatedAt: now }
    ],
    preferences: { motion: true, compact: false, startDayOfMonth: 26, updatedAt: now,
      householdSplitRule: [{ profileId: "renzo", capMinor: 50000, contributionDay: 30 }] },
    movements: [
      // Ambos depositan en la mancomunada
      { kind: "transfer", id: "ab-renzo", amountMinor: 50000, date: dia(4), from: { kind: "account", id: "renzo", profileId: "renzo" }, to: { kind: "account", id: "comun" }, createdAt: now, updatedAt: now },
      { kind: "transfer", id: "ab-yo", amountMinor: 145000, date: dia(4), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "comun" }, createdAt: now, updatedAt: now },
      // El alquiler sale de la común, por transferencia
      gasto("g-alq", 150000, dia(9), "h-alquiler", "comun", "Alquiler", { recurringRuleId: "r-alquiler" }),
      // El mercado, con Yape: sale hoy de su cuenta
      gasto("g-mercado", 24500, dia(6), "h-mercado", "caja", "Mercado", { paidBy: "yo", linkId: "L1", paidWith: { ownerProfileId: "yo", label: "Yape", kind: "wallet" } }),
      { kind: "transfer", id: "g-mercado-b", amountMinor: 24500, date: dia(6), linkId: "L1", from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "caja" }, createdAt: now, updatedAt: now },
      // Antonia, con la Visa: no salió nada todavía
      gasto("g-antonia", 8900, dia(8), "h-antonia", "caja", "Comida de Antonia", { paidBy: "yo", linkId: "L2", paidWith: { ownerProfileId: "yo", label: "Visa BCP", kind: "card" } }),
      { kind: "transfer", id: "g-antonia-b", amountMinor: 8900, date: dia(8), linkId: "L2", from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "caja" }, createdAt: now, updatedAt: now }
    ] }));
};



const b = await chromium.launch({ headless: true });
for (const w of [320, 390, 430]) {
  const c = await b.newContext({ viewport: { width: w, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "dark" });
  const p = await c.newPage();
  await p.addInitScript(seed);
  await p.goto("http://127.0.0.1:4174/#hogar/resumen", { waitUntil: "networkidle" });
  const ch = p.getByRole("button", { name: /Continuar con La casa/ });
  if (await ch.count()) { await ch.first().evaluate(n => n.click()); await p.waitForFunction(() => !document.querySelector(".profile-hub")); await p.goto("http://127.0.0.1:4174/#hogar/resumen", { waitUntil: "networkidle" }); }
  await p.waitForTimeout(500);
  const m = await p.evaluate((vw) => {
    const sel = document.querySelector(".month-selector");
    const nom = sel.querySelector(".month-name"), ran = sel.querySelector(".month-label-range"), lab = sel.querySelector(".month-label");
    const t = document.querySelector(".page-intro h1, .page-intro .page-title");
    const lr = lab.getBoundingClientRect(), tr = t ? t.getBoundingClientRect() : null;
    const pasos = [...sel.querySelectorAll(".month-step")].map((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); const sv = e.querySelector("svg"); const svr = sv && sv.getBoundingClientRect();
      return { w: +r.width.toFixed(1), h: +r.height.toFixed(1), x: +r.x.toFixed(1), color: cs.color, opacidad: cs.opacity, svg: svr ? +svr.width.toFixed(1) : null, svgVisible: sv ? getComputedStyle(sv).display : null }; });
    return { pasos, nombre: nom.innerText, cortadoNombre: nom.scrollWidth > nom.clientWidth + 1,
      rango: ran.innerText, alto: +lr.height.toFixed(1), derecha: +(vw - lr.right).toFixed(1),
      pisaTitulo: tr ? +(lr.left - tr.right).toFixed(1) : null, desborda: document.documentElement.scrollWidth > vw };
  }, w);
  console.log(w, JSON.stringify(m));
  await p.screenshot({ path: process.argv[2] + `/mes-${w}.png`, clip: { x: 0, y: 0, width: w, height: 220 } });
  await c.close();
}
await b.close();
