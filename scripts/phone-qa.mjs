/* El teléfono no es una ventana estrecha: es donde de verdad se usa la app.
 *
 * Gonzalo y Rocco registran los gastos desde el iPhone, en el navegador —
 * instalar no es opción— y sólo miran el análisis en la laptop. Ninguno de los
 * gates existentes medía esa pantalla salvo `mobile-registration-qa`, y ése
 * sólo mira DENTRO del diálogo de un gasto. Todo lo que rodea al diálogo —la
 * barra superior, el conmutador de espacio, el alto real del visor— no estaba
 * sujeto por nada, y por eso se rompió sin que nadie se enterara.
 *
 * Este gate sujeta lo que se reparó el 2026-09-19 y deja constancia medida de
 * lo que sigue abierto (la navegación del teléfono), que es decisión de
 * identidad y no se arregla desde aquí.
 *
 *     node scripts/phone-qa.mjs http://127.0.0.1:4174
 */
import { chromium } from "./lib/navegador.mjs";
import { sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4173";
const TOUCH_MIN = 44; // el mismo mínimo que ya exige `mobile-registration-qa` dentro del diálogo
const checks = [];
const record = (id, passed, evidence) => { checks.push({ id, passed: Boolean(passed), evidence }); };

const seed = () => {
  const now = Date.now();
  const month = new Date().toISOString().slice(0, 7);
  const profile = (id, name, kind, linked) => ({ id, name, kind, currency: "PEN", locale: "es-PE", linkedProfileIds: linked, createdAt: now, updatedAt: now });
  const blank = (id) => ({
    profileId: id, movements: [], accounts: [], creditCards: [], loans: [], paymentInstruments: [],
    savingsGoals: [], savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [],
    recurringRules: [], preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now },
    meta: { updatedAt: now, schemaVersion: 3 }
  });
  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({
    schemaVersion: 3, activeProfileId: "ph-casa",
    profiles: [profile("ph-yo", "Gonzalo", "personal"), profile("ph-rocco", "Rocco", "personal"), profile("ph-casa", "La casa", "shared", ["ph-yo", "ph-rocco"])]
  }));
  localStorage.setItem("flowtracker.v3.profile.ph-yo", JSON.stringify(blank("ph-yo")));
  localStorage.setItem("flowtracker.v3.profile.ph-rocco", JSON.stringify(blank("ph-rocco")));
  localStorage.setItem("flowtracker.v3.profile.ph-casa", JSON.stringify({
    ...blank("ph-casa"),
    accounts: [{ id: "ph-comun", name: "Cuenta común", kind: "bank", currency: "PEN", openingBalanceMinor: 100000, openingAsOf: `${month}-01`, colorRole: "accounts", iconKey: "account", holderProfileIds: ["ph-yo", "ph-rocco"], updatedAt: now }],
    incomeSources: [{ id: "ph-ab", name: "Abono", updatedAt: now }],
    categories: [{ id: "ph-h1", name: "Alquiler", kind: "expense", colorRole: "expense", iconKey: "home", updatedAt: now }],
    movements: [
      { kind: "income", id: "ph-hi1", amountMinor: 200000, date: `${month}-30`, accountId: "ph-comun", sourceId: "ph-ab", createdAt: now, updatedAt: now },
      { kind: "expense", id: "ph-he1", amountMinor: 150000, date: `${month}-04`, paymentMethod: "debit", behavior: "fixed", accountId: "ph-comun", categoryId: "ph-h1", description: "Alquiler", createdAt: now, updatedAt: now }
    ]
  }));
};

const PHONES = [320, 390, 430]; // SE, 15, 15 Pro Max
/* Las trece de antes más las dos de Recurrentes, que faltaban y escondían una
   pantalla en blanco: la semilla de aquí —cuentas declaradas, ninguna regla— es
   justo la condición que la provocaba. */
/* Identidad 4.1.0 (ADR-0011): los hashes canónicos de la navegación por
   tarea. Los viejos siguen resolviendo —lo prueba navigation.test.ts—, pero el
   barrido recorre los de ahora, uno por pestaña, para que ninguna quede sin
   vigilancia (scripts/cobertura.mjs). */
const ROUTES = ["#inicio/resumen",
  "#movimientos/todos", "#movimientos/gastos", "#movimientos/ingresos", "#movimientos/reembolsos", "#movimientos/por-anotar",
  "#plan/presupuesto", "#categorias", "#plan/fijos", "#plan/metas", "#plan/ciclo",
  "#deudas/tarjetas", "#deudas/cuotas", "#deudas/prestamos", "#plan/proximos",
  "#cuentas/resumen", "#cuentas/medios",
  "#casa/resumen", "#casa/plan", "#casa/reparto", "#casa/aportes", "#casa/acuerdos",
  "#analisis/resumen", "#analisis/gastos", "#analisis/ingresos", "#analisis/flujo", "#analisis/presupuesto",
  "#analisis/patrimonio", "#analisis/deudas", "#analisis/metas", "#analisis/fechas", "#analisis/informe",
  "#settings/menu", "#settings/cuenta", "#settings/perfiles", "#settings/iphone", "#settings/moneda", "#settings/avisos", "#settings/apariencia", "#settings/datos-respaldo"];

const browser = await chromium.launch({ headless: true });
const runtimeErrors = [];

const open = async (width) => {
  const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
  await sembrarSesion(context);
  const page = await context.newPage();
  page.on("pageerror", (error) => runtimeErrors.push(`${width}px: ${error.message}`));
  await page.addInitScript(seed);
  return { context, page };
};
const enter = async (page, hash) => {
  await page.goto(`${baseUrl}/${hash}`, { waitUntil: "networkidle" });
  const choose = page.getByRole("button", { name: /Continuar con La casa/ });
  if (await choose.count() > 0) {
    await choose.first().evaluate((node) => node.click());
    await page.waitForFunction(() => !document.querySelector(".profile-hub"));
    await page.goto(`${baseUrl}/${hash}`, { waitUntil: "networkidle" });
  }
  await page.waitForTimeout(200);
};

// 1 · El conmutador de espacio existe y se alcanza con el pulgar.
//     Sin riel lateral es la ÚNICA puerta entre el libro personal y el de la
//     casa: ocultarlo dejaba el teléfono encerrado en el perfil activo.
{
  const { context, page } = await open(390);
  await enter(page, "#inicio/tarjetas");
  /* Identidad 4.1.0: la puerta vive en el AVATAR de la barra superior, que
     abre el panel con el cambio de perfil arriba.
     Antes era un botón «Cambiar espacio financiero» en la misma barra. */
  const avatar = page.locator(".topbar .profile-avatar-button").first();
  const puerta = await avatar.evaluate((node, min) => {
    const r = node.getBoundingClientRect();
    return { nombre: node.getAttribute("aria-label"), pintado: `${Math.round(r.width)}x${Math.round(r.height)}`, big: r.width >= min && r.height >= min };
  }, TOUCH_MIN).catch(() => ({ present: false }));
  let espacios = { present: false };
  if (puerta.nombre) {
    await avatar.click();
    const verEspacios = page.locator(".cajon-perfiles .perfil-fila").first();
    await verEspacios.waitFor();
    espacios = await verEspacios.evaluate((node, min) => { const r = node.getBoundingClientRect(); return { present: true, alto: Math.round(r.height), big: r.height >= min, arriba: r.top < innerHeight / 3 }; }, TOUCH_MIN);
  }
  const switcher = { puerta, espacios };
  record("phone-space-switcher", /Perfil abierto/.test(puerta.nombre ?? "") && puerta.big && espacios.present && espacios.big && espacios.arriba, switcher);

  // Con el panel abierto: todo control responde a 44 px (los botones de tema
  // medían 40), y cualquier cambio de ruta lo cierra —con el «atrás» del
  // navegador el panel se quedaba encima de la pantalla nueva, comiéndose
  // cada toque—.
  const chicos = await page.evaluate((min) => [...document.querySelectorAll(".nav-drawer-layer.is-open button, .nav-drawer-layer.is-open a")]
    .filter((n) => n.getBoundingClientRect().height > 0 && n.getBoundingClientRect().height < min)
    .map((n) => `${(n.getAttribute("aria-label") ?? n.textContent.trim()).slice(0, 24)}:${Math.round(n.getBoundingClientRect().height)}`), TOUCH_MIN);
  record("phone-drawer-touch-targets", puerta.nombre != null && chicos.length === 0, { chicos });
  await page.evaluate(() => { location.hash = "#movimientos/todos"; });
  await page.waitForTimeout(400);
  const sigueAbierto = await page.evaluate(() => Boolean(document.querySelector(".nav-drawer-layer.is-open")));
  record("phone-drawer-closes-on-route-change", puerta.nombre != null && !sigueAbierto, { sigueAbierto });
  await context.close();
}

// 2 · Toda la barra superior es tocable, en los tres teléfonos, sin desbordar.
for (const width of PHONES) {
  const { context, page } = await open(width);
  await enter(page, "#inicio/tarjetas");
  const bar = await page.evaluate((min) => {
    const top = document.querySelector(".topbar");
    /* Se mide la zona TÁCTIL, no la caja pintada: un control puede verse de 36 y
       extenderla a 44 con un pseudo-elemento de `inset` negativo, que es lo que
       hacen las dos acciones de la barra. (Probarlo con `elementFromPoint` daba
       falsos rojos: los destinos que el deslizador tiene fuera de vista no
       responden a un punto que cae fuera de su recorte.) */
    const zona = (node) => {
      const r = node.getBoundingClientRect();
      const after = getComputedStyle(node, "::after");
      const crece = after.content && after.content !== "none" ? Math.max(0, -parseFloat(after.insetBlockStart || "0") || 0) : 0;
      return { width: r.width + crece * 2, height: r.height + crece * 2 };
    };
    const small = [...top.querySelectorAll("button, a")]
      // Lo que no se ve no es un objetivo táctil: un control oculto mide 0x0.
      .filter((node) => { const r = node.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
      .filter((node) => { const z = zona(node); return z.width < min || z.height < min; })
      .map((node) => { const z = zona(node); return { name: (node.getAttribute("aria-label") || node.textContent || "").trim().slice(0, 28), width: Math.round(z.width), height: Math.round(z.height) }; });
    return { undersized: small, overflows: top.scrollWidth > top.clientWidth + 1, docScroll: document.documentElement.scrollWidth, inner: innerWidth };
  }, TOUCH_MIN);
  record(`phone-topbar-${width}`, bar.undersized.length === 0 && !bar.overflows && bar.docScroll <= bar.inner, bar);
  await context.close();
}

// 3 · El diálogo se mide contra el visor QUE SE VE. En Safari de iOS `100vh`
//     es la altura con las barras retraídas, así que «Guardar gasto» quedaba
//     debajo de la barra inferior del navegador. `dvh` es la altura real.
{
  const { context, page } = await open(390);
  await enter(page, "#gastos/movimientos");
  const unit = await page.evaluate(() => {
    for (const sheet of [...document.styleSheets]) {
      let rules; try { rules = [...sheet.cssRules]; } catch { continue; }
      for (const rule of rules) {
        /* El build escribe la consulta como `(width<=760px)`, no como
           `(max-width: 760px)`: se aceptan las dos, o la prueba falla sobre
           CSS correcto (pasó durante semanas). */
        if (!(rule.media && /max-width:\s*760px|width\s*<=\s*760px/.test(rule.conditionText ?? rule.media.mediaText))) continue;
        for (const inner of [...rule.cssRules]) {
          if (inner.selectorText?.includes(".movement-dialog")) {
            const value = inner.style.maxHeight;
            if (value) return { rule: inner.selectorText, maxHeight: value };
          }
        }
      }
    }
    return { rule: null, maxHeight: null };
  });
  record("phone-dialog-dynamic-viewport", Boolean(unit.maxHeight && unit.maxHeight.includes("dvh")), unit);
  await context.close();
}

// 4 · Ninguna ruta desborda a lo ancho, y todas tienen algo que leer.
{
  const { context, page } = await open(390);
  await enter(page, "#inicio/tarjetas");
  const bad = [];
  const census = [];
  for (const hash of ROUTES) {
    await page.goto(`${baseUrl}/${hash}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(180);
    const m = await page.evaluate(() => {
      const main = document.querySelector(".main-content");
      return {
        scroll: document.documentElement.scrollWidth, inner: innerWidth,
        chars: (main?.innerText || "").replace(/\s+/g, " ").trim().length
      };
    });
    census.push({ hash, chars: m.chars });
    if (m.scroll > m.inner || m.chars < 60) bad.push({ hash, ...m });
  }
  record("phone-routes-fit", bad.length === 0, { offenders: bad, census });

  /* En el teléfono la PÁGINA posee el scroll. Un scroller anidado deja contenido
     que sólo se alcanza con un gesto aparte, y cuando el de fuera ya terminó el
     dedo no lo da: se lee como «hasta aquí llega la app». */
  const anidados = [];
  for (const hash of ROUTES) {
    await page.goto(`${baseUrl}/${hash}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(180);
    const found = await page.evaluate(() => [...document.querySelectorAll(".main-content, .main-content *")]
      .filter((el) => { const s = getComputedStyle(el); return /auto|scroll/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 2; })
      .map((el) => ({ cls: (el.className || "").toString().slice(0, 40), oculto: el.scrollHeight - el.clientHeight })));
    found.forEach((item) => anidados.push({ hash, ...item }));
  }
  record("phone-page-owns-the-scroll", anidados.length === 0, anidados.slice(0, 8));

  /* En una pantalla táctil no hay puntero que se retire: el hover se queda
     pegado desde que tocas hasta que tocas otra cosa. Toda regla `:hover` debe
     vivir tras `(hover: hover) and (pointer: fine)`. Eran 67 sueltas. */
  const hoverSuelto = await page.evaluate(() => {
    const out = [];
    const fallos = [];
    let examinadas = 0;
    const capaz = (cond) => /hover:\s*hover/.test(cond);
    // `[...]` en CADA nivel: una CSSRuleList no siempre es iterable, y recorrerla
    // cruda lanzaba dentro del try, que se tragaba el recorrido entero y dejaba
    // la comprobación pasando en vacío.
    const walk = (rules, protegido) => {
      for (const rule of [...rules]) {
        const anidadas = rule.cssRules ? [...rule.cssRules] : null;
        if (anidadas) {
          const cond = rule.conditionText ?? rule.media?.mediaText ?? "";
          walk(anidadas, protegido || capaz(cond));
        }
        if (rule.selectorText?.includes(":hover")) {
          examinadas += 1;
          if (!protegido) out.push(rule.selectorText.slice(0, 70));
        }
      }
    };
    for (const sheet of [...document.styleSheets]) {
      try { walk([...sheet.cssRules], false); } catch (error) { fallos.push(String(error).slice(0, 80)); }
    }
    return { sueltas: out.slice(0, 8), examinadas, fallos };
  });
  // Un verde sobre cero reglas examinadas no es un verde.
  record("phone-no-sticky-hover",
    hoverSuelto.sueltas.length === 0 && hoverSuelto.fallos.length === 0 && hoverSuelto.examinadas >= 40,
    hoverSuelto);
  await context.close();
}

// 5 · Navegación del teléfono, identidad 4.1.0
//     (decision-drawer-and-floating-add-2026-09-22). Reemplaza a la barra
//     deslizable de la 3.3/3.5, donde toda ruta iba en la barra superior: ahora
//     la barra de abajo lleva los CUATRO destinos diarios como íconos, y lo
//     ocasional vive en el panel que sale del avatar. Lo que se protege es lo
//     mismo: ninguna ruta queda inalcanzable ni detrás de un nombre vago, el
//     destino activo se ve, y las pestañas no ocupan la pantalla.
{
  const { context, page } = await open(390);
  await enter(page, "#plan/presupuesto");
  const bar = page.getByRole("navigation", { name: "Navegación del teléfono" });
  const barra = await bar.evaluate((node) => ({
    enlaces: [...node.querySelectorAll('a[href^="#"]')].map((a) => ({ href: a.getAttribute("href"), nombre: a.getAttribute("aria-label") ?? a.textContent.trim() })),
    botones: node.querySelectorAll("button").length,
    abajo: Math.round(node.getBoundingClientRect().bottom) >= innerHeight - 40,
    posicion: getComputedStyle(node).position
  }));
  // Este script entra en La casa: su barra es SHARED_BAR (src/navigation.ts),
  // Ciclo · Movimientos · Presupuesto · Aportes (rediseño del 2026-09-26). La
  // de un perfil personal sería Inicio · Movimientos · Plan · Tarjetas.
  record("phone-bar-four-daily-destinations",
    ["Ciclo|Movimientos|Presupuesto|Aportes", "Inicio|Movimientos|Plan|Deudas"].includes(barra.enlaces.map((e) => e.nombre).join("|"))
      && barra.botones === 0 && barra.abajo && barra.posicion === "fixed",
    barra);

  // Condición de la identidad: el activo se distingue por FORMA —indicador y
  // trazo lleno—, nunca sólo por color. Movimientos existe en los dos perfiles.
  await enter(page, "#movimientos/todos");
  const forma = await bar.evaluate((node) => {
    const cur = node.querySelector('a[aria-current="page"]');
    const otro = [...node.querySelectorAll("a")].find((a) => a !== cur);
    if (!cur || !otro) return { activo: false };
    /* Desde el 2026-09-26 el activo ES la píldora: el enlace se ensancha, se
       pinta y muestra su rótulo; los demás quedan sin fondo y sin rótulo. */
    const rasgos = (el) => {
      const fondo = getComputedStyle(el).backgroundColor;
      const rotulo = el.querySelector(".touch-nav-label");
      return {
        indicador: fondo !== "rgba(0, 0, 0, 0)" && fondo !== "transparent" && Boolean(rotulo) && getComputedStyle(rotulo).opacity !== "0",
        trazo: getComputedStyle(el.querySelector("svg") ?? el).strokeWidth
      };
    };
    return { activo: cur.getAttribute("href"), actual: rasgos(cur), otro: rasgos(otro) };
  });
  record("phone-active-destination-by-shape",
    forma.activo === "#movimientos/todos" && forma.actual.indicador && !forma.otro.indicador && forma.actual.trazo !== forma.otro.trazo,
    forma);

  // Toda ruta que el riel de escritorio ofrece se alcanza en el teléfono: en la
  // barra o en el panel del avatar, con su nombre a la vista.
  const rutasDelRiel = await page.evaluate(() => [...document.querySelectorAll(".sidebar-primary-nav a")]
    .map((a) => a.getAttribute("href")?.split("/")[0]).filter(Boolean));
  await page.getByRole("button", { name: /^Abrir menú/ }).click();
  const panel = page.getByRole("navigation", { name: "Más secciones" });
  await panel.waitFor();
  const enPanel = await panel.evaluate((node) => [...node.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute("href").split("/")[0]));
  const alcanzables = new Set([...barra.enlaces.map((e) => e.href.split("/")[0]), ...enPanel]);
  const ajustes = page.getByRole("button", { name: /^Ajustes/ }).or(page.getByRole("link", { name: /^Ajustes/ })).last();
  const hayAjustes = await ajustes.count() > 0;
  if (hayAjustes) {
    await ajustes.click();
    await page.waitForTimeout(300);
    if (/#settings/.test(page.url())) alcanzables.add("#settings");
  }
  const faltan = rutasDelRiel.filter((ruta) => !alcanzables.has(ruta));
  record("phone-every-route-reachable", rutasDelRiel.length >= 5 && faltan.length === 0,
    { rutasDelRiel, alcanzables: [...alcanzables], faltan, hayAjustes });

  // Las pestañas de una ruta: arriba, pegadas bajo la barra de vidrio
  // (Gonzalo, 22-sep: «barras semitransparentes glass que se mantengan al
  // inicio», pestañas centradas), sin íconos —los íconos son de los
  // destinos— y sin comerse la pantalla. Se mide en Movimientos: en la casa
  // Presupuesto ya no tiene pestañas (una sola no es una elección).
  await enter(page, "#movimientos/todos");
  const sub = await page.evaluate(() => {
    const tabs = document.querySelector(".main-content > .compact-subtabs");
    if (!tabs) return { hay: false };
    const style = getComputedStyle(tabs);
    const rect = tabs.getBoundingClientRect();
    const conIcono = [...tabs.querySelectorAll("button svg")].filter((svg) => getComputedStyle(svg).display !== "none").length;
    return { hay: true, conIcono, centrado: style.justifyContent.includes("center"), alto: Math.round(rect.height),
      porcentajeDePantalla: Math.round((rect.height / innerHeight) * 100), arriba: rect.top < innerHeight / 3,
      pegado: style.position === "sticky", overflowX: style.overflowX };
  });
  record("phone-subtabs-stick-under-the-topbar",
    sub.hay && sub.arriba && sub.pegado && /auto|scroll/.test(sub.overflowX) && sub.porcentajeDePantalla <= 8
      && sub.conIcono === 0 && sub.centrado, sub);

  // Y no aparecen donde no hay ninguna pestaña que elegir: una fila vacía miente.
  // Movimientos declara tres pestañas en src/navigation.ts —Todos, Gastos,
  // Ingresos— y la casa no las recorta (SHARED_NAVIGATION).
  await enter(page, "#movimientos/todos");
  const pestañas = await page.evaluate(() => document.querySelectorAll(".main-content > .compact-subtabs button").length);
  record("phone-subtabs-match-the-route", pestañas === 3, { movimientos: pestañas, esperadas: 3 });
  await context.close();
}

/* El carrusel de Inicio, de izquierda a derecha en el teléfono.
 *
 * En vertical las flechas iban encima y debajo de la tarjeta y la sección
 * medía 403 px de alto; Gonzalo: «esto ocupa mucho alto en el teléfono, las
 * flechas deben estar arriba y las tarjetas verse de izquierda a derecha».
 * Lo que se comprueba no es la clase: es que las dos flechas y el conteo
 * compartan fila, que la sección quepa en menos alto, y sobre todo que el
 * GESTO sea el horizontal — un arrastre lateral tiene que avanzar. */
/* Y en 600 px también: allí el carrusel ya va en una sola columna, pero el
 * modo horizontal colgaba del corte de 520 y Gonzalo lo vio de arriba abajo
 * — «las flechas siguen de arriba a abajo cuando deberían estar una al lado
 * de la otra […] no tan separadas». Por eso además se exige que las flechas
 * estén JUNTAS: a su borde cada una quedaban a 255 px. */
for (const ancho of [390, 600]) {
  const context = await browser.newContext({ viewport: { width: ancho, height: 844 }, isMobile: true, hasTouch: true });
  await sembrarSesion(context);
  const page = await context.newPage();
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  /* El visor salió de Inicio (2026-12-12, Inicio de una sola página) y vive
     en el kit (#lab): el contrato del gesto se comprueba ahí. */
  await page.goto(`${baseUrl}/#lab`, { waitUntil: "networkidle" });
  await page.locator(".carousel-viewport").first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);

  const forma = await page.evaluate(() => {
    const caja = (sel) => document.querySelector(sel)?.getBoundingClientRect();
    /* «Comparten fila» es que sus franjas verticales se crucen, no que
       empiecen en el mismo píxel: el conteo va centrado y su borde superior
       nunca va a coincidir con el de las flechas. */
    const cruzan = (a, b) => Boolean(a && b) && a.top < b.bottom && b.top < a.bottom;
    const antes = caja(".carousel-arrow.up"), despues = caja(".carousel-arrow.down"), conteo = caja(".carousel-count"), visor = caja(".carousel-viewport");
    return {
      alto: Math.round(document.querySelector(".carousel-stack")?.getBoundingClientRect().height ?? 0),
      flechasEnFila: cruzan(antes, despues) && cruzan(antes, conteo) && Math.round(antes.left) < Math.round(despues.left),
      /* Desde 2026-09-25 el mando va DEBAJO de lo que mueve («botones no
         centrados en medio de la nada», Gonzalo): antes flotaba arriba. */
      mandoBajoElVisor: Boolean(visor && antes) && antes.top >= visor.bottom - 1,
      separacion: antes && despues ? Math.round(despues.left - antes.right) : null,
      conteo: document.querySelector(".carousel-count span")?.textContent?.trim()
    };
  });

  const visor = await page.locator(".carousel-viewport").first().boundingBox();
  const cx = visor.x + visor.width / 2, cy = visor.y + visor.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 120, cy, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  const conteoTras = await page.evaluate(() => document.querySelector(".carousel-count span")?.textContent?.trim());

  record(ancho === 390 ? "phone-carousel-reads-left-to-right" : `phone-carousel-reads-left-to-right-${ancho}`,
    forma.flechasEnFila && forma.mandoBajoElVisor && forma.separacion !== null && forma.separacion <= 80 && forma.alto <= 320 && conteoTras !== forma.conteo,
    { ancho, ...forma, conteoTras });
  await context.close();
}

/* Con datos, nada empuja la página de lado.
 *
 * `phone-routes-fit` corre con perfiles casi vacíos, y los dos desbordes que
 * Gonzalo encontró con SUS datos no existen sin tarjetas: la tabla para
 * lectores de pantalla del gráfico de deuda (una `<table class="sr-only">`
 * mide lo que su contenido, no 1 px: 448 en un visor de 375) y la tarjeta
 * vecina del carrusel asomando 9 px. «Se buggeó»: la app se arrastraba de
 * lado con el dedo. Aquí se carga la demo completa y se mide el desborde CRUDO
 * —con el recorte de la carcasa quitado—, para que la red de seguridad no
 * tape las causas; y aparte se exige que la red exista. */
{
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  await sembrarSesion(context);
  const page = await context.newPage();
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  const rutas = ["#inicio/tarjetas", "#inicio/calendario", "#ingresos/movimientos", "#gastos/movimientos", "#cuentas/resumen",
    "#credito/resumen", "#credito/compromisos", "#credito/prestamos", "#metas", "#analisis/indicadores", "#analisis/plan"];
  const desbordes = [];
  let recorte = null;
  for (const ruta of rutas) {
    await page.goto(`${baseUrl}/${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    const m = await page.evaluate(() => {
      const shell = document.querySelector(".app-shell");
      const red = shell ? getComputedStyle(shell).overflowX : null;
      if (shell) shell.style.overflowX = "visible";
      const crudo = document.documentElement.scrollWidth;
      // Quién empuja: los nodos más profundos que pasan del borde.
      const culpables = crudo > 375 ? [...document.querySelectorAll("body *")].filter((el) => el.getBoundingClientRect().right > 375.5 && ![...el.children].some((hijo) => hijo.getBoundingClientRect().right > 375.5))
        .slice(0, 4).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} ${Math.round(el.getBoundingClientRect().right)}`) : [];
      if (shell) shell.style.overflowX = "";
      const anchos = [...document.querySelectorAll(".sr-only")].map((el) => Math.round(el.getBoundingClientRect().width)).filter((w) => w > 2);
      return { red, crudo, srAnchas: anchos.length, culpables };
    });
    recorte ??= m.red;
    /* Contra el ancho del APARATO, no contra `innerWidth`: sin el recorte el
       navegador móvil agranda el visor hasta el contenido (430 en un 375) y
       la comparación con él daba verde justo cuando la página desbordaba. */
    if (m.crudo > 375 || m.srAnchas) desbordes.push({ ruta, ...m });
  }
  record("phone-demo-routes-fit-without-the-net", desbordes.length === 0, desbordes);
  record("phone-shell-clips-sideways", recorte === "clip", { overflowX: recorte });
  await context.close();
}

/* El anillo de foco del navegador no aparece al deslizar el dedo.
 *
 * El gráfico tiene un `<g>` con `tabindex="-1"` y al arrastrar recibía el
 * foco: Safari le pintaba SU anillo azul. Gonzalo: «a veces cuando paso mi
 * dedo sale este borde azul como si fuera un click». Lo que se comprueba es
 * la consecuencia —que lo enfocado sin teclado no dibuje contorno—, no la
 * regla CSS. */
/* Y en 600 px también: allí el carrusel ya va en una sola columna, pero el
 * modo horizontal colgaba del corte de 520 y Gonzalo lo vio de arriba abajo
 * — «las flechas siguen de arriba a abajo cuando deberían estar una al lado
 * de la otra […] no tan separadas». Por eso además se exige que las flechas
 * estén JUNTAS: a su borde cada una quedaban a 255 px. */
for (const ancho of [390, 600]) {
  const context = await browser.newContext({ viewport: { width: ancho, height: 844 }, isMobile: true, hasTouch: true });
  await sembrarSesion(context);
  const page = await context.newPage();
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  await page.goto(`${baseUrl}/#analisis/tendencias`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);

  const grafico = await page.evaluate(() => {
    let mejor = null;
    for (const n of document.querySelectorAll("svg")) {
      const r = n.getBoundingClientRect();
      if (r.width * r.height > (mejor?.area ?? 0)) mejor = { area: r.width * r.height, x: r.x, y: r.y, w: r.width, h: r.height };
    }
    return mejor;
  });
  let foco = { sinGrafico: true };
  if (grafico && grafico.area > 1000) {
    await page.mouse.move(grafico.x + 30, grafico.y + grafico.h / 2);
    await page.mouse.down();
    await page.mouse.move(grafico.x + grafico.w - 30, grafico.y + grafico.h / 2, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    foco = await page.evaluate(() => {
      const a = document.activeElement;
      if (!a || a === document.body) return { nadaEnfocado: true, contorno: "none" };
      return { etiqueta: a.tagName, porTeclado: a.matches?.(":focus-visible") ?? false, contorno: getComputedStyle(a).outlineStyle };
    });
  }
  record("phone-no-focus-ring-on-touch", foco.sinGrafico === true || foco.nadaEnfocado === true || foco.porTeclado === true || foco.contorno === "none", foco);
  await context.close();
}

/* Crear un perfil en el teléfono: el formulario va EN LÍNEA, no flotando.
 *
 * Un popover anclado se reposiciona al abrirse el teclado del iPhone y el
 * formulario quedaba empujado fuera: sólo asomaban «Cancelar» y «Crear
 * perfil». Gonzalo lo reportó intentando crear el compartido. No se puede
 * simular el teclado aquí, así que se comprueba lo que lo evita por
 * construcción: que no esté en un portal flotante y que quepa entero. */
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await sembrarSesion(context);
  const page = await context.newPage();
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  await page.goto(`${baseUrl}/#settings/perfiles`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /Nuevo perfil/ }).click();
  await page.waitForTimeout(350);
  /* Hoy «Nuevo perfil» abre una hoja a pantalla completa (DetailSheet): no
     es un portal flotante que el teclado pueda empujar, y el campo queda en
     la mitad de arriba, por encima de donde sube el teclado. */
  const alta = await page.evaluate(() => {
    const f = document.querySelector(".detail-sheet");
    if (!f) return { ausente: true };
    const r = f.getBoundingClientRect();
    const campo = f.querySelector("input");
    const cr = campo?.getBoundingClientRect();
    return {
      enHoja: true,
      enPortalFlotante: Boolean(f.closest("[data-radix-popper-content-wrapper]")),
      cabeEntero: r.top >= 0 && r.left >= -1 && r.right <= innerWidth + 1,
      campoArriba: Boolean(cr && cr.top >= 0 && cr.bottom <= innerHeight / 2)
    };
  });
  record("phone-profile-create-is-inline",
    alta.enHoja === true && alta.enPortalFlotante === false && alta.cabeEntero && alta.campoArriba, alta);
  await context.close();
}

/* La tira de subpestañas cabe en la pantalla.
 *
 * Es un desplazador con degradado de borde para avisar de que sigue, pero
 * su CUADRO medía 449 en una pantalla de 390: el degradado caía 59 px fuera
 * y lo que se veía era un corte seco a media palabra. Gonzalo: «los
 * elementos están cortados a la derecha». La señal correcta es el ancho de
 * la tira, no si la página se desplaza —no se desplazaba ni antes ni
 * después, y medir eso me hizo descartar el arreglo por un momento. */
/* Y en 600 px también: allí el carrusel ya va en una sola columna, pero el
 * modo horizontal colgaba del corte de 520 y Gonzalo lo vio de arriba abajo
 * — «las flechas siguen de arriba a abajo cuando deberían estar una al lado
 * de la otra […] no tan separadas». Por eso además se exige que las flechas
 * estén JUNTAS: a su borde cada una quedaban a 255 px. */
for (const ancho of [390, 600]) {
  const context = await browser.newContext({ viewport: { width: ancho, height: 844 }, isMobile: true, hasTouch: true });
  await sembrarSesion(context);
  const page = await context.newPage();
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  const tiras = [];
  for (const ruta of ["analisis/panorama", "credito/resumen", "gastos/movimientos"]) {
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    tiras.push(await page.evaluate((r) => {
      const t = document.querySelector(".main-content > .compact-subtabs");
      if (!t) return { ruta: r, ausente: true };
      /*  del documento y no `innerWidth`: éste se infla cuando
         algo desborda, y con él el umbral se cumplía solo. */
      return { ruta: r, ancho: Math.round(t.getBoundingClientRect().width), visor: document.documentElement.clientWidth, desplazable: t.scrollWidth > t.clientWidth };
    }, ruta));
  }
  record("phone-subtabs-fit-the-screen",
    tiras.every((t) => t.ausente || t.ancho <= t.visor), tiras);
  await context.close();
}

/* Una banda de TRES O MÁS cifras no se dibuja en una sola columna.
 *
 * Con una casilla por fila, cuatro cifras se comen media pantalla antes de
 * que empiece el contenido: medido en #cuentas/resumen a 402 con el libro
 * de prueba de la demo, la banda medía 441 px de los 874 del visor y la primera
 * cuenta caía en y=747. El arreglo de la banda de tres no alcanzaba a las de
 * cuatro por especificidad —`:has(> :nth-child(4))` vale (0,2,0) y
 * `.domain-kpis` (0,1,0)—, así que en la misma pantalla convivían dos
 * comportamientos.
 *
 * Se miden los bordes izquierdos y no `grid-template-columns`: una columna
 * declarada que el contenido desborda seguiría leyéndose como dos. Y se
 * cuenta cuántas bandas se midieron de verdad, porque un verde sobre cero
 * bandas no es un verde. */
{
  const { context, page } = await open(390);
  const bandas = [];
  for (const hash of ROUTES) {
    await enter(page, hash);
    const medidas = await page.evaluate((r) => [...document.querySelectorAll(".main-content .domain-kpis, .main-content .kpi-row")]
      .map((banda) => {
        const hijos = [...banda.children].filter((h) => h.getBoundingClientRect().width > 20);
        return { ruta: r, casillas: hijos.length, columnas: new Set(hijos.map((h) => Math.round(h.getBoundingClientRect().left))).size, alto: Math.round(banda.getBoundingClientRect().height),
          // Qué banda es, para que un rojo diga dónde mirar.
          banda: `${banda.className} ‹ ${banda.parentElement?.className ?? ""}`.slice(0, 120), ancho: Math.round(banda.getBoundingClientRect().width), plantilla: getComputedStyle(banda).gridTemplateColumns };
      })
      .filter((banda) => banda.casillas >= 3), hash);
    bandas.push(...medidas);
  }
  /* La casa ya no tiene bandas de tres cifras (Acuerdos se fundió en el
     Presupuesto, 2026-09-26): se miden también sobre la demo completa, donde
     Metas y Fijos sí las tienen. Sin esto la regla no mediría nada. */
  {
    // Contexto aparte: el de arriba vuelve a sembrar su libro en cada carga.
    const demo = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await sembrarSesion(demo);
    const demoPage = await demo.newPage();
    await demoPage.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
    await demoPage.getByRole("button", { name: /Cargar demo completa/ }).click();
    await demoPage.getByRole("button", { name: "Cargar demo", exact: true }).click();
    await demoPage.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
    for (const hash of ["#plan/metas", "#plan/fijos", "#cuentas/resumen"]) {
      await demoPage.goto(`${baseUrl}/${hash}`, { waitUntil: "networkidle" });
      await demoPage.waitForTimeout(400);
      bandas.push(...await demoPage.evaluate((r) => [...document.querySelectorAll(".main-content .domain-kpis, .main-content .kpi-row")]
        .map((banda) => {
          const hijos = [...banda.children].filter((h) => h.getBoundingClientRect().width > 20);
          return { ruta: `demo ${r}`, casillas: hijos.length, columnas: new Set(hijos.map((h) => Math.round(h.getBoundingClientRect().left))).size, alto: Math.round(banda.getBoundingClientRect().height),
            banda: `${banda.className} ‹ ${banda.parentElement?.className ?? ""}`.slice(0, 120) };
        })
        .filter((banda) => banda.casillas >= 3), hash));
    }
    await demo.close();
  }
  record("phone-figure-band-not-a-column",
    bandas.length > 0 && bandas.every((banda) => banda.columnas >= 2),
    bandas.length ? bandas : "Ninguna banda de tres o más cifras en el recorrido: la regla no midió nada.");
  await context.close();
}

/* Lo propio de la ruta EMPIEZA en la primera pantalla.
 *
 * En el teléfono se registra y se revisa; si para ver el primer movimiento
 * hay que pasar una pantalla entera de resúmenes, la ruta está hecha para la
 * laptop. Medido con el documento de prueba de la demo en #gastos/movimientos a
 * 402x874: el primer gasto empezaba en y=1065 —cabecera de cifras a una sola
 * columna, 412 px, y un grupo VACÍO de 210 px explicando con marca y párrafo
 * lo que su propio rótulo ya decía—. Los resúmenes pueden estar arriba; lo
 * que no pueden es empujar el dato fuera de la vista.
 *
 * Se mide el borde SUPERIOR, no la fila entera: que empiece a verse es el
 * umbral que decide si hay que desplazarse para saber que hay algo. */
{
  const { context, page } = await open(390);
  const fondos = [];
  /* Una sola ruta, y a propósito: la semilla de este gate abre el libro de la
     CASA, y ahí «#ingresos/movimientos» no es una ruta propia —redirige al
     resumen del hogar—, así que pedirle una fila daría un fallo que no es un
     defecto. */
  for (const ruta of ["#gastos/movimientos"]) {
    await enter(page, ruta);
    fondos.push(await page.evaluate((r) => {
      const fila = document.querySelector(".main-content .transaction-row");
      if (!fila) return { ruta: r, ausente: true };
      return { ruta: r, empiezaEn: Math.round(fila.getBoundingClientRect().top + window.scrollY), visor: window.innerHeight };
    }, ruta));
  }
  record("phone-first-record-above-fold",
    fondos.every((f) => f.ausente !== true && f.empiezaEn < f.visor), fondos);
  await context.close();
}

/* Un botón deshabilitado tiene que LEERSE, en los dos temas.
 *
 * El principal se atenuaba con `opacity(.55)` manteniendo su texto casi
 * blanco: en oscuro funciona y en claro dejaba blanco sobre blanco, o sea
 * una caja vacía donde debía decir «Entrar». Apareció en el simulador de
 * iOS, que arranca en tema claro, mientras las pruebas sembraban oscuro —
 * exactamente el punto ciego de mirar un solo tema. */
for (const tema of ["light", "dark"]) {
  const context = await browser.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true, colorScheme: tema });
  const page = await context.newPage();
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  await page.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const legible = await page.evaluate(() => {
    const boton = document.querySelector(".button-primary:disabled");
    if (!boton) return { sinBotonDeshabilitado: true };
    const cs = getComputedStyle(boton);
    const aRgb = (v) => v.match(/[\d.]+/g).slice(0, 3).map(Number);
    const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const fondo = (() => { let n = boton; while (n) { const c = getComputedStyle(n).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; n = n.parentElement; } return "rgb(255,255,255)"; })();
    const l1 = lum(aRgb(cs.color)), l2 = lum(aRgb(fondo));
    return { contraste: Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100, color: cs.color, fondo, texto: boton.textContent?.trim() };
  });
  record(`phone-disabled-primary-readable-${tema}`,
    legible.sinBotonDeshabilitado === true || legible.contraste >= 4.5, { tema, ...legible });
  await context.close();
}

/* La tarjeta activa llena su hueco, y el montón no queda pegado a un lado.
   Él lo vio en su teléfono antes que la sonda: «las tarjetas no se ven
   centradas». `width: var(--kit-card-track)` de `.money-card` la clavaba en
   300 px aunque su hueco diera 346, y el montón dejaba 50 px muertos a la
   derecha. Se mide la holgura A CADA LADO del montón visible, no del
   contenedor: es lo que el ojo lee como centrado. */
{
  const context = await browser.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  await sembrarSesion(context);
  const page = await context.newPage();
  /* Sin la demo cargada no hay tarjetas ni fechas que medir: el perfil nace
     vacío y las dos comprobaciones medirían la nada. */
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.waitForTimeout(900);
  // El visor vive en el kit desde el 2026-12-12 (Inicio de una sola página).
  await page.goto(`${baseUrl}/#lab`, { waitUntil: "networkidle" });
  await page.locator(".carousel-viewport").first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const monton = await page.evaluate(() => {
    const visor = document.querySelector(".carousel-viewport");
    const activa = document.querySelector('.carousel-card[aria-hidden="false"]');
    if (!visor || !activa) return { ausente: true };
    const v = visor.getBoundingClientRect(), a = activa.getBoundingClientRect();
    /* Se mide la ACTIVA contra su visor, no el montón entero: las vecinas
       asoman a los dos lados y cuántas se ven depende del índice en que esté
       el carrusel, así que un check sobre el montón mide otra cosa en cada
       corrida. El defecto era que la activa NO usaba su hueco: 300 px de 370
       con `width: var(--kit-card-track)` clavado. */
    return { holguraIzq: Math.round(a.left - v.left), holguraDer: Math.round(v.right - a.right),
      anchoActiva: Math.round(a.width), anchoVisor: Math.round(v.width),
      usoDelHueco: Math.round((a.width / v.width) * 100) };
  });
  record("phone-the-active-card-fills-its-slot",
    monton.ausente !== true && monton.usoDelHueco >= 90,
    monton);

  /* Tarjetas (2026-09-26): «Próximas fechas» se volvió una franja del ciclo y
     una fila por tarjeta. En el teléfono, el nombre de la tarjeta no puede
     montarse sobre su monto ni la fila salirse de su tarjeta. */
  await enter(page, "#credito/resumen");
  const filasTarjeta = await page.evaluate(() => {
    const filas = [...document.querySelectorAll(".cards-row")];
    if (!filas.length) return { ausente: true };
    const r = (n) => n.getBoundingClientRect();
    return filas.map((fila) => {
      const nombre = r(fila.querySelector(".cards-row-name"));
      const cifra = r(fila.querySelector(".cards-row-figure"));
      const caja = r(fila.closest(".cards-rows"));
      /* Desde el 2026-12-23 la cifra va debajo del nombre, a lo ancho: también vale. */
      return { holgura: Math.round(cifra.left - nombre.right), debajo: cifra.top >= nombre.bottom, dentro: cifra.right <= caja.right + 0.5 };
    });
  });
  record("phone-card-rows-keep-name-and-figure-apart",
    Array.isArray(filasTarjeta) && filasTarjeta.every((f) => (f.holgura >= 8 || f.debajo) && f.dentro),
    filasTarjeta);
  await context.close();
}

/* Ningún control deja vivo el doble toque de Safari, que amplía en vez de
   pulsar. Él, 2026-09-22: «voy a algún botón y hace zoom out o zoom in y
   termino con la app recortada o con márgenes». Medido antes de repararlo:
   entre 19 y 37 controles por ruta en `touch-action: auto`. Y ningún campo
   por debajo de 16 px, así que el doble toque era la única causa en pie.
   Se comprueba también que el PELLIZCO sigue permitido: apagar el zoom
   entero sería quitarle la lupa a quien la necesita. */
{
  const context = await browser.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true });
  await sembrarSesion(context);
  const page = await context.newPage();
  const sueltos = [];
  for (const ruta of ["#inicio/tarjetas", "#gastos/movimientos", "#cuentas/medios", "#credito/resumen", "#settings/perfiles"]) {
    await enter(page, ruta);
    sueltos.push(await page.evaluate((r) => {
      const controles = [...document.querySelectorAll("button, [role='button'], [role='switch'], [role='radio'], [role='tab'], a")]
        .filter((n) => n.getBoundingClientRect().height > 0);
      const sin = controles.filter((n) => !/manipulation|none|pan-/.test(getComputedStyle(n).touchAction));
      return { ruta: r, controles: controles.length, sin: sin.length };
    }, ruta));
  }
  const pellizco = await page.evaluate(() => {
    const meta = document.querySelector('meta[name="viewport"]')?.getAttribute("content") ?? "";
    return !/user-scalable\s*=\s*no/.test(meta) && !/maximum-scale\s*=\s*1/.test(meta);
  });
  /* Y ningún campo enfocable baja de 16 px, que es el umbral EXACTO al que
     Safari de iOS amplía la página al enfocar — y ahí se queda. Él lo vio
     antes que nadie: «aprieto un botón y hace zoom in, termino con la app
     recortada o con márgenes». Medido en el diálogo de movimiento, que es
     donde escribe: la descripción a 15 px y los `select` a 13. */
  await enter(page, "#gastos/movimientos");
  await page.getByRole("button", { name: "Añadir movimiento" }).click(); // en el teléfono el «+» flotante reemplaza a «Añadir gasto»
  await page.waitForTimeout(500);
  const campos = await page.evaluate(() => [...document.querySelectorAll("input, select, textarea, [contenteditable='true']")]
    .filter((n) => n.getBoundingClientRect().height > 0)
    .map((n) => ({ px: parseFloat(getComputedStyle(n).fontSize),
      etq: (n.getAttribute("aria-label") ?? n.getAttribute("placeholder") ?? n.id ?? n.tagName).slice(0, 30) })));
  record("phone-no-field-triggers-the-focus-zoom",
    campos.length > 3 && campos.every((c) => c.px >= 16),
    { campos: campos.length, chicos: campos.filter((c) => c.px < 16) });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  record("phone-no-control-keeps-the-double-tap-zoom",
    sueltos.every((s) => s.controles > 0 && s.sin === 0) && pellizco,
    { sueltos, pellizco });
  await context.close();
}

record("phone-runtime-errors", runtimeErrors.length === 0, runtimeErrors);

await browser.close();
const failed = checks.filter((check) => !check.passed);
console.log(JSON.stringify({ result: failed.length ? "failed" : "passed", checks }, null, 2));
if (failed.length) process.exit(1);
