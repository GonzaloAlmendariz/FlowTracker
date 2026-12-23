/* Safari, que es el navegador donde de verdad ocurre esto.
 *
 * Gonzalo y Rocco registran los gastos desde el iPhone, en el navegador —
 * instalar no es opción—. Los diez gates de este repo corren en Chromium. Todo
 * lo que este producto sabe de sí mismo lo sabe a través de Blink, y las tres
 * cosas de las que más depende su maquetación son justo las que WebKit resuelve
 * a su manera: `100dvh` con la barra dinámica, `env(safe-area-inset-*)` y
 * `:has()` (19 reglas dependen de él; una sola sin soporte cambia la
 * composición sin avisar).
 *
 * Además lleva la comprobación que ningún gate tenía y que dejó pasar dos
 * botones de 44 px invisibles junto al selector de mes el 2026-09-20: un
 * control que responde al dedo TIENE que pintar algo.
 *
 * Hoy falla en `main` y por eso no corre en `pantallas.mjs`. Una parte es de la
 * app: las pestañas del teléfono miden 34 px y aquí se piden 44. La otra es de
 * este guion: mide el dibujo de los interruptores y no la zona que se toca, y da
 * por vacíos los botones que cubren una fila entera.
 *
 *     node scripts/safari-qa.mjs http://127.0.0.1:4174
 */
import { webkit } from "@playwright/test";
import { sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4173";
const TOUCH_MIN = 44;
const checks = [];
const record = (id, passed, evidence) => { checks.push({ id, passed: Boolean(passed), evidence }); };

/* El ciclo abre el 26, como el suyo: con inicio 1 el rango no se dibuja y la
   regla `:has()` que se quiere medir no llega a aplicarse nunca. */
const seed = () => {
  const now = Date.now();
  const iso = (d) => d.toISOString().slice(0, 10);
  const hoy = new Date();
  const abre = new Date(hoy); abre.setDate(26);
  if (hoy.getDate() < 26) abre.setMonth(abre.getMonth() - 1);
  const dia = (n) => { const d = new Date(abre); d.setDate(d.getDate() + n); return iso(d); };
  const profile = (id, name, kind, linked) => ({ id, name, kind, currency: "PEN", locale: "es-PE", linkedProfileIds: linked, createdAt: now, updatedAt: now });
  const blank = (id, startDay) => ({ profileId: id, movements: [], accounts: [], creditCards: [], loans: [], paymentInstruments: [],
    savingsGoals: [], savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [], recurringRules: [], householdPlan: [],
    preferences: { motion: true, compact: false, startDayOfMonth: startDay, updatedAt: now }, meta: { updatedAt: now, schemaVersion: 3 } });

  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: "sf-casa",
    profiles: [profile("sf-yo", "Gonzalo", "personal"), profile("sf-rocco", "Rocco", "personal"), profile("sf-casa", "La casa", "shared", ["sf-yo", "sf-rocco"])] }));
  localStorage.setItem("flowtracker.v3.profile.sf-rocco", JSON.stringify(blank("sf-rocco", 26)));
  localStorage.setItem("flowtracker.v3.profile.sf-yo", JSON.stringify({ ...blank("sf-yo", 26),
    accounts: [{ id: "sf-bcp", name: "Cuenta sueldo", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 400000, openingAsOf: dia(0), colorRole: "income", iconKey: "bank", updatedAt: now }],
    creditCards: [{ id: "sf-visa", name: "Visa BCP", currency: "PEN", closingDay: 20, dueDay: 5, creditLimitMinor: 800000, colorRole: "debt", iconKey: "card", updatedAt: now }] }));
  localStorage.setItem("flowtracker.v3.profile.sf-casa", JSON.stringify({ ...blank("sf-casa", 26),
    accounts: [{ id: "sf-comun", name: "Cuenta común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 250000, openingAsOf: dia(0), colorRole: "savings", iconKey: "bank", holderProfileIds: ["sf-yo", "sf-rocco"], updatedAt: now }],
    categoryGroups: [{ id: "hg-vivienda", name: "Vivienda y servicios", colorRole: "housing", sortOrder: 0, updatedAt: now },
      { id: "hg-alimentacion", name: "Alimentación", colorRole: "food", sortOrder: 1, updatedAt: now }],
    categories: [{ id: "h-alquiler", name: "Alquiler", groupId: "hg-vivienda", colorRole: "housing", iconKey: "home", updatedAt: now },
      { id: "h-mercado", name: "Mercado", groupId: "hg-alimentacion", colorRole: "food", iconKey: "food", updatedAt: now }],
    incomeSources: [{ id: "sf-abono", name: "Abono al hogar", updatedAt: now }],
    recurringRules: [{ id: "sf-r1", label: "Alquiler", type: "expense", amountMinor: 150000, cadence: "monthly", dueDay: 1,
      categoryId: "h-alquiler", accountId: "sf-comun", paymentMethod: "debit", behavior: "fixed", startDate: dia(0), updatedAt: now }],
    movements: [
      { kind: "income", id: "sf-i1", amountMinor: 50000, date: dia(4), accountId: "sf-comun", sourceId: "sf-abono", paidBy: "sf-rocco", createdAt: now, updatedAt: now },
      { kind: "expense", id: "sf-e1", amountMinor: 150000, date: dia(6), paymentMethod: "debit", behavior: "fixed", accountId: "sf-comun", categoryId: "h-alquiler", description: "Alquiler", recurringRuleId: "sf-r1", createdAt: now, updatedAt: now },
      { kind: "expense", id: "sf-e2", amountMinor: 24500, date: dia(8), paymentMethod: "debit", behavior: "flexible", accountId: "sf-comun", categoryId: "h-mercado", description: "Mercado", paidBy: "sf-yo", createdAt: now, updatedAt: now }
    ] }));
};

const ROUTES = ["#hogar/resumen", "#hogar/reparto", "#hogar/aportes", "#hogar/acuerdos",
  "#inicio/tarjetas", "#inicio/calendario", "#gastos/movimientos", "#gastos/recurrentes",
  "#ingresos/movimientos", "#cuentas/resumen", "#credito/resumen", "#metas",
  "#analisis/indicadores", "#settings/perfiles"];

const browser = await webkit.launch({ headless: true });
const runtimeErrors = [];
const desbordes = [];
const cortos = [];        // rutas donde el contenido no llega hasta el final
const invisibles = [];    // controles que responden al dedo y no pintan nada
const pequenos = [];      // controles por debajo del mínimo táctil
const hasPorTema = {};
const barrasFuera = [];   // la barra inferior fija, fuera del visor
const dvhPorTema = {};

for (const theme of ["dark", "light"]) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: theme });
  await sembrarSesion(context);
  await context.addInitScript(seed);
  const page = await context.newPage();
  page.on("pageerror", (error) => runtimeErrors.push({ theme, message: error.message }));

  /* La app abre en el último perfil, así que el selector no debería estar. Si
     un cambio lo trae de vuelta, se entra una sola vez y se cambia de ruta por
     el hash, como lo usa una persona: medir catorce veces el propio selector
     dejaba las siete comprobaciones en verde sin haber visto la app. */
  await page.goto(`${baseUrl}/#hogar/resumen`, { waitUntil: "networkidle" });
  const chooser = page.getByRole("button", { name: /Continuar con La casa/ });
  if (await chooser.count() > 0) {
    await chooser.first().evaluate((node) => node.click());
    await page.waitForFunction(() => !document.querySelector(".profile-hub"));
  }
  const entrar = async (route) => {
    await page.evaluate((hash) => { location.hash = hash.slice(1); }, route);
    await page.waitForTimeout(400);
    if (await page.locator(".profile-hub").count() > 0) throw new Error(`el selector de perfil sigue delante en ${route}`);
  };

  for (const route of ROUTES) {
    await entrar(route);

    const medida = await page.evaluate(({ TOUCH_MIN }) => {
      const vw = innerWidth, vh = innerHeight;
      const pintado = (node) => {
        // Un control pinta algo si tiene texto con caja o un svg/img dibujado.
        // Es exactamente lo que fallaba en las flechas del mes: 44 × 44 de zona
        // táctil con el icono en `display: none`.
        if ((node.textContent ?? "").trim().length > 0) {
          const r = node.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) return true;
        }
        for (const hijo of node.querySelectorAll("svg, img, canvas, [style*='background-image']")) {
          const cs = getComputedStyle(hijo);
          if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
          const r = hijo.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) return true;
        }
        const propio = getComputedStyle(node);
        if (propio.backgroundImage !== "none") return true;
        if (propio.maskImage && propio.maskImage !== "none") return true;
        return false;
      };
      const mudos = [], chicos = [];
      for (const node of document.querySelectorAll("button, a[href], [role='button'], [role='tab'], [role='gridcell']")) {
        const cs = getComputedStyle(node);
        if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
        if (node.disabled || node.getAttribute("aria-hidden") === "true") continue;
        const r = node.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;              // no ocupa: no engaña a nadie
        if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue; // fuera del visor
        const etiqueta = (node.getAttribute("aria-label") ?? node.textContent ?? "").trim().slice(0, 50);
        if (!pintado(node)) mudos.push({ etiqueta, clase: node.className?.toString().slice(0, 48), w: Math.round(r.width), h: Math.round(r.height) });
        if (Math.round(r.width) < TOUCH_MIN || Math.round(r.height) < TOUCH_MIN) chicos.push({ etiqueta, w: Math.round(r.width), h: Math.round(r.height) });
      }

      // `100dvh`: el caparazón tiene que resolver al alto real del visor. En
      // WebKit un `dvh` sin soporte colapsa a `auto` y la barra inferior se va
      // fuera de la pantalla sin que nada dé error.
      const shell = document.querySelector(".app-shell") ?? document.body;
      const barra = document.querySelector(".mobile-tab-bar, .compact-tabs, nav[class*='tab']");

      return {
        desborda: document.documentElement.scrollWidth - vw,
        mudos, chicos,
        altoShell: Math.round(shell.getBoundingClientRect().height),
        vh,
        barraAbajo: barra ? Math.round(barra.getBoundingClientRect().bottom) : null
      };
    }, { TOUCH_MIN });

    if (medida.desborda > 1) desbordes.push({ theme, route, px: medida.desborda });
    for (const m of medida.mudos) invisibles.push({ theme, route, ...m });
    for (const c of medida.chicos) pequenos.push({ theme, route, ...c });
    if (medida.barraAbajo != null && Math.abs(medida.barraAbajo - medida.vh) > 2) {
      barrasFuera.push({ theme, route, abajo: medida.barraAbajo, vh: medida.vh });
    }

    // Llegar hasta el final: se baja del todo y se comprueba que el último hijo
    // del contenido queda dentro del visor. Es el defecto que él reportó el
    // 2026-09-19 («No puedo bajar por completo») y que en WebKit puede volver
    // por el rebote y por un scroller anidado que aquí sí se resuelve distinto.
    const final = await page.evaluate(async () => {
      const scroller = [...document.querySelectorAll("*")].find((n) => n.scrollHeight > n.clientHeight + 8 && /auto|scroll/.test(getComputedStyle(n).overflowY))
        ?? document.scrollingElement;
      scroller.scrollTop = scroller.scrollHeight;
      await new Promise((r) => setTimeout(r, 260));
      const main = document.querySelector(".main-content") ?? document.body;
      const ultimo = [...main.children].reverse().find((n) => n.getBoundingClientRect().height > 0);
      if (!ultimo) return { alcanzado: true };
      const r = ultimo.getBoundingClientRect();
      return { alcanzado: r.bottom <= innerHeight + 2, sobra: Math.round(r.bottom - innerHeight), etiqueta: ultimo.className?.toString().slice(0, 40) };
    });
    if (!final.alcanzado) cortos.push({ theme, route, ...final });
  }

  // `:has()` en el render, no en una tabla de compatibilidad: la regla del
  // selector de mes con ciclo sólo existe si WebKit la aplica. Se espera al
  // rango explícitamente: volver a `#hogar/resumen` es una navegación de hash
  // dentro del mismo documento y `networkidle` regresa de inmediato.
  await entrar("#hogar/resumen");
  await page.locator(".month-label-range").first().waitFor({ state: "attached", timeout: 10000 });
  hasPorTema[theme] = await page.evaluate(() => {
    const label = document.querySelector(".month-label");
    const rango = document.querySelector(".month-label-range");
    if (!label || !rango) return { aplicada: false, motivo: "no hay selector con rango" };
    const maxWidth = getComputedStyle(label).maxWidth;
    const vw = innerWidth;
    const pct = maxWidth.endsWith("px") ? (parseFloat(maxWidth) / vw) * 100 : null;
    const nombre = document.querySelector(".month-name");
    return {
      // 46vw es la regla con `:has()`; 34vw es la de sin él.
      aplicada: pct != null && pct > 40,
      maxWidthVw: pct == null ? maxWidth : Math.round(pct),
      nombreCortado: nombre ? nombre.scrollWidth > nombre.clientWidth + 1 : null,
      nombre: nombre?.textContent, rango: rango.textContent,
      apilado: nombre && rango ? Math.round(rango.getBoundingClientRect().top) > Math.round(nombre.getBoundingClientRect().bottom) - 2 : null,
      soporte: CSS.supports("selector(:has(*))")
    };
  });

  dvhPorTema[theme] = await page.evaluate(() => ({ soporteDvh: CSS.supports("height", "100dvh"), soporteSafeArea: CSS.supports("padding", "env(safe-area-inset-bottom)") }));

  await context.close();
}

record("safari-no-runtime-errors", runtimeErrors.length === 0, runtimeErrors);
record("safari-no-horizontal-overflow", desbordes.length === 0, desbordes);
record("safari-content-reaches-the-end", cortos.length === 0, cortos);
/* Ningún gate medía esto y por eso pasaron dos botones de 44 px sin dibujo. */
record("safari-every-control-paints-something", invisibles.length === 0, invisibles.slice(0, 12));
record("safari-touch-targets", pequenos.length === 0, pequenos.slice(0, 12));
record("safari-has-selector-applies", Object.values(hasPorTema).every((t) => t.aplicada && t.soporte && t.nombreCortado === false && t.apilado === true), hasPorTema);
/* No se mide el alto del caparazón: crece con el contenido en los dos motores,
   y exigirle el alto del visor era una comprobación mal planteada, no un
   defecto de Safari. Lo que sí importa con las barras dinámicas de Safari es
   que la barra inferior FIJA siga apoyada en el borde del visor. */
record("safari-bottom-bar-sits-on-the-viewport", barrasFuera.length === 0, barrasFuera);
record("safari-supports-dvh-and-safe-areas", Object.values(dvhPorTema).every((v) => v.soporteDvh && v.soporteSafeArea), dvhPorTema);

await browser.close();
const failed = checks.filter((check) => !check.passed);
console.log(JSON.stringify({ result: failed.length ? "failed" : "passed", engine: "webkit", checks }, null, 2));
if (failed.length) process.exit(1);
