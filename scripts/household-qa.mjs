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
import { chromium } from "@playwright/test";
import { sembrarSesion } from "./lib/qa-session.mjs";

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
    profiles: [profile("yo", "Gonzalo", "personal"), profile("renzo", "Renzo", "personal"), profile("casa", "La casa", "shared", ["yo", "renzo"])] }));
  localStorage.setItem("flowtracker.v3.profile.renzo", JSON.stringify(blank("renzo")));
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
      openingDebtMinor: 227901, openingAsOf: d(1),
      openingInstallments: [{ id: "oi-refri", label: "Refrigeradora", currency: "PEN", amountMinor: 75967, count: 3, startMonth: month }],
      colorRole: "other", iconKey: "card", updatedAt: now }],
    movements: [{ kind: "income", id: "i1", amountMinor: 450000, date: d(1), accountId: "bcp", sourceId: "sueldo", createdAt: now, updatedAt: now }] }));
  localStorage.setItem("flowtracker.v3.profile.casa", JSON.stringify({ ...blank("casa"),
    accounts: [
      { id: "comun", name: "Cuenta común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: d(1), colorRole: "savings", iconKey: "bank", holderProfileIds: ["yo", "renzo"], updatedAt: now },
      { id: "caja", name: "Caja de la casa", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: d(1), colorRole: "other", iconKey: "cash", holderProfileIds: ["yo", "renzo"], updatedAt: now }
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
    preferences: { motion: true, compact: false, startDayOfMonth: 1, householdSplitRule: [{ profileId: "renzo", capMinor: 50000 }], updatedAt: now },
    movements: [
      { kind: "expense", id: "g1", amountMinor: 150000, date: d(4), paymentMethod: "debit", behavior: "fixed", accountId: "comun", categoryId: "h-alq", description: "Alquiler", createdAt: now, updatedAt: now },
      { kind: "expense", id: "g2", amountMinor: 8900, date: d(8), paymentMethod: "debit", behavior: "flexible", accountId: "caja", categoryId: "h-ant", description: "Comida de Antonia", paidBy: "yo", linkId: "L1", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "g2b", amountMinor: 8900, date: d(8), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "caja" }, linkId: "L1", createdAt: now, updatedAt: now },
      { kind: "expense", id: "g3", amountMinor: 24500, date: d(12), paymentMethod: "debit", behavior: "flexible", accountId: "caja", categoryId: "h-com", description: "Mercado", paidBy: "yo", linkId: "L2", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "g3b", amountMinor: 24500, date: d(12), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "caja" }, linkId: "L2", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "a1", amountMinor: 50000, date: d(3), from: { kind: "account", id: "renzo", profileId: "renzo" }, to: { kind: "account", id: "comun" }, createdAt: now, updatedAt: now },
      { kind: "transfer", id: "a2", amountMinor: 120000, date: d(3), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "comun" }, createdAt: now, updatedAt: now }
    ] }));
};

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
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

await enter("#hogar/resumen");

// 1 · El titular dice lo mismo que la composición de abajo.
const resumen = await page.evaluate(() => {
  const cost = document.querySelector(".household-cost")?.textContent ?? "";
  const filas = [...document.querySelectorAll(".household-categories li, .household-categories tr")]
    .map((li) => li.textContent.replace(/\s+/g, " ").trim());
  return { cost, filas, texto: document.querySelector(".main-content").innerText };
});
const composicion = (resumen.texto.split("El gasto de la casa")[1] ?? "")
  .split("\n").map((line) => line.trim()).filter(Boolean)
  .filter((line) => /^S\/\s/.test(line)).map(soles);
const sumaComposicion = Math.round(composicion.reduce((total, value) => total + value, 0) * 100) / 100;
const titular = soles(resumen.cost);
record("household-headline-matches-composition", composicion.length > 0 && Math.abs(titular - sumaComposicion) < 0.01,
  { titular, sumaComposicion, partidas: composicion });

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

// 3 · El tope se respeta exacto: Renzo pone 500, Gonzalo el resto, sin céntimos sueltos.
await enter("#hogar/reparto");
const reparto = await page.evaluate(() => document.querySelector(".main-content").innerText);
const aportes = [...reparto.matchAll(/(Gonzalo|Renzo)\s+S\/\s*([\d.,]+)\s+S\/\s*([\d.,]+)/g)]
  .map((match) => ({ quien: match[1], puso: match[2], leToca: match[3] }));
record("household-cap-is-exact", aportes.length === 2 && aportes.some((row) => row.quien === "Renzo" && row.leToca === "500.00"),
  { aportes, regla: (reparto.match(/aporta hasta[^\n]+/) ?? [])[0] });

// 4 · Un vencimiento próximo se ve, y dice su límite honesto.
await enter("#hogar/resumen");
const vencimientos = await page.evaluate(() => {
  const texto = document.querySelector(".main-content").innerText;
  /* «venc» y no «vence»: el mismo vencimiento se lee «vence el 20 sep» antes
     de la fecha y «venció el 20 sep» después, así que este check pasaba hasta
     el día 20 y se caía solo el 21 — por el calendario, no por un defecto.
     Un check que depende de qué día se corre no comprueba el producto. */
  return { hay: /venc/i.test(texto), limite: /la app no te avisa por su cuenta si está cerrada/.test(texto) };
});
record("household-dues-are-shown-with-their-limit", vencimientos.hay && vencimientos.limite, vencimientos);

// 5 · El acuerdo se puede DECLARAR, que es lo que no existía: la regla se leía
//     y se pintaba como frase, pero ninguna superficie la escribía.
await enter("#hogar/acuerdos");
const fila = page.locator(".household-agreement").filter({ hasText: "Renzo" });
await fila.getByRole("button", { name: "Cambiar" }).click();
await page.waitForTimeout(250);
await fila.locator("input").nth(1).fill("30");
await fila.getByRole("button", { name: "Guardar" }).click();
await page.waitForTimeout(500);
/* Se lee del array sincronizable, que es donde vive el acuerdo desde que dejó de
   ser un campo de `preferences` —ahí una edición concurrente se perdía en
   silencio—. Y se comprueba además que la PRIMERA escritura arrastró lo que
   había en el campo viejo: si no, declarar el día de Renzo le habría borrado el
   tope que ya tenía. */
const guardado = await page.evaluate(() => {
  const doc = JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa"));
  const fila = (doc.householdAgreements ?? []).find((entry) => entry.profileId === "renzo" && entry.deletedAt == null);
  return fila ?? (doc.preferences.householdSplitRule ?? []).find((entry) => entry.profileId === "renzo") ?? null;
});
record("household-agreement-is-declarable", guardado?.contributionDay === 30 && guardado?.capMinor === 50000, guardado);

// 6 · Y una vez declarado, la casa dice si llegó — como hecho con su fecha, no
//     como reproche a quien debe.
await enter("#hogar/resumen");
const abonos = await page.evaluate(() => {
  const list = document.querySelector(".household-deposit-list");
  if (!list) return { hay: false };
  return { hay: true, texto: list.innerText.replace(/\s+/g, " ").trim(),
    estados: [...list.querySelectorAll("li")].map((li) => li.dataset.state) };
});
record("household-deposits-are-shown", abonos.hay && abonos.estados.length > 0
  && !/no pag|debe|incumpl/i.test(abonos.texto), abonos);

// 7 · Un solo editor de lo que se repite: en la casa vive en Acuerdos, así que
//     Gastos no lo ofrece otra vez.
await enter("#gastos/movimientos");
const pestañasGasto = await page.evaluate(() => [...new Set([...document.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent.trim()))]);
record("household-has-one-recurrence-editor", !pestañasGasto.includes("Recurrentes"), { pestañasGasto });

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
await paginaPersonal.getByRole("button", { name: "Añadir gasto" }).click();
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
    const casillas = [...document.querySelectorAll(".domain-kpis .kpi-tile, .domain-kpis > *")].map((n) => n.innerText.replace(/\n/g, " · ").trim());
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
  (enPantalla.casillas ?? []).some((t) => /1 gasto de la casa/.test(t))
  && !(enPantalla.casillas ?? []).some((t) => /Aún no registras ningún gasto/.test(t)),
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
  await paginaPersonal.evaluate(() => { window.location.hash = "#credito/compromisos"; });
  await paginaPersonal.waitForTimeout(900);
  const antes = await paginaPersonal.evaluate(() => {
    const fila = [...document.querySelectorAll(".plan-row")].find((f) => f.innerText.includes("Refrigeradora"));
    return { fila: fila?.innerText.replace(/\n/g, " · ").trim() ?? null,
      movimientosSuyos: JSON.parse(localStorage.getItem("flowtracker.v3.profile.yo")).movements.length };
  });
  const boton = paginaPersonal.getByRole("button", { name: "Llevar a gasto compartido" });
  if (await boton.count() === 0) return { antes, sinBoton: true };
  await boton.first().click();
  await paginaPersonal.waitForTimeout(400);
  await paginaPersonal.getByRole("button", { name: "Sí, llevarlo a gasto compartido" }).click();
  await paginaPersonal.waitForTimeout(900);
  return {
    antes,
    ...await paginaPersonal.evaluate(() => {
      const fila = [...document.querySelectorAll(".plan-row")].find((f) => f.innerText.includes("Refrigeradora"));
      const casa = JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa"));
      const suyo = JSON.parse(localStorage.getItem("flowtracker.v3.profile.yo"));
      const enLaCasa = casa.movements.filter((m) => m.note === "Refrigeradora");
      return {
        fila: fila?.innerText.replace(/\n/g, " · ").trim() ?? null,
        sigueElBoton: Boolean([...document.querySelectorAll(".plan-row button")].some((b) => b.textContent.includes("Llevar a gasto compartido"))),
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
  && cuotasDeApertura.enLaCasa.some((m) => m.kind === "expense" && m.monto === 227901 && m.reparto?.count === 3)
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
 *     partida y ver que el planeado baja exactamente su monto.
 *
 *     El plan vivía dentro de Acuerdos y ahora es su propia pestaña: él lo
 *     pidió el 2026-09-22 —«necesitamos un presupuesto del ciclo que hogar
 *     como perfil compartido no tiene»— revirtiendo su decisión del 20.
 *     Existía; no se encontraba. */
await enter("#hogar/plan");
const planEnSuPestaña = await page.evaluate(() => {
  const partidas = [...document.querySelectorAll(".household-plan-line")].map((li) => ({
    detalle: li.querySelector(".household-plan-line-detail")?.textContent?.trim() ?? "",
    unaLinea: Math.round(li.querySelector(".household-plan-line-head")?.getBoundingClientRect().height ?? 0) <= 48
  }));
  const abono = document.querySelector(".household-plan-deposit");
  return {
    enAcuerdos: false,
    partidas,
    hayAbono: Boolean(abono),
    rotulosAbono: [...(abono?.querySelectorAll(".household-plan-totals dt") ?? [])].map((dt) => dt.textContent.trim()),
    integrantes: [...(abono?.querySelectorAll(".household-plan-deposit-list li") ?? [])].map((li) => li.innerText.replace(/\n/g, " · ").trim())
  };
});
/* Cada partida dice su fecha de pago, y las que no la tienen lo dicen con el
   mismo peso: «con sus fechas de pago y las que no la tengan por igual». */
record("the-cycle-plan-states-each-payment-date",
  planEnSuPestaña.partidas.length >= 2
  && planEnSuPestaña.partidas.every((p) => /^Se paga el \d|^Sin fecha declarada/.test(p.detalle)),
  planEnSuPestaña.partidas);
/* Y cierra su círculo: de decidir qué entra sale cuánto poner en la común. */
record("the-cycle-plan-says-what-to-deposit",
  planEnSuPestaña.hayAbono
  && planEnSuPestaña.rotulosAbono.join("|") === "Para este ciclo|Ya está puesto|Falta poner"
  && planEnSuPestaña.integrantes.length === 2,
  { rotulos: planEnSuPestaña.rotulosAbono, integrantes: planEnSuPestaña.integrantes });
/* Una partida cabe en una fila con el dedo: el botón «Ajustar» flotaba en su
   propia línea bajo el nombre y estiraba cada partida a dos alturas. */
/* Y lo no previsto se NOMBRA, no se resume en un total suelto. */
const fueraDelPlan = await page.evaluate(() => {
  const filas = [...document.querySelectorAll(".household-plan-unplanned-list li")].map((li) => li.innerText.replace(/\n/g, " · ").trim());
  const nota = document.querySelector(".household-plan-unplanned .household-plan-note")?.textContent ?? "";
  return { filas, nota };
});
record("unplanned-spend-is-named-one-by-one",
  fueraDelPlan.filas.length >= 2 && fueraDelPlan.filas.every((f) => /S\/\s*[\d,.]+/.test(f) && /\d+ \w+\.?/.test(f))
  && /Sale de lo que ya está en la cuenta común/.test(fueraDelPlan.nota),
  fueraDelPlan);

/* Y lo que entra o no entra se decide con el interruptor DE LA CASA, no con
   un recuadro a medida: era un cuadro con «✓» o «—» dentro, que se lee como
   una casilla de verificación. Él pidió «switch elegante». El de la app ya
   resuelve la pista, el pulgar y el área tocable de 44 px por fuera de la
   píldora de 44×24. */
const interruptorDelPlan = await page.evaluate(() => {
  const t = document.querySelector(".household-plan-line .toggle");
  if (!t) return { hay: false };
  const r = t.getBoundingClientRect();
  return { hay: true, rol: t.getAttribute("role"), ancho: Math.round(r.width), alto: Math.round(r.height),
    areaTocable: getComputedStyle(t, "::after").content !== "none",
    bespoke: Boolean(document.querySelector(".household-plan-toggle")) };
});
record("the-plan-switch-is-the-house-switch",
  interruptorDelPlan.hay && interruptorDelPlan.rol === "switch" && interruptorDelPlan.bespoke === false
  /* El área tocable de 44 la añade `.toggle::after` dentro de
     `@media (pointer: coarse)`, y este gate corre con ratón: ahí los 24 px
     de la píldora son el objetivo correcto. Medirla aquí daba rojo por el
     contexto, no por el estilo. */
  && interruptorDelPlan.ancho === 44 && interruptorDelPlan.alto === 24,
  interruptorDelPlan);

record("a-plan-line-fits-one-touch-row",
  planEnSuPestaña.partidas.length > 0 && planEnSuPestaña.partidas.every((p) => p.unaLinea),
  planEnSuPestaña.partidas.map((p) => p.unaLinea));
const antesDelPlan = await page.evaluate(() => {
  const totals = document.querySelector(".household-plan-totals");
  const lineas = [...document.querySelectorAll(".household-plan-line")];
  return {
    hayPlan: Boolean(totals),
    planeado: totals?.querySelector("dd")?.textContent?.trim() ?? null,
    partidas: lineas.length,
    todasBorrador: lineas.length > 0 && lineas.every((li) => li.dataset.draft === "true"),
    escritoEnDisco: JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa")).householdPlan?.length ?? 0
  };
});
record("household-plan-proposes-without-writing",
  antesDelPlan.hayPlan && antesDelPlan.partidas > 0 && antesDelPlan.todasBorrador && antesDelPlan.escritoEnDisco === 0,
  antesDelPlan);

const primera = page.locator(".household-plan-line").first();
const montoPrimera = await primera.locator(".household-plan-amount").innerText();
await primera.getByRole("switch").click();
await page.waitForTimeout(500);
const trasExcluir = await page.evaluate(() => {
  const totals = document.querySelector(".household-plan-totals");
  const guardado = JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa")).householdPlan ?? [];
  return {
    planeado: totals?.querySelector("dd")?.textContent?.trim() ?? null,
    lineasGuardadas: guardado.length,
    excluida: guardado.some((line) => line.included === false)
  };
});
record("household-plan-excluding-changes-the-total",
  trasExcluir.lineasGuardadas === 1 && trasExcluir.excluida
  && Math.abs(soles(antesDelPlan.planeado) - soles(montoPrimera) - soles(trasExcluir.planeado)) < 0.01,
  { antes: antesDelPlan.planeado, quitado: montoPrimera, despues: trasExcluir.planeado, ...trasExcluir });

/* 10 · El reparto declara cuánto le corresponde aportar a cada integrante.
 *      Es la pantalla que más cerca estaba del modelo que Gonzalo rechazó:
 *      hablaba de «adelantó» y «por aportar», una posición entre personas. La
 *      pestaña conserva su nombre; el modelo que hay debajo es el otro, y esta
 *      comprobación vigila el vocabulario con `prohibidas`. */
await enter("#hogar/reparto");
const repartoDelCiclo = await page.evaluate(() => {
  const main = document.querySelector(".main-content");
  const texto = main.innerText;
  const encabezados = [...main.querySelectorAll("thead th")].map((th) => th.textContent.trim());
  const totales = [...main.querySelectorAll(".household-funding-totals dt")].map((dt) => dt.textContent.trim());
  return { texto, encabezados, totales };
});
const prohibidas = /adelant|te deben|por aportar|posici[oó]n|liquidar|devolver/i;
record("household-funding-asks-who-puts-in-not-who-owes",
  repartoDelCiclo.encabezados.join("|") === "Quién|Le corresponde|Aportado|Pendiente"
  /* El título de esa cifra ya no es fijo: lo decide quién la fija, y eso lo
     vigila `household-cycle-figure-is-named-by-what-sets-it`. Aquí sólo se
     exige que la primera casilla NOMBRE el ciclo. */
  && repartoDelCiclo.totales.some((titulo) => /del ciclo$/.test(titulo))
  && !prohibidas.test(repartoDelCiclo.texto),
  { encabezados: repartoDelCiclo.encabezados, totales: repartoDelCiclo.totales, palabraProhibida: (repartoDelCiclo.texto.match(prohibidas) ?? [])[0] ?? null });

/* Y los números cuadran entre sí: lo que falta es la suma de lo que le falta a
 * cada uno, ni más ni menos. */
const cuadre = await page.evaluate(() => {
  const dd = [...document.querySelectorAll(".household-funding-totals div")]
    .map((div) => ({ label: div.querySelector("dt")?.textContent?.trim(), value: div.querySelector("dd")?.textContent?.trim() }));
  const filas = [...document.querySelectorAll(".household-table tbody tr")]
    .map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent.trim()));
  return { dd, filas };
});
const faltaTotal = soles(cuadre.dd.find((item) => item.label === "Pendiente de aportar")?.value ?? "");
const faltaFilas = cuadre.filas.reduce((total, row) => total + soles(row[2]), 0);
record("household-funding-adds-up", Math.abs(faltaTotal - faltaFilas) < 0.01, { faltaTotal, faltaFilas, filas: cuadre.filas });

/* La cifra que se reparte se llama por QUIEN LA FIJA, y la pantalla lo
 * muestra. La DECISIÓN se prueba en `cycle-figure-naming.test.ts`, pura: este
 * gate resiembra `localStorage` en cada carga —`addInitScript`— así que toda
 * mutación para forzar un estado se borra sola y los tres lados medirían lo
 * mismo. Aquí se comprueba lo que sí depende del navegador: que el título
 * RENDERIZADO concuerde con las cifras renderizadas. */
await enter("#hogar/reparto");
const cicloDeLaCasa = await page.evaluate(() => {
  const fila = [...document.querySelectorAll(".household-funding-totals > div")][0];
  return {
    titulo: fila?.querySelector("dt")?.textContent?.trim(),
    valor: fila?.querySelector("dd")?.firstChild?.textContent?.trim(),
    nota: fila?.querySelector(".household-target-note")?.textContent?.trim() ?? null
  };
});
/* La semilla gasta más de lo que sus dos reglas planean (1 834 contra 1 620),
 * así que el estado esperado es el del plan rebasado. Y pasarse NO cambia la
 * cifra: el plan se pone en la cuenta al iniciar el ciclo y el exceso sale de
 * la reserva —«eso se queda en la cuenta como reserva o sirve para pagar algo
 * adicional», 2026-09-22—. Antes de esa instrucción el objetivo subía a lo
 * real, la cifra se rebautizaba «Gasto del ciclo» y a quien no tiene tope se
 * le volvía a pedir la diferencia a media carrera. */
record("household-cycle-figure-is-named-by-what-sets-it",
  /* En esta semilla la reserva está en cero, así que la nota dice hasta dónde
     llega en vez de dar el exceso por cubierto. Las dos ramas se prueban en
     frío en `cycle-figure-naming.test.ts`. */
  cicloDeLaCasa.titulo === "Presupuesto del ciclo" && /^el ciclo se pasó en S\/.*y la reserva llega a S\//.test(cicloDeLaCasa.nota ?? ""),
  cicloDeLaCasa);

/* Las CUATRO pestañas del hogar dicen de qué ciclo hablan.
 *
 * Aportes no lo decía y su cifra sí seguía al mes elegido en las otras
 * —`householdContributions` recibe el mismo `monthKey`—, así que cambiaba al
 * moverse de mes en Reparto y aquí no había ni fecha ni selector: una cifra
 * sin periodo, que es el defecto que este barrido lleva encontrando toda la
 * noche. Se comprueba en las cuatro, no sólo en la que falló. */
const cicloVisible = [];
for (const pestaña of ["resumen", "reparto", "aportes", "acuerdos"]) {
  await enter(`#hogar/${pestaña}`);
  cicloVisible.push({
    pestaña,
    intro: await page.evaluate(() => document.querySelector(".page-intro")?.innerText?.replace(/\n/g, " · ") ?? "")
  });
}
record("household-every-tab-names-its-cycle",
  cicloVisible.length === 4 && cicloVisible.every((t) => /\b(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)/i.test(t.intro) && /\d{4}/.test(t.intro)),
  cicloVisible);

/* El resumen del mes no le pide a la casa que registre lo que ya registró.
 *
 * Decía «Agrega movimientos para ver la comparación» teniendo tres gastos y
 * dos aportes: el panel sólo miraba si había INGRESO, y una casa no tiene
 * ingreso propio —los aportes entran como transferencias desde la cuenta de
 * cada integrante—, así que ese mensaje salía siempre y era falso siempre.
 * Ahora nombra el motivo de verdad. */
await enter("#analisis/indicadores");
const resumenDelMes = await page.evaluate(() => {
  const texto = document.querySelector(".main-content")?.innerText ?? "";
  return {
    pideRegistrar: /Agrega movimientos para ver la comparación/.test(texto),
    nombraElMotivo: /aportes de sus integrantes/.test(texto) && /ingreso propio del mes es cero/.test(texto),
    /* Sin clavar el monto: los checks anteriores de esta tanda editan el
       libro, así que cualquier cifra concreta aquí mide otra cosa. Basta
       con que la fila del gasto traiga una cifra y no el guion. */
    hayGastoRegistrado: (() => {
      const fila = [...document.querySelectorAll(".guidance-flow-row")]
        .find((n) => /Gasto devengado/.test(n.innerText));
      const valor = fila?.querySelector("strong")?.textContent?.trim() ?? "";
      return /\d/.test(valor);
    })()
  };
});
record("household-month-summary-names-why-it-cannot-compare",
  resumenDelMes.hayGastoRegistrado && !resumenDelMes.pideRegistrar && resumenDelMes.nombraElMotivo,
  resumenDelMes);

record("household-runtime-errors", runtimeErrors.length === 0, runtimeErrors.slice(0, 4));

await browser.close();
const failed = checks.filter((check) => !check.passed);
console.log(JSON.stringify({ result: failed.length ? "failed" : "passed", checks }, null, 2));
if (failed.length) process.exitCode = 1;
