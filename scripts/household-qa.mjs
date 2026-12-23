#!/usr/bin/env node

/* La casa, sobre datos que se parecen a los suyos.
 *
 * Los invariantes del hogar ya están probados en frío (`household.test.ts`,
 * `invariants.test.ts`). Lo que nadie miraba es si la PANTALLA dice lo mismo que
 * el dominio: el titular de «Este mes» usaba `sharedMinor`, que deja fuera lo
 * pagado desde la cuenta común, así que la cifra grande decía 334 mientras la
 * composición justo debajo sumaba 1.834. Dos números para la misma pregunta.
 *
 *     node scripts/household-qa.mjs http://127.0.0.1:4174
 */
import { chromium } from "./lib/navegador.mjs";
import { formularioEntero } from "./lib/formulario-entero.mjs";
import { fijarFecha, sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4173";
const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed: Boolean(passed), evidence });
// es-PE escribe 1,834.00: la coma es el millar y el punto el decimal.
const soles = (text) => Number((text.match(/S\/\s*([\d.,]+)/)?.[1] ?? "0").replace(/,/g, "")) || 0;

/* OJO con `paymentMedium`: el enum es transfer | debit-card | yape | plin |
   cash | other. La semilla escribía `"debit"`, que el esquema NI SIQUIERA
   ADMITE —entra por `localStorage`, saltándose la validación— y la lista de
   gastos lo imprimía tal cual: «Comida · Caja de la casa · debit». El medio
   sobra aquí: los movimientos ya declaran `paymentMethod: "debit"`. */
const seed = () => {
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const d = (day) => `${month}-${String(day).padStart(2, "0")}`;
  const profile = (id, name, kind, linked) => ({ id, name, kind, currency: "PEN", locale: "es-PE", linkedProfileIds: linked, createdAt: now, updatedAt: now });
  const blank = (id) => ({ profileId: id, movements: [], accounts: [], creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [], recurringRules: [], preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now }, meta: { updatedAt: now, schemaVersion: 3 } });
  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: "casa",
    profiles: [profile("yo", "Gonzalo", "personal"), profile("rocco", "Rocco", "personal"), profile("casa", "La casa", "shared", ["yo", "rocco"])] }));
  localStorage.setItem("flowtracker.v3.profile.rocco", JSON.stringify(blank("rocco")));
  localStorage.setItem("flowtracker.v3.profile.yo", JSON.stringify({ ...blank("yo"),
    accounts: [{ id: "bcp", name: "Cuenta sueldo", bankName: "BCP", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 320000, openingAsOf: d(1), colorRole: "income", iconKey: "bank", updatedAt: now }],
    incomeSources: [{ id: "sueldo", name: "Sueldo", updatedAt: now }],
    categories: [{ id: "c-comida", name: "Comida", kind: "expense", colorRole: "food", iconKey: "food", updatedAt: now }],
    /* Su tarjeta, porque la lavadora de la casa la paga con ella: sin una
       tarjeta en su libro el selector de cuotas no aparece y el check 8b no
       tiene qué medir. */
    creditCards: [{ id: "visa", name: "Visa", currency: "PEN", creditLimitMinor: 800000, closingDay: 20, dueDay: 5,
      /* Y unas cuotas que YA venían con ella, que es como entró el caso real:
         cuando empezó a registrar, la compra ya estaba hecha. */
      openingDebtMinor: 183705, openingAsOf: d(1),
      openingInstallments: [{ id: "oi-refri", label: "Refrigeradora", currency: "PEN", amountMinor: 61235, count: 3, startMonth: month }],
      colorRole: "other", iconKey: "card", updatedAt: now }],
    movements: [{ kind: "income", id: "i1", amountMinor: 450000, date: d(1), accountId: "bcp", sourceId: "sueldo", createdAt: now, updatedAt: now }] }));
  localStorage.setItem("flowtracker.v3.profile.casa", JSON.stringify({ ...blank("casa"),
    accounts: [
      { id: "comun", name: "Cuenta común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: d(1), colorRole: "savings", iconKey: "bank", holderProfileIds: ["yo", "rocco"], updatedAt: now },
      { id: "caja", name: "Caja de la casa", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: d(1), colorRole: "other", iconKey: "cash", holderProfileIds: ["yo", "rocco"], updatedAt: now }
    ],
    // Con sus macrogrupos propios, como nace una casa desde F1. Sin ellos todas
    // las categorías caían al cajón «Otros» y el check del diálogo no medía nada.
    categoryGroups: [
      { id: "hg-vivienda", name: "Vivienda y servicios", colorRole: "housing", emoji: "\u{1F3E0}", sortOrder: 0, updatedAt: now },
      { id: "hg-alimentacion", name: "Alimentación", colorRole: "food", emoji: "\u{1F37D}", sortOrder: 1, updatedAt: now },
      { id: "hg-aseo", name: "Aseo y limpieza", colorRole: "services", emoji: "\u{1F9F9}", sortOrder: 2, updatedAt: now },
      { id: "hg-antonia", name: "Antonia", colorRole: "other", emoji: "\u{1F408}", sortOrder: 3, updatedAt: now }
    ],
    categories: [
      { groupId: "hg-vivienda", id: "h-alq", name: "Alquiler", kind: "expense", colorRole: "housing", iconKey: "housing", emoji: "\u{1F3E0}", updatedAt: now },
      { groupId: "hg-antonia", id: "h-ant", name: "Antonia", kind: "expense", colorRole: "other", iconKey: "other", emoji: "\u{1F408}", updatedAt: now },
      { groupId: "hg-alimentacion", id: "h-com", name: "Comida", kind: "expense", colorRole: "food", iconKey: "food", emoji: "\u{1F37D}", updatedAt: now },
      { groupId: "hg-aseo", id: "h-lim", name: "Limpieza", kind: "expense", colorRole: "services", iconKey: "services", emoji: "\u{1F9F9}", updatedAt: now }
    ],
    recurringRules: [
      { id: "r-alq", label: "Alquiler", type: "expense", amountMinor: 150000, cadence: "monthly", dueDay: 4, categoryId: "h-alq", accountId: "comun", paymentMethod: "debit", behavior: "fixed", startDate: d(1), updatedAt: now },
      { id: "r-luz", label: "Luz", type: "expense", amountMinor: 12000, cadence: "monthly", dueDay: 20, categoryId: "h-lim", accountId: "comun", paymentMethod: "debit", behavior: "fixed", startDate: d(1), updatedAt: now }
    ],
    preferences: { motion: true, compact: false, startDayOfMonth: 1, householdSplitRule: [{ profileId: "rocco", capMinor: 50000 }], updatedAt: now },
    movements: [
      { kind: "expense", id: "g1", amountMinor: 150000, date: d(4), paymentMethod: "debit", behavior: "fixed", accountId: "comun", categoryId: "h-alq", description: "Alquiler", createdAt: now, updatedAt: now },
      { kind: "expense", id: "g2", amountMinor: 8900, date: d(8), paymentMethod: "debit", behavior: "flexible", accountId: "caja", categoryId: "h-ant", description: "Comida de Antonia", paidBy: "yo", linkId: "L1", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "g2b", amountMinor: 8900, date: d(8), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "caja" }, linkId: "L1", createdAt: now, updatedAt: now },
      { kind: "expense", id: "g3", amountMinor: 24500, date: d(12), paymentMethod: "debit", behavior: "flexible", accountId: "caja", categoryId: "h-com", description: "Mercado", paidBy: "yo", linkId: "L2", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "g3b", amountMinor: 24500, date: d(12), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "caja" }, linkId: "L2", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "a1", amountMinor: 50000, date: d(3), from: { kind: "account", id: "rocco", profileId: "rocco" }, to: { kind: "account", id: "comun" }, createdAt: now, updatedAt: now },
      { kind: "transfer", id: "a2", amountMinor: 120000, date: d(3), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "comun" }, createdAt: now, updatedAt: now }
    ] }));
};

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
await fijarFecha(context);
await sembrarSesion(context);
const page = await context.newPage();
const runtimeErrors = [];
page.on("pageerror", (error) => runtimeErrors.push(error.message));
await page.addInitScript(seed);

const enter = async (hash) => {
  await page.goto(`${baseUrl}/${hash}`, { waitUntil: "networkidle" });
  const choose = page.getByRole("button", { name: /Continuar con La casa/ });
  if (await choose.count() > 0) {
    await choose.first().evaluate((node) => node.click());
    await page.waitForFunction(() => !document.querySelector(".profile-hub"));
    await page.goto(`${baseUrl}/${hash}`, { waitUntil: "networkidle" });
  }
  await page.waitForTimeout(400);
};
/* Moverse SIN recargar. `addInitScript` resiembra en cada carga, así que lo
   que un check escribe (el día de Rocco) sólo sobrevive si el siguiente
   cambia de lugar por hash, como lo hace la barra. */
const go = async (hash) => {
  await page.evaluate((next) => { window.location.hash = next; }, hash);
  await page.waitForTimeout(500);
};
const closeSheets = async () => {
  for (let i = 0; i < 3 && await page.getByRole("dialog").count() > 0; i += 1) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
  }
};
/* «Gonzalo: S/ 1,120.00, Rocco: S/ 500.00» → { Gonzalo: 1120, Rocco: 500 }. */
const porPersona = (label) => Object.fromEntries([...(label ?? "").matchAll(/(Gonzalo|Rocco):\s*S\/\s*([\d.,]+)/g)]
  .map((match) => [match[1], Number(match[2].replace(/,/g, ""))]));
/* La barra del abono en Ciclo: «Gonzalo: puso S/ X de S/ PARTE; falta S/ Z». */
const leerAbono = () => page.evaluate(() => [...document.querySelectorAll(".house-abono .house-abono-row")].map((row) => ({
  // es-PE separa «S/» del monto con un espacio duro; se lee como espacio.
  bar: (row.querySelector("[role='img']")?.getAttribute("aria-label") ?? "").replace(/\u00a0/g, " "),
  cifra: row.querySelector(":scope > strong")?.textContent?.replace(/\s+/g, " ").trim() ?? ""
})));
const partesDelTotal = () => page.evaluate(() => {
  const card = document.querySelector(".house-total");
  return {
    hay: Boolean(card),
    rotulo: card?.querySelector(".house-eyebrow")?.textContent?.trim() ?? null,
    total: card?.querySelector(".house-total-head strong")?.textContent?.trim() ?? null,
    barra: card?.querySelector("[role='img']")?.getAttribute("aria-label") ?? null,
    montos: [...(card?.querySelectorAll(".house-total-split b") ?? [])].map((b) => b.textContent.trim()),
    chip: card?.querySelector(".house-total-split .house-chip")?.textContent?.trim() ?? null
  };
});

await enter("#casa/resumen");

/* 1 · Las cifras de arriba dicen lo mismo que las filas de abajo.
 *     Ciclo agrupa por tipo —Presupuesto (se va gastando), Gastos fijos,
 *     Cuotas y «Gastos variables»— y cada grupo lleva su cifra en la
 *     cabecera: «X quedan de Y», «X pagado de Y», o la suma. Cada cifra tiene
 *     que ser la suma de sus filas, y lo gastado en todas las filas tiene que
 *     ser lo que la casa gastó en el ciclo. */
const leerSecciones = () => page.evaluate(() => [...document.querySelectorAll(".house-cycle .house-section")].map((sec) => {
  const fig = sec.querySelector(".house-section-head .house-figure");
  return {
    nombre: sec.getAttribute("aria-label"),
    cifra: fig?.firstChild?.textContent ?? "",
    de: fig?.querySelector("small")?.textContent ?? "",
    filas: [...sec.querySelectorAll(".house-list .house-row")].map((row) => ({
      kind: row.dataset.kind ?? "",
      nombre: row.querySelector(".house-row-name")?.firstChild?.textContent?.trim() ?? "",
      cifra: row.querySelector(".house-row-figure strong")?.textContent?.trim() ?? "",
      hecha: Boolean(row.querySelector(".house-row-figure strong.is-done")),
      de: row.querySelector(".house-row-figure small")?.textContent?.trim() ?? "",
      fecha: row.querySelector(".house-row-meta .house-chip")?.textContent?.trim() ?? ""
    }))
  };
}));
const gastadoEnFila = (fila) => {
  if (fila.kind === "otro") return soles(fila.cifra);
  if (fila.kind === "bolsa") return /pasado/.test(fila.de) ? soles(fila.de) + soles(fila.cifra) : soles(fila.de) - soles(fila.cifra);
  return fila.hecha ? soles(fila.cifra) : 0;
};
const cuadraSeccion = (sec) => {
  const suma = (valores) => Math.round(valores.reduce((a, b) => a + b, 0) * 100) / 100;
  const kind = sec.filas[0]?.kind;
  if (kind === "bolsa") return Math.abs(soles(sec.cifra) - suma(sec.filas.map((f) => (/pasado/.test(f.de) ? 0 : soles(f.cifra))))) < 0.01
    && Math.abs(soles(sec.de) - suma(sec.filas.map((f) => soles(f.de)))) < 0.01;
  if (kind === "fecha") return Math.abs(soles(sec.cifra) - suma(sec.filas.map((f) => (f.hecha ? soles(f.cifra) : 0)))) < 0.01;
  return Math.abs(soles(sec.cifra) - suma(sec.filas.map((f) => soles(f.cifra)))) < 0.01;
};
const secciones = await leerSecciones();
const filasCiclo = secciones.flatMap((sec) => sec.filas);
const gastadoCiclo = Math.round(filasCiclo.reduce((total, fila) => total + gastadoEnFila(fila), 0) * 100) / 100;
/* Lo planeado del ciclo, leído en Ciclo: el «de Y» de Presupuesto y de Gastos
   fijos más la suma de Cuotas. */
const planeadoCiclo = secciones.reduce((total, sec) => total
  + (sec.filas[0]?.kind === "bolsa" || sec.filas[0]?.kind === "fecha" ? soles(sec.de) : sec.filas[0]?.kind === "cuota" ? soles(sec.cifra) : 0), 0);
// De la semilla: alquiler 1,500 + comida de Antonia 89 + mercado 245.
record("household-headline-matches-composition",
  secciones.length > 0 && secciones.every(cuadraSeccion) && Math.abs(gastadoCiclo - 1834) < 0.01,
  { gastadoCiclo, secciones: secciones.map((sec) => ({ nombre: sec.nombre, cifra: sec.cifra, de: sec.de, cuadra: cuadraSeccion(sec) })) });

/* 4 · Un pago con fecha se ve con su fecha, y lo ya pagado se marca hecho.
 *     La línea del ciclo es una figura con su lectura en aria-label: ahí van
 *     los pagos del ciclo en orden. El aviso «la app no te avisa…» ya no vive
 *     en la casa: los avisos existen (`reminders.ts`). */
const vencimientos = await page.evaluate(() => ({
  linea: document.querySelector("figure.cycle-timeline")?.getAttribute("aria-label") ?? "",
  chipLuz: [...document.querySelectorAll('.house-row[data-kind="fecha"]')].find((row) => /Luz/.test(row.innerText))
    ?.querySelector(".house-chip")?.textContent?.trim() ?? null
}));
record("household-dues-are-shown-with-their-limit",
  /\d{1,2} \S+: Luz(?! \(hecho\))/.test(vencimientos.linea) && /\d{1,2} \S+: Alquiler \(hecho\)/.test(vencimientos.linea)
  && /^\d{1,2} \S+/.test(vencimientos.chipLuz ?? ""),
  vencimientos);

/* El abono de cada uno sale del plan: su parte menos lo que puso de su
 * bolsillo y lo que ya depositó. Con la semilla: plan 1,620, Rocco con tope
 * 500 → Gonzalo 1,120; Gonzalo puso 334 de su bolsillo y depositó 1,200 →
 * 1,534 de 1,120, al día; Rocco depositó 500 de 500, al día. */
const abonoCiclo = await leerAbono();
const esperado = { Gonzalo: { puso: "1,534.00", parte: "1,120.00" }, Rocco: { puso: "500.00", parte: "500.00" } };
record("the-cycle-plan-says-what-to-deposit",
  abonoCiclo.length === 2 && Object.entries(esperado).every(([quien, e]) => abonoCiclo.some((row) =>
    row.bar.startsWith(`${quien}: puso S/ ${e.puso} de S/ ${e.parte}; falta S/ 0.00`) && /Ya pus(o su|iste tu) parte/.test(row.cifra))),
  abonoCiclo);

/* Y lo no previsto se NOMBRA, no se resume en un total suelto: «Otros gastos
 * del ciclo» lista cada gasto fuera del plan en su propia fila, con monto,
 * fecha y quién lo pagó, y cada uno abre su detalle. */
const otros = secciones.find((sec) => sec.nombre === "Gastos variables");
const filasOtros = otros?.filas ?? [];
let detalleOtro = null;
if (filasOtros.length > 0) {
  await page.locator('.house-row[data-kind="otro"]').first().click();
  const hojaOtro = page.getByRole("dialog", { name: "Gasto variable" });
  await hojaOtro.waitFor();
  await page.waitForTimeout(400);
  detalleOtro = (await hojaOtro.locator(".transaction-row").allInnerTexts()).map((t) => t.replace(/\n/g, " · ").replace(/\s+/g, " ").trim());
  await closeSheets();
}
const pagadores = await page.evaluate(() => [...document.querySelectorAll('.house-row[data-kind="otro"]')]
  .map((row) => Boolean(row.querySelector(".house-row-meta .house-person"))));
record("unplanned-spend-is-named-one-by-one",
  filasOtros.length >= 2
  && filasOtros.every((f) => f.nombre.length > 0 && /S\/\s*[\d,.]+/.test(f.cifra) && /^\d{1,2} \S+/.test(f.fecha))
  && pagadores.every(Boolean)
  && Math.abs(soles(otros.cifra) - filasOtros.reduce((total, f) => total + soles(f.cifra), 0)) < 0.01
  && detalleOtro?.length === 1 && /(Gonzalo|Rocco|Tú) · /.test(detalleOtro[0]) && Math.abs(soles(detalleOtro[0].replace(/−/g, "")) - soles(filasOtros[0].cifra)) < 0.01,
  { cifra: otros?.cifra ?? null, filas: filasOtros, pagadores, detalleOtro });

// 2 · La caja vale cero, siempre. Es la definición, no un efecto.
const caja = await page.evaluate(() => {
  const doc = JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa"));
  const box = doc.accounts.find((account) => account.liquidity === "caja");
  if (!box) return { hay: false };
  let saldo = box.openingBalanceMinor;
  for (const m of doc.movements) {
    if (m.deletedAt) continue;
    if (m.kind === "expense" && m.accountId === box.id) saldo -= m.amountMinor;
    if (m.kind === "transfer" && m.to?.id === box.id) saldo += m.amountMinor;
    if (m.kind === "transfer" && m.from?.id === box.id && !m.from?.profileId) saldo -= m.amountMinor;
  }
  return { hay: true, saldoMinor: saldo };
});
record("household-cash-box-is-zero", caja.hay && caja.saldoMinor === 0, caja);

/* 3 · El tope se respeta exacto: Rocco pone 500, Gonzalo el resto, sin
 *     céntimos sueltos. Se lee en Presupuesto › Total del ciclo, que es donde
 *     se reparte, y el acuerdo que lo fija se lee en su hoja «Reparto». */
await go("#plan/ciclo");
const total = await partesDelTotal();
const partes = porPersona(total.barra);
await page.locator(".house-total").click();
const hojaReparto = page.getByRole("dialog", { name: "Reparto" });
await hojaReparto.waitFor();
await page.waitForTimeout(350);
const acuerdoRocco = (await hojaReparto.locator(".household-agreement").filter({ hasText: "Rocco" }).innerText()).replace(/\s+/g, " ").trim();
record("household-cap-is-exact",
  partes.Rocco === 500 && Math.abs(partes.Gonzalo - (soles(total.total) - 500)) < 0.01 && /Pone hasta S\/ 500\.00/.test(acuerdoRocco),
  { total: total.total, partes, acuerdoRocco });
/* Y la píldora del reparto dice la regla que se está aplicando: con un tope
 * vigente, «½ · ½» describe otro reparto que el de las cifras a su lado. */
record("household-split-chip-names-the-rule-in-force",
  total.chip === (partes.Rocco === 500 ? "Con tope" : "50 · 50 %"),
  { chip: total.chip, partes, fuenteDelTope: "preferences.householdSplitRule (sin householdAgreements aún)" });

/* 5 · El acuerdo se puede DECLARAR desde el Presupuesto: Reparto › Rocco ›
 *     «Acuerdo de Rocco» › Día del mes.
 *     Se lee del array sincronizable, que es donde vive el acuerdo desde que
 *     dejó de ser un campo de `preferences` —ahí una edición concurrente se
 *     perdía en silencio—. Y se comprueba además que la PRIMERA escritura
 *     arrastró lo que había en el campo viejo: si no, declarar el día de Rocco
 *     le habría borrado el tope que ya tenía. */
await hojaReparto.locator(".household-agreement").filter({ hasText: "Rocco" }).locator("button.task-row").click();
const hojaAcuerdo = page.getByRole("dialog", { name: "Acuerdo de Rocco" });
await hojaAcuerdo.waitFor();
await page.waitForTimeout(350);
await hojaAcuerdo.getByLabel("Día de depósito").fill("30");
await hojaAcuerdo.getByRole("button", { name: "Guardar" }).click();
await page.waitForTimeout(500);
const guardado = await page.evaluate(() => {
  const doc = JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa"));
  const fila = (doc.householdAgreements ?? []).find((entry) => entry.profileId === "rocco" && entry.deletedAt == null);
  return fila ?? (doc.preferences.householdSplitRule ?? []).find((entry) => entry.profileId === "rocco") ?? null;
});
record("household-agreement-is-declarable", guardado?.contributionDay === 30 && guardado?.capMinor === 50000, guardado);
await closeSheets();

/* 6 · Y una vez declarado, la casa dice si llegó — como hecho con su fecha, no
 *     como reproche a quien debe. Ciclo pone la fecha del abono y, por
 *     persona, lo que falta o «Al día»; Aportes lista los abonos con su día. */
await go("#casa/resumen");
const abonos = await page.evaluate(() => {
  const card = document.querySelector(".house-abono");
  return {
    hay: Boolean(card),
    fecha: card?.querySelector(".house-chip.is-date")?.textContent?.trim() ?? null,
    texto: card?.innerText.replace(/\s+/g, " ").trim() ?? "",
    filas: [...(card?.querySelectorAll(".house-abono-row > strong") ?? [])].map((n) => n.textContent.trim())
  };
});
await go("#casa/aportes");
const listaAbonos = await page.evaluate(() => ({
  filas: [...document.querySelectorAll('.house-section[aria-label="Depósitos del ciclo"] li')].map((li) => li.innerText.replace(/\n/g, " · ").trim()),
  texto: document.querySelector(".main-content")?.innerText ?? ""
}));
record("household-deposits-are-shown",
  abonos.hay && /^\d{1,2} \S+/.test(abonos.fecha ?? "") && abonos.filas.length === 2
  && listaAbonos.filas.length === 2 && listaAbonos.filas.every((f) => /\d{1,2} \w+\.?/.test(f) && /S\/\s*[\d,.]+/.test(f))
  && !/no pag|debe|incumpl/i.test(`${abonos.texto} ${listaAbonos.texto}`),
  { abonos, listaAbonos: listaAbonos.filas });

// 7 · Un solo editor de lo que se repite: en la casa son las partidas del
//     Presupuesto, así que Movimientos no ofrece «Recurrentes» ni «Fijos».
await enter("#movimientos/todos");
const pestañasGasto = await page.evaluate(() => [...new Set([...document.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent.trim()))]);
await go("#plan/ciclo");
const editorDePartidas = await page.getByRole("button", { name: "+ Nueva partida" }).count();
const pestañasPlan = await page.evaluate(() => [...new Set([...document.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent.trim()))]);
record("household-has-one-recurrence-editor",
  ![...pestañasGasto, ...pestañasPlan].some((t) => /Recurrentes|Fijos/.test(t)) && editorDePartidas === 1,
  { pestañasGasto, pestañasPlan, editorDePartidas });

/* 8 · Al registrar un gasto de la casa DESDE el perfil personal, los
 *     macrogrupos ofrecidos son los de la casa. Hasta F1 se ofrecían sus
 *     categorías bajo los macrogrupos del libro personal, y funcionaba de
 *     milagro porque los dos libros nacían con los mismos ids semilla: en
 *     cuanto alguien renombrara uno, todas las categorías de la casa caían al
 *     cajón «Otros». Mismo fallo que se arregló un nivel más abajo.
 *
 *     Contexto propio: `addInitScript` corre en CADA navegación, así que
 *     cambiar el perfil activo por `localStorage` y navegar lo deshace. La
 *     segunda semilla se encadena después de la primera y sí sobrevive. */
const personal = await browser.newContext({ viewport: { width: 1366, height: 900 } });
await fijarFecha(personal);
await sembrarSesion(personal);
const paginaPersonal = await personal.newPage();
paginaPersonal.on("pageerror", (error) => runtimeErrors.push(error.message));
await paginaPersonal.addInitScript(seed);
await paginaPersonal.addInitScript(() => {
  const registry = JSON.parse(localStorage.getItem("flowtracker.v3.registry"));
  registry.activeProfileId = "yo";
  localStorage.setItem("flowtracker.v3.registry", JSON.stringify(registry));
});
await paginaPersonal.goto(`${baseUrl}/#gastos/movimientos`, { waitUntil: "networkidle" });
const elegirYo = paginaPersonal.locator(".profile-hub button").filter({ hasText: "Gonzalo" });
if (await elegirYo.count() > 0) {
  await elegirYo.first().evaluate((node) => node.click());
  await paginaPersonal.waitForFunction(() => !document.querySelector(".profile-hub"));
  await paginaPersonal.goto(`${baseUrl}/#gastos/movimientos`, { waitUntil: "networkidle" });
}
await paginaPersonal.waitForTimeout(400);
await paginaPersonal.getByRole("button", { name: "Añadir movimiento" }).click();
await formularioEntero(paginaPersonal);
await paginaPersonal.getByRole("dialog").waitFor();
const interruptor = paginaPersonal.getByRole("switch", { name: /es de la casa/i });
const gruposOfrecidos = await (async () => {
  if (await interruptor.count() === 0) return { hayInterruptor: false, motivo: "el perfil personal no ve casa" };
  await interruptor.first().click();
  await paginaPersonal.waitForTimeout(350);
  return {
    hayInterruptor: true,
    grupos: await paginaPersonal.evaluate(() => [...document.querySelectorAll('.category-group-grid [role="radio"]')]
      .map((node) => node.textContent.replace(/\s+/g, " ").trim()))
  };
})();
const deLaCasa = ["Vivienda y servicios", "Alimentación", "Aseo y limpieza", "Antonia"];
const personales = ["Esenciales", "Estilo de vida", "Finanzas"];
record("household-dialog-offers-the-house-macrogroups",
  gruposOfrecidos.hayInterruptor
  && deLaCasa.some((name) => (gruposOfrecidos.grupos ?? []).some((offered) => offered.includes(name)))
  && !personales.some((name) => (gruposOfrecidos.grupos ?? []).some((offered) => offered.includes(name))),
  gruposOfrecidos);

/* 8b · Un gasto de la casa pagado en cuotas conserva su plan.
 *      Su caso real, 2026-09-22: «la lavadora que pago a cuotas es un gasto
 *      de la casa que se pagó con mi tarjeta», y su instrucción: «claro que
 *      se lleva las cuotas». El plan viaja sólo a la pierna PRIVADA —es su
 *      banco el que reparte los cargos— y el libro de la casa registra la
 *      lavadora entera, porque eso es lo que la casa recibió. Antes el 12 se
 *      descartaba en silencio y su tarjeta pedía los S/ 1,800 del tirón. */
const cuotasDeLaCasa = await (async () => {
  if (!gruposOfrecidos.hayInterruptor) return { saltado: "el perfil personal no ve casa" };
  const dialogo = paginaPersonal.getByRole("dialog");
  await dialogo.getByPlaceholder("Ej. mercado semanal").fill("Lavadora");
  await dialogo.getByLabel("Monto en soles").fill("1800");
  await dialogo.getByRole("combobox", { name: "Pagado con" }).click();
  await paginaPersonal.getByRole("option", { name: /Visa/ }).first().click();
  await dialogo.getByRole("combobox", { name: "Número de cuotas" }).click();
  await paginaPersonal.getByRole("option", { name: "12 cuotas", exact: true }).click();
  await dialogo.getByRole("radio", { name: /Vivienda y servicios/ }).click();
  await dialogo.getByRole("radio", { name: "Alquiler", exact: true }).click();
  await dialogo.getByRole("button", { name: "Guardar gasto" }).click();
  await paginaPersonal.waitForTimeout(500);
  return await paginaPersonal.evaluate(() => {
    const suyo = JSON.parse(localStorage.getItem("flowtracker.v3.profile.yo"));
    const casa = JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa"));
    const enSuLibro = suyo.movements.find((m) => m.note === "Lavadora");
    const enLaCasa = casa.movements.filter((m) => m.note === "Lavadora");
    return {
      guardado: Boolean(enSuLibro),
      cuotas: enSuLibro?.installments?.count ?? null,
      desdeElMes: enSuLibro?.installments?.startMonth ?? null,
      conTarjeta: enSuLibro?.paymentMethod === "credit" && enSuLibro?.cardId === "visa",
      paraLaCasa: enSuLibro?.advanceFor ?? null,
      piernasEnLaCasa: enLaCasa.length,
      montoEnLaCasa: enLaCasa.find((m) => m.kind === "expense")?.amountMinor ?? null,
      // El libro de la casa no conoce el estado de cuenta de nadie.
      cuotasEnLaCasa: enLaCasa.some((m) => m.installments != null),
      repartoEnLaCasa: enLaCasa.find((m) => m.kind === "expense")?.householdSpread ?? null
    };
  });
})();
/* Y se ve en la PANTALLA, que es lo que él pidió comprobar: el dato correcto
   en `localStorage` no sirve de nada si la fila no lo dice. Antes la lavadora
   en doce se leía «Crédito · Visa · S/ 1,800.00», idéntica a un cargo único.
   Y las casillas de arriba se contradecían entre sí: «Aún no registras ningún
   gasto este mes» con la fila de S/ 1,800 debajo y «Movimientos 1» al lado. */
const enPantalla = gruposOfrecidos.hayInterruptor ? await (async () => {
  await paginaPersonal.goto(`${baseUrl}/#gastos/movimientos`, { waitUntil: "networkidle" });
  await paginaPersonal.waitForTimeout(700);
  return await paginaPersonal.evaluate(() => {
    const fila = [...document.querySelectorAll(".transaction-row")].find((f) => f.innerText.includes("Lavadora"));
    /* Las casillas del mes se fueron con el revamp de Movimientos: lo que
       queda arriba de la lista es su resumen («1 movimiento · gastos S/ …»)
       y, sin filas, su estado vacío. */
    const casillas = [document.getElementById("movements-search-summary")?.textContent?.trim() ?? "",
      document.querySelector(".movements-view")?.innerText.match(/Aún no (hay|registras)[^\n]*/)?.[0] ?? ""].filter(Boolean);
    const icono = fila?.querySelector(".transaction-icon");
    return {
      fila: fila?.innerText.replace(/\n/g, " ").replace(/\s+/g, " ").trim() ?? null,
      casillas,
      // Un disco gris vacío no es un icono: se mira que tenga glifo o svg.
      icono: icono ? { texto: icono.textContent.trim(), svg: Boolean(icono.querySelector("svg")) } : null
    };
  });
})() : { saltado: true };
record("the-installment-plan-is-visible-on-the-expense-row",
  /12 cuotas/.test(enPantalla.fila ?? "") && /Crédito · Visa/.test(enPantalla.fila ?? "")
  && /S\/ 1,800.00/.test(enPantalla.fila ?? ""),
  enPantalla.fila);
record("a-house-row-is-not-an-empty-grey-disc",
  Boolean(enPantalla.icono) && (enPantalla.icono.texto.length > 0 || enPantalla.icono.svg),
  enPantalla.icono);
record("the-month-tiles-do-not-deny-the-row-below-them",
  (enPantalla.casillas ?? []).some((t) => /^\d+ movimientos? · gastos S\/\s*[\d,.]+/.test(t) && !/^0 /.test(t))
  && !(enPantalla.casillas ?? []).some((t) => /Aún no/.test(t)),
  enPantalla.casillas);

/* Y la CUOTA es lo que pesa en el ciclo de la casa: «eso es lo que también
   forma parte del presupuesto inicial del ciclo en perfil compartido». La
   pierna compartida lleva el reparto como hecho de la casa —cuántas partes—,
   nunca la tarjeta ni el estado de cuenta, que el libro de la casa no puede
   leer. Sin esto el ciclo decía que se había pasado en S/ 2,014 por una
   lavadora cuya caja de ese ciclo es S/ 150. */
record("the-house-cycle-weighs-the-quota-not-the-purchase",
  cuotasDeLaCasa.repartoEnLaCasa?.count === 12 && /^\d{4}-\d{2}$/.test(cuotasDeLaCasa.repartoEnLaCasa?.startCycle ?? ""),
  cuotasDeLaCasa.repartoEnLaCasa);

record("a-house-expense-in-installments-keeps-its-plan",
  cuotasDeLaCasa.guardado && cuotasDeLaCasa.cuotas === 12 && cuotasDeLaCasa.conTarjeta
  && cuotasDeLaCasa.paraLaCasa === "casa" && /^\d{4}-\d{2}$/.test(cuotasDeLaCasa.desdeElMes ?? "")
  && cuotasDeLaCasa.piernasEnLaCasa === 2 && cuotasDeLaCasa.montoEnLaCasa === 180000
  && cuotasDeLaCasa.cuotasEnLaCasa === false,
  cuotasDeLaCasa);
/* 8c · Unas cuotas que YA venían con la tarjeta se declaran de la casa.
 *      Es la puerta por la que entró su caso y la única que el camino del
 *      gasto nuevo no alcanza: cuando empezó a registrar, la compra ya estaba
 *      hecha y la declaró como cuotas de apertura. Una cuota de apertura es
 *      DEUDA pura —sin categoría y sin vínculo con ningún libro—, así que no
 *      había forma de decir que era de la casa.
 *      Declararlo NO escribe nada en el libro privado: la deuda ya está en la
 *      tarjeta y anotarla otra vez la contaría dos veces. */
const cuotasDeApertura = await (async () => {
  /* Desde el revamp F5, Cuotas es una lista en Deudas y cada compra abre su
     propia pantalla: ahí vive «Llevar a gasto compartido». */
  await paginaPersonal.evaluate(() => { window.location.hash = "#deudas/cuotas"; });
  await paginaPersonal.waitForTimeout(900);
  const fila = paginaPersonal.locator("button.task-row").filter({ hasText: "Refrigeradora" }).first();
  if (await fila.count() === 0) return { sinFila: true };
  const leerHoja = () => paginaPersonal.getByRole("dialog").innerText().then((t) => t.replace(/\n/g, " · ").trim());
  await fila.click();
  await paginaPersonal.getByRole("dialog").waitFor();
  await paginaPersonal.waitForTimeout(400);
  const antes = {
    fila: await leerHoja(),
    movimientosSuyos: await paginaPersonal.evaluate(() => JSON.parse(localStorage.getItem("flowtracker.v3.profile.yo")).movements.length)
  };
  const boton = paginaPersonal.getByRole("dialog").getByRole("button", { name: "Llevar a gasto compartido" });
  if (await boton.count() === 0) return { antes, sinBoton: true };
  await boton.click();
  await paginaPersonal.waitForTimeout(400);
  await paginaPersonal.getByRole("button", { name: "Sí, llevarlo a gasto compartido" }).click();
  await paginaPersonal.waitForTimeout(900);
  // Se vuelve a abrir la compra: ahora dice para quién es, y ya no ofrece llevarla.
  await fila.click();
  await paginaPersonal.getByRole("dialog").waitFor();
  await paginaPersonal.waitForTimeout(400);
  const despues = await leerHoja();
  const sigueElBoton = await paginaPersonal.getByRole("dialog").getByRole("button", { name: "Llevar a gasto compartido" }).count() > 0;
  await paginaPersonal.keyboard.press("Escape");
  await paginaPersonal.waitForTimeout(400);
  return {
    antes,
    fila: despues,
    sigueElBoton,
    ...await paginaPersonal.evaluate(() => {
      const casa = JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa"));
      const suyo = JSON.parse(localStorage.getItem("flowtracker.v3.profile.yo"));
      const enLaCasa = casa.movements.filter((m) => m.note === "Refrigeradora");
      return {
        enLaCasa: enLaCasa.map((m) => ({ kind: m.kind, monto: m.amountMinor, reparto: m.householdSpread })),
        movimientosSuyos: suyo.movements.length,
        marcado: suyo.creditCards.find((c) => c.id === "visa").openingInstallments[0].forHousehold?.categoryLabel ?? null
      };
    })
  };
})();
record("opening-installments-can-be-declared-the-house-s",
  /Llevar a gasto compartido/.test(cuotasDeApertura.antes?.fila ?? "")
  && /Para la casa/.test(cuotasDeApertura.fila ?? "")
  && cuotasDeApertura.sigueElBoton === false
  && cuotasDeApertura.marcado != null
  // El par de la casa: el gasto repartido en tres y su reintegro.
  && cuotasDeApertura.enLaCasa?.length === 2
  && cuotasDeApertura.enLaCasa.some((m) => m.kind === "expense" && m.monto === 183705 && m.reparto?.count === 3)
  // Y NADA nuevo en su libro: la deuda ya estaba en la tarjeta.
  && cuotasDeApertura.movimientosSuyos === cuotasDeApertura.antes.movimientosSuyos,
  cuotasDeApertura);

/* 8d · Un gasto de la casa se puede RETIRAR desde el libro de quien lo puso,
 *      y se va entero: las dos piernas de la casa y la suya. Editarlo sigue
 *      cerrado —un botón que no hace nada es peor que ninguno— así que la fila
 *      ofrece la papelera y no el lápiz. Y deshacer devuelve los DOS libros:
 *      `undo()` restauraba sólo el activo y el acto volvía a medias, con la
 *      caja guardando el gasto sin su reposición. */
const retirarDeLaCasa = await (async () => {
  await paginaPersonal.evaluate(() => { window.location.hash = "#gastos/movimientos"; });
  await paginaPersonal.waitForTimeout(900);
  const botones = await paginaPersonal.evaluate(() => {
    const fila = [...document.querySelectorAll(".transaction-row")].find((f) => f.innerText.includes("Lavadora"));
    return {
      hayLapiz: Boolean(fila?.querySelector('[id^="edit-"]')),
      hayPapelera: Boolean(fila?.querySelector('[id^="delete-"]'))
    };
  });
  if (!botones.hayPapelera) return { botones, sinPapelera: true };
  const contar = () => paginaPersonal.evaluate(() => ({
    suyos: JSON.parse(localStorage.getItem("flowtracker.v3.profile.yo")).movements.filter((m) => m.note === "Lavadora" && m.deletedAt == null).length,
    deLaCasa: JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa")).movements.filter((m) => m.note === "Lavadora" && m.deletedAt == null).length
  }));
  const antes = await contar();
  await paginaPersonal.evaluate(() => {
    const fila = [...document.querySelectorAll(".transaction-row")].find((f) => f.innerText.includes("Lavadora"));
    fila?.querySelector('[id^="delete-"]')?.click();
  });
  await paginaPersonal.waitForTimeout(400);
  const aviso = await paginaPersonal.evaluate(() => document.querySelector(".inline-delete-confirm")?.innerText.replace(/\n/g, " · ") ?? null);
  await paginaPersonal.getByRole("button", { name: "Confirmar eliminación" }).click();
  await paginaPersonal.waitForTimeout(700);
  const despues = await contar();
  // Y deshacer lo devuelve entero, no a medias.
  await paginaPersonal.getByRole("button", { name: "Deshacer" }).click();
  await paginaPersonal.waitForTimeout(700);
  return { botones, aviso, antes, despues, trasDeshacer: await contar() };
})();
record("a-house-expense-can-be-withdrawn-whole-and-restored-whole",
  retirarDeLaCasa.botones?.hayPapelera === true && retirarDeLaCasa.botones?.hayLapiz === false
  && /de la casa a la vez/.test(retirarDeLaCasa.aviso ?? "")
  && retirarDeLaCasa.antes?.suyos === 1 && retirarDeLaCasa.antes?.deLaCasa === 2
  && retirarDeLaCasa.despues?.suyos === 0 && retirarDeLaCasa.despues?.deLaCasa === 0
  && retirarDeLaCasa.trasDeshacer?.suyos === 1 && retirarDeLaCasa.trasDeshacer?.deLaCasa === 2,
  retirarDeLaCasa);

await personal.close();

/* 9 · El plan del ciclo: se decide, y lo decidido cambia el total. Nada se
 *     escribe al abrir —la app propone— así que la prueba es tocar una
 *     partida y ver que el total baja exactamente su monto.
 *
 *     Desde el rediseño del 2026-09-26 el plan es el Presupuesto (Plan ›
 *     ciclo), un lugar de la barra: «necesitamos un presupuesto del ciclo que
 *     hogar como perfil compartido no tiene» (2026-09-22). */
await enter("#plan/ciclo");
const planEnSuPestaña = await page.evaluate(() => {
  const filas = [...document.querySelectorAll(".house-budget-row")].map((li) => {
    const boton = li.querySelector(".house-row");
    const interruptor = li.querySelector(".toggle");
    const rb = boton?.getBoundingClientRect();
    const rt = interruptor?.getBoundingClientRect();
    return {
      nombre: boton?.querySelector(".house-row-name")?.firstChild?.textContent?.trim() ?? "",
      tipo: li.closest(".house-section")?.getAttribute("aria-label") ?? "",
      detalle: boton?.querySelector(".house-row-name small")?.textContent?.trim() ?? "",
      monto: boton?.querySelector(".house-row-figure strong")?.textContent?.trim() ?? "",
      alto: Math.round(li.getBoundingClientRect().height),
      // El interruptor va a la par del nombre, no en una línea propia debajo.
      aLaPar: Boolean(rb && rt) && Math.abs((rb.top + rb.height / 2) - (rt.top + rt.height / 2)) < 12
    };
  });
  return { filas };
});
// Las partidas con fecha viven bajo «Gastos fijos» (el grupo `fecha`).
const conFecha = planEnSuPestaña.filas.filter((f) => f.tipo === "Gastos fijos");
/* Cada partida con fecha dice su día de pago, y las que no lo tienen lo dicen
   con el mismo peso: «con sus fechas de pago y las que no la tengan por igual». */
record("the-cycle-plan-states-each-payment-date",
  conFecha.length >= 2 && conFecha.every((f) => /^Día \d{1,2}$|^Sin día$/.test(f.detalle)),
  planEnSuPestaña.filas);

/* Y lo que entra o no entra se decide con el interruptor DE LA CASA, no con
   un recuadro a medida: era un cuadro con «✓» o «—» dentro, que se lee como
   una casilla de verificación. Él pidió «switch elegante». */
const interruptorDelPlan = await page.evaluate(() => {
  const t = document.querySelector(".house-budget-row .toggle");
  if (!t) return { hay: false };
  const r = t.getBoundingClientRect();
  return { hay: true, rol: t.getAttribute("role"), ancho: Math.round(r.width), alto: Math.round(r.height),
    bespoke: Boolean(document.querySelector(".household-plan-toggle")) };
});
record("the-plan-switch-is-the-house-switch",
  interruptorDelPlan.hay && interruptorDelPlan.rol === "switch" && interruptorDelPlan.bespoke === false
  /* El área tocable de 44 la añade `.toggle::after` dentro de
     `@media (pointer: coarse)`, y este gate corre con ratón: ahí los 24 px
     de la píldora son el objetivo correcto. */
  && interruptorDelPlan.ancho === 44 && interruptorDelPlan.alto === 24,
  interruptorDelPlan);

/* Una partida cabe en una fila con el dedo: nombre, monto e interruptor en la
   misma línea, no el interruptor flotando debajo y estirando la fila. */
record("a-plan-line-fits-one-touch-row",
  planEnSuPestaña.filas.length > 0 && planEnSuPestaña.filas.every((f) => f.aLaPar && f.alto <= 72),
  planEnSuPestaña.filas.map((f) => ({ nombre: f.nombre, alto: f.alto, aLaPar: f.aLaPar })));

const antesDelPlan = await page.evaluate(() => ({
  total: document.querySelector(".house-total .house-total-head strong")?.textContent?.trim() ?? null,
  partidas: document.querySelectorAll(".house-budget-row").length,
  encendidas: [...document.querySelectorAll(".house-budget-row")].filter((li) => li.dataset.included === "true").length,
  escritoEnDisco: JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa")).householdPlan?.length ?? 0
}));
record("household-plan-proposes-without-writing",
  antesDelPlan.total != null && antesDelPlan.partidas > 0 && antesDelPlan.encendidas === antesDelPlan.partidas && antesDelPlan.escritoEnDisco === 0,
  antesDelPlan);

/* 10 · El reparto declara cuánto le corresponde poner a cada integrante, y
 *      habla de aportes, nunca de deudas entre personas. Se mira el total del
 *      Presupuesto (nombra el ciclo y lo parte por persona) y el vocabulario
 *      de los cuatro lugares y de la hoja del reparto. Antes de tocar nada:
 *      el total aquí es el de la semilla. */
const totalDelCiclo = await partesDelTotal();
const partesDelCiclo = porPersona(totalDelCiclo.barra);
const textos = [];
for (const lugar of ["#casa/resumen", "#movimientos/todos", "#plan/ciclo", "#casa/aportes"]) {
  await go(lugar);
  textos.push({ lugar, texto: await page.evaluate(() => document.querySelector(".main-content")?.innerText ?? "") });
}
await go("#plan/ciclo");
await page.locator(".house-total").click();
await page.getByRole("dialog", { name: "Reparto" }).waitFor();
await page.waitForTimeout(350);
textos.push({ lugar: "Reparto", texto: await page.getByRole("dialog", { name: "Reparto" }).innerText() });
await closeSheets();
const prohibidas = /adelant|te deben|por aportar|posici[oó]n|liquidar|devolver|me devolvieron/i;
const conPalabraProhibida = textos.filter((t) => prohibidas.test(t.texto)).map((t) => ({ lugar: t.lugar, palabra: t.texto.match(prohibidas)[0] }));
record("household-funding-asks-who-puts-in-not-who-owes",
  totalDelCiclo.rotulo === "Total del ciclo" && Object.keys(partesDelCiclo).length === 2 && totalDelCiclo.montos.length === 2
  && conPalabraProhibida.length === 0,
  { rotulo: totalDelCiclo.rotulo, partes: partesDelCiclo, conPalabraProhibida });

/* Y los números cuadran entre sí: el total del ciclo es la suma de lo que le
 * toca a cada uno, ni más ni menos. */
const sumaPartes = totalDelCiclo.montos.reduce((total, monto) => total + soles(`S/ ${monto}`), 0);
record("household-funding-adds-up",
  Math.abs(soles(totalDelCiclo.total) - sumaPartes) < 0.01,
  { total: totalDelCiclo.total, montos: totalDelCiclo.montos, sumaPartes });

/* La cifra que se reparte la fija el PLAN, y pasarse no la cambia: el plan se
 * pone en la cuenta al iniciar el ciclo y el exceso sale de la reserva —«eso
 * se queda en la cuenta como reserva o sirve para pagar algo adicional»,
 * 2026-09-22—. La semilla gasta 1,834 contra un plan de 1,620: Ciclo planea
 * 1,620 (lo que suman sus grupos) y el Presupuesto reparte 1,620, no 1,834. */
record("household-cycle-figure-is-named-by-what-sets-it",
  Math.abs(gastadoCiclo - 1834) < 0.01 && Math.abs(planeadoCiclo - 1620) < 0.01
  && Math.abs(soles(totalDelCiclo.total) - planeadoCiclo) < 0.01,
  { gastadoCiclo, planeadoCiclo, totalDelCiclo: totalDelCiclo.total });

/* Y apagar una partida la saca del total, exacto. Es lo único que escribe:
 * una línea del plan con `included: false`. */
await enter("#plan/ciclo");
const primera = page.locator(".house-budget-row").first();
const montoPrimera = await primera.locator(".house-row-figure strong").innerText();
await primera.getByRole("switch").click();
await page.waitForTimeout(500);
const trasExcluir = await page.evaluate(() => {
  const guardado = JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa")).householdPlan ?? [];
  return {
    total: document.querySelector(".house-total .house-total-head strong")?.textContent?.trim() ?? null,
    lineasGuardadas: guardado.length,
    excluida: guardado.some((line) => line.included === false)
  };
});
record("household-plan-excluding-changes-the-total",
  trasExcluir.lineasGuardadas === 1 && trasExcluir.excluida
  && Math.abs(soles(antesDelPlan.total) - soles(montoPrimera) - soles(trasExcluir.total)) < 0.01,
  { antes: antesDelPlan.total, quitado: montoPrimera, despues: trasExcluir.total, ...trasExcluir });

/* Los CUATRO lugares de la casa dicen de qué ciclo hablan. Una cifra sin
 * periodo es el defecto que este barrido lleva encontrando. */
const cicloVisible = [];
for (const lugar of ["#casa/resumen", "#movimientos/todos", "#plan/ciclo", "#casa/aportes"]) {
  await enter(lugar);
  cicloVisible.push({
    lugar,
    intro: await page.evaluate(() => document.querySelector(".page-intro")?.innerText?.replace(/\n/g, " · ") ?? "")
  });
}
record("household-every-tab-names-its-cycle",
  cicloVisible.length === 4 && cicloVisible.every((t) => /\b(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)/i.test(t.intro) && /\d{4}/.test(t.intro)),
  cicloVisible);

/* «household-month-summary-names-why-it-cannot-compare» se retiró: medía el
 * panel «Resumen del mes» de Análisis › Indicadores, y desde el revamp F7 ese
 * hash redirige a Cuenta común (`analisis/indicadores` → `cuentas/resumen`);
 * el panel sólo vive en la galería del kit. La frase que vigilaba sigue en
 * `AnalysisGuidance` y la mide `qa:kit` si la galería la muestra. */

record("household-runtime-errors", runtimeErrors.length === 0, runtimeErrors.slice(0, 4));

await browser.close();
const failed = checks.filter((check) => !check.passed);
console.log(JSON.stringify({ result: failed.length ? "failed" : "passed", checks }, null, 2));
if (failed.length) process.exitCode = 1;
