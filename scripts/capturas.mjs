#!/usr/bin/env node
/* Capturas para mirar una pantalla como la ve la persona, con datos inventados
 * de varios ciclos (`lib/muestra.mjs`). Reemplaza a `vidrio-capturas.mjs` y a
 * los guiones que cada hilo escribía y perdía. Para comparar con una base, usa
 * `censo.mjs`.
 *
 *   npm run qa:capturas -- http://127.0.0.1:4173 /tmp/capturas
 *
 * Se ajusta con variables:
 *   RUTAS=plan/metas,categorias   por defecto, todas
 *   APARATOS=iphone,pc1440        por defecto iphone,ipad,pc; «pc» son 1280, 1440 y 1920
 *   TEMAS=claro,oscuro            por defecto claro
 *   PERFIL=personal,casa          por defecto personal
 *   CICLOS=1,8                    cuántos ciclos de historia; por defecto 8
 *   METAS=4                       cuántos fondos de ahorro (0 a 4); por defecto 1
 *   JUNTA=tarde                   con una junta: turno, tarde, recibida o completa
 *   DEVOLUCIONES=1                con devoluciones entre contactos: una por aceptar y una rechazada
 *   INGRESO=2026-12-12            en la casa, Rocco se une ese día
 *   ABRIR="Agregar"               toca ese botón antes de capturar (una hoja, un diálogo)
 *   NAVEGADOR=webkit              con el motor de Safari; así corre en cada PR (`pantallas.mjs`)
 *
 * Deja una imagen por captura, con la pantalla entera, y una hoja por ruta
 * (`hoja__….png`) con todas juntas. Termina en error si la página lanzó un
 * error, si algo se sale por el costado, si la ruta no existe o si no encontró
 * el botón. */
import fs from "node:fs";
import path from "node:path";
import { chromium, webkit } from "./lib/navegador.mjs";
import { fijarFecha, sembrarSesion } from "./lib/qa-session.mjs";
import { sembrarMuestra } from "./lib/muestra.mjs";

const HOY = "2026-12-22";
const [baseUrl = "http://127.0.0.1:4173", carpeta = "qa-capturas"] = process.argv.slice(2);
const lista = (nombre, porDefecto) => (process.env[nombre] ?? porDefecto).split(",").map((v) => v.trim()).filter(Boolean);

const TELEFONO = { isMobile: true, hasTouch: true };
const APARATOS = {
  iphone: { viewport: { width: 393, height: 852 }, ...TELEFONO },
  ipad: { viewport: { width: 820, height: 1180 }, ...TELEFONO },
  pc1280: { viewport: { width: 1280, height: 800 } },
  pc1440: { viewport: { width: 1440, height: 900 } },
  pc1920: { viewport: { width: 1920, height: 1080 } }
};
const RUTAS = {
  personal: [
    "inicio/resumen", "movimientos/todos", "plan/presupuesto", "plan/proximos", "plan/fijos", "plan/metas",
    "deudas/tarjetas", "deudas/cuotas", "deudas/prestamos", "cuentas/resumen", "cuentas/medios", "categorias",
    "analisis/resumen", "analisis/gastos", "analisis/ingresos", "analisis/flujo", "analisis/presupuesto", "analisis/patrimonio", "analisis/deudas", "analisis/metas", "analisis/fechas", "analisis/informe",
    "settings/menu", "settings/cuenta", "settings/perfiles", "settings/iphone", "settings/moneda", "settings/avisos", "settings/apariencia", "settings/datos-respaldo"
  ],
  casa: ["casa/resumen", "casa/aportes", "movimientos/todos", "plan/ciclo", "cuentas/resumen", "categorias", "analisis/resumen", "analisis/gastos", "settings/perfiles"]
};

const aparatos = lista("APARATOS", "iphone,ipad,pc").flatMap((a) => (a === "pc" ? ["pc1280", "pc1440", "pc1920"] : [a]));
const temas = lista("TEMAS", "claro");
const perfiles = lista("PERFIL", "personal");
const historias = lista("CICLOS", "8").map(Number);
const abrir = process.env.ABRIR;
const desconocido = [...aparatos.filter((a) => !APARATOS[a]), ...temas.filter((t) => !["claro", "oscuro"].includes(t)), ...perfiles.filter((p) => !RUTAS[p]), ...historias.filter((c) => !(c >= 1))];
if (desconocido.length) { console.error(`No conozco: ${desconocido.join(", ")}. Mira las opciones al inicio de scripts/capturas.mjs.`); process.exit(2); }

/** Agranda la ventana hasta que todo entre: en PC se desplaza `.page-frame-body`
 *  y en el teléfono la página, donde la barra de abajo taparía la mitad. */
const mostrarEntera = async (page) => {
  const { width, height } = page.viewportSize();
  const falta = await page.evaluate(() => {
    const cuerpo = document.querySelector(".page-frame-body");
    const dentro = cuerpo && getComputedStyle(cuerpo).overflowY !== "visible" ? cuerpo.scrollHeight - cuerpo.clientHeight : 0;
    return Math.max(dentro, document.documentElement.scrollHeight - window.innerHeight);
  });
  if (falta > 0) { await page.setViewportSize({ width, height: Math.min(height + falta, 9000) }); await page.waitForTimeout(250); }
  return () => page.setViewportSize({ width, height });
};

fs.mkdirSync(carpeta, { recursive: true });
const browser = await (process.env.NAVEGADOR === "webkit" ? webkit : chromium).launch();
const fallas = [];
const hojas = new Map();
for (const perfil of perfiles) for (const ciclos of historias) for (const tema of temas) for (const aparato of aparatos) {
  const variante = `${perfil}-${ciclos}c-${aparato}-${tema}`;
  const context = await browser.newContext({ ...APARATOS[aparato], colorScheme: tema === "oscuro" ? "dark" : "light", deviceScaleFactor: 1, reducedMotion: "reduce", locale: "es-PE", timezoneId: "America/Lima" });
  await fijarFecha(context, `${HOY}T12:00:00-05:00`);
  await sembrarSesion(context);
  await sembrarMuestra(context, { perfil, ciclos, hoy: HOY, metas: Number(process.env.METAS ?? 1), devoluciones: Boolean(process.env.DEVOLUCIONES), junta: process.env.JUNTA, ingreso: process.env.INGRESO });
  const page = await context.newPage();
  let ruta = "";
  page.on("pageerror", (e) => fallas.push(`${variante} ${ruta}: ${e.message}`));
  await page.goto(`${baseUrl}/#${lista("RUTAS", RUTAS[perfil][0])[0]}`, { waitUntil: "networkidle" });
  const elegir = page.getByRole("button", { name: perfil === "casa" ? /Continuar con La casa/ : /Continuar con Ana/ });
  if (await elegir.count()) await elegir.first().click();
  for (ruta of lista("RUTAS", RUTAS[perfil].join(","))) {
    await page.evaluate((h) => { window.location.hash = h; }, `#${ruta}`);
    await page.waitForTimeout(600);
    const abierta = await page.evaluate(() => window.location.hash.slice(1));
    if (abierta !== ruta) fallas.push(`${variante} ${ruta}: la app abrió «${abierta}»`);
    const volver = abrir ? async () => {} : await mostrarEntera(page);
    if (abrir) {
      const boton = page.getByRole("button", { name: abrir }).locator("visible=true").first();
      if (await boton.count()) { await boton.click(); await page.waitForTimeout(500); } else fallas.push(`${variante} ${ruta}: no hay un botón «${abrir}»`);
    }
    const ancho = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (ancho > 1) fallas.push(`${variante} ${ruta}: se sale ${ancho} px por el costado`);
    const archivo = path.join(carpeta, `${ruta.replaceAll("/", "-")}__${variante}.png`);
    await page.screenshot({ path: archivo, fullPage: !abrir, animations: "disabled" });
    hojas.set(ruta, [...(hojas.get(ruta) ?? []), { archivo, variante, ancho: APARATOS[aparato].viewport.width }]);
    await volver();
    if (abrir) { await page.keyboard.press("Escape"); await page.waitForTimeout(300); }
  }
  await context.close();
}

/* Una hoja por ruta: lo mismo en todos los aparatos, de un vistazo. El ancho se
 * reparte por raíz, para que el teléfono se lea al lado de tres monitores. */
const mesa = await browser.newPage({ viewport: { width: 1600, height: 900 } });
for (const [ruta, tomas] of hojas) {
  const reparto = (1560 - 16 * tomas.length) / tomas.reduce((suma, t) => suma + Math.sqrt(t.ancho), 0);
  await mesa.setContent(`<body style="margin:16px;background:#8a8a8a;font:13px system-ui;display:flex;gap:16px;align-items:flex-start">${tomas.map((t) =>
    `<figure style="margin:0"><figcaption style="padding:0 0 6px;color:#fff">${t.variante}</figcaption><img style="display:block;width:${Math.round(Math.min(t.ancho, reparto * Math.sqrt(t.ancho)))}px" src="data:image/png;base64,${fs.readFileSync(t.archivo).toString("base64")}"></figure>`).join("")}</body>`);
  await mesa.screenshot({ path: path.join(carpeta, `hoja__${ruta.replaceAll("/", "-")}.png`), fullPage: true });
}
await browser.close();

console.log(`${[...hojas.values()].flat().length} capturas y ${hojas.size} hojas en ${carpeta}`);
if (fallas.length) { console.error(`\n${fallas.join("\n")}`); process.exit(1); }
