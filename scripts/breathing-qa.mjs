/* Si el contenido respira dentro de su panel.
 *
 * Gonzalo, 2026-09-20, sobre una lista que yo había dado por buena: «las
 * líneas están súper pegadas a los extremos y a los bordes… los bordes no
 * cierran… los números están demasiado pegados a los bordes». Tenía razón, y
 * mi barrido la había pasado limpia porque medía la distancia al borde de la
 * VENTANA, no al de su panel. Un panel de 1020 px no desborda nada aunque su
 * contenido vaya a 1 px del filo.
 *
 * La vara no es un número inventado: es el propio panel. Su cabecera declara
 * cuánto aire quiere —`.panel-head` lleva su padding— y todo lo que va debajo
 * tiene que respetar al menos ese mismo margen. Así la regla se adapta a cada
 * panel en vez de imponer una cifra.
 *
 *     node scripts/breathing-qa.mjs http://127.0.0.1:8788
 */
import { webkit } from "@playwright/test";
import { sembrarSesion } from "./lib/qa-session.mjs";
const baseUrl = process.argv[2]; const out = process.argv[3];
/* Su escenario, completo: sus tres tarjetas con ciclos distintos, la casa con
 * él dentro, cuentas, categorías y movimientos en los dos libros. */
const seed = () => {
  const now = Date.now(); const hoy = new Date().toISOString().slice(0, 10); const mes = hoy.slice(0, 7);
  const perfil = (id, name, kind, linked) => ({ id, name, kind, currency: "PEN", locale: "es-PE", ...(linked ? { linkedProfileIds: linked } : {}), createdAt: now, updatedAt: now });
  const base = (id) => ({ profileId: id, movements: [], accounts: [], creditCards: [], loans: [], paymentInstruments: [],
    savingsGoals: [], savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [], recurringRules: [],
    householdPlan: [], householdAgreements: [],
    preferences: { motion: true, compact: false, startDayOfMonth: 26, updatedAt: now }, meta: { updatedAt: now, schemaVersion: 3 } });
  const tarjeta = (id, name, closingDay, dueDay, limit) => ({ id, name, issuerName: name.split(" ")[0], currency: "PEN",
    creditLimitMinor: limit, closingDay, dueDay, openingDebtMinor: 0, openingAsOf: `${mes}-01`, colorRole: "debt", iconKey: "card", updatedAt: now });
  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: "yo",
    profiles: [perfil("yo", "Gonzalo", "personal"), perfil("casa", "La casa", "shared", ["yo"])] }));
  localStorage.setItem("flowtracker.v3.profile.yo", JSON.stringify({ ...base("yo"),
    accounts: [{ id: "bcp", name: "Cuenta sueldo BCP", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 480000, openingAsOf: `${mes}-01`, colorRole: "income", iconKey: "bank", updatedAt: now }],
    creditCards: [tarjeta("gold", "Scotiabank Gold", 4, 1, 800000), tarjeta("plat", "Scotiabank Platinum", 4, 1, 1100000), tarjeta("inter", "Interbank Clásica", 21, 15, 500000)],
    incomeSources: [{ id: "s1", name: "Sueldo", updatedAt: now }],
    categories: [{ id: "c1", name: "Comer fuera", colorRole: "food", iconKey: "food", updatedAt: now }, { id: "c2", name: "Transporte", colorRole: "transport", iconKey: "transport", updatedAt: now }],
    savingsGoals: [{ id: "g1", name: "Viaje", currency: "PEN", targetAmountMinor: 500000, targetMode: "fixed", funding: "earmark", colorRole: "savings", iconKey: "goal", updatedAt: now }],
    movements: [
      { kind: "income", id: "i1", amountMinor: 620000, date: `${mes}-02`, accountId: "bcp", sourceId: "s1", createdAt: now, updatedAt: now },
      { kind: "expense", id: "e1", amountMinor: 24500, date: `${mes}-08`, paymentMethod: "credit", cardId: "inter", categoryId: "c1", behavior: "flexible", description: "Cena", createdAt: now, updatedAt: now },
      { kind: "expense", id: "e2", amountMinor: 89000, date: `${mes}-06`, paymentMethod: "credit", cardId: "gold", categoryId: "c1", behavior: "flexible", description: "Mercado", createdAt: now, updatedAt: now },
      { kind: "expense", id: "e3", amountMinor: 156000, date: `${mes}-02`, paymentMethod: "credit", cardId: "plat", categoryId: "c2", behavior: "fixed", description: "Vuelo", createdAt: now, updatedAt: now },
      { kind: "expense", id: "e4", amountMinor: 3500, date: `${mes}-09`, paymentMethod: "debit", accountId: "bcp", categoryId: "c2", behavior: "flexible", description: "Taxi", createdAt: now, updatedAt: now }
    ] }));
  localStorage.setItem("flowtracker.v3.profile.casa", JSON.stringify({ ...base("casa"),
    accounts: [{ id: "comun", name: "Cuenta común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 250000, openingAsOf: `${mes}-01`, colorRole: "savings", iconKey: "bank", holderProfileIds: ["yo"], updatedAt: now }],
    categoryGroups: [{ id: "hg1", name: "Vivienda y servicios", colorRole: "housing", sortOrder: 0, updatedAt: now }],
    categories: [{ id: "h1", name: "Alquiler", groupId: "hg1", colorRole: "housing", iconKey: "housing", updatedAt: now }],
    recurringRules: [{ id: "r1", label: "Alquiler", type: "expense", amountMinor: 150000, cadence: "monthly", dueDay: 1, categoryId: "h1", accountId: "comun", paymentMethod: "debit", behavior: "fixed", startDate: `${mes}-01`, updatedAt: now }],
    movements: [{ kind: "expense", id: "he1", amountMinor: 150000, date: `${mes}-05`, paymentMethod: "debit", accountId: "comun", categoryId: "h1", behavior: "fixed", description: "Alquiler", paidBy: "yo", createdAt: now, updatedAt: now }] }));
};

const RUTAS = [
  ["Gonzalo", ["#inicio/tarjetas", "#ingresos/movimientos", "#gastos/movimientos", "#gastos/categorias",
    "#cuentas/resumen", "#credito/resumen", "#credito/compromisos", "#metas", "#analisis/indicadores",
    "#analisis/plan", "#settings/cuenta", "#settings/perfiles", "#settings/telefono"]],
  /* `#hogar/plan` entró el 2026-09-22 y es la pestaña con MÁS contenido de la
     casa —partidas con interruptor, lo no previsto y el abono—, así que era
     justo la que más tenía que respirar y la única que no se miraba. */
  ["La casa", ["#hogar/resumen", "#hogar/plan", "#hogar/reparto", "#hogar/aportes", "#hogar/acuerdos"]]
];

const browser = await webkit.launch({ headless: true });
const apretados = [];
for (const w of [390, 1280]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, isMobile: w < 500, hasTouch: w < 500 });
  await sembrarSesion(ctx);
  await ctx.addInitScript(seed);
  const page = await ctx.newPage();
  for (const [espacio, rutas] of RUTAS) {
    await page.goto(`${baseUrl}/${rutas[0]}`, { waitUntil: "networkidle" });
    const elegir = page.getByRole("button", { name: new RegExp(`Continuar con ${espacio}`) });
    if (await elegir.count()) { await elegir.first().evaluate((n) => n.click()); await page.waitForFunction(() => !document.querySelector(".profile-hub")); }
    for (const ruta of rutas) {
      await page.evaluate((h) => { location.hash = h.slice(1); }, ruta);
      await page.waitForTimeout(330);
      const malos = await page.evaluate(() => {
        const out = [];
        const enScroller = (n, tope) => { for (let a = n.parentElement; a && a !== tope; a = a.parentElement) { const cs = getComputedStyle(a); if (/auto|scroll/.test(cs.overflowX) && a.scrollWidth > a.clientWidth + 2) return true; } return false; };
        for (const panel of document.querySelectorAll(".paper-section, .domain-panel")) {
          const pr = panel.getBoundingClientRect();
          if (pr.width < 80 || pr.height < 40) continue;
          /* El aire que este panel declara para sí mismo, venga de donde
             venga: unos lo ponen en la propia sección (`.paper-section`) y
             otros en su cabecera (`.domain-panel`). Mirar sólo la cabecera
             dejaba fuera a la mitad de la app sin decirlo — un mutante que
             quitaba el aire de un panel del hogar pasaba en verde. */
          const cabecera = panel.querySelector(":scope > .panel-head, :scope > .section-heading");
          const propio = getComputedStyle(panel);
          const deLaCabecera = cabecera ? getComputedStyle(cabecera) : null;
          const gutter = Math.max(
            Math.min(parseFloat(propio.paddingLeft) || 0, parseFloat(propio.paddingRight) || 0),
            deLaCabecera ? Math.min(parseFloat(deLaCabecera.paddingLeft) || 0, parseFloat(deLaCabecera.paddingRight) || 0) : 0
          );
          /* Y un suelo, porque si la vara sale SÓLO del panel, quitarle el
             aire quita también la exigencia: el mutante que dejaba un panel
             del hogar a cero pasaba en verde. 12 px es el escalón de la
             escala por debajo del cual nada de esta app respira. */
          const MINIMO = 12;
          const vara = Math.max(gutter, MINIMO);
          for (const n of panel.querySelectorAll("strong, dd, td, th, small, span, p, h3, code")) {
            if (n.children.length > 0) continue;
            const t = (n.textContent ?? "").trim();
            if (!t) continue;
            const ns = getComputedStyle(n);
            if (ns.visibility === "hidden" || ns.clipPath !== "none" || n.closest(".sr-only")) continue;
            const r = n.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            if (enScroller(n, panel)) continue;
            const izq = Math.round(r.left - pr.left);
            const der = Math.round(pr.right - r.right);
            if (izq < vara - 2 || der < vara - 2) {
              out.push({ panel: panel.className.toString().split(" ").slice(0, 2).join(" "), txt: t.slice(0, 28), izq, der, vara: Math.round(vara) });
            }
          }
        }
        /* Y la segunda clase, que la primera no ve: hermanas de una misma
           lista que no arrancan en la misma vertical. Las filas de «Fechas
           que vienen» empezaban unas a 21 px del panel y otras a 9, porque un
           margen negativo sacaba del aire a las marcadas. El texto de dentro
           sí respiraba, así que medir sólo texto lo dejaba pasar. */
        for (const lista of document.querySelectorAll("ol, ul, tbody")) {
          const hijos = [...lista.children].filter((n) => {
            const r = n.getBoundingClientRect(); const cs = getComputedStyle(n);
            return r.width > 0 && r.height > 0 && cs.display !== "none";
          });
          if (hijos.length < 2) continue;
          const izquierdas = new Set(hijos.map((n) => Math.round(n.getBoundingClientRect().left)));
          const derechas = new Set(hijos.map((n) => Math.round(n.getBoundingClientRect().right)));
          // Una lista horizontal o en rejilla tiene hijos en distintas x por
          // diseño: sólo se juzgan las que apilan en vertical.
          const enColumna = hijos.length > 1 && Math.round(hijos[0].getBoundingClientRect().top) !== Math.round(hijos[1].getBoundingClientRect().top);
          if (!enColumna) continue;
          if (izquierdas.size > 1 || derechas.size > 1) {
            out.push({ panel: lista.className.toString().split(" ").slice(0, 2).join(" ") || lista.tagName.toLowerCase(),
              txt: "(hermanas desalineadas)", izq: Math.min(...izquierdas), der: Math.max(...derechas), vara: -1 });
          }
        }
        return out;
      });
      for (const m of malos) apretados.push({ w, espacio, ruta, ...m });
    }
  }
  await ctx.close();
}
await browser.close();

const checks = [{ id: "content-breathes-inside-its-panel", passed: apretados.length === 0, evidence: apretados.slice(0, 14) }];
console.log(JSON.stringify({ result: apretados.length ? "failed" : "passed", total: apretados.length, checks }, null, 2));
if (apretados.length) process.exit(1);
