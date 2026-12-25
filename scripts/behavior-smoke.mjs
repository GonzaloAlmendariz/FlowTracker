#!/usr/bin/env node

import { chromium } from "./lib/navegador.mjs";
import { formularioEntero } from "./lib/formulario-entero.mjs";
import fs from "node:fs";
import { fijarFecha, sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] || "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
await fijarFecha(context);
await sembrarSesion(context);
const page = await context.newPage();
const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed: Boolean(passed), evidence });

/* Ningún diálogo se queda abierto para el check siguiente.
 *
 * Un guardado que tarda un poco más deja el diálogo en pantalla, y su velo
 * —`.dialog-backdrop`— intercepta el primer clic del check que viene detrás:
 * el gate moría con un `fatal` a los trece checks de ochenta y nueve. Una
 * intermitencia se llevaba por delante los setenta y seis restantes, que es
 * mucho peor que el fallo que la causó. Se espera a que se cierre solo y, si
 * no, se cierra: un gate tiene que fallar UN check, no todos. */
const sinDialogo = async () => {
  /* Por rol, no por selector: el cajón de navegación vive montado bajo
     aria-hidden y `[role="dialog"]` lo contaba como abierto. Cada llamada
     esperaba 8 s + Escape + 4 s, y el aviso «Gasto agregado» (5.2 s) ya se
     había ido cuando la prueba lo buscaba. */
  const dialogo = page.getByRole("dialog");
  await dialogo.waitFor({ state: "detached", timeout: 8000 }).catch(() => {});
  if (await dialogo.count() > 0) {
    await page.keyboard.press("Escape");
    await dialogo.waitFor({ state: "detached", timeout: 4000 }).catch(() => {});
  }
};

/* Las rutas que recorre el barrido de texto. Se escriben aquí y no se leen
   del DOM a propósito: una lista que se descubre sola se queda corta en
   silencio cuando una pestaña deja de pintarse, que es como un gate se vuelve
   verde sobre lo poco que alcanzó a mirar. */
const RUTAS_DEL_BARRIDO = [
  "inicio/tarjetas", "inicio/calendario", "ingresos/movimientos", "ingresos/categorias", "ingresos/recurrentes",
  "gastos/movimientos", "gastos/categorias", "gastos/presupuesto", "gastos/recurrentes",
  "cuentas/resumen", "cuentas/movimientos", "cuentas/medios",
  "credito/resumen", "credito/compromisos", "credito/prestamos", "metas",
  "analisis/indicadores", "analisis/tendencias", "analisis/ingresos-margen", "analisis/patrones-gasto",
  "analisis/actividad-compras", "analisis/ritmo-fechas", "analisis/credito-metas", "analisis/plan", "analisis/reportes",
  "settings/perfiles", "settings/iphone", "settings/moneda", "settings/avisos", "settings/apariencia"
];

const readActive = () => page.evaluate(() => {
  const registry = JSON.parse(localStorage.getItem("flowtracker.v3.registry") || "null");
  const document = registry
    ? JSON.parse(localStorage.getItem(`flowtracker.v3.profile.${registry.activeProfileId}`) || "null")
    : null;
  return { registry, document };
});

try {
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  const demo = await readActive();
  record(
    "v3-demo-fixture",
    demo.registry?.schemaVersion === 3 && demo.document?.meta?.schemaVersion === 3 && demo.document.movements.length > 20,
    { registryVersion: demo.registry?.schemaVersion, documentVersion: demo.document?.meta?.schemaVersion, movements: demo.document?.movements?.length }
  );

  /* Ninguna cifra de dinero se imprime con MEDIO centavo.
     Dos formateadores compactos recortaban a un decimal y S/ 6.70 salía
     «S/ 6.7»: en las celdas del calendario y en el centro de las donas de
     composición. Un eje puede abreviar porque es una escala; una cifra no.
     La celda del calendario sigue compactando —caben unos 50 px— pero a
     soles enteros, y el importe exacto vive en su nombre accesible y en la
     lectura del día. Se barre sobre las rutas con dinero a la vista. */
  /* Ajustes › Moneda entra en la lista porque el tipo de cambio se
     escribe con el prefijo «S/ » y se leía «S/ 3.7»: la regla del medio
     centavo no lo vio durante un tick entero sólo porque esa ruta no estaba
     en el recorrido. Un barrido vale lo que vale su lista de rutas. */
  const RUTAS_CON_DINERO = ["inicio/tarjetas", "inicio/calendario", "gastos/movimientos", "cuentas/resumen",
    "credito/resumen", "credito/compromisos", "analisis/tendencias", "analisis/patrones-gasto", "analisis/reportes",
    "settings/moneda"];
  const medioCentavo = [];
  for (const ruta of RUTAS_CON_DINERO) {
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    const hallados = await page.evaluate(() => {
      const out = new Set();
      for (const n of document.querySelectorAll(".main-content *")) {
        if (n.children.length) continue;
        const t = (n.textContent ?? "").trim();
        /* Un decimal seguido de «mil» NO es un centavo recortado: es
           notación de magnitud, declarada y legible —«S/ 6.8 mil»—, y la
           celda del calendario la usa a propósito. Lo que se persigue es el
           medio centavo que se hace pasar por cifra exacta. */
        if (/(S\/|USD)\s*[\d.,]*\d[.,]\d(?!\d)(?!\s*(mil|millon|M\b|K\b))/i.test(t)) out.add(t.slice(0, 40));
      }
      return [...out];
    });
    for (const texto of hallados) medioCentavo.push({ ruta, texto });
  }
  /* Y otra vez con un importe PEQUEÑO Y CON CENTAVOS.
     Con las cifras de la demo, que están en miles, el centro de las donas
     nunca llega a mostrar un decimal: el mutante que le devuelve el formato
     de los ejes pasaba en verde. Se deja un único gasto de S/ 6.70 —el
     importe real que destapó esto en el libro de Gonzalo— y se vuelve a
     barrer. El documento se devuelve intacto. */
  const claveCentavos = await page.evaluate(() => "flowtracker.v3.profile." + JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId);
  const libroCentavos = await page.evaluate((clave) => localStorage.getItem(clave), claveCentavos);
  await page.evaluate((clave) => {
    const doc = JSON.parse(localStorage.getItem(clave));
    let visto = false;
    doc.movements = doc.movements.filter((m) => {
      if (m.deletedAt != null) return false;
      if (m.kind !== "expense") return true;
      if (visto) return false;
      visto = true;
      m.amountMinor = 670;
      m.paymentMethod = "debit";
      /* Fechado HOY a propósito: con la fecha que traía, el gasto caía en un
         mes anterior, el mes visible se quedaba sin composición y la dona
         —que es justo lo que se quiere mirar— no llegaba a dibujarse. Un
         barrido sobre una pantalla que no se pintó no comprueba nada. */
      m.date = new Date().toISOString().slice(0, 10);
      return true;
    });
    localStorage.setItem(clave, JSON.stringify(doc));
  }, claveCentavos);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  for (const ruta of RUTAS_CON_DINERO) {
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    const hallados = await page.evaluate(() => {
      const out = new Set();
      for (const n of document.querySelectorAll(".main-content *")) {
        if (n.children.length) continue;
        const t = (n.textContent ?? "").trim();
        if (/(S\/|USD)\s*[\d.,]*\d[.,]\d(?!\d)(?!\s*(mil|millon|M\b|K\b))/i.test(t)) out.add(t.slice(0, 40));
      }
      return [...out];
    });
    for (const texto of hallados) medioCentavo.push({ libro: "un gasto de S/ 6.70", ruta, texto });
  }
  await page.evaluate(([clave, original]) => localStorage.setItem(clave, original), [claveCentavos, libroCentavos]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  record("money-never-shows-half-a-cent", medioCentavo.length === 0,
    medioCentavo.length ? medioCentavo.slice(0, 8) : `Ninguna cifra con un solo decimal en ${RUTAS_CON_DINERO.length} rutas, con el libro completo y con un gasto de S/ 6.70.`);

  /* Inicio › Resumen tras el Revamp: carrusel de tarjetas y cuentas, cifras del
     ciclo, dos lecturas (ingresos frente a gastos, patrimonio) y las listas de
     tarjetas y cuentas. Presupuesto y actividad reciente viven en Plan y
     Movimientos. */
  await page.goto(`${baseUrl}/#inicio`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !document.querySelector(".chart-loading"), null, { timeout: 8_000 }).catch(() => {});
  const homeArchitecture = await page.evaluate(() => {
    const titles = [...document.querySelectorAll("main .domain-panel")].map((panel) => panel.querySelector("h2, h3")?.textContent?.trim() ?? "");
    return {
      route: window.location.hash,
      carousels: document.querySelectorAll("main .card-carousel").length,
      summaryStats: document.querySelectorAll("main .summary-stats").length,
      scopeSelect: document.querySelectorAll('main [aria-label="Ver una cuenta o tarjeta"]').length,
      titles,
      selectedHomeTabs: document.querySelectorAll('[role="tab"][aria-selected="true"]').length
    };
  });
  /* Inicio de una sola página (Gonzalo, 2026-12-12): sin visor ni
     subpestañas; un selector de cuenta arriba y el tablero del ciclo. Las
     lecturas (patrimonio, ingresos frente a gastos) viven en Análisis. */
  record("home-executive-architecture", homeArchitecture.route === "#inicio/resumen"
    && homeArchitecture.carousels === 0
    && homeArchitecture.summaryStats === 0
    && homeArchitecture.scopeSelect === 1
    && ["Por categoría", "Próximos pagos", "Últimos movimientos"].every((title) => homeArchitecture.titles.includes(title))
    && !homeArchitecture.titles.includes("Evolución del patrimonio"), homeArchitecture);
  await page.locator(".riel-buscar").click();
  await page.getByRole("option", { name: "Buscar movimientos" }).click();
  await page.waitForURL(/#movimientos\/todos$/);
  const search = page.locator("#transaction-search");
  await page.waitForFunction(() => document.activeElement?.id === "transaction-search", null, { timeout: 3_000 }).catch(() => {});
  record("expense-search-focus", await search.evaluate((node) => node === document.activeElement), "La acción global abre Movimientos y enfoca el buscador real.");

  /* Sin tilde ni eñe, y un movimiento del ciclo visible: «Café camino al
     trabajo» está fechado 15 días atrás y, según el día del mes, caía en el
     ciclo anterior y la prueba fallaba por el calendario, no por la app. */
  await search.fill("cumpleanos");
  await page.getByText("Regalo de cumpleaños", { exact: true }).waitFor();
  // Movimientos es una sola lista (ADR-0011): el filtro recorta esa lista y el
  // resumen dice «N de M».
  const accentRows = await page.locator("#movements-panel .transaction-row").count();
  record(
    "expense-search-accent",
    accentRows === 1 && await page.locator("#movements-search-summary").getByText(/^1 de /).count() === 1,
    { rows: accentRows, summary: await page.locator("#movements-search-summary").textContent() }
  );

  await search.fill("plin");
  await page.getByText("Taxi de regreso", { exact: true }).waitFor();
  record("expense-search-medium", await page.locator("#movements-panel .transaction-row").count() === 1, "La búsqueda incluye el medio de pago, no sólo la descripción.");

  await page.getByRole("button", { name: "Limpiar búsqueda" }).click();
  const allRows = await page.locator("#movements-panel .transaction-row").count();
  record("expense-search-clear", await search.inputValue() === "" && allRows > 1
    && await page.locator("#movements-search-summary").getByText(/^\d+ movimientos?/).count() === 1,
    { allRows, note: "Al limpiar vuelve la lista entera del ciclo con su resumen." });

  await page.getByRole("button", { name: /Añadir movimiento/ }).click();
  await formularioEntero(page);
  const dialog = page.getByRole("dialog");
  const movementDescription = dialog.getByPlaceholder("Ej. mercado semanal");
  await movementDescription.evaluate((node) => { node.dataset.stabilityProbe = "mounted"; });
  // Medir cuando la entrada terminó: a media animación la escala es 0.98.
  await page.waitForFunction(() => { const surface = document.querySelector(".movement-dialog"); return surface && ["none", "matrix(1, 0, 0, 1, 0, 0)"].includes(getComputedStyle(surface).transform); }, null, { timeout: 3_000 }).catch(() => {});
  const movementGeometryBeforeTyping = await page.evaluate(() => {
    const surface = document.querySelector(".movement-dialog");
    const body = document.querySelector(".dialog-body");
    const actions = document.querySelector(".dialog-actions");
    const rect = surface?.getBoundingClientRect();
    return {
      top: rect?.top ?? -1,
      height: rect?.height ?? -1,
      transform: surface ? getComputedStyle(surface).transform : "missing",
      surfaceOverflow: surface ? getComputedStyle(surface).overflowY : "missing",
      bodyOverflow: body ? getComputedStyle(body).overflowY : "missing",
      actionsBottom: actions?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY,
      viewportHeight: window.innerHeight
    };
  });
  await movementDescription.pressSequentially("Mercado", { delay: 18 });
  const movementGeometryAfterTyping = await page.evaluate(() => {
    const surface = document.querySelector(".movement-dialog");
    const input = document.querySelector('input[placeholder="Ej. mercado semanal"]');
    const rect = surface?.getBoundingClientRect();
    return {
      top: rect?.top ?? -1,
      height: rect?.height ?? -1,
      active: document.activeElement === input,
      probe: input?.getAttribute("data-stability-probe"),
      // El cajón de navegación vive montado bajo aria-hidden: no es un diálogo abierto.
      dialogs: [...document.querySelectorAll('[role="dialog"]')].filter((node) => !node.closest('[aria-hidden="true"], [inert]')).length
    };
  });
  record(
    "movement-dialog-typing-stability",
    ["none", "matrix(1, 0, 0, 1, 0, 0)"].includes(movementGeometryBeforeTyping.transform)
      && movementGeometryBeforeTyping.surfaceOverflow === "hidden"
      && movementGeometryBeforeTyping.bodyOverflow === "auto"
      && movementGeometryBeforeTyping.actionsBottom <= movementGeometryBeforeTyping.viewportHeight
      && Math.abs(movementGeometryAfterTyping.top - movementGeometryBeforeTyping.top) < 0.25
      && Math.abs(movementGeometryAfterTyping.height - movementGeometryBeforeTyping.height) < 0.25
      && movementGeometryAfterTyping.active
      && movementGeometryAfterTyping.probe === "mounted"
      && movementGeometryAfterTyping.dialogs === 1,
    { before: movementGeometryBeforeTyping, after: movementGeometryAfterTyping }
  );
  const initialCategoryGroup = dialog.locator('.category-group-grid [role="radio"][aria-checked="true"]');
  const initialCategoryGroupLabel = await initialCategoryGroup.getAttribute("aria-label");
  await dialog.getByRole("radio", { name: /^Estilo de vida,/ }).click();
  const categoryTransition = await page.evaluate(() => {
    const panel = document.querySelector(".subcategory-panel");
    const animations = panel?.getAnimations().map((animation) => Number(animation.effect?.getComputedTiming().duration ?? 0)) ?? [];
    return {
      group: panel?.getAttribute("data-category-group"),
      mode: panel?.getAttribute("data-transition"),
      options: [...document.querySelectorAll('.subcategory-grid [role="radio"]')].map((node) => node.textContent?.trim()),
      selected: document.querySelectorAll('.subcategory-grid [role="radio"][aria-checked="true"]').length,
      animationCount: animations.length,
      maxDuration: Math.max(0, ...animations)
    };
  });
  record(
    "movement-category-hierarchy",
    initialCategoryGroupLabel?.startsWith("Esenciales,")
      && categoryTransition.group === "g-lifestyle"
      && categoryTransition.mode === "pointer"
      && categoryTransition.options.length === 2
      && categoryTransition.options.some((label) => label?.includes("Tiempo libre"))
      && categoryTransition.options.some((label) => label?.includes("Regalos"))
      && categoryTransition.selected === 0
      && categoryTransition.animationCount > 0
      && categoryTransition.maxDuration <= 220,
    { initialCategoryGroupLabel, ...categoryTransition }
  );
  await dialog.getByRole("radio", { name: /^Esenciales,/ }).click();
  await movementDescription.fill("Compra de prueba automatizada");
  await dialog.getByLabel("Monto en soles").fill("123.45");
  await dialog.getByRole("radio", { name: "Transporte", exact: true }).click();
  await dialog.getByRole("button", { name: "Guardar gasto" }).click();
  await sinDialogo();
  await page.waitForTimeout(150);
  const created = await readActive();
  const createdMovements = created.document.movements.filter((movement) => movement.note === "Compra de prueba automatizada");
  if (createdMovements.length !== 1) {
    const debug = {
      dialogs: await page.getByRole("dialog").count(),
      alerts: await page.getByRole("alert").allTextContents(),
      statuses: await page.getByRole("status").allTextContents()
    };
    throw new Error(`No se persistió el gasto de prueba: ${JSON.stringify(debug)}`);
  }
  await page.getByRole("status").filter({ hasText: "Gasto guardado" }).first().waitFor({ timeout: 3_000 }).catch(() => {});
  record(
    "movement-create-v3",
    createdMovements[0].kind === "expense" && createdMovements[0].amountMinor === 12345 && createdMovements[0].categoryId === "transport" && await page.getByRole("status").filter({ hasText: "Gasto guardado" }).count() === 1,
    { ...createdMovements[0], statuses: await page.getByRole("status").allTextContents() }
  );

  // Cuotas sin intereses: the common promo here. The quotas must add up to exactly the
  // purchase price, bill one per statement, and surface in Crédito › Compromisos.
  await page.getByRole("button", { name: /Añadir movimiento/ }).click();
  await formularioEntero(page);
  const planDialog = page.getByRole("dialog");
  await planDialog.getByPlaceholder("Ej. mercado semanal").fill("Televisor en cuotas");
  await planDialog.getByLabel("Monto en soles").fill("1200");
  await planDialog.getByRole("combobox", { name: "Pagado con" }).click();
  await page.getByRole("option", { name: /Visa Signature/ }).first().click();
  await planDialog.getByRole("combobox", { name: "Número de cuotas" }).click();
  await page.getByRole("option", { name: "12 cuotas", exact: true }).click();
  const interestFieldVisible = await planDialog.getByLabel("Interés total del financiamiento en cuotas").count() === 1;
  await planDialog.getByRole("radio", { name: /^Esenciales,/ }).click();
  await planDialog.getByRole("radio", { name: "Transporte", exact: true }).click();
  await planDialog.getByRole("button", { name: "Guardar gasto" }).click();
  await sinDialogo();
  await page.waitForTimeout(150);
  const withPlan = await readActive();
  const planMovement = withPlan.document.movements.find((movement) => movement.note === "Televisor en cuotas");
  record(
    "movement-create-interest-free-installments",
    interestFieldVisible
      && planMovement?.installments?.count === 12
      // Left empty on purpose: no interest is invented for a sin-intereses plan.
      && planMovement?.installments?.interestMinor === undefined
      && planMovement?.amountMinor === 120000,
    { interestFieldVisible, installments: planMovement?.installments, amountMinor: planMovement?.amountMinor }
  );

  /* La deuda con la que empezó una tarjeta se podía escribir al crearla y
     nunca más. Es el dato que uno afina —separar una compra en cuotas,
     cuadrar con el estado del banco— y su FECHA es la que decide en qué
     estado de cuenta cae, que era justo lo que no se podía declarar. */
  /* Clasificar es parte de registrar. Gonzalo: «mientras registro un gasto o
     ingreso no me permite editar las categorías» — había que salir a otra
     pantalla y perder lo escrito. Se comprueba el acto completo: crear desde
     el diálogo, que quede SELECCIONADA, y que el gasto se guarde con ella. */
  await page.goto(`${baseUrl}/#gastos/movimientos`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Añadir movimiento|Gasto Dinero que sale/ }).first().click();
  await formularioEntero(page);
  const dialogo = page.getByRole("dialog");
  await dialogo.getByPlaceholder("Ej. mercado semanal").fill("Comida de la gata");
  await dialogo.getByLabel("Monto en soles").fill("42.50");
  await dialogo.getByRole("button", { name: "Nueva subcategoría", exact: true }).click();
  await dialogo.getByLabel("Nombre de la subcategoría nueva").fill("Mascota");
  await dialogo.getByRole("button", { name: "Crear", exact: true }).click();
  await page.waitForTimeout(300);
  const reciencreada = await page.evaluate(() => {
    const elegida = [...document.querySelectorAll('.subcategory-grid button[role="radio"]')].find((b) => b.getAttribute("aria-checked") === "true");
    return { seleccionada: elegida?.textContent?.trim(), sigueElFormulario: Boolean(document.querySelector('[role="dialog"]')) };
  });
  await dialogo.getByRole("button", { name: /Guardar gasto/ }).click();
  await sinDialogo();
  /* Se espera al HECHO, no a que el diálogo se vaya: `sinDialogo` lo cierra si
     hace falta, y entonces cerrarlo y guardarlo se confunden. Sin esto el
     check fallaba una de cada seis corridas leyendo un libro que todavía no
     tenía el movimiento. */
  await page.waitForFunction(() => {
    const registro = JSON.parse(localStorage.getItem("flowtracker.v3.registry"));
    const doc = JSON.parse(localStorage.getItem(`flowtracker.v3.profile.${registro.activeProfileId}`));
    return doc.movements.some((m) => m.note === "Comida de la gata");
  }, { timeout: 6000 }).catch(() => {});
  const guardado = await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem(`flowtracker.v3.profile.${JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId}`));
    const cat = doc.categories.find((c) => c.name === "Mascota");
    const mov = doc.movements.find((m) => m.note === "Comida de la gata");
    return { categoriaCreada: Boolean(cat), movimientoUsaLaNueva: Boolean(cat && mov && mov.categoryId === cat.id) };
  });
  record("expense-dialog-creates-its-own-category",
    reciencreada.seleccionada?.includes("Mascota") && reciencreada.sigueElFormulario && guardado.movimientoUsaLaNueva,
    { ...reciencreada, ...guardado });

  /* Y la taxonomía dice SI CADA SUBCATEGORÍA SE USA, no de qué tipo es.
     Con el libro de prueba de la demo, las nueve filas de #gastos/categorias
     repetían «Subcategoría de gasto» en su única línea secundaria: un texto
     constante donde cabía el hecho que decide qué se puede hacer con ella
     —retirarla exige no tener movimientos, y sólo se descubría intentándolo—.
     Se comprueba con la subcategoría que el paso anterior acaba de estrenar:
     «Mascota» tiene exactamente un movimiento, y la línea VARÍA entre filas
     (un texto constante volvería a pasar una aserción que sólo mirase una). */
  /* LAS DOS taxonomías, gastos e ingresos, en el mismo check.
     Gastos se reparó primero y la de ingresos se quedó con «Categoría de
     ingreso» repetido en todas sus filas durante varios ticks: dos
     pantallas simétricas y un solo arreglo. Comprobarlas juntas es lo que
     impide que vuelvan a separarse. */
  const leerTaxonomia = async (ruta, selector) => {
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    return page.evaluate((sel) => {
      const filas = [...document.querySelectorAll(sel)].map((fila) => ({
        nombre: fila.querySelector("strong")?.textContent?.trim(),
        dice: fila.querySelector("div > span")?.textContent?.trim()
      }));
      return { filas, distintos: [...new Set(filas.map((f) => f.dice))].length };
    }, selector);
  };
  /* La pantalla de recurrentes no promete que la app postee sola.
     «REGLAS ACTIVAS · Se repiten sin que las registres» decía justo eso, y
     el producto NO lo hace: `materializeDueRecurringExpenses` existe y está
     probada, pero no la llama nadie. Dos paneles más abajo, la misma
     pantalla ofrece un botón «Registrar este gasto» y avisa de que «la app
     no te avisa por su cuenta si está cerrada». Se exige que la casilla no
     prometa automatismo mientras exista ese botón. */
  /* Elegir el medio MUEVE la cuenta a la que ese medio declara.
     Cuentas › Medios existe para que «Yape sale de mi cuenta BCP» sea un
     dato y no una suposición; `instrumentAccount` resolvía esa relación,
     estaba probada y no la llamaba ninguna pantalla. Al registrar, el
     diálogo pedía la cuenta aparte y el rótulo decía que el medio era
     «independiente de la cuenta»: el dato no alcanzaba al único acto para
     el que se declaró. Se comprueban los DOS lados — con cuenta declarada
     la mueve, sin ella no toca nada. */
  await page.goto(`${baseUrl}/#gastos/movimientos`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const medioDeclarado = await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem(`flowtracker.v3.profile.${JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId}`));
    const vivos = (doc.paymentInstruments ?? []).filter((i) => i.deletedAt == null && !i.archived);
    const con = vivos.find((i) => i.accountId && doc.accounts.some((a) => a.id === i.accountId && a.deletedAt == null));
    const sin = vivos.find((i) => !i.accountId);
    return { con: con && { nombre: con.name, cuenta: doc.accounts.find((a) => a.id === con.accountId)?.name }, sin: sin?.name };
  });
  let medioMueveCuenta = { saltado: "el libro no tiene un medio con cuenta declarada" };
  if (medioDeclarado.con) {
    await page.getByRole("button", { name: /Añadir movimiento|Gasto Dinero que sale/ }).first().click();
    await formularioEntero(page);
    await page.waitForTimeout(300);
    const cuentaElegida = () => page.evaluate(() => document.querySelector('[role="dialog"] [aria-label="Pagado con"]')?.textContent?.trim() ?? "");
    /* Primero se elige OTRA cuenta a mano. Sin esto, la cuenta ya era la que
       el medio declara y el check pasaba sin comprobar nada: no distinguía
       «la movió» de «ya estaba». */
    await page.getByRole("dialog").getByLabel("Pagado con").click();
    await page.waitForTimeout(200);
    /* Se pulsa la opción en el DOM y no por nombre accesible: el rótulo
       lleva emoji, banco y moneda pegados —«🌿Ahorros Meta · Interbank ·
       PEN»— y la coincidencia exacta por nombre no la encuentra. */
    const otra = await page.evaluate((cuenta) => {
      const opcion = [...document.querySelectorAll('[role="option"]')]
        .find((o) => !o.textContent.includes(cuenta) && !/Visa|Master|Tarjeta|Amex|American/i.test(o.textContent));
      if (!opcion) return null;
      opcion.click();
      return opcion.textContent.trim();
    }, medioDeclarado.con.cuenta);
    if (!otra) await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    const antes = await cuentaElegida();
    /* El medio vive bajo «Más detalles» desde el registro rápido (2026-12-12). */
    const masDetalles = page.getByRole("dialog").getByRole("button", { name: /^Más detalles/ });
    if (await masDetalles.count()) await masDetalles.click();
    await page.getByRole("dialog").getByLabel("Medio de pago").click();
    await page.waitForTimeout(200);
    await page.evaluate((nombre) => [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes(nombre))?.click(), medioDeclarado.con.nombre);
    await page.waitForTimeout(300);
    const conCuenta = await cuentaElegida();
    let sinCuenta = null;
    if (medioDeclarado.sin) {
      await page.getByRole("dialog").getByLabel("Medio de pago").click();
      await page.waitForTimeout(200);
      await page.evaluate((nombre) => [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.trim() === nombre)?.click(), medioDeclarado.sin);
      await page.waitForTimeout(300);
      sinCuenta = await cuentaElegida();
    }
    await page.getByRole("dialog").getByRole("button", { name: /Cerrar|Cancelar/ }).first().click().catch(() => {});
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(300);
    medioMueveCuenta = { antes, conCuenta, sinCuenta, ...medioDeclarado };
  }
  record("payment-medium-picks-the-account-it-declares",
    Boolean(medioDeclarado.con)
      && medioMueveCuenta.antes !== medioMueveCuenta.conCuenta
      && medioMueveCuenta.conCuenta?.includes(medioDeclarado.con.cuenta)
      && (medioMueveCuenta.sinCuenta == null || medioMueveCuenta.sinCuenta === medioMueveCuenta.conCuenta),
    medioMueveCuenta);

  // Los fijos viven en Plan › Fijos; desde 2026-12-12 su única casilla es «Gastos fijos al mes»
  // (las de conteo se retiraron: decían un número suelto).
  await page.goto(`${baseUrl}/#plan/fijos`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const recurrentes = await page.evaluate(() => {
    const tile = [...document.querySelectorAll(".kpi-tile")].find((t) => /fijos al mes|fijos registrados|Reglas activas/i.test(t.querySelector(".kpi-label")?.textContent ?? ""));
    const cuerpo = document.querySelector(".main-content")?.innerText ?? "";
    return {
      detalle: tile?.querySelector(".kpi-detail")?.textContent?.trim(),
      hayBotonDeRegistro: /Registrar este gasto/.test(cuerpo),
      avisaQueNoAvisa: /no te avisa por su cuenta/.test(cuerpo)
    };
  });
  record("recurrences-do-not-promise-auto-posting",
    Boolean(recurrentes.detalle)
      && !/sin que las registres|solas?\b|autom[áa]tic/i.test(recurrentes.detalle)
      && recurrentes.avisaQueNoAvisa !== undefined,
    recurrentes);

  /* Categorías (2026-09-26): la categoría es una ficha de su grupo; su hoja
     dice cuántos movimientos la usan antes de renombrarla o retirarla. */
  /* Desde 2026-12-12 las fuentes de ingreso usan el mismo editor que las
     categorías: fichas, y su hoja dice cuántos movimientos la usan. */
  await page.goto(`${baseUrl}/#categorias`, { waitUntil: "networkidle" });
  const fuentes = { filas: [], distintos: 0 };
  for (const chip of await page.locator(".source-taxonomy .source-chip").all()) {
    await chip.click();
    const dice = await page.locator(".source-editor-form .category-usage").textContent({ timeout: 4_000 }).then((t) => t?.trim(), () => undefined);
    fuentes.filas.push({ nombre: (await chip.textContent())?.trim(), dice });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
  }
  fuentes.distintos = new Set(fuentes.filas.map((f) => f.dice)).size;
  // Un cambio de hash no cierra el diálogo que dejó abierto la prueba anterior.
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".category-board-chips .category-fila").filter({ hasText: /(^|\s)Mascota/ }).first().click();
  const hojaMascota = page.getByRole("dialog", { name: "Mascota" });
  const mascota = await hojaMascota.locator(".category-usage").textContent({ timeout: 4_000 }).then((t) => t?.trim(), () => undefined);
  await page.keyboard.press("Escape");
  await sinDialogo();
  const declaraUso = (t) => t.filas.length > 0 && t.distintos > 1 && t.filas.every((f) => f.dice && /movimiento|Sin movimientos/.test(f.dice));
  record("taxonomy-row-declares-usage",
    mascota === "1 movimiento" && declaraUso(fuentes),
    { mascota, ingresos: { filas: fuentes.filas.length, distintos: fuentes.distintos, muestra: fuentes.filas.slice(0, 3) } });

  /* Y la casilla que CUENTA algo nombra lo que contó, en vez de listar
     ejemplos inventados. Tres decían «Sueldo, freelance, extras…»,
     «Billeteras, transferencias, efectivo…» y «Vehicular, hipotecario,
     personal…» justo debajo del número, o sea en el renglón donde caben los
     nombres reales: tenía forma de dato y era decorado. Se comprueba contra
     el documento, no contra un texto esperado — una lista inventada no puede
     casar con lo que el libro declara. */
  /* La casilla de fuentes de ingreso se fue con la vista vieja de Ingresos
     (Movimientos es una lista, ADR-0011). La regla sigue valiendo donde vive
     hoy una casilla de conteo con nombres: «Metas activas» en Plan › Metas. */
  await page.goto(`${baseUrl}/#plan/metas`, { waitUntil: "networkidle" });
  await page.waitForTimeout(300);
  const casillaFuentes = await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem(`flowtracker.v3.profile.${JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId}`));
    const tile = [...document.querySelectorAll(".kpi-tile")].find((t) => /Metas activas/i.test(t.innerText));
    return {
      detalle: tile?.querySelector(".kpi-detail")?.textContent?.trim(),
      declaradas: doc.savingsGoals.filter((g) => g.deletedAt == null && !g.archived).map((g) => g.name)
    };
  });
  const trozos = (casillaFuentes.detalle ?? "").split(" · ");
  record("count-tile-names-what-it-counts",
    Boolean(casillaFuentes.detalle) && casillaFuentes.declaradas.length > 0
      && trozos.every((trozo) => casillaFuentes.declaradas.includes(trozo) || /^\+\d+ más$/.test(trozo)),
    casillaFuentes);

  /* Una meta puede fijarse en MESES DE GASTOS, que es como se declara un
     fondo de emergencia. El modo vivía en el modelo y en `goalProgress`
     desde siempre, pero el formulario sólo sabía pedir un monto: el motor lo
     calculaba y nadie podía crear uno; la demo incluso trae una meta así
     sembrada, que ninguna persona habría podido declarar. Se comprueba el
     acto entero —la cifra
     derivada se enseña ANTES de guardar, y la meta guardada vale meses ×
     gasto medio— porque un objetivo que se mueve solo tiene que decir de
     dónde sale. */
  /* En «Costo de tu crédito», la cifra del encabezado DICE QUÉ ES.
     Iba desnuda bajo ese título, así que se leía como el costo, y es el
     saldo que quedaría revolviendo: con el libro de prueba de la demo las cuatro
     filas mostraban un número y debajo «Agrega la TEA… para ver cuánto
     cuesta financiarla», o sea la cifra arriba y la confesión de que el
     costo no se puede calcular abajo. Se exige el rótulo y que la
     instrucción de dónde declarar la tasa aparezca UNA vez, no una por
     fila. */
  /* La cobertura del saldo no se contradice consigo misma.
     En #analisis/indicadores, la casilla «Tu saldo cubre» se calculaba
     contra `averageMonthlyExpense`, que promedia sobre los meses CON datos
     —incluido el mes en curso—, mientras el panel de liquidez de la misma
     pantalla usaba una base que excluye el mes incompleto. Con el libro de prueba
     de la demo, un gasto de S/ 6.70 daba «92.9 meses · ≈ 2786 días» arriba y
     «Cobertura actual · Sin base» abajo. Se exige que las dos digan lo
     mismo: si una no tiene base, la otra tampoco anuncia una cifra. */
  /* Una cuenta avisa de los movimientos anteriores a su saldo inicial.
     `accountBalance` devuelve 0 antes del ancla —correcto: el saldo inicial
     ya resume lo de antes— pero entonces esos movimientos no salen en NINGÚN
     saldo fechado y la pantalla los sigue imprimiendo en su columna de
     ingresos. En el libro de prueba de la demo, con las tres cuentas ancladas al
     20 de setiembre y un ingreso del día 10, la tabla del día a día decía
     «10 sep · Ingresos S/ 500.00 · Saldo S/ 0.00». Se siembra el caso y se
     exige que la cuenta lo declare. */
  /* «Mayor» y «principal» son rankings, y un ranking necesita al menos dos
     cosas que ordenar. Con un solo gasto en el mes, Análisis › Gastos
     declaraba «HORA DE MAYOR GASTO 18:00» y «MEDIO PRINCIPAL Débito · 100%»
     a partir de esa única compra, mientras la casilla de al lado decía
     «MOVIMIENTOS DE GASTO 1». Se comprueban los DOS lados: con muchos
     movimientos las casillas rankean, y dejando uno solo se niegan. El
     documento se guarda y se devuelve intacto, para que los checks que
     vengan después no hereden un libro recortado. */
  /* Ninguna pantalla dice «1 días».
     Un conteo pegado a un sustantivo en plural es un descuido barato de
     cometer y caro de ver: aparece sólo cuando el número vale exactamente
     uno, que es justo el estado de quien recién empieza. Se recorrieron las
     27 rutas con el libro de prueba de la demo —que tiene un solo gasto, una sola
     compra, una sola regla— y salió UNO: «1 días con gasto» en Análisis ›
     Compras. El barrido queda aquí para que no vuelva a entrar otro.

     Se mide sobre el texto RENDERIZADO y no sobre el código: una plantilla
     puede estar bien escrita y el plural llegar desde otro sitio. */
  const PLURALES = "días|meses|movimientos|compras|cuotas|reglas|metas|fechas|cuentas|tarjetas|veces|ciclos|categorías|subcategorías|activas|eventos|indicadores|gastos|ingresos|préstamos|medios|billeteras|titulares";
  const barrerPlurales = async (etiqueta) => {
    const encontrados = [];
    for (const ruta of RUTAS_DEL_BARRIDO) {
      await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(300);
      const hallados = await page.evaluate((plurales) => {
        const re = new RegExp(`(?:^|[^\\d.,])1\\s+(${plurales})\\b`, "gi");
        const out = new Set();
        for (const n of document.querySelectorAll(".main-content *")) {
          if (n.children.length) continue;
          const t = (n.textContent ?? "").trim();
          re.lastIndex = 0;
          if (re.test(t)) out.add(t.slice(0, 60));
        }
        return [...out];
      }, PLURALES);
      for (const texto of hallados) encontrados.push({ libro: etiqueta, ruta, texto });
    }
    return encontrados;
  };

  /* El barrido corre DOS VECES, y la segunda es la que vale.
     Con la demo completa ningún conteo vale uno, así que el defecto era
     invisible: el mutante que devuelve «1 días con gasto» pasaba el gate en
     verde. Se recorta el libro a UN gasto y UN ingreso —el estado de quien
     recién empieza, y el estado real del libro de Gonzalo— y entonces todos
     los conteos valen uno a la vez. El documento se devuelve intacto. */
  const claveLibro = await page.evaluate(() => "flowtracker.v3.profile." + JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId);
  const libroIntacto = await page.evaluate((clave) => localStorage.getItem(clave), claveLibro);
  const conLibroLleno = await barrerPlurales("demo completa");
  await page.evaluate((clave) => {
    const doc = JSON.parse(localStorage.getItem(clave));
    const visto = { expense: false, income: false, transfer: false };
    doc.movements = doc.movements.filter((m) => {
      if (m.deletedAt != null) return false;
      if (visto[m.kind]) return false;
      visto[m.kind] = true;
      return true;
    });
    doc.recurringRules = (doc.recurringRules ?? []).slice(0, 1);
    doc.savingsGoals = (doc.savingsGoals ?? []).slice(0, 1);
    localStorage.setItem(clave, JSON.stringify(doc));
  }, claveLibro);
  /* RECARGAR, no navegar. Un `goto` a otro hash del mismo documento no
     recarga nada: el store sigue en memoria con el libro viejo y el barrido
     mide la demo completa creyendo que mide el libro recortado. Costó un
     mutante que sobrevivió dos veces seguidas. */
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const conUnoDeCada = await barrerPlurales("uno de cada");
  await page.evaluate(([clave, original]) => localStorage.setItem(clave, original), [claveLibro, libroIntacto]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const desacuerdos = [...conLibroLleno, ...conUnoDeCada];
  record("no-singular-count-with-plural-noun", desacuerdos.length === 0,
    desacuerdos.length ? desacuerdos.slice(0, 10) : `Ninguna concordancia rota en ${RUTAS_DEL_BARRIDO.length} rutas, con el libro lleno y recortado a uno de cada.`);

  /* Las casillas «Hora de mayor gasto» y «Medio principal» se fueron con la
     vista vieja de Análisis. Hoy lo dicen los titulares de las lecturas de
     Movimientos › Gastos, y la regla es la misma: sobre un solo gasto no se
     afirma una concentración. Se entra por el alias viejo, que sigue llevando
     a Movimientos › Gastos. */
  await page.goto(`${baseUrl}/#analisis/patrones-gasto`, { waitUntil: "networkidle" });
  const leerCasillas = async () => {
    /* Gastos muestra un grupo a la vez: la hora está en «Fechas» y el medio en «Compras». */
    const grupo = async (nombre) => { await page.locator(".readings-switch").getByRole("button", { name: nombre }).click(); await page.waitForTimeout(250); };
    await grupo("Fechas");
    const { hora } = await leerTitulares();
    await grupo("Compras");
    const { medio } = await leerTitulares();
    return { hora, medio };
  };
  const leerTitulares = async () => {
    await page.waitForFunction(() => !document.querySelector(".chart-loading"), null, { timeout: 8_000 }).catch(() => {});
    return page.evaluate(() => {
      const titular = (titulo) => {
        const panel = [...document.querySelectorAll(".domain-panel")].find((p) => p.querySelector("h2, h3")?.textContent?.trim() === titulo);
        return panel?.querySelector(".chart-conclusion, .reading-conclusion, p")?.textContent?.trim() ?? null;
      };
      return { hora: titular("Gasto por franja horaria"), medio: titular("Gasto por medio de pago") };
    });
  };
  const conVarios = await leerCasillas();
  const claveDoc = await page.evaluate(() => "flowtracker.v3.profile." + JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId);
  const docIntacto = await page.evaluate((clave) => localStorage.getItem(clave), claveDoc);
  await page.evaluate((clave) => {
    const doc = JSON.parse(localStorage.getItem(clave));
    let visto = false;
    doc.movements = doc.movements.filter((m) => {
      if (m.kind !== "expense" || m.deletedAt != null) return true;
      if (visto) return false;
      visto = true;
      return true;
    });
    localStorage.setItem(clave, JSON.stringify(doc));
  }, claveDoc);
  await page.reload({ waitUntil: "networkidle" });
  const conUno = await leerCasillas();
  await page.evaluate(([clave, original]) => localStorage.setItem(clave, original), [claveDoc, docIntacto]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  record("no-ranking-over-a-single-movement",
    Boolean(conVarios.hora) && Boolean(conVarios.medio) && Boolean(conUno.hora) && Boolean(conUno.medio)
      && !/se concentra|principal|más gasto/i.test(conUno.hora) && !/principal|más gasto/i.test(conUno.medio),
    { conVarios, conUno });

  /* «Día de mayor gasto» dice una FECHA, no cuántas filas dibuja el gráfico.
     Contaba las filas que `spendingDayConcentration` decide mostrar —corta
     en siete y mete el resto en un cajón—, así que con siete o más días de
     gasto la casilla habría dicho «6» para siempre. Una cifra que depende de
     la configuración del gráfico de abajo no es un hecho sobre nadie. */
  /* Un gráfico de comparación con TODO en cero se declara sin datos.
     `BarDuo` sólo miraba si la serie tenía puntos, así que doce meses en
     S/ 0.00 dibujaban doce columnas vacías bajo un título que promete
     comparar dos cosas. Con el libro de prueba de la demo, «Consumos frente a
     pagos» salía plano mientras el gráfico de ARRIBA, en el mismo panel,
     mostraba la deuda subiendo a S/ 3,210.40: su deuda está declarada como
     saldo inicial de las tarjetas y no hay consumo registrado que dibujar.
     Se comprueban los dos lados — con la demo los gráficos se pintan, y
     recortando el libro a cero consumos el panel se declara vacío. */
  /* La cara de cada tarjeta del carrusel DICE SU NOMBRE y no inventa un
     número. Mostraba «•••• •••• •••• 7371» con el formato enmascarado que
     la gente lee como los cuatro últimos dígitos de su tarjeta real, y esos
     dígitos salían de trocear el identificador interno: `acc-cash` daba
     «0000». El modelo no guarda ningún número de tarjeta. Peor, el nombre
     NO se mostraba, así que las dos tarjetas Scotiabank de Gonzalo sólo se
     distinguían por el número inventado. */
  /* El desglose de cada carril de una tarjeta SUMA su cabecera.
     «Deuda actual» salía dentro del desglose con exactamente la misma cifra
     que la cabecera del carril treinta píxeles más arriba, así que la fila
     no sumaba nada: 218.45 no es 218.45 + 0 + 218.45. Sin ella, las
     casillas descomponen la deuda, que es la identidad que el producto
     promete: deuda = pago de este mes + próximo estado + lo de más
     adelante. Se comprueba la SUMA, no la ausencia del rótulo: devolver la
     casilla rompe la aritmética y eso es lo que importa. */
  /* Ninguna pantalla imprime un error del MOTOR de JavaScript.
     Ajustes › Cuenta mostraba «t is not iterable» —con el nombre de
     variable ya minificado— donde debería decir qué pasó con la cuenta: la
     API devolvía HTML donde se esperaba JSON, `response.json()` fallaba,
     el código seguía con un objeto vacío y el primer `for … of` sobre un
     campo ausente reventaba. Se recorren las rutas buscando la forma de
     esos mensajes; el estado de la cuenta se lee aunque falle, porque la
     sesión sembrada por el gate no es válida contra el servidor. */
  /* Ninguna fecha se enseña en ISO.
     «1 USD = S/ 3.5 · registrado el 2026-09-20» tenía dos fugas en una línea:
     el número crudo sin sus centavos y la fecha en el formato del modelo. La
     misma fecha salía en ISO en otras dos frases sobre el tipo de cambio.
     Se EXCLUYE la vista previa del reporte: ahí la tabla muestra lo que
     llevará el CSV, que es un archivo para abrir en otra herramienta, y
     cambiarla sería mentir sobre el contenido del archivo. */
  /* El respaldo completo dice CUÁNTOS perfiles se lleva.
     Decía «Un archivo con los tres perfiles», escrito a mano de cuando el
     modelo suponía tres —tú, la otra persona y la casa—. Con el perfil único
     de Gonzalo, la frase afirmaba dos que no existen. Se comprueba contra el
     REGISTRO, no contra un texto esperado, y en los dos estados: con varios
     perfiles nombra su número, con uno solo habla en singular. */
  const contarPerfiles = () => page.evaluate(() => {
    const registro = JSON.parse(localStorage.getItem("flowtracker.v3.registry"));
    const frase = [...document.querySelectorAll(".backup-full p")].map((n) => n.textContent?.trim()).find(Boolean);
    return { perfiles: registro.profiles.filter((p) => p.deletedAt == null).length, frase };
  });
  /* La demo trae UN perfil, así que el estado que falta se consigue
     AÑADIENDO, no recortando. Escrito al revés, los dos lados medían lo
     mismo y el check no comprobaba nada. */
  await page.goto(`${baseUrl}/#settings/telefono`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const respaldoUno = await contarPerfiles();
  const claveRegistro = "flowtracker.v3.registry";
  const registroIntacto = await page.evaluate((clave) => localStorage.getItem(clave), claveRegistro);
  await page.evaluate((clave) => {
    const registro = JSON.parse(localStorage.getItem(clave));
    const molde = registro.profiles[0];
    const t = Date.now();
    for (const [id, nombre, tipo] of [["p-otro", "La otra persona", "personal"], ["p-casa", "La casa", "shared"]]) {
      registro.profiles.push({ ...molde, id, name: nombre, kind: tipo, createdAt: t, updatedAt: t });
      localStorage.setItem(`flowtracker.v3.profile.${id}`, JSON.stringify({
        profileId: id, movements: [], accounts: [], creditCards: [], loans: [], paymentInstruments: [],
        savingsGoals: [], savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [],
        recurringRules: [], preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: t },
        meta: { updatedAt: t, schemaVersion: 3 }
      }));
    }
    localStorage.setItem(clave, JSON.stringify(registro));
  }, claveRegistro);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  /* Con más de un espacio, la app pregunta cuál abrir ANTES de dibujar nada:
     sin elegir, `#settings/telefono` no existe todavía y el check medía un
     `undefined` creyendo que medía una frase. */
  const elegir = page.getByRole("button", { name: /^Continuar con / });
  if (await elegir.count() > 0) {
    await elegir.first().evaluate((node) => node.click());
    await page.waitForTimeout(500);
  }
  await page.goto(`${baseUrl}/#settings/telefono`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const respaldoVarios = await contarPerfiles();
  await page.evaluate(([clave, original]) => {
    localStorage.setItem(clave, original);
    localStorage.removeItem("flowtracker.v3.profile.p-otro");
    localStorage.removeItem("flowtracker.v3.profile.p-casa");
  }, [claveRegistro, registroIntacto]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  record("full-backup-states-how-many-profiles",
    respaldoVarios.perfiles > 1 && (respaldoVarios.frase ?? "").includes(String(respaldoVarios.perfiles))
      && respaldoUno.perfiles === 1 && /tu perfil/.test(respaldoUno.frase ?? "") && !/\btres\b/.test(respaldoUno.frase ?? ""),
    { respaldoVarios, respaldoUno });

  /* Una sola abreviatura de mes en toda la app.
     `date-fns` con la locale `es` escribe «sep» —la forma de España— y el
     propio `Intl` con `es-PE` escribe «set.», la de acá. La app usaba las
     dos y el MISMO vencimiento se leía «venció el 20 sep» en Hogar ›
     Resumen y «venció el 20 set.» en Hogar › Acuerdos. Se barre el texto
     buscando la forma ajena. */
  const mesesDeEspana = /\b(ene|abr|ago|sept?|dic)\b(?!\.)/i;
  const abreviaturasAjenas = [];
  for (const ruta of ["inicio/calendario", "deudas/tarjetas", "deudas/cuotas", "plan/metas",
    "movimientos/todos", "cuentas/resumen", "movimientos/gastos", "plan/fijos"]) {
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    const hallados = await page.evaluate((patron) => {
      const re = new RegExp(patron, "i");
      const out = new Set();
      for (const n of document.querySelectorAll(".main-content *")) {
        if (n.children.length) continue;
        const t = (n.textContent ?? "").trim();
        /* Las marcas de eje van sin punto a propósito (ChartKit `axisLabel`,
           rótulos compactos): «ago» ahí es «ago.» abreviado, no la forma de
           España. En un eje sólo delata la forma ajena «sep». */
        const enEje = Boolean(n.closest(".plot-tick"));
        if (t && t.length < 40 && (enEje ? /\bsept?\b/i.test(t) : re.test(t))) out.add(t.slice(0, 40));
      }
      return [...out];
    }, mesesDeEspana.source);
    for (const texto of hallados) abreviaturasAjenas.push({ ruta, texto });
  }
  record("one-short-month-abbreviation", abreviaturasAjenas.length === 0,
    abreviaturasAjenas.length ? abreviaturasAjenas.slice(0, 8) : "Ninguna abreviatura de mes ajena a es-PE en 8 rutas.");

  const enIso = [];
  for (const ruta of ["settings/perfiles", "cuentas/resumen", "credito/resumen", "inicio/tarjetas", "metas"]) {
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    const hallados = await page.evaluate(() => {
      const out = new Set();
      for (const n of document.querySelectorAll(".main-content *")) {
        if (n.children.length || n.closest(".report-preview, table")) continue;
        const t = (n.textContent ?? "").trim();
        if (/\b\d{4}-\d{2}-\d{2}\b/.test(t)) out.add(t.slice(0, 60));
      }
      return [...out];
    });
    for (const texto of hallados) enIso.push({ ruta, texto });
  }
  record("no-iso-date-on-screen", enIso.length === 0,
    enIso.length ? enIso.slice(0, 6) : "Ninguna fecha en ISO a la vista en 5 rutas.");

  const MOTOR = /\b(is not (a function|iterable|defined)|undefined is not|cannot read (properties|property)|null is not|NaN|\[object Object\]|TypeError|ReferenceError)\b/i;
  const enIdiomaDeMaquina = [];
  for (const ruta of ["settings/cuenta", "settings/perfiles", "settings/apariencia", "inicio/tarjetas", "cuentas/resumen"]) {
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    const hallados = await page.evaluate((patron) => {
      const re = new RegExp(patron, "i");
      const out = new Set();
      for (const n of document.querySelectorAll(".main-content *")) {
        if (n.children.length) continue;
        const t = (n.textContent ?? "").trim();
        if (t && re.test(t)) out.add(t.slice(0, 60));
      }
      return [...out];
    }, MOTOR.source);
    for (const texto of hallados) enIdiomaDeMaquina.push({ ruta, texto });
  }
  record("no-engine-error-reaches-the-screen", enIdiomaDeMaquina.length === 0,
    enIdiomaDeMaquina.length ? enIdiomaDeMaquina.slice(0, 6) : "Ninguna pantalla imprime un mensaje del motor en 5 rutas.");

  /* Filtrar por una cuenta recorta las PIERNAS a las de esa cuenta.
     La fila enseñaba las dos: con «Efectivo» elegido, una transferencia a
     Cuenta soles mostraba «Salida · Efectivo −S/ 200.00» y debajo «Ingreso
     · Cuenta soles +S/ 200.00». Esa segunda pierna no le pasó a Efectivo, y
     en una vista titulada con el nombre de una cuenta uno suma lo que ve.
     Se siembra una transferencia entre dos cuentas y se filtra por una. */
  /* Y en el presupuesto, lo mismo: con un monto asignado y nada gastado
     todavía, «Gastado» escondía el cero tras un guion mientras dos casillas
     a la derecha afirmaba «Disponible S/ 220.00» y «Uso 0%», cifras que
     sólo se calculan sabiendo que el gasto es cero. */
  await page.goto(`${baseUrl}/#gastos/presupuesto`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const clavePpto = await page.evaluate(() => "flowtracker.v3.profile." + JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId);
  const libroPpto = await page.evaluate((clave) => localStorage.getItem(clave), clavePpto);
  await page.evaluate((clave) => {
    const doc = JSON.parse(localStorage.getItem(clave));
    doc.preferences.monthlyExpenseBudgetMinor = 200000;
    doc.categoryGroups = doc.categoryGroups.map((g, i) => i === 0 ? { ...g, budgetMinor: 100000 } : g);
    // Sin gastos del mes: así el «gastado» de cada fila con presupuesto es un cero de verdad.
    doc.movements = doc.movements.filter((m) => m.kind !== "expense");
    localStorage.setItem(clave, JSON.stringify(doc));
  }, clavePpto);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  // Plan › Este ciclo (por grupo, 2026-09-26): cada grupo con monto dice cuánto le queda.
  await page.goto(`${baseUrl}/#plan/presupuesto`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  const gastadoEnPpto = await page.evaluate(() => [...document.querySelectorAll(".plan-group-row")]
    .map((fila) => ({
      queda: fila.querySelector(".plan-group-figure strong")?.textContent?.trim(),
      gastado: fila.querySelector(".plan-group-figure small")?.textContent?.trim()
    }))
    .filter((f) => f.queda && f.queda !== "Sin asignar"));
  await page.evaluate(([clave, original]) => localStorage.setItem(clave, original), [clavePpto, libroPpto]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  record("a-budgeted-row-prints-its-zero-spend",
    gastadoEnPpto.length > 0 && gastadoEnPpto.every((f) => /^S\//.test(f.queda) && f.gastado && /^(saldo de|exceso sobre) /.test(f.gastado)),
    gastadoEnPpto.slice(0, 4));

  /* Con gasto registrado y ninguno fijo, la casilla dice S/ 0.00 y no «—».
     §V3.16 prohíbe la cifra sobre la NADA y tiene su excepción escrita:
     cuando el hecho EXISTE y vale cero, el cero es cierto. La tira del mes
     aplicaba la regla sin la excepción, así que enseñaba «FIJO · — · 0% del
     gasto»: el valor negaba el hecho y su propio detalle le ponía un
     porcentaje. Y Gastos › Movimientos ya decía «S/ 0.00 fijo» en el mismo
     caso, así que eran dos voces. Se comprueban los dos lados: con gasto la
     cifra aparece, sin ningún gasto vuelve el guion. */
  await page.goto(`${baseUrl}/#inicio/calendario`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  /* `/^Fijo/` no casa: `innerText` devuelve el texto ya transformado por
     CSS y la casilla se dibuja «FIJO». Es una trampa que ya costó un tick
     antes. */
  /* Desde 2026-09-26 la tira es una franja fijo/variable con su leyenda
     («Fijo S/ 0.00 · 0%»); sin ningún gasto la franja no se dibuja. */
  const leerFijo = () => page.evaluate(() => {
    const leyenda = [...document.querySelectorAll(".calendar-flow .house-legend span")].find((n) => /^fijo\b/i.test(n.textContent.trim()));
    return { leyenda: leyenda?.textContent.trim() ?? null, franja: Boolean(document.querySelector(".calendar-flow-split")) };
  });
  const claveFijo = await page.evaluate(() => "flowtracker.v3.profile." + JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId);
  const libroFijo = await page.evaluate((clave) => localStorage.getItem(clave), claveFijo);
  const verFijoCon = async (transformar) => {
    await page.evaluate(([clave, modo]) => {
      const doc = JSON.parse(localStorage.getItem(clave));
      if (modo === "ninguno-fijo") doc.movements = doc.movements.map((m) => m.kind === "expense" ? { ...m, behavior: "flexible" } : m);
      if (modo === "sin-gasto") doc.movements = doc.movements.filter((m) => m.kind !== "expense");
      localStorage.setItem(clave, JSON.stringify(doc));
    }, [claveFijo, transformar]);
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    await page.goto(`${baseUrl}/#inicio/calendario`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    return leerFijo();
  };
  /* El estado que importa no es «hay gasto fijo» sino «hay gasto y NINGUNO
     es fijo»: ahí el hecho existe y vale cero. La demo tiene gasto fijo, así
     que hay que quitárselo para ejercerlo. */
  const conGasto = await verFijoCon("ninguno-fijo");
  const sinGasto = await verFijoCon("sin-gasto");
  await page.evaluate(([clave, original]) => localStorage.setItem(clave, original), [claveFijo, libroFijo]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  record("a-real-zero-is-printed-when-the-fact-exists",
    /S\/\s*0[.,]00 · 0%/.test(conGasto.leyenda ?? "") && conGasto.franja
      && sinGasto.leyenda === null && !sinGasto.franja,
    { conGasto, sinGasto });

  /* Los meses anteriores al libro no son meses sin compras.
     Con seis meses sembrados de su libro real, Análisis › Compras dibujaba
     CINCO meses de «0 compras · S/ 0.00 de importe típico» de cuando la app
     no existía para él. La misma familia ya se cerró dos veces en este loop
     —`monthlyCashLowPoints` y `netWorthCompositionTrend` ganaron `observed`—
     y el registro llegó a afirmar que ninguna serie de Análisis lo hacía ya:
     estas cuatro se habían quedado fuera del barrido. */
  await page.goto(`${baseUrl}/#analisis/actividad-compras`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  const claveCompras = await page.evaluate(() => "flowtracker.v3.profile." + JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId);
  const libroCompras = await page.evaluate((clave) => localStorage.getItem(clave), claveCompras);
  /* La demo arranca hace más de un año, así que sus doce meses están todos
     observados y el estado no se ejerce. Se recorta el libro a los últimos
     tres meses: ahí los primeros nueve dejan de tener noticia. */
  const recorte = await page.evaluate((clave) => {
    const doc = JSON.parse(localStorage.getItem(clave));
    const hoy = new Date();
    const desde = new Date(hoy.getFullYear(), hoy.getMonth() - 2, 1).toISOString().slice(0, 10);
    doc.movements = doc.movements.filter((m) => m.date >= desde);
    doc.accounts = doc.accounts.map((a) => ({ ...a, openingAsOf: desde }));
    doc.creditCards = (doc.creditCards ?? []).map((c) => ({ ...c, openingAsOf: desde }));
    doc.loans = (doc.loans ?? []).map((l) => ({ ...l, openingAsOf: desde }));
    localStorage.setItem(clave, JSON.stringify(doc));
    return { desde, movimientos: doc.movements.length };
  }, claveCompras);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  await page.goto(`${baseUrl}/#analisis/actividad-compras`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !document.querySelector(".chart-loading"), null, { timeout: 8_000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.locator(".readings-switch").getByRole("button", { name: "Compras" }).click();
  await page.waitForTimeout(500);
  /* Los cuatro paneles POR SU TÍTULO (hoy lecturas de Movimientos › Gastos,
     adonde lleva el alias): la ruta tiene otras series mensuales y una
     comprobación que las barre todas puede salir verde midiendo la que no es. */
  const sinNoticia = await page.evaluate(() => {
    const paneles = ["Compras y días con gasto", "Compra mediana y promedio", "Compras y devoluciones", "Compras de mayor monto"];
    return paneles.map((titulo) => {
      const panel = [...document.querySelectorAll(".domain-panel")].find((p) => p.querySelector("h2, h3")?.textContent?.trim() === titulo);
      const tabla = panel?.querySelector(".sr-only table");
      if (!tabla) return { clase: titulo, sinTabla: true };
      const filas = [...tabla.querySelectorAll("tbody tr")].map((fila) => [...fila.querySelectorAll("td")].map((c) => c.innerText.trim()));
      return {
        clase: titulo,
        filas: filas.length,
        columnas: filas[0]?.length ?? 0,
        primeros: filas.slice(0, 5).map((f) => f.join(" | ")),
        ultimos: filas.slice(-2).map((f) => f.join(" | "))
      };
    });
  });
  await page.evaluate(([clave, original]) => localStorage.setItem(clave, original), [claveCompras, libroCompras]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  /* De paso, los conteos sin céntimos: «11.00 compras» y «9.00 días con
     gasto» los imprimía `fmtValue`, que lleva dos decimales porque casi toda
     serie es dinero. */
  record("counts-are-printed-without-cents",
    sinNoticia[0]?.ultimos?.every((celda) => /^\d+ \| \d+$/.test(celda)) ?? false,
    sinNoticia[0]?.ultimos);

  /* Desde 9-24 las series arrancan en el primer mes del libro
     (`sinceFirstRecord`): los meses anteriores ya no se dibujan ni como cero
     ni como «Sin dato». Con el libro recortado a julio quedan, a lo sumo,
     julio, agosto y septiembre; ninguna fila puede ser anterior. */
  /* «Compras y devoluciones» sólo se dibuja con devoluciones (2026-09-26):
     si el libro recortado no tiene ninguna, su ausencia es lo correcto. */
  const presentes = sinNoticia.filter((t) => !(t.clase === "Compras y devoluciones" && t.sinTabla));
  record("months-before-the-book-are-not-months-without-purchases",
    recorte.movimientos > 0 && presentes.length >= 3
      /* «Compras de mayor monto» dejó de ser serie mensual (2026-09-25): son
         las cinco compras más altas del ciclo, no meses. */
      && presentes.every((t) => !t.sinTabla && t.filas >= 1 && t.filas <= (t.clase === "Compras de mayor monto" ? 5 : 3) && t.columnas >= 1)
      && presentes.every((t) => t.ultimos.some((celda) => /\d/.test(celda))),
    { recorte, paneles: sinNoticia });

  /* Una línea repartida entre categorías lo dice, y con sus cifras.
     La demo trae «Mercado semanal», S/ 284.60 divididos en S/ 235.60 de
     Alimentación y S/ 49.00 de Recibos. `categoryComposition` reparte el
     movimiento, así que Análisis imputaba esos S/ 49.00 a Recibos mientras
     la fila de Gastos decía «Alimentación · S/ 284.60»: los S/ 49.00 no
     aparecían en NINGUNA fila de la lista y el gasto no tenía de dónde
     venir. Dos superficies leyendo el mismo movimiento y discrepando en
     S/ 49.00. */
  await page.goto(`${baseUrl}/#gastos/movimientos`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  /* La demo fecha el mercado 17 días atrás: según el día del mes cae en el
     ciclo anterior. Se mira todo el historial para no depender del calendario. */
  await page.getByRole("radio", { name: "Todo el historial" }).or(page.getByRole("button", { name: "Todo el historial" })).first().click().catch(() => {});
  await page.waitForTimeout(400);
  const reparto = await page.evaluate(() => {
    const filas = [...document.querySelectorAll(".transaction-row")];
    const conReparto = filas.find((f) => f.querySelector(".tx-split"));
    if (!conReparto) return { hayFila: false, filas: filas.length };
    const linea = conReparto.querySelector(".tx-split").innerText.trim();
    const cifras = [...linea.matchAll(/S\/\s*([\d.,]+)/g)].map((m) => Number(m[1].replace(/,/g, "")));
    const total = Number((conReparto.querySelector(".signed-amount")?.innerText ?? "").replace(/[^\d.]/g, ""));
    return {
      hayFila: true,
      rotulo: conReparto.querySelector(".tx-category, .tx-col-cat")?.innerText.trim(),
      linea,
      suma: Math.round(cifras.reduce((a, b) => a + b, 0) * 100),
      total: Math.round(total * 100),
      partes: cifras.length
    };
  });
  record("a-split-row-names-every-category-it-divides-into",
    reparto.hayFila && reparto.partes >= 2 && reparto.suma === reparto.total
      && /^(Repartido en )?\d+ subcategorías$/.test(reparto.rotulo ?? "")
      && /Alimentación/.test(reparto.linea ?? "") && /S\/\s*49[.,]00/.test(reparto.linea ?? ""),
    reparto);

  /* La franja de la barra de estado sigue al tema de la APP.
     Instalada en la pantalla de inicio, el sistema pinta esa franja con
     `theme-color`, que estaba escrito a mano en el HTML con el color claro:
     en tema oscuro quedaba una banda clara encima de una app oscura. El tema
     es una preferencia de la app y no del sistema, así que una meta con
     `media` no bastaría. */
  await page.goto(`${baseUrl}/#settings/apariencia`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const leerFranja = () => page.evaluate(() => ({
    tema: document.documentElement.dataset.theme,
    color: document.querySelector('meta[name="theme-color"]')?.getAttribute("content")
  }));
  const franjaAntes = await leerFranja();
  await page.getByRole("radio", { name: franjaAntes.tema === "dark" ? "Claro" : "Oscuro" }).click();
  await page.waitForTimeout(400);
  const franjaDespues = await leerFranja();
  await page.getByRole("radio", { name: franjaAntes.tema === "dark" ? "Oscuro" : "Claro" }).click();
  await page.waitForTimeout(400);
  const franjaVuelta = await leerFranja();
  record("the-status-bar-band-follows-the-app-s-theme",
    franjaAntes.tema !== franjaDespues.tema
    && franjaAntes.color !== franjaDespues.color
    && franjaVuelta.color === franjaAntes.color
    && /^#[0-9A-Fa-f]{6}$/.test(franjaDespues.color ?? ""),
    { franjaAntes, franjaDespues, franjaVuelta });

  /* El aviso de restablecer dice CUÁNTO se pierde.
     El de RESTAURAR ya decía «{n} movimientos · reemplazará los datos
     actuales». El de restablecer —que es más destructivo, porque no hay
     archivo del que volver— decía sólo «se sustituirán sus datos y
     preferencias por el conjunto inicial». La asimetría iba al revés: más
     información en el acto menos peligroso. */
  await page.goto(`${baseUrl}/#settings/datos-respaldo`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  const conteoReal = (await readActive()).document.movements.filter((movement) => movement.deletedAt == null).length;
  await page.locator("#reset-local-data").click();
  await page.waitForTimeout(300);
  const avisoReset = await page.evaluate(() => document.querySelector(".inline-delete-confirm")?.innerText.replace(/\n/g, " · ").trim() ?? null);
  await page.getByRole("button", { name: /Conservar|Cancelar/ }).first().click();
  await page.waitForTimeout(200);
  record("the-reset-warning-names-what-is-lost",
    conteoReal > 0
    && new RegExp(`los ${conteoReal} movimientos`).test(avisoReset ?? "")
    && /Exporta un respaldo antes/.test(avisoReset ?? ""),
    { conteoReal, avisoReset });

  /* El efectivo no cuenta entre los medios que deben decir su cuenta.
     Medido con el libro de prueba de la demo: «CON CUENTA ASOCIADA · 2 de 6», con
     el Efectivo entre esos seis. La plata en la mano no sale de ninguna
     cuenta y nunca va a salir, así que contarla ahí convierte una
     imposibilidad en un pendiente — y su fila decía «Sin cuenta asociada»,
     que se lee como algo por declarar. */
  await page.goto(`${baseUrl}/#cuentas/medios`, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  /* La demo SÍ le pone cuenta a su efectivo —tiene una cuenta «Efectivo» y el
     medio apunta ahí, que es legítimo—, así que el estado a medir no ocurre
     solo: hay que quitársela. Sin esto el check medía «Sale de Efectivo» y
     daba rojo por la semilla, no por el código. */
  const claveMedios = await page.evaluate(() => "flowtracker.v3.profile." + JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId);
  const libroMedios = await page.evaluate((clave) => localStorage.getItem(clave), claveMedios);
  await page.evaluate((clave) => {
    const doc = JSON.parse(localStorage.getItem(clave));
    doc.paymentInstruments = (doc.paymentInstruments ?? []).map((i) => i.kind === "cash" ? { ...i, accountId: undefined } : i);
    localStorage.setItem(clave, JSON.stringify(doc));
  }, claveMedios);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  await page.goto(`${baseUrl}/#cuentas/medios`, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  /* Medios es una lista (Revamp F6): cada fila dice de qué cuenta sale. La
     casilla «Con cuenta asociada N de M» se fue; lo que se protege sigue: el
     efectivo no aparece como algo por declarar. */
  const medios = await page.evaluate(() => {
    const filas = [...document.querySelectorAll(".instrument-row")].map((n) => ({
      kind: n.dataset.medio ?? "",
      texto: `${n.closest(".cuenta-grupo")?.getAttribute("aria-label") ?? ""} · ${n.innerText.replace(/\n/g, " · ").trim()}`
    }));
    const efectivo = filas.find((f) => f.kind === "cash");
    return {
      efectivo: efectivo?.texto ?? null,
      medios: filas.length,
      porDeclarar: filas.filter((f) => /Sin cuenta asociada/.test(f.texto)).map((f) => f.texto.slice(0, 40))
    };
  });
  await page.evaluate(([clave, original]) => localStorage.setItem(clave, original), [claveMedios, libroMedios]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  record("cash-is-not-counted-as-a-pending-account-declaration",
    (medios.medios ?? 0) > 0
    && /Sin cuenta/.test(medios.efectivo ?? "")
    && !/Sin cuenta asociada/.test(medios.efectivo ?? ""),
    medios);

  /* Un gasto se puede repartir entre categorías DESDE la app.
     El modelo lo soportaba desde ADR-0003, los selectores de análisis lo
     repartían y la fila lo dice desde `f20867c`, pero `buildMovementInput`
     nunca escribía `splits`: llegaban sólo por la demo y por el importador de
     extractos. Una función con datos, con lectura y sin puerta de entrada. */
  await page.goto(`${baseUrl}/#gastos/movimientos`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /Añadir movimiento/ }).click();
  await formularioEntero(page);
  const repartoDialog = page.getByRole("dialog");
  await repartoDialog.getByPlaceholder("Ej. mercado semanal").fill("Mercado repartido");
  await repartoDialog.getByLabel("Monto en soles").fill("300");
  // Un gasto nuevo ya no trae categoría puesta (2026-12-12): la primera fila del reparto nace con la elegida.
  await repartoDialog.locator(".subcategory-grid [role='radio']").first().click();
  await repartoDialog.getByRole("button", { name: "Dividir monto" }).click();
  await page.waitForTimeout(250);
  const opcionesReparto = await repartoDialog.getByRole("combobox", { name: /Subcategoría del reparto/ }).count();
  await repartoDialog.getByLabel("Monto del reparto 1").fill("210");
  await repartoDialog.getByLabel("Monto del reparto 2").fill("90");
  const restoAntes = await page.evaluate(() => document.querySelector(".category-split-rest")?.textContent?.trim() ?? null);
  // La segunda fila nace sin categoría: hay que elegirla, y son dos distintas.
  await repartoDialog.getByRole("combobox", { name: "Subcategoría del reparto 2" }).click();
  await page.waitForTimeout(200);
  const segunda = await page.evaluate(() => {
    const primera = document.querySelector('[aria-label="Subcategoría del reparto 1"]')?.textContent?.trim();
    const opcion = [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.trim() && o.textContent.trim() !== primera);
    opcion?.click();
    return opcion?.textContent?.trim() ?? null;
  });
  await page.waitForTimeout(250);
  await repartoDialog.getByRole("button", { name: "Guardar gasto" }).click();
  await sinDialogo();
  await page.waitForTimeout(400);
  const conReparto = await readActive();
  const repartido = conReparto.document.movements.find((movement) => movement.note === "Mercado repartido");
  const filaReparto = await page.evaluate(() => {
    const fila = [...document.querySelectorAll(".transaction-row")].find((f) => f.innerText.includes("Mercado repartido"));
    return fila?.querySelector(".tx-split")?.innerText?.trim() ?? null;
  });
  record("an-expense-can-be-split-across-categories-from-the-app",
    opcionesReparto === 2 && restoAntes === "Coincide con el total" && Boolean(segunda)
    && repartido?.splits?.length === 2
    && repartido.splits.reduce((total, split) => total + split.amountMinor, 0) === repartido.amountMinor
    && new Set(repartido.splits.map((split) => split.categoryId)).size === 2
    && /·/.test(filaReparto ?? ""),
    { opcionesReparto, restoAntes, segunda, splits: repartido?.splits, monto: repartido?.amountMinor, fila: filaReparto });

  /* Las tres casillas de una franja de tarjeta dicen su cero igual.
     Medido en el libro de prueba de la demo, franja USD: «DEUDA TOTAL USD 96.30 ·
     PAGO DE ESTE MES USD 0.00 · MÁS ADELANTE —». Tres cifras de la MISMA
     franja y sólo una se negaba a decir su cero, porque miraba si había algo
     después del próximo estado en vez de si hay tarjeta. §V3.16 tiene dos
     mitades: cuando el hecho existe y vale cero, el cero es cierto.
     La demo no ejerce el estado —todas sus franjas tienen algo por delante—
     así que hay que dejar una sin nada más allá del próximo estado. */
  await page.goto(`${baseUrl}/#credito/resumen`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const claveFranja = await page.evaluate(() => "flowtracker.v3.profile." + JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId);
  const libroFranja = await page.evaluate((clave) => localStorage.getItem(clave), claveFranja);
  const recorteFranja = await page.evaluate((clave) => {
    const doc = JSON.parse(localStorage.getItem(clave));
    if (!doc.creditCards?.length) return null;
    // Sin cuotas no hay nada que se cobre después del próximo estado.
    doc.movements = doc.movements.map((m) => m.kind === "expense" && m.installments ? { ...m, installments: undefined } : m);
    doc.creditCards = doc.creditCards.map((c) => ({ ...c, openingInstallments: [] }));
    localStorage.setItem(clave, JSON.stringify(doc));
    return { tarjetas: doc.creditCards.length };
  }, claveFranja);
  let franja = { saltado: "el libro de la demo no tiene tarjetas" };
  if (recorteFranja) {
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(700);
    await page.goto(`${baseUrl}/#credito/resumen`, { waitUntil: "networkidle" });
    await page.waitForTimeout(700);
    /* Desde 2026-09-26 las casillas son filas por tarjeta (CardsOverview):
       cada una dice su cifra —«S/ 0.00» si no hay saldo—, nunca una raya. */
    franja = await page.evaluate(() => ({
      casillas: [...document.querySelectorAll(".cards-row")].map((fila) => ({
        rotulo: fila.querySelector(".cards-row-name b")?.textContent?.trim(),
        valor: fila.querySelector(".cards-row-figure strong")?.textContent?.trim()
      }))
    }));
  }
  await page.evaluate(([clave, original]) => localStorage.setItem(clave, original), [claveFranja, libroFranja]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  record("the-three-card-lane-tiles-state-their-zero-alike",
    (franja.casillas?.length ?? 0) >= 1 && franja.casillas.every((c) => c.valor && c.valor !== "—" && /\d/.test(c.valor)),
    franja.casillas);

  /* Una parte con monto nunca se imprime como cero por ciento.
     Con siete meses cerrados de su libro, la composición del año decía
     «Transporte · S/ 6.70 · 0%»: el monto impreso al lado desmentía al
     porcentaje, y las cuatro partes sumaban 99 %. Cero y cien no son cifras
     redondeadas, son afirmaciones —nada y todo— y el redondeo no tiene
     permiso para hacerlas. La demo no ejerce el estado: todas sus categorías
     pesan lo suficiente, así que hay que sembrarle una minúscula. */
  await page.goto(`${baseUrl}/#analisis/tendencias`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const claveParte = await page.evaluate(() => "flowtracker.v3.profile." + JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId);
  const libroParte = await page.evaluate((clave) => localStorage.getItem(clave), claveParte);
  const sembroParte = await page.evaluate((clave) => {
    const doc = JSON.parse(localStorage.getItem(clave));
    const gasto = doc.movements.find((m) => m.kind === "expense" && m.accountId);
    if (!gasto) return null;
    /* La dona agrupa de la quinta categoría en adelante en «Otros», así que
       una migaja entre muchas categorías se esconde ahí y el estado no se
       ejerce. El libro de Gonzalo tiene cuatro categorías y la cuarta es la
       migaja: se reproduce dejando el libro con dos gastos grandes. */
    const grandes = doc.movements.filter((m) => m.kind === "expense").sort((a, b) => b.amountMinor - a.amountMinor);
    const primera = grandes[0];
    const segunda = grandes.find((m) => m.categoryId && m.categoryId !== primera?.categoryId);
    if (!primera || !segunda) return null;
    const conservados = new Set([primera.id, segunda.id]);
    doc.movements = doc.movements.filter((m) => m.kind !== "expense" || conservados.has(m.id));
    const t = Date.now();
    doc.categories.push({ id: "cat-migaja", name: "Migaja", colorRole: "gasto", iconKey: "outflow", createdAt: t, updatedAt: t });
    /* Sin el reparto, el adelanto ni las cuotas del gasto clonado: un gasto de
       5 céntimos con los splits de otro de cientos de soles es un dato
       inválido, y desde X2 la dona reparte por splits como el resto de la app. */
    /* Fechado HOY: con la fecha del gasto clonado, según el día del mes la
       migaja caía sola en otro ciclo y la dona decía 100 %. */
    doc.movements.push({ ...gasto, id: "gasto-migaja", amountMinor: 5, categoryId: "cat-migaja", note: "Migaja", date: new Date().toISOString().slice(0, 10), splits: undefined, advanceFor: undefined, householdSpread: undefined });
    // Y un gasto grande el mismo día: sin él, la migaja podía quedar sola en el ciclo (100 %).
    doc.movements.push({ ...gasto, id: "gasto-grande", amountMinor: 50_000, note: "Gasto grande", date: new Date().toISOString().slice(0, 10), splits: undefined, advanceFor: undefined, householdSpread: undefined });
    localStorage.setItem(clave, JSON.stringify(doc));
    return true;
  }, claveParte);
  let partes = { saltado: "el libro de la demo no tiene un gasto con cuenta" };
  if (sembroParte) {
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(700);
    // La dona de categorías vive en Movimientos › Gastos (adonde lleva el alias).
    await page.goto(`${baseUrl}/#analisis/gastos`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => !document.querySelector(".chart-loading"), null, { timeout: 8_000 }).catch(() => {});
    await page.waitForTimeout(400);
    partes = await page.evaluate(() => {
      const filas = [...document.querySelectorAll(".donut-legend-button")].map((n) => {
        const t = n.innerText.split("\n").map((x) => x.trim()).filter(Boolean);
        return { nombre: t[0], monto: t[1], parte: t[2] };
      });
      const conMonto = filas.filter((f) => /\d/.test(f.monto ?? "") && !/^S\/\s*0[.,]00$/.test(f.monto ?? ""));
      return { filas, ceroConMonto: conMonto.filter((f) => f.parte === "0%"), migaja: filas.find((f) => f.nombre === "Migaja"), cabecera: document.querySelector(".main-content")?.innerText.slice(0, 160) };
    });
  }
  await page.evaluate(([clave, original]) => localStorage.setItem(clave, original), [claveParte, libroParte]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  record("a-share-with-money-in-it-is-never-printed-as-zero-percent",
    Array.isArray(partes.filas) && partes.filas.length > 1 && partes.ceroConMonto.length === 0 && partes.migaja?.parte === "<1%",
    { ceroConMonto: partes.ceroConMonto, migaja: partes.migaja, filas: partes.filas, cabecera: partes.cabecera });

  await page.goto(`${baseUrl}/#cuentas/movimientos`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const claveMov = await page.evaluate(() => "flowtracker.v3.profile." + JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId);
  const libroMov = await page.evaluate((clave) => localStorage.getItem(clave), claveMov);
  const cuentasDeLaPrueba = await page.evaluate((clave) => {
    const doc = JSON.parse(localStorage.getItem(clave));
    const vivas = doc.accounts.filter((a) => a.deletedAt == null);
    if (vivas.length < 2) return null;
    doc.movements.unshift({ kind: "transfer", id: "tr-piernas", amountMinor: 20000, date: new Date().toISOString().slice(0, 10),
      from: { kind: "account", id: vivas[0].id }, to: { kind: "account", id: vivas[1].id }, createdAt: Date.now(), updatedAt: Date.now() });
    localStorage.setItem(clave, JSON.stringify(doc));
    return { origen: vivas[0].name, destino: vivas[1].name };
  }, claveMov);
  let piernas = { saltado: "el libro no tiene dos cuentas" };
  if (cuentasDeLaPrueba) {
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    /* El filtro por cuenta de la vista vieja es hoy la hoja de la cuenta
       (Cuentas › Resumen → la cuenta → «Últimos movimientos»): una
       transferencia aparece ahí con SU pierna, no con las dos. */
    await page.goto(`${baseUrl}/#cuentas/resumen`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: new RegExp(cuentasDeLaPrueba.origen.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).first().click();
    await page.locator(".account-detail-activity").first().waitFor();
    piernas = await page.evaluate(([origen, destino]) => {
      const seccion = [...document.querySelectorAll(".account-detail-activity")].find((n) => n.getAttribute("aria-label") === `Últimos movimientos de ${origen}`);
      const filas = [...(seccion?.querySelectorAll(".account-move-row") ?? [])];
      const laTransferencia = filas.find((f) => f.innerText.includes(`${origen} → ${destino}`));
      const monto = laTransferencia?.querySelector(".task-row-amount")?.textContent?.trim() ?? "";
      const legs = monto ? monto.split(/\s(?=[+−])/) : [];
      return { hayFila: Boolean(laTransferencia), legs, nombraElDestino: Boolean(laTransferencia?.innerText.includes(destino)) };
    }, [cuentasDeLaPrueba.origen, cuentasDeLaPrueba.destino]);
    await page.getByRole("button", { name: /^(Cerrar|Atrás)$/ }).last().click().catch(() => {});
  }
  await page.evaluate(([clave, original]) => localStorage.setItem(clave, original), [claveMov, libroMov]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  record("filtering-by-account-shows-only-its-legs",
    piernas.hayFila === true && piernas.legs.length === 1
      && piernas.legs[0].startsWith("−") && piernas.nombraElDestino,
    { ...piernas, ...cuentasDeLaPrueba });

  await page.goto(`${baseUrl}/#credito/resumen`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  const carriles = await page.evaluate(() => {
    /* es-PE escribe «S/ 1,649.00»: la COMA separa los miles y el PUNTO los
       decimales. Un parser escrito al revés convertía eso en «1.649.00» y
       devolvía NaN, así que ese carril se caía del recorrido en silencio y
       el check daba verde sobre el único que sí parseaba. */
    const aMinor = (texto) => {
      const limpio = (texto ?? "").replace(/[^\d.,-]/g, "").replaceAll(",", "");
      if (!limpio || !/\d/.test(limpio)) return null;
      const valor = Number(limpio);
      return Number.isFinite(valor) ? Math.round(valor * 100) : null;
    };
    return [...document.querySelectorAll(".credit-currency-lane")].map((carril) => {
      const cabecera = aMinor(carril.querySelector(".credit-currency-head span")?.textContent);
      const partes = [...carril.querySelectorAll(".credit-figures > div")].map((casilla) => ({
        rotulo: casilla.querySelector("span")?.textContent?.trim(),
        minor: aMinor(casilla.querySelector("strong")?.textContent)
      }));
      return { cabecera, partes, suma: partes.reduce((total, parte) => total + (parte.minor ?? 0), 0) };
    }).filter((carril) => carril.cabecera != null && carril.partes.length > 0);
  });
  record("credit-lane-figures-add-up-to-its-header",
    carriles.length > 0 && carriles.every((carril) => carril.suma === carril.cabecera),
    { carriles: carriles.length, muestra: carriles.slice(0, 3) });

  /* Inicio ya no tiene visor de caras (2026-12-12): el selector de cuenta de
     la cabecera es lo que nombra cada tarjeta y cuenta. Mismo contrato: cada
     opción dice su nombre y ninguna inventa un número de tarjeta. */
  await page.goto(`${baseUrl}/#inicio/resumen`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  await page.getByRole("combobox", { name: "Ver una cuenta o tarjeta" }).click();
  await page.waitForTimeout(250);
  const carrusel = await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem(`flowtracker.v3.profile.${JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId}`));
    const nombres = [...doc.creditCards, ...doc.accounts].filter((x) => x.deletedAt == null).map((x) => x.name);
    const caras = [...document.querySelectorAll('[role="option"]')].map((n) => n.innerText.trim()).filter((t) => !/^Todas/i.test(t));
    return {
      caras: caras.length,
      conNumeroInventado: caras.filter((t) => /•••/.test(t)).length,
      sinNombre: caras.filter((t) => !nombres.some((nombre) => t.includes(nombre))).length,
      muestra: caras.slice(0, 2)
    };
  });
  await page.keyboard.press("Escape");
  record("card-face-names-itself-and-invents-no-number",
    carrusel.caras > 0 && carrusel.conNumeroInventado === 0 && carrusel.sinNombre === 0, carrusel);

  /* Metas y Análisis contestan IGUAL sobre una meta vencida.
     «Necesario al mes» sale de repartir lo que falta entre los meses que
     quedan, y para una fecha pasada ese divisor está recortado a uno: el
     gráfico pedía una cuota mensual para un plazo que terminó. El selector
     ya marcaba `overdue` y el gráfico no le hacía caso, así que al arreglar
     Metas las dos pantallas quedaron diciendo cosas distintas del mismo
     hecho. Se siembra una meta vencida y se exige que NINGUNA de las dos
     proponga cuota. */
  const claveMetas = await page.evaluate(() => "flowtracker.v3.profile." + JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId);
  const libroMetas = await page.evaluate((clave) => localStorage.getItem(clave), claveMetas);
  await page.evaluate((clave) => {
    const doc = JSON.parse(localStorage.getItem(clave));
    const ayer = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
    doc.savingsGoals = [{ id: "g-vencida", name: "Meta vencida", currency: "PEN", targetAmountMinor: 300000,
      targetMode: "fixed", funding: "earmark", targetDate: ayer, colorRole: "savings", iconKey: "goal", updatedAt: Date.now() }];
    doc.savingsAllocations = [];
    localStorage.setItem(clave, JSON.stringify(doc));
  }, claveMetas);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  /* Las dos «pantallas» son hoy dos partes de Plan › Metas: la lista de
     metas y, debajo, «Seguimiento de metas» (las lecturas que vivían en
     Análisis › Crédito y metas). */
  await page.goto(`${baseUrl}/#plan/metas`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !document.querySelector(".chart-loading"), null, { timeout: 8_000 }).catch(() => {});
  await page.waitForTimeout(300);
  const enMetas = await page.evaluate(() => [...document.querySelectorAll(".main-content .domain-panel")].filter((p) => !p.closest(".readings")).map((p) => p.innerText).join("\n"));
  // Las lecturas de metas viven en Análisis › Metas desde el 2026-12-12.
  await page.goto(`${baseUrl}/#analisis/metas`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !document.querySelector(".chart-loading"), null, { timeout: 8_000 }).catch(() => {});
  await page.waitForTimeout(300);
  const enAnalisis = await page.evaluate(() => [...document.querySelectorAll(".main-content .readings")].map((p) => p.innerText).join("\n"));
  await page.evaluate(([clave, original]) => localStorage.setItem(clave, original), [claveMetas, libroMetas]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const vencida = {
    metasDiceQuePaso: /la fecha pasó/i.test(enMetas),
    metasNoProponeCuota: !/\/mes para el/.test(enMetas),
    analisisNoProponeCuota: !/Necesario al mes\s*\n?\s*Meta vencida/.test(enAnalisis) && /ya vencieron|venció sin completarse/.test(enAnalisis)
  };
  record("an-overdue-goal-reads-the-same-on-both-screens",
    vencida.metasDiceQuePaso && vencida.metasNoProponeCuota && vencida.analisisNoProponeCuota, vencida);

  await page.goto(`${baseUrl}/#analisis/credito-metas`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const conConsumos = await page.evaluate(() => ({
    graficos: document.querySelectorAll(".main-content .plot").length,
    vacios: [...document.querySelectorAll(".main-content *")].filter((n) => !n.children.length && /Sin datos en este periodo/.test(n.textContent ?? "")).length
  }));
  const claveCredito = await page.evaluate(() => "flowtracker.v3.profile." + JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId);
  const libroCredito = await page.evaluate((clave) => localStorage.getItem(clave), claveCredito);
  await page.evaluate((clave) => {
    const doc = JSON.parse(localStorage.getItem(clave));
    // Sin consumos a crédito ni pagos de tarjeta: la deuda se queda sólo en los saldos declarados.
    doc.movements = doc.movements.filter((m) => !(m.kind === "expense" && m.paymentMethod === "credit") && m.kind !== "transfer");
    localStorage.setItem(clave, JSON.stringify(doc));
  }, claveCredito);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  const sinConsumos = await page.evaluate(() => ({
    dice: [...document.querySelectorAll(".main-content *")].filter((n) => !n.children.length && /No hay consumos ni pagos registrados/.test(n.textContent ?? "")).length
  }));
  await page.evaluate(([clave, original]) => localStorage.setItem(clave, original), [claveCredito, libroCredito]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  record("all-zero-comparison-declares-itself-empty",
    conConsumos.graficos >= 3 && conConsumos.vacios === 0 && sinConsumos.dice === 1,
    { conConsumos, sinConsumos });

  /* La casilla «Día de mayor gasto» es hoy el titular de «Días de mayor gasto»
     (Movimientos › Gastos, adonde lleva el alias): tiene que nombrar una FECHA,
     no un número suelto, y decir su parte del total. */
  await page.goto(`${baseUrl}/#analisis/ritmo-fechas`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !document.querySelector(".chart-loading"), null, { timeout: 8_000 }).catch(() => {});
  await page.locator(".readings-switch").getByRole("button", { name: "Fechas" }).click();
  await page.waitForTimeout(500);
  const diaMayor = await page.evaluate(() => {
    const panel = [...document.querySelectorAll(".domain-panel")].find((p) => p.querySelector("h2, h3")?.textContent?.trim() === "Días de mayor gasto");
    return { titular: panel?.querySelector(".chart-conclusion")?.textContent?.trim() ?? null };
  });
  record("peak-day-tile-states-a-date",
    Boolean(diaMayor.titular)
      && (/\b\d{1,2} [a-zé]{3,4}\.? fue tu día/.test(diaMayor.titular ?? "") ? /% del total/.test(diaMayor.titular ?? "") : /no hay días que comparar/.test(diaMayor.titular ?? "")),
    diaMayor);

  await page.goto(`${baseUrl}/#cuentas/resumen`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const antesDelAncla = await page.evaluate(() => {
    const clave = "flowtracker.v3.profile." + JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId;
    const doc = JSON.parse(localStorage.getItem(clave));
    const cuenta = doc.accounts.find((a) => a.deletedAt == null);
    if (!cuenta) return { sinCuenta: true };
    const antes = cuenta.openingAsOf.slice(0, 8) + "01";
    doc.movements.push({ kind: "income", id: "antes-del-ancla", amountMinor: 50000, date: antes, accountId: cuenta.id, sourceId: doc.incomeSources[0]?.id, createdAt: Date.now(), updatedAt: Date.now() });
    localStorage.setItem(clave, JSON.stringify(doc));
    return { cuenta: cuenta.name, ancla: cuenta.openingAsOf, fecha: antes };
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  // Cuentas es una lista: la fila avisa en corto y la hoja de la cuenta da la frase entera.
  const avisa = await page.evaluate(() => [...document.querySelectorAll(".task-row-list .task-row")]
    .map((n) => n.innerText).filter((t) => /anterior(es)? al .*saldo inicial/i.test(t)).length);
  record("account-flags-movements-before-its-opening", antesDelAncla.sinCuenta !== true && avisa >= 1,
    { ...antesDelAncla, filasQueAvisan: avisa });

  /* La casilla de cobertura de Análisis › Indicadores se fue; la cifra vive
     en el titular de «Meses de gasto cubiertos» (Cuentas › Resumen, adonde
     lleva el alias). Se exige que el titular diga la misma cifra que el
     último mes de su propia tabla. */
  await page.goto(`${baseUrl}/#analisis/indicadores`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !document.querySelector(".chart-loading"), null, { timeout: 8_000 }).catch(() => {});
  const cobertura = await page.evaluate(() => {
    const panel = [...document.querySelectorAll(".domain-panel")].find((p) => p.querySelector("h2, h3")?.textContent?.trim() === "Meses de gasto cubiertos");
    const filas = [...(panel?.querySelectorAll(".sr-only table tbody tr") ?? [])].map((f) => f.querySelector("td")?.textContent?.trim() ?? "");
    return { casilla: panel?.querySelector(".chart-conclusion")?.textContent?.trim(), panelValor: [...filas].reverse().find((t) => /\d/.test(t)) };
  });
  const mesesDe = (texto) => { const m = (texto ?? "").match(/(\d+(?:[.,]\d+)?)\s*mes(es)?/); return m ? Number(m[1].replace(",", ".")).toFixed(1) : /sin base|Aún sin ciclos/i.test(texto ?? "") ? "sin base" : null; };
  const casillaMeses = mesesDe(cobertura.casilla);
  const panelMeses = mesesDe(cobertura.panelValor);
  record("coverage-agrees-with-its-own-baseline",
    casillaMeses != null && panelMeses != null && casillaMeses === panelMeses,
    { ...cobertura, casillaMeses, panelMeses });

  /* Y cada fecha conocida se llama por lo que es. La pantalla escribía
     «Pago de tarjeta» a mano para TODOS los eventos: el sueldo de la demo,
     +S/ 2,900.00, salía rotulado así, mientras la línea siguiente del mismo
     código ya miraba `kind === "income"` para pintarlo en verde. Se exige
     que un evento de ENTRADA no se llame pago de tarjeta, y que la lista
     use más de un rótulo. */
  /* RETIRADA (2026-09-24): la lista de fechas conocidas de Análisis ›
     Indicadores ya no existe. El único sitio que hoy escribe «Pago de
     tarjeta» es el calendario de Inicio (OverviewCalendar, rama del pago de
     tarjeta), que rotula cada marca por su tipo. No hay rótulo a mano que
     vigilar; si vuelve una lista de fechas, esta comprobación vuelve con ella. */

  await page.goto(`${baseUrl}/#credito/compromisos`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const costo = await page.evaluate(() => {
    // «Costo de tu crédito» (Deudas › Cuotas): cada fila rotula su cifra.
    const filas = [...document.querySelectorAll(".cost-row")];
    return {
      filas: filas.length,
      // El rótulo va una vez sobre la lista, no en cada fila.
      rotulos: [...document.querySelectorAll(".cost-list-note")].filter((n) => /Lo que debes hasta tu próximo estado/i.test(n.innerText)).length,
      instrucciones: document.querySelectorAll(".cost-where-to-declare").length,
      sueltas: filas.filter((f) => /Agrega la TEA/i.test(f.innerText)).length
    };
  });
  record("credit-cost-figure-says-what-it-is",
    costo.filas > 0 && costo.rotulos === 1 && costo.sueltas === 0 && costo.instrucciones <= 1,
    costo);

  /* Y toda fila con TASA declara su pago mínimo: el del banco o, desde el PR 56,
     uno estimado; ya nunca «Sin declarar». Sin él, la línea más útil de la fila —«pagando solo el
     mínimo»— desaparecía en silencio y nadie sabía qué faltaba para
     recuperarla, mientras la fila de arriba sí sabía decir «Tasa · Sin
     declarar». Se siembra una tarjeta CON tasa y SIN mínimo. */
  const claveTea = await page.evaluate(() => "flowtracker.v3.profile." + JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId);
  const libroTea = await page.evaluate((clave) => localStorage.getItem(clave), claveTea);
  await page.evaluate((clave) => {
    const doc = JSON.parse(localStorage.getItem(clave));
    doc.creditCards = doc.creditCards.map((card) => ({ ...card, annualRatePercent: 24.5, minimumPaymentPercent: undefined }));
    localStorage.setItem(clave, JSON.stringify(doc));
  }, claveTea);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  await page.goto(`${baseUrl}/#credito/compromisos`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  /* El pago mínimo se declara en la HOJA de cada fila (la fila sólo lleva
     tasa e interés de un mes). Se abre cada fila con tasa y se lee su hoja. */
  const sinMinimo = { conTasa: 0, declaranMinimo: 0, loDicenAusente: 0 };
  const filasConTasa = page.locator(".cost-row").filter({ hasText: "%" });
  sinMinimo.conTasa = await filasConTasa.count();
  for (let k = 0; k < sinMinimo.conTasa; k += 1) {
    await filasConTasa.nth(k).locator("button").click();
    const hoja = page.locator(".cost-detail").last();
    await hoja.waitFor();
    const texto = await hoja.innerText();
    if (/Pago mínimo/.test(texto)) sinMinimo.declaranMinimo += 1;
    if (/Pago mínimo\s*\n?\s*Sin declarar/.test(texto)) sinMinimo.loDicenAusente += 1;
    await page.getByRole("button", { name: /^(Cerrar|Atrás)$/ }).last().click();
    await page.waitForTimeout(250);
  }
  await page.evaluate(([clave, original]) => localStorage.setItem(clave, original), [claveTea, libroTea]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  record("credit-cost-row-declares-its-minimum-payment",
    sinMinimo.conTasa > 0 && sinMinimo.declaranMinimo === sinMinimo.conTasa && sinMinimo.loDicenAusente === 0,
    sinMinimo);

  await page.goto(`${baseUrl}/#metas`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Nueva meta/ }).first().click();
  await page.waitForTimeout(200);
  await page.getByLabel("Nombre").fill("Colchón de seis meses");
  /* El desplegable del producto no es un `<select>` nativo sino un combobox
     propio: se abre y se elige la opción, como lo haría una persona. */
  await page.getByLabel("Cómo se fija la meta").click();
  await page.getByRole("option", { name: /Meses de gastos/ }).click();
  await page.waitForTimeout(250);
  const pistaDerivada = await page.evaluate(() => document.querySelector(".goal-derived-target")?.textContent?.trim());
  await page.getByRole("button", { name: "Crear meta" }).click();
  await page.waitForTimeout(700);
  const metaPorMeses = await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem(`flowtracker.v3.profile.${JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId}`));
    const goal = doc.savingsGoals.find((g) => g.name === "Colchón de seis meses");
    const fila = [...document.querySelectorAll(".category-plan-list article, .category-plan-list > *")].map((n) => n.innerText).find((t) => /Colchón de seis meses/.test(t ?? ""));
    return { modo: goal?.targetMode, meses: goal?.monthsOfExpenses, montoFijo: goal?.targetAmountMinor, fila: (fila ?? "").replace(/\n/g, " · ") };
  });
  record("goal-target-can-be-months-of-expenses",
    metaPorMeses.modo === "monthsOfExpenses" && metaPorMeses.meses === 6 && metaPorMeses.montoFijo === 0
      && /gasto medio/.test(pistaDerivada ?? "") && /6 meses de gastos/.test(metaPorMeses.fila),
    { pistaDerivada, ...metaPorMeses });

  // «Personalizar» vive en la hoja «Más acciones de <tarjeta>».
  await page.goto(`${baseUrl}/#credito/resumen`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /^Más acciones de / }).first().click();
  await page.getByRole("button", { name: /Personalizar/ }).first().click();
  const campoApertura = page.getByLabel(/^Deuda inicial de .* en PEN$/).first();
  const aperturaAntes = await campoApertura.inputValue();
  await campoApertura.fill("500.00");
  await page.getByRole("button", { name: "Guardar deuda inicial" }).first().click();
  await page.waitForTimeout(600);
  const apertura = await page.evaluate(() => {
    const card = JSON.parse(localStorage.getItem(`flowtracker.v3.profile.${JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId}`)).creditCards[0];
    return {
      guardado: card.openingDebtMinorByCurrency?.PEN ?? card.openingDebtMinor,
      fecha: card.openingAsOf,
      formularioCerrado: !document.querySelector(".card-opening-form")
    };
  });
  record("credit-opening-debt-editable", apertura.guardado === 50000 && apertura.formularioCerrado,
    { aperturaAntes, ...apertura });

  /* Y la parte que le faltaba: declarar que parte de esa deuda son cuotas.
     Sin esto, una lavadora en 3×612.35 se leía como 1 837.05 venciendo de
     golpe en el siguiente pago, que es justo lo que el banco no cobra. */
  /* `innerText` devuelve el texto YA transformado por la hoja de estilo, que
     pone estos rótulos en mayúsculas. */
  const leerCarril = () => page.evaluate(() => {
    const texto = document.querySelector(".credit-currency-lane")?.innerText?.replace(/\n+/g, " | ") ?? "";
    const cifra = (rotulo) => {
      const m = new RegExp(`${rotulo}\\s*\\|\\s*S/\\s*([\\d,]+\\.\\d{2})`, "i").exec(texto);
      return m ? Math.round(Number(m[1].replace(/,/g, "")) * 100) : 0;
    };
    return { deuda: cifra("DEUDA ACTUAL"), esteMes: cifra("PAGO DE ESTE MES"), proximo: cifra("PAGO DEL PRÓXIMO"), futuras: cifra("ADELANTE") };
  });
  const sueltoPEN = () => page.getByLabel(/^Deuda inicial de .* en PEN$/);
  const CUOTA = 61235;

  /* Su situación exacta: primero se carga la deuda TOTAL que dice el estado
     de cuenta —el orden en que la gente lo hace— y después se declara qué
     parte de ella son cuotas. */
  await page.getByRole("button", { name: /^Más acciones de / }).first().click();
  await page.getByRole("button", { name: /Personalizar/ }).first().click();
  await sueltoPEN().fill("1951.30");
  await page.getByRole("button", { name: "Guardar deuda inicial" }).first().click();
  await page.waitForTimeout(600);
  const carrilAntes = await leerCarril();

  await page.getByRole("button", { name: /^Más acciones de / }).first().click();
  await page.getByRole("button", { name: /Personalizar/ }).first().click();
  await page.getByLabel("Nombre de la compra en cuotas").fill("Lavadora");
  await page.getByLabel("Monto de cada cuota").fill("612.35");
  await page.getByLabel("Número de cuotas pendientes").fill("3");
  const sueltoAntes = await sueltoPEN().inputValue();
  await page.getByRole("button", { name: "Añadir cuotas" }).click();
  await page.waitForTimeout(300);
  /* Declarar cuotas DESCUENTA su total de la parte suelta. Sin esto, quien
     carga la deuda total y después dice «de eso, tanto son cuotas» termina
     debiendo el doble: le pasó con 1 951.30 + 1 837.05 = 3 788.35. */
  const sueltoDespues = await sueltoPEN().inputValue();

  /* Y la otra rama: si lo suelto NO cubre las cuotas, no se toca —descontarlo
     dejaría un negativo— y se avisa en vez de callar. */
  await page.getByLabel("Nombre de la compra en cuotas").fill("Algo enorme");
  await page.getByLabel("Monto de cada cuota").fill("9999.00");
  await page.getByLabel("Número de cuotas pendientes").fill("2");
  await page.getByRole("button", { name: "Añadir cuotas" }).click();
  await page.waitForTimeout(300);
  const sinCubrir = await page.evaluate(() => ({
    suelto: document.querySelector('.card-opening-form input[aria-label^="Deuda inicial"]')?.value,
    aviso: [...document.querySelectorAll(".card-opening-form [role='status']")].map((n) => n.textContent).join(" ")
  }));
  await page.getByRole("button", { name: /^Quitar Algo enorme$/ }).click();
  await page.waitForTimeout(200);

  record("credit-opening-installments-discount-the-loose-part",
    Math.round(Number(sueltoAntes) * 100) - Math.round(Number(sueltoDespues) * 100) === 3 * CUOTA
      && sinCubrir.suelto === sueltoDespues
      && /no cubre/i.test(sinCubrir.aviso),
    { sueltoAntes, sueltoDespues, sinCubrir });

  await page.getByRole("button", { name: "Guardar deuda inicial" }).first().click();
  await page.waitForTimeout(600);
  const carrilDespues = await leerCarril();
  const plan = await page.evaluate(() => JSON.parse(localStorage.getItem(`flowtracker.v3.profile.${JSON.parse(localStorage.getItem("flowtracker.v3.registry")).activeProfileId}`)).creditCards[0].openingInstallments?.[0]);

  /* Lo que se pina es la propiedad, no las casillas: decir que parte de una
     deuda ya cargada son cuotas NO cambia CUÁNTO se debe, sólo CUÁNDO, y
     saca de lo exigible ya al menos una cuota. En qué casilla cae cada una
     depende del día de cierre de la tarjeta, así que eso no se afirma.
     Sin el reparto, la deuda no se mueve de sitio y `futuras` no crece. */
  record("credit-opening-installments-declarable",
    plan?.count === 3 && plan?.amountMinor === CUOTA
      && carrilDespues.deuda === carrilAntes.deuda
      && carrilDespues.futuras - carrilAntes.futuras >= CUOTA
      && (carrilDespues.esteMes + carrilDespues.proximo) <= (carrilAntes.esteMes + carrilAntes.proximo) - CUOTA,
    { carrilAntes, carrilDespues, plan });

  await page.goto(`${baseUrl}/#credito/compromisos`, { waitUntil: "networkidle" });
  // Deudas › Cuotas: «Compras en cuotas» (filas), «Cuotas por estado de cuenta» (gráfico con tabla) y la cifra «Cuotas por pagar».
  await page.waitForFunction(() => !document.querySelector(".chart-loading"), null, { timeout: 8_000 }).catch(() => {});
  const commitments = await page.evaluate(() => ({
    freeBadges: [...document.querySelectorAll(".plan-list .task-row-meta > span")].map((node) => node.textContent?.trim()).filter((t) => /sin intereses/i.test(t ?? "")).map(() => "Sin intereses"),
    planRows: document.querySelectorAll(".plan-list .progress-row").length,
    monthRows: document.querySelectorAll(".commitments-panel .deuda-meses-barras > li").length,
    committedKpi: document.querySelector(".commitments-view .task-block-value")?.textContent?.trim() ?? ""
  }));
  /* Y la lavadora declarada al abrir la tarjeta tiene que estar AQUÍ también.
     Estaba en el resumen de la tarjeta y esta pantalla decía «sin cuotas
     pendientes» con 0 compras en cuotas, porque exigía un movimiento y los
     planes de apertura no tienen uno. */
  const aperturaEnCompromisos = await page.evaluate(() => {
    const texto = document.querySelector(".main-content")?.innerText?.replace(/\n+/g, " | ") ?? "";
    return { nombraLaCompra: /Lavadora/i.test(texto), textoCorto: texto.slice(0, 200) };
  });
  record("credit-commitments-include-opening-installments", aperturaEnCompromisos.nombraLaCompra, aperturaEnCompromisos);

  record(
    "credit-commitments-surface-interest-free",
    commitments.freeBadges.includes("Sin intereses")
      && commitments.planRows >= 1
      && commitments.monthRows >= 1
      && commitments.committedKpi.length > 0,
    commitments
  );

  // Préstamos (ADR-0008): non-card debt must reach net worth and accept a payment.
  await page.goto(`${baseUrl}/#credito/prestamos`, { waitUntil: "networkidle" });
  // Préstamos es una lista: el pago se registra desde la hoja del préstamo.
  const loanSurface = await page.evaluate(() => ({
    rows: document.querySelectorAll(".loans-view .task-row-list .task-row").length,
    balance: document.querySelector(".loans-view .task-row-amount")?.textContent?.trim() ?? "",
    kpi: document.querySelector(".loans-view .task-block-value")?.textContent?.trim() ?? ""
  }));
  const beforeLoanPayment = await readActive();
  const loanBefore = beforeLoanPayment.document.loans?.[0];
  await page.locator(".loans-view .task-row-list .task-row").first().click();
  await page.getByRole("button", { name: "Registrar pago" }).first().click();
  await page.getByLabel(/^Monto del pago de/).fill("720");
  await page.getByRole("button", { name: "Registrar pago", exact: true }).last().click();
  await page.waitForTimeout(150);
  const afterLoanPayment = await readActive();
  const loanTransfer = afterLoanPayment.document.movements.find(
    (movement) => movement.kind === "transfer" && movement.to?.kind === "loan"
  );
  record(
    "loan-payment-is-a-transfer",
    loanSurface.rows === 1
      && Boolean(loanBefore)
      && loanTransfer?.amountMinor === 72000
      && loanTransfer?.to?.id === loanBefore?.id,
    { loanSurface, transfer: loanTransfer }
  );

  await page.goto(`${baseUrl}/#cuentas/resumen`, { waitUntil: "networkidle" });
  // El patrimonio es hoy el bloque «Patrimonio neto · PEN» de Cuentas › Resumen.
  const netWorthText = await page.evaluate(() =>
    [...document.querySelectorAll(".task-block, .kpi-tile")]
      .filter((tile) => /Patrimonio neto/i.test(tile.textContent ?? ""))
      .map((tile) => tile.textContent?.trim() ?? "")
  );
  record("loan-counts-in-net-worth", netWorthText.length > 0 && !netWorthText[0].includes("S/ 23,468.00"), netWorthText);

  // Recurrencias: the expectation layer. A dated rule must reach the cash forecast,
  // which before this could only see card statements.
  // Las reglas son hoy los «gastos fijos» de Plan › Fijos.
  await page.goto(`${baseUrl}/#gastos/recurrentes`, { waitUntil: "networkidle" });
  const beforeRule = await page.evaluate(() => document.querySelectorAll(".rule-row").length);
  await page.getByRole("button", { name: /Nuevo gasto fijo/ }).click();
  const ruleSheet = page.getByRole("dialog", { name: "Nuevo gasto fijo" });
  await ruleSheet.getByPlaceholder("Ej. Alquiler").fill("Regla automatizada");
  await ruleSheet.getByLabel("Monto", { exact: true }).fill("250");
  await ruleSheet.getByLabel("Día del mes en que se repite").fill("20");
  await ruleSheet.getByRole("button", { name: "Crear gasto fijo" }).click();
  await page.waitForTimeout(150);
  const ruleState = await readActive();
  const createdRule = ruleState.document.recurringRules.find((rule) => rule.label === "Regla automatizada");
  record(
    "recurring-rule-create",
    createdRule?.type === "expense"
      && createdRule?.amountMinor === 25000
      && createdRule?.cadence === "monthly"
      && createdRule?.dueDay === 20
      && await page.evaluate(() => document.querySelectorAll(".rule-row").length) === beforeRule + 1,
    createdRule
  );

  const forecastWithRule = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll(".kpi-tile")];
    return tiles.map((tile) => tile.textContent?.trim() ?? "");
  });
  record("recurring-rule-visible-kpis", forecastWithRule.some((text) => /Gastos fijos al mes|Gastos fijos registrados|Reglas activas/.test(text)), forecastWithRule.slice(0, 3));

  await page.goto(`${baseUrl}/#gastos/recurrentes`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /^Editar Regla automatizada/ }).click();
  await page.getByRole("button", { name: "Retirar Regla automatizada" }).click();
  await page.getByRole("button", { name: "Retirar", exact: true }).click();
  await page.waitForTimeout(150);
  const afterRemoval = await readActive();
  record(
    "recurring-rule-remove",
    afterRemoval.document.recurringRules.find((rule) => rule.label === "Regla automatizada")?.deletedAt != null,
    { rules: afterRemoval.document.recurringRules.length }
  );

  // Back to the expense list: the checks below continue from there.
  await page.goto(`${baseUrl}/#gastos/movimientos`, { waitUntil: "networkidle" });

  await page.getByRole("button", { name: "Editar Compra de prueba automatizada" }).click();
  const editDialog = page.getByRole("dialog");
  const editPrefill = {
    description: await editDialog.getByPlaceholder("Ej. mercado semanal").inputValue(),
    amount: await editDialog.getByLabel("Monto en soles").inputValue(),
    title: await editDialog.getByRole("heading", { name: "Editar gasto" }).count(),
    categoryGroup: (await editDialog.locator('.category-group-grid [aria-checked="true"]').innerText()).trim(),
    subcategory: (await editDialog.locator('.subcategory-grid [aria-checked="true"]').innerText()).trim()
  };
  record(
    "movement-edit-prefill",
    editPrefill.description === "Compra de prueba automatizada" &&
      editPrefill.amount === "123.45" &&
      editPrefill.title === 1 &&
      editPrefill.categoryGroup.includes("Esenciales") &&
      editPrefill.subcategory.includes("Transporte"),
    editPrefill
  );
  await editDialog.getByPlaceholder("Ej. mercado semanal").fill("Compra corregida automatizada");
  await editDialog.getByLabel("Monto en soles").fill("100.25");
  await editDialog.getByRole("radio", { name: "Fijo", exact: true }).click();
  await editDialog.getByRole("radio", { name: "Salud", exact: true }).click();
  await editDialog.getByRole("button", { name: "Guardar cambios" }).click();
  await sinDialogo();
  await page.getByRole("status").filter({ hasText: "Movimiento actualizado" }).waitFor();
  const edited = await readActive();
  const editedMovements = edited.document.movements.filter((movement) => movement.note === "Compra corregida automatizada");
  record(
    "movement-edit-v3",
    editedMovements.length === 1 && editedMovements[0].amountMinor === 10025 && editedMovements[0].behavior === "fixed" && editedMovements[0].categoryId === "health" && !edited.document.movements.some((movement) => movement.note === "Compra de prueba automatizada"),
    editedMovements[0]
  );

  await page.getByRole("button", { name: "Eliminar Compra corregida automatizada" }).click();
  const preserve = page.getByRole("button", { name: "Conservar" });
  record("movement-delete-safe-focus", await preserve.evaluate((node) => node === document.activeElement), "La confirmación destructiva enfoca primero la acción segura.");
  await preserve.click();
  const deleteTrigger = page.getByRole("button", { name: "Eliminar Compra corregida automatizada" });
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Eliminar Compra corregida automatizada");
  record("movement-delete-cancel", await deleteTrigger.count() === 1 && await deleteTrigger.evaluate((node) => node === document.activeElement), "Cancelar preserva el dato y devuelve el foco al disparador.");
  await deleteTrigger.click();
  await page.getByRole("button", { name: "Eliminar", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Movimiento eliminado" }).waitFor();
  await page.waitForFunction(() => document.activeElement !== document.body && Boolean(document.querySelector("main")?.contains(document.activeElement)));
  const deleted = await readActive();
  const tombstone = deleted.document.movements.find((movement) => movement.note === "Compra corregida automatizada");
  const deleteFocusRecovered = await page.evaluate(() => document.activeElement !== document.body && Boolean(document.querySelector("main")?.contains(document.activeElement)));
  record(
    "movement-delete-tombstone",
    typeof tombstone?.deletedAt === "number" && await page.getByText("Compra corregida automatizada", { exact: true }).count() === 0 && deleteFocusRecovered,
    { deletedAt: tombstone?.deletedAt, deleteFocusRecovered }
  );

  /* Categorías es su propia sección (2026-09-26): la categoría se crea dentro
     de su grupo, y su monto se escribe en Plan › Este ciclo, abriendo el
     grupo y tocando la cifra de la categoría. */
  await page.goto(`${baseUrl}/#categorias`, { waitUntil: "networkidle" });
  await page.locator(".category-board-group").filter({ hasText: "Estilo de vida" }).getByRole("button", { name: /^Nueva subcategoría en / }).click();
  const categoryForm = page.getByRole("dialog", { name: "Nueva categoría" });
  await categoryForm.getByPlaceholder("Ej. Comer fuera").fill("Mascotas");
  await categoryForm.getByRole("button", { name: "Guardar" }).click();
  await sinDialogo();
  await page.getByText("Mascotas", { exact: true }).first().waitFor();
  await page.goto(`${baseUrl}/#plan/presupuesto`, { waitUntil: "networkidle" });
  // El reparto: lo que hay para el ciclo, la barra por grupo y una fila por grupo.
  const budgetHierarchy = await page.evaluate(() => ({
    general: Boolean(document.querySelector(".plan-reparto-headline strong")),
    bar: document.querySelectorAll(".plan-reparto-bar").length,
    groups: document.querySelectorAll(".plan-group-row").length
  }));
  record(
    "expense-budget-visual-hierarchy",
    budgetHierarchy.general && budgetHierarchy.bar > 0 && budgetHierarchy.groups > 0,
    budgetHierarchy
  );
  const inlineEdit = await (async () => {
    const groupRow = page.locator(".plan-group-row").filter({ hasText: "Estilo de vida" });
    const rowCount = await groupRow.count();
    if (rowCount < 1) return { opened: false, rowCount, reason: "el grupo Estilo de vida no está en el reparto" };
    await groupRow.first().evaluate((node) => node.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(400);
    await groupRow.first().click();
    const detail = page.getByRole("dialog", { name: "Estilo de vida" });
    await detail.waitFor({ state: "visible", timeout: 4_000 });
    await detail.getByRole("button", { name: /^(Editar|Asignar) límite$/ }).click();
    const sheet = page.getByRole("dialog", { name: "Límite de Estilo de vida" });
    const amount = sheet.getByLabel("Límite por ciclo");
    const opened = await amount.waitFor({ state: "visible", timeout: 4_000 }).then(() => true, () => false);
    if (!opened) return { opened: false, rowCount, dialogs: await page.getByRole("dialog").evaluateAll((ds) => ds.map((d) => d.innerText.slice(0, 60))), reason: "la hoja del monto no se abrió" };
    await amount.fill("260");
    await sheet.getByRole("button", { name: "Guardar" }).click();
    await sinDialogo();
    await page.waitForTimeout(600);
    return { opened: true, rowCount };
  })();
  record("category-budget-inline-edit", inlineEdit.opened, inlineEdit);
  const categorized = await readActive();
  const customCategory = categorized.document.categories.find((category) => category.name === "Mascotas");
  record("category-create-v3", customCategory?.id.startsWith("cat-") && customCategory.groupId === "g-lifestyle" && categorized.document.categoryGroups.find((group) => group.id === "g-lifestyle")?.budgetMinor === 26000 && customCategory.colorRole === "custom", customCategory);

  await page.locator(".riel-buscar").click();
  await page.getByRole("option", { name: "Buscar movimientos" }).click();
  await search.waitFor({ state: "visible" });
  await page.waitForFunction(() => document.activeElement?.id === "transaction-search");
  record(
    "search-from-category-editor",
    await search.isVisible() && await search.evaluate((node) => node === document.activeElement),
    "Buscar movimientos cierra el editor de categorías antes de enfocar la consulta."
  );

  // Exportar es una hoja propia (Revamp F6): se llega desde Ajustes › Respaldo.
  await page.goto(`${baseUrl}/#settings/datos-respaldo`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Exportar CSV del ciclo" }).click();
  const [csvDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /Descargar CSV del ciclo/ }).click()
  ]);
  await sinDialogo();
  const csvPath = await csvDownload.path();
  const csv = csvPath ? fs.readFileSync(csvPath, "utf8") : "";
  record("analysis-export", /^flowtracker-reporte-\d{4}-\d{2}\.csv$/.test(csvDownload.suggestedFilename()) && csv.includes('"fecha","descripcion","tipo"'), { filename: csvDownload.suggestedFilename(), bytes: csv.length });

  /* Y el archivo que SALE de la app habla el idioma de la app.
     El CSV escribía `expense`, `income` y `fixed` —las claves internas del
     modelo— en un archivo que se abre en Excel, mientras la vista previa de
     la misma pantalla decía «Gasto», «Ingreso» y «Fijo». Dentro de la misma
     celda una rama estaba traducida y la otra no. El gasto de Gonzalo es
     `flexible`, que se escribe igual en los dos idiomas, así que sus datos
     escondían la mitad del defecto: se comprueba contra la demo, que tiene
     gastos fijos. */
  const celdasDelCsv = csv.split("\n").slice(1).flatMap((linea) => linea.split(",").map((celda) => celda.replace(/^"|"$/g, "")));
  const clavesInternas = celdasDelCsv.filter((celda) => ["expense", "income", "transfer", "fixed", "flexible", "refund"].includes(celda));
  const tiposEnEspanol = celdasDelCsv.filter((celda) => ["Gasto", "Ingreso", "Reembolso"].includes(celda));
  record("csv-speaks-the-app-language", clavesInternas.length === 0 && tiposEnEspanol.length > 0,
    { clavesInternas: clavesInternas.slice(0, 6), tiposEnEspanol: tiposEnEspanol.length, filas: csv.split("\n").length - 1 });

  await page.getByRole("link", { name: "Ajustes", exact: true }).click();
  /* La pestaña que se quiere, dicha por su nombre. Depender de cuál abre
     Ajustes por defecto ató este check a un orden que cambió al aparecer la
     pestaña Cuenta, y el gate se cayó por una razón que no era un defecto. */
  await page.evaluate(() => { location.hash = "settings/apariencia"; });
  /* Desde 2026-09-25 Apariencia tiene UN interruptor, el tema (Gonzalo: «el
     tema sí, ese es el único que veo realmente relevante»). Animaciones y
     vista compacta salieron: el movimiento lo decide el sistema. En su lugar,
     Avisos › cuándo avisar de un pago fijo. */
  await page.getByRole("radio", { name: "Oscuro" }).click();
  await page.evaluate(() => { location.hash = "settings/avisos"; });
  await page.getByRole("combobox", { name: "Anticipación del aviso" }).click();
  await page.getByRole("option", { name: "1 semana antes" }).click();
  await page.waitForTimeout(300);
  const interruptores = await page.evaluate(() => [...document.querySelectorAll(".setting-row")].map((fila) => ({
    titulo: fila.querySelector("strong")?.textContent?.trim() ?? "",
    interruptor: Boolean(fila.querySelector('[role="switch"]'))
  })));
  record("appearance-switch-describes-its-on-position",
    /* Un interruptor, «Con la app cerrada»: la misma decisión de avisos
       llevada a notificaciones del sistema. El tema se elige entre tres. */
    interruptores.filter((fila) => fila.interruptor).length === 1
      && !interruptores.some((fila) => /Animaciones|compacta/i.test(fila.titulo))
      && interruptores.some((fila) => /Al abrir la app/.test(fila.titulo))
      && interruptores.some((fila) => /Con la app cerrada/.test(fila.titulo)),
    interruptores);

  const preferences = await readActive();
  const preferenceDom = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme, motion: document.documentElement.dataset.motion, density: document.documentElement.dataset.density }));
  record(
    "functional-preferences-v3",
    preferences.document.preferences.theme === "dark" && preferences.document.preferences.dueReminderDays === 7
      && preferenceDom.theme === "dark" && preferenceDom.motion === "on" && preferenceDom.density === "comfortable",
    { stored: preferences.document.preferences, dom: preferenceDom }
  );
  await page.reload({ waitUntil: "networkidle" });
  await page.evaluate(() => { location.hash = "settings/avisos"; });
  await page.waitForTimeout(500);
  const restoredPreferenceDom = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme,
    aviso: document.querySelector('[aria-label="Anticipación del aviso"]')?.textContent?.trim() }));
  record("preference-persistence", restoredPreferenceDom.theme === "dark" && /1 semana antes/.test(restoredPreferenceDom.aviso ?? ""), restoredPreferenceDom);

  await page.locator(".ajustes").getByRole("link", { name: /^Respaldo/ }).click();

  const [backupDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exportar respaldo" }).click()
  ]);
  const backupPath = await backupDownload.path();
  const backupDocument = JSON.parse(fs.readFileSync(backupPath, "utf8"));
  record(
    "backup-export-v3",
    backupDownload.suggestedFilename() === "flowtracker-respaldo.json" && backupDocument.schema === "flowtracker.local-backup" && backupDocument.schemaVersion === 3 && backupDocument.data.meta.schemaVersion === 3 && backupDocument.data.categories.some((category) => category.name === "Mascotas"),
    { filename: backupDownload.suggestedFilename(), schema: backupDocument.schema, schemaVersion: backupDocument.schemaVersion }
  );

  await page.locator("#reset-local-data").click();
  await page.getByRole("button", { name: "Empezar de nuevo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Movimientos eliminados" }).waitFor();
  await page.getByLabel("Seleccionar respaldo JSON").setInputFiles(backupPath);
  const keepCurrent = page.getByRole("button", { name: "Conservar datos actuales" });
  await keepCurrent.waitFor();
  record("backup-restore-safe-focus", await keepCurrent.evaluate((node) => node === document.activeElement), "Un respaldo válido se resume antes de reemplazar y enfoca primero Conservar.");
  await keepCurrent.click();
  await page.waitForFunction(() => document.activeElement?.id === "backup-import-trigger");
  record("backup-restore-cancel-focus", await page.locator("#backup-import-trigger").evaluate((node) => node === document.activeElement), "Cancelar vuelve al disparador de importación.");

  await page.getByLabel("Seleccionar respaldo JSON").setInputFiles(backupPath);
  await page.getByRole("button", { name: "Restaurar datos" }).click();
  await page.getByRole("status").filter({ hasText: "Respaldo restaurado" }).waitFor();
  const restoredBackup = await readActive();
  record(
    "backup-restore-v3",
    restoredBackup.document.categories.some((category) => category.name === "Mascotas") && restoredBackup.document.preferences.theme === "dark" && restoredBackup.document.preferences.dueReminderDays === 7,
    { categories: restoredBackup.document.categories.length, preferences: restoredBackup.document.preferences }
  );

  await page.getByLabel("Seleccionar respaldo JSON").setInputFiles({ name: "respaldo-invalido.json", mimeType: "application/json", buffer: Buffer.from("{esto no es json") });
  const importAlert = page.getByRole("alert").filter({ hasText: "No se pudo leer el archivo" });
  await importAlert.waitFor();
  record("backup-import-error", await importAlert.count() === 1, "El JSON inválido produce un error recuperable y nombrado.");
  await page.getByRole("button", { name: "Cerrar aviso" }).click();

  const routeAliases = [];
  for (const [alias, canonical, heading] of [
    // Revamp: Inicio abre en Resumen y las tarjetas viven en Deudas.
    ["overview", "inicio/resumen", "Tu ciclo mensual"],
    ["inicio", "inicio/resumen", "Tu ciclo mensual"],
    ["tarjetas", "deudas/tarjetas", "Deudas"]
  ]) {
    await page.goto(`${baseUrl}/#${alias}`, { waitUntil: "networkidle" });
    await page.waitForURL(new RegExp(`#${canonical.replace("/", "\\/")}$`));
    routeAliases.push({ alias, expected: canonical, canonical: page.url().split("#")[1], rendered: await page.getByRole("heading", { name: heading }).count() >= 1 });
  }
  record("navigation-route-alias", routeAliases.every((item) => item.canonical === item.expected && item.rendered), routeAliases);

  // Alias viejos a sus rutas de hoy: Gastos › Presupuesto → Plan, Gastos › Categorías → Plan, Crédito → Deudas.
  // (Análisis › Presupuesto vuelve a existir desde el 2026-12-12: es una lectura.)
  await page.goto(`${baseUrl}/#gastos/presupuesto`, { waitUntil: "networkidle" });
  await page.waitForURL(/#plan\/presupuesto$/);
  await page.getByRole("tabpanel", { name: "Plan · Este ciclo", exact: true }).waitFor();
  record("navigation-tab-alias", await page.locator('[role="tab"][aria-selected="true"]', { hasText: "Este ciclo" }).count() >= 1, page.url());

  await page.goto(`${baseUrl}/#gastos/categorias-planes`, { waitUntil: "networkidle" });
  await page.reload({ waitUntil: "networkidle" });
  record("navigation-deep-link-refresh", page.url().endsWith("#categorias") && await page.getByRole("region", { name: "Categorías", exact: true }).count() === 1, page.url());
  // Plan recuerda su última pestaña al volver desde otra sección.
  await page.goto(`${baseUrl}/#plan/proximos`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "Inicio", exact: true }).click();
  await page.getByRole("link", { name: "Plan", exact: true }).click();
  await page.getByRole("tabpanel", { name: "Plan · Próximos", exact: true }).waitFor({ timeout: 5_000 }).catch(() => {});
  record("navigation-tab-memory", page.url().endsWith("#plan/proximos") && await page.getByRole("tabpanel", { name: "Plan · Próximos", exact: true }).count() === 1, page.url());

  await page.evaluate(() => { window.location.hash = "credito"; });
  await page.waitForURL(/#deudas\/tarjetas$/);
  await page.goBack();
  await page.waitForURL(/#plan\/proximos$/);
  record("navigation-history", await page.getByRole("tabpanel", { name: "Plan · Próximos", exact: true }).count() === 1, page.url());

  await page.goto(`${baseUrl}/?state=error#inicio/tarjetas`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Reintentar" }).click();
  await page.waitForLoadState("networkidle");
  record("error-recovery", !page.url().includes("state=error") && await page.getByRole("alert").count() === 0, page.url());

  const originalProfileState = await readActive();
  const originalProfileName = originalProfileState.registry.profiles.find((profile) => profile.id === originalProfileState.registry.activeProfileId)?.name;
  await page.locator("#profile-hub-trigger").click();
  await page.locator(".perfil-menu").waitFor();
  record("profile-hub-selection-only", await page.locator(".perfil-menu form").count() === 0 && await page.getByRole("button", { name: /Crear/ }).count() === 0,
    "The profile menu contains only profile choices.");
  await page.keyboard.press("Escape");
  await page.goto(`${baseUrl}/#settings/perfiles`, { waitUntil: "networkidle" });
  /* Perfiles vive en su panel y crea en una hoja «Nuevo perfil». La casa nace
     contigo (store.createProfile, Gonzalo 2026-09-20): un solo integrante, tu
     perfil; la otra persona entra después con una invitación. */
  await page.getByRole("button", { name: "Nuevo perfil" }).click();
  const newProfileSheet = page.getByRole("dialog", { name: "Nuevo perfil" });
  await newProfileSheet.waitFor();
  const newSpaceName = "Proyecto QA";
  await newProfileSheet.getByPlaceholder("Ej. Negocio").fill(newSpaceName);
  await newProfileSheet.getByRole("button", { name: "Crear perfil" }).click();
  await sinDialogo();
  const createdProfileState = await readActive();
  record("profile-hub-create-switch", createdProfileState.registry.profiles.length === 2
    && createdProfileState.registry.profiles.find((profile) => profile.id === createdProfileState.registry.activeProfileId)?.name === newSpaceName,
  { active: createdProfileState.registry.activeProfileId, profiles: createdProfileState.registry.profiles.map((profile) => profile.name) });

  await page.goto(`${baseUrl}/#settings/perfiles`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Nuevo perfil" }).click();
  const sharedProfileDialog = page.getByRole("dialog", { name: "Nuevo perfil" });
  await sharedProfileDialog.getByRole("radio", { name: "Compartido" }).click();
  await sharedProfileDialog.getByPlaceholder("Ej. La casa").fill("Hogar QA");
  record("shared-profile-members", /otra persona entra después/.test(await sharedProfileDialog.innerText()),
    "La casa nace contigo y el formulario dice que la otra persona entra con una invitación.");
  await sharedProfileDialog.getByRole("button", { name: "Crear perfil" }).click();
  await sinDialogo();
  const sharedProfileState = await readActive();
  const sharedProfile = sharedProfileState.registry.profiles.find((profile) => profile.id === sharedProfileState.registry.activeProfileId);
  record("shared-profile-create", sharedProfile?.kind === "shared" && sharedProfile.linkedProfileIds?.length === 1 && sharedProfileState.document.accounts.length === 0,
    { profile: sharedProfile, accounts: sharedProfileState.document.accounts.length });

  await page.goto(`${baseUrl}/#cuentas`, { waitUntil: "networkidle" });
  /* En la casa no se eligen titulares: una cuenta del perfil compartido es de
     todos sus integrantes (Gonzalo: «las cuentas de los perfiles compartidos
     no son personales»). La hoja lo dice y la cuenta nace con ellos. */
  await page.getByRole("button", { name: "Nueva cuenta" }).click();
  const newAccountSheet = page.getByRole("dialog", { name: "Nueva cuenta" });
  const fixedHolders = (await newAccountSheet.locator(".account-holders-fixed").textContent().catch(() => null))?.trim() ?? null;
  await newAccountSheet.getByLabel("Nombre", { exact: true }).fill("Cuenta mancomunada QA");
  await newAccountSheet.getByRole("button", { name: "Crear cuenta" }).click();
  await sinDialogo();
  const sharedAccountState = await readActive();
  const sharedAccount = sharedAccountState.document.accounts.find((account) => account.name === "Cuenta mancomunada QA");
  const miembros = [...(sharedProfile?.linkedProfileIds ?? [])].sort();
  record("shared-account-holder-assignment", Boolean(sharedAccount) && Boolean(fixedHolders)
    && JSON.stringify([...(sharedAccount?.holderProfileIds ?? [])].sort()) === JSON.stringify(miembros),
  { account: sharedAccount, fixedHolders, miembros });

  await page.reload({ waitUntil: "networkidle" });
  record("opens-in-last-profile", await page.locator(".profile-hub").count() === 0,
    "Con varios perfiles la app abre en el último, sin preguntar cuál.");
  await page.locator("#profile-hub-trigger").click();
  const activeSpace = page.locator('.perfil-menu .perfil-fila[aria-current="true"]');
  await activeSpace.waitFor();
  record("profile-hub-multi-profile-entry", await activeSpace.evaluate((node) => node === document.activeElement) && await page.locator(".perfil-menu .perfil-fila").count() === 3,
    "The avatar trigger opens the selector with every local space and focuses the active choice.");
  // Por su nombre accesible: «Personal» es también el TIPO que muestra otro espacio.
  await page.getByRole("button", { name: new RegExp(`^Abrir ${originalProfileName}\\.`) }).click();
  await page.waitForFunction(() => !document.querySelector(".perfil-menu"));
  const restoredProfileState = await readActive();
  record("profile-hub-select-existing", restoredProfileState.registry.profiles.find((profile) => profile.id === restoredProfileState.registry.activeProfileId)?.name === originalProfileName,
    { active: restoredProfileState.registry.activeProfileId, originalProfileName });

  const reopenedProfileTrigger = page.locator("#profile-hub-trigger");
  await reopenedProfileTrigger.click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".perfil-menu"));
  // Waited for, not sampled. The app restores focus on the animation frame AFTER the
  // hub unmounts, so checking the instant the element disappears was a coin flip: this
  // check failed 2 runs in 3 while the behaviour was correct (measured 40/40 in the
  // browser, focus always returned). A gate that fails at random stops being a gate,
  // and the temptation then is to ignore it — which is how a real regression gets
  // waved through. The assertion is unchanged in substance: if focus never comes back,
  // the wait times out and this still goes red.
  const focusReturned = await page
    .waitForFunction(() => document.activeElement?.id === "profile-hub-trigger", null, { timeout: 2_000 })
    .then(() => true, () => false);
  record("profile-hub-reopen-focus-return", focusReturned, "The persistent rail entry reopens the hub and receives focus again after Escape.");

  /* Editar un gasto no le cambia la cuenta de pago.
   *
   * Un `Select` avisaba de un cambio a cadena vacía al montarse —dos veces— y el
   * diálogo lo tomaba por una elección: `setAccountId("".slice(4))` vaciaba la
   * cuenta recién sembrada y al guardar el gasto se iba a la primera de la lista.
   * Editar la nota de un gasto en efectivo lo convertía en un gasto de la cuenta
   * sueldo, con dos saldos falseados y sin aviso (2026-09-19).
   *
   * Va aquí y no en la suite porque hacía falta un navegador de verdad: con el
   * guardarraíl quitado, las 630 pruebas y los cinco gates seguían en verde. Un
   * arreglo de esta consecuencia no puede quedar sin nada que lo sujete. */
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  // Un movimiento con el medio HEREDADO (`paymentMedium`, sin `instrumentId`), que
  // es la condición bajo la que fallaba: son los que ya viven en cualquier libro.
  const seeded = await page.evaluate(() => {
    // El perfil ACTIVO, no el primero que aparezca: con varios perfiles sembrados,
    // elegir por prefijo escribe en el libro equivocado y la fila nunca sale.
    const registry = JSON.parse(localStorage.getItem("flowtracker.v3.registry"));
    const key = `flowtracker.v3.profile.${registry.activeProfileId}`;
    const doc = JSON.parse(localStorage.getItem(key));
    const cash = doc.accounts.find((a) => a.kind === "cash") ?? doc.accounts[doc.accounts.length - 1];
    if (!cash || doc.accounts[0].id === cash.id) return null; // hace falta que NO sea la primera
    const t = Date.now();
    doc.movements.unshift({ id: "m-gate-medio", kind: "expense", amountMinor: 1_700, date: new Date().toISOString().slice(0, 10),
      paymentMethod: "debit", accountId: cash.id, paymentMedium: "cash", categoryId: doc.categories[0].id,
      behavior: "flexible", note: "GATE medio heredado", createdAt: t, updatedAt: t });
    doc.meta = { ...doc.meta, updatedAt: t };
    localStorage.setItem(key, JSON.stringify(doc));
    return { key, accountId: cash.id };
  });
  if (!seeded) {
    record("edit-keeps-payment-account", false, "No se pudo sembrar el caso: hace falta una cuenta que no sea la primera de la lista.");
  } else {
    // `reload`, no `goto` a otro hash: la app ya está viva con su documento en
    // memoria y un cambio de ruta no vuelve a leer el almacenamiento, así que la
    // fila sembrada no existiría todavía.
    await page.goto(`${baseUrl}/#gastos/movimientos`, { waitUntil: "networkidle" });
    await page.reload({ waitUntil: "networkidle" });
    // Tras recargar, la app puede abrir en el selector de espacios: entrar al activo.
    // «Continuar con …» es el nombre accesible, no el texto visible.
    const hub = page.getByRole("button", { name: /^Continuar con / });
    if (await hub.count()) {
      await hub.first().evaluate((node) => node.click());
      await page.waitForFunction(() => !document.querySelector(".profile-hub"), null, { timeout: 5_000 }).catch(() => {});
    }
    await page.getByRole("button", { name: "Editar GATE medio heredado" }).click();
    const description = page.locator(".movement-dialog input").first();
    await description.fill("GATE medio heredado · editado");
    await page.locator(".movement-dialog button", { hasText: /Guardar/ }).first().click();
    await page.waitForFunction(() => !document.querySelector(".movement-dialog"), null, { timeout: 4_000 }).catch(() => {});
    const after = await page.evaluate((info) => {
      const doc = JSON.parse(localStorage.getItem(info.key));
      return doc.movements.find((m) => m.note === "GATE medio heredado · editado")?.accountId ?? null;
    }, seeded);
    record("edit-keeps-payment-account", after === seeded.accountId,
      { expected: seeded.accountId, got: after, why: "Editar la descripción no puede mover el gasto a otra cuenta." });
  }
  // Perfil personal (2026-09-26): Plan › Próximos, Ajustes › Moneda y Ajustes › Categorías.
  await page.goto(`${baseUrl}/#plan/proximos`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const proximos = await page.evaluate(() => ({ filas: document.querySelectorAll(".plan-month-row").length, sinSueldo: /Sueldo sin registrar/.test(document.querySelector(".main-content")?.innerText ?? "") }));
  record("plan-upcoming-renders", proximos.filas > 0 || proximos.sinSueldo, proximos);

  const tasaGuardada = () => page.evaluate(() => {
    const registry = JSON.parse(localStorage.getItem("flowtracker.v3.registry") ?? "{}");
    const doc = JSON.parse(localStorage.getItem(`flowtracker.v3.profile.${registry.activeProfileId}`) ?? "{}");
    return doc.preferences?.manualFxRate?.rates?.USD ?? null;
  });
  await page.goto(`${baseUrl}/#settings/moneda`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const tasaAntes = await tasaGuardada();
  const subir = page.getByRole("button", { name: "Subir un céntimo" });
  if (tasaAntes != null && await subir.isEnabled()) { await subir.click(); await page.waitForTimeout(900); }
  const tasaDespues = await tasaGuardada();
  const dial = await page.locator(".fx-dial").count();
  record("settings-money-fx-steps", dial === 1 && (tasaAntes == null || Math.abs(tasaDespues - tasaAntes - 0.01) < 1e-9), { dial, tasaAntes, tasaDespues });

  await page.goto(`${baseUrl}/#categorias`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  // Categorías es su propia sección: con su título y fuera de las pestañas de Ajustes.
  const categoriasPropias = await page.evaluate(() => Boolean(document.querySelector('[role="region"][aria-label="Categorías"]')) && /Categorías/.test(document.querySelector("h1")?.textContent ?? ""));
  record("categories-own-section", categoriasPropias, { categoriasPropias });
} catch (error) {
  // A stack alone says WHERE it died, never WHY. This run crashes about one time in
  // three and the stack alone kept sending us after the wrong causes: a stray modal
  // blocking the page, a row remounting, the window being too small, Chromium
  // throttling animation frames — four hypotheses, all refuted by measurement, three of
  // them only AFTER the evidence below existed. So the page state goes in the report
  // and the next crash argues for itself.
  const pageState = await page.evaluate(() => {
    // Playwright will not click until an element is visible, stable, enabled and able
    // to receive pointer events. Reporting all four for the element it was waiting on
    // settles in one crash what four rounds of guessing did not.
    const describe = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {
        box: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        inViewport: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
        disabled: el.disabled === true || el.getAttribute("aria-disabled") === "true",
        visibility: getComputedStyle(el).visibility,
        pointerEvents: getComputedStyle(el).pointerEvents,
        hitsSelf: el === top || el.contains(top),
        topAtCentre: top ? `${top.tagName}.${(top.className || "").toString().slice(0, 30)}` : null
      };
    };
    const save = [...document.querySelectorAll("button[type=submit]")].find((b) => /^Guardar/.test(b.textContent ?? ""));
    return {
      backdrop: Boolean(document.querySelector(".dialog-backdrop")),
      dialogCount: document.querySelectorAll('[role="dialog"], .movement-dialog').length,
      profileHub: Boolean(document.querySelector(".profile-hub")),
      activeElement: document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName ?? null,
      hash: location.hash,
      saveButton: describe(save),
      runningAnimations: document.getAnimations().filter((a) => a.playState === "running").length
    };
  }).catch(() => null);
  record("fatal", false, {
    error: error instanceof Error ? error.stack ?? error.message : String(error),
    pageState
  });
} finally {
  await browser.close();
}

const report = { result: checks.every((check) => check.passed) ? "passed" : "failed", checks };
console.log(JSON.stringify(report, null, 2));
if (report.result !== "passed") process.exitCode = 1;
