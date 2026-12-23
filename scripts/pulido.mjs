/* La sonda de pulido del loop: una ruta, tres preguntas, cifras.
 *
 * No decide nada. Mide lo que a ojo se discute, para que un hallazgo tenga
 * número y una reparación tenga con qué morir:
 *
 *  1. ¿RESPIRA? Huecos entre vecinos DE LA MISMA FILA —un `gap` declarado no
 *     vale nada si el texto llena la columna de borde a borde—, desbordes
 *     que NO estén contenidos por un desplazador, y bordes izquierdos
 *     desiguales entre hermanos de una lista vertical.
 *  2. ¿CABE? El ancho del documento contra el del visor, y quién lo empuja.
 *  3. ¿DICE ALGO? Los vacíos de la pantalla: un hueco sin explicación es un
 *     defecto, no un estado.
 *
 * Uso:
 *   node scripts/pulido.mjs <url> <ruta> [--doc /ruta/al/documento.json] [--ancho 402]
 *
 * Con `--doc` siembra un documento real; sin él, deja que la app siembre el
 * suyo. La app tiene puerta (ADR-0010), así que siempre siembra sesión.
 */
import { chromium } from "./lib/navegador.mjs";
import { readFileSync } from "node:fs";
import { sembrarSesion } from "./lib/qa-session.mjs";

const args = process.argv.slice(2);
const baseUrl = args[0] ?? "http://127.0.0.1:4173";
const ruta = args[1] ?? "gastos/movimientos";
const docPath = args.includes("--doc") ? args[args.indexOf("--doc") + 1] : null;
const ancho = args.includes("--ancho") ? Number(args[args.indexOf("--ancho") + 1]) : 402;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: ancho, height: 874 }, isMobile: ancho < 520, hasTouch: ancho < 520 });
await sembrarSesion(context);

if (docPath) {
  const documento = JSON.parse(readFileSync(docPath, "utf8"));
  await context.addInitScript((doc) => {
    const t = Date.now();
    try {
      localStorage.setItem("flowtracker.v3.registry", JSON.stringify({
        schemaVersion: 3, activeProfileId: doc.profileId,
        profiles: [{ id: doc.profileId, name: "Gonzalo", kind: "personal", currency: "PEN", locale: "es-PE", createdAt: t, updatedAt: t }]
      }));
      localStorage.setItem(`flowtracker.v3.profile.${doc.profileId}`, JSON.stringify(doc));
    } catch { /* sin localStorage no hay nada que sembrar */ }
  }, documento);
}

const page = await context.newPage();
const errores = [];
page.on("pageerror", (error) => errores.push(error.message));
await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
await page.waitForTimeout(1400);

const medida = await page.evaluate(() => {
  const visor = document.documentElement.clientWidth;
  const contenido = (n) => {
    let p = n.parentElement;
    while (p && p !== document.documentElement) {
      if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) return true;
      p = p.parentElement;
    }
    return false;
  };
  const nombre = (n) => (n.className?.toString?.() ?? n.tagName).slice(0, 40);

  // 1 · huecos entre vecinos de la misma fila
  const juntos = [];
  for (const fila of document.querySelectorAll(".main-content [class*='grid'], .main-content [class*='figures'], .main-content [class*='values'], .main-content [class*='kpi'], .main-content [class*='row']")) {
    const hijos = [...fila.children].filter((h) => h.getBoundingClientRect().width > 20);
    if (hijos.length < 2) continue;
    const porFila = new Map();
    for (const h of hijos) {
      const r = h.getBoundingClientRect();
      const rango = document.createRange(); rango.selectNodeContents(h);
      const t = rango.getBoundingClientRect();
      const clave = Math.round(r.top);
      porFila.set(clave, [...(porFila.get(clave) ?? []), { izq: Math.round(t.left), der: Math.round(t.right) }]);
    }
    let minimo = null;
    for (const grupo of porFila.values()) {
      grupo.sort((a, b) => a.izq - b.izq);
      for (let i = 1; i < grupo.length; i += 1) {
        const hueco = grupo[i].izq - grupo[i - 1].der;
        if (minimo === null || hueco < minimo) minimo = hueco;
      }
    }
    if (minimo !== null && minimo < 8) juntos.push({ donde: nombre(fila), huecoMin: minimo });
  }

  // 2 · desbordes que nadie contiene
  const fuera = [];
  for (const n of document.querySelectorAll("body *")) {
    const r = n.getBoundingClientRect();
    if (r.width > 0 && r.right > visor + 0.5 && !contenido(n)) fuera.push({ donde: nombre(n), der: Math.round(r.right) });
  }

  // 3 · hermanos de una lista vertical que no empiezan donde sus pares
  const desalineados = [];
  for (const cont of document.querySelectorAll(".main-content [class*='list'], .main-content [class*='grid'], .main-content [class*='stack']")) {
    const hijos = [...cont.children].filter((h) => h.getBoundingClientRect().width > 40);
    if (hijos.length < 2) continue;
    const izq = [...new Set(hijos.map((h) => Math.round(h.getBoundingClientRect().left)))];
    if (izq.length > 2) desalineados.push({ donde: nombre(cont), izquierdas: izq });
  }

  // 4 · vacíos sin explicación: una cifra ausente que no dice por qué.
  //     Se saltan los adornos —marcas, insignias, SVG—: no son huecos.
  const mudos = [];
  for (const n of document.querySelectorAll(".main-content .kpi-tile")) {
    const t = (n.innerText ?? "").trim();
    if (t.length < 3) mudos.push({ donde: nombre(n) });
  }

  /* 5 · CUÁNTO HAY QUE BAJAR para ver lo que se vino a ver. Registrar y
        revisar se hacen en el teléfono: si el contenido propio de la ruta
        empieza debajo de la primera pantalla, la ruta está hecha para la
        laptop. */
  const primeroDeVerdad = document.querySelector(
    ".main-content .transaction-list li, .main-content .entity-row, .main-content .transaction-row, .main-content [class*='list'] li"
  );
  const cabecera = document.querySelector(".main-content .domain-kpis, .main-content [class*='kpis']");

  /* Y QUIÉN SE COME ESA PANTALLA: las franjas que hay por encima del primer
     contenido, con su alto. Sin el desglose, «hay que bajar 900 px» no dice
     qué recortar. */
  const franjas = [];
  if (primeroDeVerdad) {
    const tope = primeroDeVerdad.getBoundingClientRect().top;
    const visitar = (n, nivel) => {
      for (const h of n.children) {
        const r = h.getBoundingClientRect();
        if (r.height < 8 || r.top >= tope) continue;
        if (h.contains(primeroDeVerdad)) { visitar(h, nivel + 1); continue; }
        franjas.push({ nivel, donde: nombre(h), alto: Math.round(r.height) });
      }
    };
    const raiz = document.querySelector(".main-content");
    if (raiz) visitar(raiz, 0);
  }

  return {
    visor,
    anchoDocumento: document.documentElement.scrollWidth,
    juntos: juntos.slice(0, 6),
    fuera: fuera.slice(0, 6),
    desalineados: desalineados.slice(0, 6),
    mudos: mudos.slice(0, 6),
    altoDeCabecera: cabecera ? Math.round(cabecera.getBoundingClientRect().height) : null,
    primerContenidoEnY: primeroDeVerdad ? Math.round(primeroDeVerdad.getBoundingClientRect().top + window.scrollY) : null,
    altoVisor: window.innerHeight,
    franjas: franjas.sort((a, b) => b.alto - a.alto).slice(0, 8),
    texto: (document.querySelector(".main-content")?.innerText ?? "").replace(/\n+/g, " | ").slice(0, 400)
  };
});

console.log(JSON.stringify({ ruta, ancho, ...medida, errores }, null, 1));
await page.screenshot({ path: `/tmp/pulido-${ruta.replace(/\//g, "-")}-${ancho}.png`, fullPage: true });
await browser.close();
