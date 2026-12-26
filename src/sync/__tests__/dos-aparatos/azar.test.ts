/* Dos personas con dos aparatos cada una y la casa compartida, haciendo de todo
 * en cualquier orden y sin señal a ratos. Las demás pruebas cuidan un caso que
 * ya falló; ésta busca el que nadie pensó.
 *
 * Al volver la señal: los aparatos dicen lo mismo, cada saldo sale de sus
 * movimientos, nada se perdió ni volvió, y el respaldo se restaura igual.
 *
 * Las semillas son fijas para que un PR no falle por azar. Para buscar más:
 *   AZAR_DESDE=1000 AZAR_CUANTAS=200 npx vitest run src/sync/__tests__/dos-aparatos/azar.test.ts
 * Una falla dice su semilla y los últimos actos; con esa semilla se repite igual. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryAdapter } from "../../../data/repository";
import { accountBalance, cardDebt, goalReserved, loanBalance, loanSchedule, overdueStatement } from "../../../data/selectors";
import { juntaBalance, juntaReading } from "../../../data/juntas";
import { validateDocumentIntegrity } from "../../../data/validate";
import type { ExpenseMovement, Movement, ProfileDocument } from "../../../data/model";
import { FlowStore } from "../../../state/store";
import { montarBanco, montarCasa, vivos, type Aparato } from "./banco";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const DESDE = Number(process.env.AZAR_DESDE ?? 1);
const CUANTAS = Number(process.env.AZAR_CUANTAS ?? 6);
const PASOS = Number(process.env.AZAR_PASOS ?? 90);
const HOY = "2026-12-05";
const APERTURA = "2026-11-01";
const FECHAS_JUNTA = ["2026-11-15", "2026-11-30", "2026-12-15", "2026-12-30", "2027-01-15", "2027-01-30"];

/** Números al azar que se repiten con la misma semilla (mulberry32). */
const azarDe = (semilla: number) => {
  let s = semilla | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const cuenta = (id: string) => ({ kind: "account" as const, id });
const esGasto = (m: Movement): m is ExpenseMovement => m.kind === "expense";

/** El saldo sumado aquí, sin las funciones de la app: apertura y movimientos. */
const saldoAMano = (doc: ProfileDocument, id: string): number =>
  vivos(doc.movements).reduce((total, m) => {
    if (m.kind === "income") return total + (m.accountId === id ? m.amountMinor : 0);
    if (m.kind === "expense") return total + (m.paymentMethod === "debit" && m.accountId === id ? (m.refundOf ? m.amountMinor : -m.amountMinor) : 0);
    const esta = (punta: typeof m.from) => punta.kind === "account" && punta.id === id && (punta.profileId == null || punta.profileId === doc.profileId);
    return total - (esta(m.from) ? m.amountMinor : 0) + (esta(m.to) ? m.amountToMinor ?? m.amountMinor : 0);
  }, doc.accounts.find((a) => a.id === id)!.openingBalanceMinor);

/** Lo que una persona ve de un libro, para comparar dos aparatos. */
const loQueSeVe = (doc: ProfileDocument): Record<string, unknown> => ({
  ...Object.fromEntries(vivos(doc.accounts).map((a) => [`cuenta ${a.name}`, accountBalance(doc, a.id)])),
  ...Object.fromEntries(vivos(doc.creditCards).map((c) => [`tarjeta ${c.name}`, [cardDebt(doc, c.id), c.negotiatingSince, overdueStatement(doc, c.id, HOY, "PEN")?.amountMinor]])),
  ...Object.fromEntries(vivos(doc.loans).map((l) => [`préstamo ${l.id}`, [l.name, loanBalance(doc, l.id), l.schedule, l.installmentMinor, l.dueDay, l.installmentsOn, loanSchedule(doc, l, HOY).map((q) => [q.date, q.pendingMinor])]])),
  ...Object.fromEntries(vivos(doc.savingsGoals).map((g) => [`ahorro ${g.id}`, [g.name, goalReserved(doc, g.id), g.usedMinor ?? 0]])),
  ...Object.fromEntries(vivos(doc.juntas).map((j) => [`junta ${j.id}`, [j.name, j.turnOn, j.closedOn, j.dates, juntaBalance(doc, j.id), juntaReading(doc, j.id, HOY, true)?.potLeftMinor]])),
  ...Object.fromEntries(vivos(doc.recurringRules).map((r) => [`fijo ${r.id}`, [r.amountMinor, [...(r.skippedDates ?? [])].sort(), [...(r.partialDates ?? [])].sort()]])),
  acuerdos: vivos(doc.householdAgreements).map((a) => [a.profileId, a.sharePercent].join(" ")).sort(),
  movimientos: vivos(doc.movements).map((m) => [m.id, m.amountMinor, m.date, m.note, "categoryId" in m ? m.categoryId : "", (m.tags ?? []).join("+")].join(" · ")).sort()
});

async function secuencia(semilla: number) {
  const azar = azarDe(semilla);
  const n = (tope: number) => Math.floor(azar() * tope);
  const uno = <T,>(lista: readonly T[]): T => lista[n(lista.length)]!;
  const monto = () => (1 + n(300)) * 50 + n(2);

  const banco = await montarBanco(`${HOY}T09:00:00-05:00`);
  const { g, a, casa } = await montarCasa(banco);
  const libro = (x: Aparato, id = x.yo) => banco.leer(x, () => x.store.documentOf(id)!);
  for (const x of [g, a]) {
    await banco.en(x, () => {
      const s = x.store;
      s.switchProfile(x.yo);
      const categoryId = s.getSnapshot().document.categories[0]!.id;
      const armado = [
        s.upsertAccount({ id: `sueldo-${x.yo}`, name: "Sueldo", currency: "PEN", kind: "bank", openingBalanceMinor: 900_000, openingAsOf: APERTURA }),
        s.upsertAccount({ id: `ahorros-${x.yo}`, name: "Ahorros", currency: "PEN", kind: "bank", openingBalanceMinor: 300_000, openingAsOf: APERTURA }),
        s.upsertAccount({ id: `caja-${x.yo}`, name: "Caja", currency: "PEN", kind: "bank", openingBalanceMinor: 50_000, openingAsOf: APERTURA }),
        s.upsertCard({ id: `visa-${x.yo}`, name: "Visa", currency: "PEN", creditLimitMinor: 900_000, closingDay: 15, dueDay: 5, openingDebtMinor: 100_000, openingAsOf: APERTURA }),
        s.upsertCard({ id: `oro-${x.yo}`, name: "Oro", currency: "PEN", creditLimitMinor: 900_000, closingDay: 5, dueDay: 28, openingDebtMinor: 150_000, openingAsOf: "2026-12-01", openingOverdue: { dueOn: "2026-10-28", minorByCurrency: { PEN: 90_000 } } }),
        s.upsertLoan({ id: `variable-${x.yo}`, name: "Variable", lenderKind: "bank", currency: "PEN", openingBalanceMinor: 500_000, openingAsOf: APERTURA, firstDueOn: "2026-12-28", installmentMinor: 30_000, dueDay: 28, variable: true }),
        s.upsertLoan({ id: `auto-${x.yo}`, name: "Auto", currency: "PEN", openingBalanceMinor: 900_000, openingAsOf: APERTURA }),
        s.upsertLoan({ id: `persona-${x.yo}`, name: "Rocco", lenderKind: "person", currency: "PEN", openingBalanceMinor: 400_000, openingAsOf: APERTURA, installmentMinor: 0, dueDay: 1, scheduleBaseMinor: 400_000, schedule: ["2026-12-20", "2027-01-20", "2027-02-20"].map((date) => ({ date, open: true as const })) }),
        s.upsertGoal({ id: `viaje-${x.yo}`, name: "Viaje", currency: "PEN", funding: "earmark", targetAmountMinor: 200_000, backingAccountId: `ahorros-${x.yo}` }),
        s.upsertRecurringRule({ id: `alquiler-${x.yo}`, label: "Alquiler", type: "expense", amountMinor: 150_000, categoryId, accountId: `sueldo-${x.yo}`, paymentMethod: "debit", cadence: "monthly", dueDay: 20, startDate: "2026-11-02", behavior: "fixed" }),
        s.upsertJunta({ id: `junta-${x.yo}`, name: "Junta", currency: "PEN", quotaMinor: 15_000, dates: FECHAS_JUNTA, turnOn: "2026-12-30" })
      ];
      expect(armado.every(Boolean), s.getSnapshot().notice?.message).toBe(true);
    });
  }
  await banco.sincronizar(g, a, g);
  const [g2, a2] = [await banco.otroAparatoDe(g), await banco.otroAparatoDe(a)];
  const aparatos = [g, g2, a, a2];
  const nombre = new Map([[g, "él, teléfono"], [g2, "él, PC"], [a, "ella, teléfono"], [a2, "ella, PC"]]);
  await banco.sincronizar(...aparatos, ...aparatos);

  /* Lo que cada acto creó y quitó, visto en el aparato que lo hizo. Un enlace
     entre la casa y un libro personal se sigue por los dos lados. */
  const creados = new Set<string>(), quitados = new Set<string>(), corregidos = new Set<string>(), dudosos = new Set<string>();
  // Quitados por la persona, no por fusionar ni pasar a la casa.
  const sacados = new Set<string>();
  const enlaces = new Map<string, Set<string>>();
  const fechasUsadas = new Map<string, string[]>();
  /* Al fusionar o pasar a la casa, un movimiento ocupa el lugar de otros. */
  const reemplazos: { eran: string[]; es: string }[] = [];
  let omitidas: [Aparato, string][] = [];
  const historia: string[] = [];

  type Acto = [nombre: string, hacer: (x: Aparato, s: FlowStore, doc: ProfileDocument) => unknown];
  const categoria = (doc: ProfileDocument) => uno(vivos(doc.categories)).id;
  const movimiento = (doc: ProfileDocument) => { const l = vivos(doc.movements); return l.length ? uno(l) : undefined; };
  const gasto = (doc: ProfileDocument, sirve: (m: ExpenseMovement) => boolean = () => true) => { const l = vivos(doc.movements).filter(esGasto).filter((m) => !m.refundOf && sirve(m)); return l.length ? uno(l) : undefined; };
  const deBanco = (x: Aparato) => uno([`sueldo-${x.yo}`, `ahorros-${x.yo}`]);
  const nota = () => `n${historia.length}`;

  /* Como «Volver a un día anterior»: la copia de un libro de antes, tomada en cualquiera de los aparatos. */
  const copias: ProfileDocument[] = [];
  const respaldos: { de: string; archivo: ReturnType<FlowStore["exportEverything"]> }[] = [];
  const enCualquiera: Acto[] = [
    ["vuelve a un día anterior", (_x, s, d) => { const suyas = copias.filter((c) => c.profileId === d.profileId); return suyas.length > 0 && s.restoreActive(structuredClone(uno(suyas))); }],
    ["restaura un respaldo", (x, s) => { const suyos = respaldos.filter((q) => q.de === x.yo); return n(3) === 0 && suyos.length > 0 && s.restoreEverything(structuredClone(uno(suyos).archivo)); }],
    ["repone un eliminado", (_x, s, d) => { const l = d.movements.filter((m) => m.deletedAt != null && !reemplazos.some((q) => q.eran.some((era) => era.endsWith(`/${m.id}`)))); return l.length > 0 && s.restoreMovement(uno(l).id); }],
    ["cambia un límite", (_x, s, d) => s.setPlanAmount(uno(vivos(d.categoryGroups)).id, monto(), "2026-12", HOY)],
    ["reúne subcategorías", (_x, s, d) => n(3) === 0 && s.mergeCategory(categoria(d), categoria(d))],
    ["corrige monto", (_x, s, d) => { const m = movimiento(d); return m && s.editMovement(m.id, { ...m, amountMinor: monto() } as never); }],
    ["corrige nota", (_x, s, d) => { const m = movimiento(d); return m && s.editMovement(m.id, { ...m, note: nota() } as never); }],
    ["elimina", (_x, s, d) => { const m = movimiento(d); return m && s.removeMovement(m.id); }],
    ["elimina varios", (_x, s, d) => vivos(d.movements).length > 3 && s.removeMovements([movimiento(d)!.id, movimiento(d)!.id])],
    ["cambia categoría", (_x, s, d) => { const m = gasto(d); return m && s.recategorizeMovements([m.id], categoria(d)); }],
    ["etiqueta", (_x, s, d) => { const m = movimiento(d); return m && s.tagMovements([m.id], `e${n(5)}`); }],
    ["reembolso", (_x, s, d) => { const m = gasto(d, (q) => !q.linkId && Boolean(q.accountId)); return m && s.registerRefund(m.id, { accountId: m.accountId, amountMinor: Math.max(1, m.amountMinor >> n(3)), date: HOY }); }]
  ];
  const fusiona: Acto = ["fusiona", (_x, s, d) => {
    const sirve = (m: ExpenseMovement) => Boolean(m.accountId) && !m.linkId && !m.refundOf && !m.juntaFeeOf;
    const m = gasto(d, sirve), otro = m && gasto(d, (q) => sirve(q) && q.id !== m.id && q.accountId === m.accountId);
    return m && otro && s.mergeMovements([m.id, otro.id]);
  }];
  const enLoPersonal: Acto[] = [
    fusiona, fusiona,
    ["gasto", (x, s, d) => s.addMovement({ kind: "expense", amountMinor: monto(), date: HOY, paymentMethod: "debit", accountId: deBanco(x), categoryId: categoria(d), behavior: "flexible", note: nota() } as never)],
    ["ingreso", (x, s, d) => s.addMovement({ kind: "income", amountMinor: monto(), date: HOY, accountId: deBanco(x), sourceId: vivos(d.incomeSources)[0]?.id, note: nota() } as never)],
    ["compra con Visa", (x, s, d) => s.addMovement({ kind: "expense", amountMinor: monto(), date: HOY, paymentMethod: "credit", cardId: `visa-${x.yo}`, cardCurrency: "PEN", categoryId: categoria(d), behavior: "flexible", note: nota(), ...(n(2) ? { installments: { count: 2 + n(6), startMonth: "2026-12" } } : {}) } as never)],
    ["paga Visa", (x, s) => s.payCard({ kind: "transfer", amountMinor: monto(), date: HOY, from: cuenta(`sueldo-${x.yo}`), to: { kind: "card", id: `visa-${x.yo}`, currency: "PEN" } } as never)],
    ["paga préstamo", (x, s) => s.payLoan({ kind: "transfer", amountMinor: monto(), date: HOY, from: cuenta(`sueldo-${x.yo}`), to: { kind: "loan", id: `${uno(["auto", "persona"])}-${x.yo}` } } as never)],
    ["registra un préstamo", (x, s) => s.upsertLoan({ id: `chico-${x.yo}`, name: "Chico", currency: "PEN", openingBalanceMinor: 30_000, openingAsOf: APERTURA })],
    ["paga ese préstamo", (x, s, d) => vivos(d.loans).some((l) => l.id === `chico-${x.yo}`) && s.payLoan({ kind: "transfer", amountMinor: 1_000 + n(500), date: HOY, from: cuenta(`sueldo-${x.yo}`), to: { kind: "loan", id: `chico-${x.yo}` } } as never)],
    ["define un día", (x, s, d) => { const l = vivos(d.loans).find((q) => q.id === `persona-${x.yo}`), dia = l?.schedule?.filter((q) => q.open)[0]; const m = 1_000 + monto(); return dia && s.payLoan({ kind: "transfer", amountMinor: m, date: HOY, from: cuenta(`sueldo-${x.yo}`), to: { kind: "loan", id: l!.id } } as never, { settles: { date: dia.date, amountMinor: m } }); }],
    ["agrega un día por definir", (x, s, d) => { const l = vivos(d.loans).find((q) => q.id === `persona-${x.yo}`); const date = `2027-${String(3 + n(9)).padStart(2, "0")}-20`; return l?.schedule && !l.schedule.some((q) => q.date === date) && s.upsertLoan({ id: l.id, name: l.name, currency: l.currency, schedule: [...l.schedule, { date, open: true as const }].sort((p, q) => p.date.localeCompare(q.date)), scheduleBaseMinor: l.scheduleBaseMinor }); }],
    ["quita un día", (x, s, d) => { const l = vivos(d.loans).find((q) => q.id === `persona-${x.yo}`), dia = l?.schedule?.filter((q) => q.open).at(-1); return dia && l!.schedule!.length > 1 && s.upsertLoan({ id: l!.id, name: l!.name, currency: l!.currency, schedule: l!.schedule!.filter((q) => q !== dia), scheduleBaseMinor: l!.scheduleBaseMinor }); }],
    ["paga la cuota variable", (x, s) => { const m = 25_000 + n(100) * 100; return s.payLoan({ kind: "transfer", amountMinor: m, date: HOY, from: cuenta(`sueldo-${x.yo}`), to: { kind: "loan", id: `variable-${x.yo}` } } as never, { settles: { date: "2026-12-28", amountMinor: m } }); }],
    ["cambia la cuota estimada", (x, s, d) => { const l = vivos(d.loans).find((q) => q.id === `variable-${x.yo}`); return l && s.upsertLoan({ ...l, installmentMinor: 30_000 + n(50) * 100 }); }],
    ["negociación", (x, s) => s.setCardNegotiating(`oro-${x.yo}`, Boolean(n(2)))],
    ["paga Oro", (x, s) => s.payCard({ kind: "transfer", amountMinor: monto(), date: HOY, from: cuenta(`sueldo-${x.yo}`), to: { kind: "card", id: `oro-${x.yo}`, currency: "PEN" } } as never)],
    ["ajusta la deuda de Oro", (x, s) => n(3) === 0 && s.retakeFrom({ cards: [{ id: `oro-${x.yo}`, debtMinorByCurrency: { PEN: 100_000 + monto() } }] })],
    ["ajusta la deuda con Rocco", (x, s) => n(3) === 0 && s.retakeFrom({ loans: [{ id: `persona-${x.yo}`, balanceMinor: 100_000 + monto() }] })],
    ["quita un ajuste", (_x, s, d) => { const l = vivos(d.accounts).flatMap((c) => c.checkpoints ?? []); return l.length > 0 && s.removeCheckpoint(uno(l).id); }],
    ["cambia el turno de la junta", (x, s, d) => { const j = vivos(d.juntas).find((q) => q.id === `junta-${x.yo}`); return j && s.upsertJunta({ ...j, turnOn: uno(FECHAS_JUNTA.slice(3)) }); }],
    ["agrega una fecha a la junta", (x, s, d) => { const j = vivos(d.juntas).find((q) => q.id === `junta-${x.yo}`); return j && s.upsertJunta({ ...j, dates: [...new Set([...j.dates, uno(["2027-02-15", "2027-02-28", "2027-03-15"])])].sort() }); }],
    ["cierra la junta", (x, s, d) => n(4) === 0 && s.closeJunta({ juntaId: `junta-${x.yo}`, accountId: `sueldo-${x.yo}`, date: HOY, categoryId: categoria(d) })],
    ["entre cuentas", (x, s) => s.addMovement({ kind: "transfer", amountMinor: monto(), date: HOY, from: cuenta(`sueldo-${x.yo}`), to: cuenta(uno([`ahorros-${x.yo}`, `caja-${x.yo}`])) } as never)],
    ["aporta al ahorro", (x, s) => s.allocateSavings(`viaje-${x.yo}`, monto(), HOY)],
    ["retira del ahorro", (x, s) => s.withdrawSavings(`viaje-${x.yo}`, monto(), { accountId: `ahorros-${x.yo}`, date: HOY, purchase: Boolean(n(2)) })],
    ["omite alquiler", (x, s) => {
      const usadas = fechasUsadas.get(x.yo) ?? [];
      const date = `2027-${String(1 + usadas.length).padStart(2, "0")}-20`;
      if (usadas.length >= 12 || !s.skipRecurrence({ ruleId: `alquiler-${x.yo}`, date })) return false;
      fechasUsadas.set(x.yo, [...usadas, date]);
      omitidas.push([x, date]);
      return true;
    }],
    ["confirma alquiler", (x, s) => s.postRecurrence({ ruleId: `alquiler-${x.yo}`, date: uno(["2026-11-20", "2026-12-20"]), amountMinor: 50_000 + monto(), partial: Boolean(n(2)) })],
    ["ajusta un saldo", (x, s) => n(3) === 0 && s.retakeFrom({ accounts: [{ id: deBanco(x), balanceMinor: monto() * 20 }] })],
    ["archiva Caja", (x, s) => s.removeAccount(`caja-${x.yo}`, { transferTo: `sueldo-${x.yo}` })],
    ["recupera Caja", (x, s) => s.restoreAccount(`caja-${x.yo}`)],
    ["reembolso de compra", (_x, s, d) => { const m = gasto(d, (q) => q.paymentMethod === "credit" && !q.linkId); return m && s.refundCardPurchase(m.id, { amountMinor: Math.max(1, m.amountMinor >> n(3)), date: HOY }); }],
    ["corrige un aporte", (x, s, d) => { const m = vivos(d.movements).filter((q) => q.kind === "transfer" && q.to.profileId === casa); return m.length > 0 && s.editHouseholdContribution({ movementId: uno(m).id, fromAccountId: `sueldo-${x.yo}`, amountMinor: monto(), date: HOY }); }],
    ["cuota de junta", (x, s, d) => {
      const junta = vivos(d.juntas).find((j) => j.id === `junta-${x.yo}`);
      const debe = junta ? juntaReading(d, junta.id, HOY, true)?.cuotas.filter((c) => c.pendingMinor > 0) ?? [] : [];
      if (!debe.length) return false;
      const cual = uno(debe);
      return s.payJunta({ juntaId: junta!.id, due: cual.date, amountMinor: Math.max(1, cual.pendingMinor >> n(2)), date: HOY, accountId: `sueldo-${x.yo}` });
    }],
    ["pozo de junta", (x, s, d) => {
      const queda = vivos(d.juntas).length ? juntaReading(d, `junta-${x.yo}`, HOY, true)?.potLeftMinor ?? 0 : 0;
      return queda > 1_000 && s.receiveJuntaPot({ juntaId: `junta-${x.yo}`, accountId: `sueldo-${x.yo}`, date: HOY, receivedMinor: (queda >> n(2)) - 500, feeMinor: 500, categoryId: categoria(d) });
    }],
    fusiona,
    ["pasa a la casa", (x, s, d) => { const m = gasto(d, (q) => !q.linkId); return m && s.moveExpenseToHousehold(m.id, { sharedProfileId: casa, sharedCategoryId: categoria(x.store.documentOf(casa)!) }); }],
    ["aporta a la casa", (x, s) => s.addContribution({ amountMinor: monto(), date: HOY, fromAccountId: `sueldo-${x.yo}`, toProfileId: casa })]
  ];
  const adelanta: Acto = ["adelanta por la casa", (x, s) => s.addHouseholdAdvance({ sharedProfileId: casa, payerProfileId: x.yo, amountMinor: monto(), date: HOY, note: nota(), sharedCategoryId: categoria(x.store.documentOf(casa)!), behavior: "flexible", instrument: n(2) ? { method: "debit", accountId: deBanco(x) } : { method: "credit", cardId: `visa-${x.yo}` } } as never)];
  const enLaCasa: Acto[] = [
    ["gasto de la cuenta común", (_x, s, d) => s.addMovement({ kind: "expense", amountMinor: monto(), date: HOY, paymentMethod: "debit", accountId: vivos(d.accounts).find((c) => c.name === "Cuenta común")!.id, categoryId: categoria(d), behavior: "flexible", note: nota() } as never)],
    ["corrige un adelanto", (_x, s, d) => { const m = gasto(d, (q) => Boolean(q.linkId)); return m && s.editHouseholdAdvance({ movementId: m.id, amountMinor: monto(), date: HOY, note: nota() } as never); }],
    ["la casa devuelve", (x, s) => s.addHouseholdSettlement({ sharedProfileId: casa, memberProfileId: x.yo, amountMinor: monto(), date: HOY, target: cuenta(`sueldo-${x.yo}`) } as never)],
    ["comenta", (_x, s, d) => { const m = movimiento(d); return m && s.addMovementComment(m.id, nota()); }],
    ["cambia el reparto", (x, s) => s.setHouseholdAgreement(x.yo, { sharePercent: 30 + n(5) * 10 })],
    adelanta
  ];

  const falla = (que: string, detalle: unknown = "") => new Error(`Semilla ${semilla}: ${que} ${typeof detalle === "string" ? detalle : JSON.stringify(detalle).slice(0, 600)}\nÚltimos actos: ${historia.slice(-12).join(" > ")}`);
  const fotoDe = (x: Aparato) => new Map([x.yo, casa].flatMap((id) => libro(x, id).movements.map((m) => [`${id}/${m.id}`, m] as const)));

  const vivo = (foto: Map<string, Movement>, clave: string) => foto.has(clave) && foto.get(clave)!.deletedAt == null;
  const fechasDe = (x: Aparato) => libro(x).recurringRules.find((r) => r.id === `alquiler-${x.yo}`)?.skippedDates ?? [];

  const actuar = async (x: Aparato): Promise<boolean> => {
    const enCasa = libro(x, casa) === banco.leer(x, () => x.store.getSnapshot().document);
    const [que, hacer] = azar() < 0.1 ? ["deshace", (_x: Aparato, s: FlowStore) => s.undo()] as Acto : uno([...enCualquiera, ...(enCasa ? [...enLaCasa, ...enLaCasa] : [...enLoPersonal, adelanta])]);
    const antes: Map<string, Movement> = fotoDe(x), fechasAntes = fechasDe(x);
    const salio = await banco.en(x, () => Boolean(hacer(x, x.store, x.store.getSnapshot().document)));
    if (!salio) return false;
    historia.push(`${nombre.get(x)}: ${que}${enCasa ? " (casa)" : ""}${x.sinSenal ? " sin señal" : ""}`);
    const despues: Map<string, Movement> = fotoDe(x), fechas = fechasDe(x);
    // Deshacer también puede devolver una fecha omitida.
    // Volver a una copia manda sobre lo que otro aparato todavía no subió.
    if (que === "vuelve a un día anterior" || que === "restaura un respaldo") omitidas = omitidas.filter(([quien]) => quien.yo !== x.yo);
    omitidas = omitidas.filter(([quien, date]) => quien.yo !== x.yo || fechas.includes(date) || !fechasAntes.includes(date));
    if (que === "fusiona" || que === "pasa a la casa") {
      const eran = [...antes.keys()].filter((clave) => vivo(antes, clave) && !vivo(despues, clave));
      const es = [...despues.keys()].find((clave) => vivo(despues, clave) && !vivo(antes, clave) && esGasto(despues.get(clave)!) && (que === "fusiona" || clave.startsWith(`${casa}/`)));
      if (es) reemplazos.push({ eran, es });
    }
    for (const clave of new Set([...antes.keys(), ...despues.keys()])) {
      const era = antes.get(clave), es = despues.get(clave);
      // Un pozo o una fusión llevan el mismo id en los dos aparatos: si nació dos veces, no se juzga.
      const vivia = era != null && era.deletedAt == null, vive = es != null && es.deletedAt == null;
      const enlace = (es ?? era) as { linkId?: string };
      if (enlace.linkId) enlaces.set(enlace.linkId, (enlaces.get(enlace.linkId) ?? new Set()).add(clave));
      if (!vivia && vive) { if (quitados.has(clave) || creados.has(clave)) dudosos.add(clave); creados.add(clave); }
      if (vivia && !vive) quitados.add(clave);
      if (vivia && !vive && que !== "fusiona" && que !== "pasa a la casa") sacados.add(clave);
      // Corregido en un aparato y eliminado en otro: gana el último, y aquí no se juzga.
      if (vivia && vive && era!.updatedAt !== es!.updatedAt) corregidos.add(clave);
    }
    return true;
  };
  const revisar = (x: Aparato) => {
    for (const id of [x.yo, casa]) {
      const doc = libro(x, id);
      const { ok, errors } = validateDocumentIntegrity(doc);
      if (!ok) throw falla(`libro inválido en ${nombre.get(x)}:`, errors);
      // Con un saldo ajustado, lo anterior a ese día ya no suma.
      for (const c of doc.accounts) if (!c.checkpoints?.length && accountBalance(doc, c.id) !== saldoAMano(doc, c.id)) throw falla(`el saldo de ${c.name} no sale de sus movimientos en ${nombre.get(x)}:`, [accountBalance(doc, c.id), saldoAMano(doc, c.id)]);
    }
  };

  const distinto = (uno_: Record<string, unknown>, otro: Record<string, unknown>) =>
    Object.keys({ ...uno_, ...otro }).filter((k) => JSON.stringify(uno_[k]) !== JSON.stringify(otro[k])).map((k) => {
      const [p, q] = [uno_[k], otro[k]];
      return k === "movimientos" ? `movimientos: ${[...(p as string[]).filter((m) => !(q as string[]).includes(m)), "contra", ...(q as string[]).filter((m) => !(p as string[]).includes(m))].join(" | ")}` : `${k}: ${JSON.stringify(p)} contra ${JSON.stringify(q)}`;
    });


  const todosAlDia = async () => {
    for (const x of aparatos) x.sinSenal = false;
    for (let vuelta = 0; vuelta < 3; vuelta += 1) await banco.sincronizar(...aparatos);
    const iguales = (x: Aparato, y: Aparato, id: string) => {
      const d = distinto(loQueSeVe(libro(x, id)), loQueSeVe(libro(y, id)));
      if (d.length) throw falla(`${nombre.get(x)} y ${nombre.get(y)} no dicen lo mismo:`, d.join("; ").slice(0, 700));
    };
    iguales(g, g2, g.yo); iguales(a, a2, a.yo);
    for (const x of [g2, a, a2]) iguales(g, x, casa);
    for (const x of aparatos) revisar(x);
    for (const x of [g, a]) { dosMitades(x); respaldar(x); }
  };

  /* Un aporte o un gasto de la casa está en los dos libros o en ninguno, y por el mismo monto. */
  const dosMitades = (x: Aparato) => {
    const mio = vivos(libro(x).movements), suyo = vivos(libro(x, casa).movements);
    const mitad = (lista: Movement[], linkId: string) => lista.find((m) => m.linkId === linkId);
    for (const m of suyo) {
      if (!m.linkId || !(m.kind === "transfer" && m.from.profileId === x.yo)) continue;
      const otra = mitad(mio, m.linkId);
      if (otra?.amountMinor !== m.amountMinor) throw falla(`la casa cuenta algo que el libro de ${nombre.get(x)} no tiene igual:`, [m, otra]);
    }
    for (const m of mio) {
      const enCasa = m.linkId && (m.kind === "transfer" ? [m.from.profileId, m.to.profileId].includes(casa) : m.kind === "expense" && (m.advanceFor === casa || m.forHousehold?.profileId === casa));
      if (enCasa && !mitad(suyo, m.linkId!)) throw falla(`el libro de ${nombre.get(x)} cuenta algo que la casa ya no tiene:`, m);
    }
  };

  const respaldar = (x: Aparato) => {
    const copia = JSON.parse(JSON.stringify(banco.leer(x, () => x.store.exportEverything())));
    const vacio = new FlowStore(new MemoryAdapter());
    if (!vacio.restoreFile(copia)) throw falla(`el respaldo de ${nombre.get(x)} no se restaura:`, vacio.getSnapshot().notice?.message);
    for (const id of [x.yo, casa]) {
      const d = distinto(loQueSeVe(libro(x, id)), loQueSeVe(vacio.documentOf(id)!));
      if (d.length) throw falla(`el respaldo de ${nombre.get(x)} no vuelve igual:`, d.join("; ").slice(0, 700));
    }
  };

  const nadaPerdido = () => {
    const seToco = (clave: string, donde: Set<string>) => donde.has(clave) || [...enlaces.values()].some((grupo) => grupo.has(clave) && [...grupo].some((otra) => donde.has(otra)));
    const estan = new Map<string, Movement>([...fotoDe(g), ...fotoDe(a)]);
    const devoluciones = (clave: string) => [...estan].flatMap(([otra, m]) => esGasto(m) && m.deletedAt == null && m.refundOf && `${otra.split("/")[0]}/${m.refundOf}` === clave ? [m.amountMinor] : []);
    // Aunque ese reembolso se elimine después, el gasto ya volvió.
    const reembolsado = (clave: string) => [...estan].some(([otra, m]) => esGasto(m) && m.refundOf && `${otra.split("/")[0]}/${m.refundOf}` === clave);
    /* Reembolsos de dos aparatos que juntos pasan del gasto, o un gasto corregido a
       menos: queda el primero que cabe (`devolucionesQueCaben`). */
    const yaNoCabe = (clave: string) => {
      const m = estan.get(clave);
      if (!m || !esGasto(m) || !m.refundOf) return false;
      const original = `${clave.split("/")[0]}/${m.refundOf}`;
      return corregidos.has(original) || [...estan].some(([otra, q]) => quitados.has(otra) && esGasto(q) && q.refundOf === m.refundOf) || devoluciones(original).reduce((suma, uno_) => suma + uno_, m.amountMinor) > ((estan.get(original) as ExpenseMovement | undefined)?.amountMinor ?? 0);
    };
    /* Lo que ocupaba el lugar de otros puede deshacerse al juntar los aparatos, si
       cada uno de esos gastos sigue contando en otra parte o la persona lo quitó después. */
    const seDeshizo = (clave: string) => {
      const suyos = reemplazos.filter((r) => r.es === clave || [...enlaces.values()].some((grupo) => grupo.has(clave) && grupo.has(r.es)));
      return suyos.length > 0 && suyos.every((r) => r.eran.every((era) => vivo(estan, era) || sacados.has(era) || reemplazos.some((otro) => !suyos.includes(otro) && otro.eran.includes(era) && (vivo(estan, otro.es) || seToco(otro.es, quitados)))));
    };
    /* Fusionado en un aparato y, en el otro, uno de esos gastos pasó a la casa: la
       fusión se deshace y los demás vuelven a su libro. */
    const volvioDeLaFusion = (clave: string) => reemplazos.some((r) => r.eran.includes(clave) && !vivo(estan, r.es));
    /* Un movimiento de la junta en otro aparato retira el cierre, con su gasto, y la
       junta queda abierta. */
    const cierreRetirado = (clave: string) => {
      const m = estan.get(clave);
      const cierre = m && esGasto(m) ? m.juntaFeeOf : m?.id;
      return !vivo(estan, cierre ?? "") && aparatos.some((x) => vivos(libro(x, x.yo).juntas).some((q) => cierre === `mov-cierre-${q.id}` && !q.closedOn));
    };
    for (const clave of creados) {
      const vive = estan.get(clave) != null && estan.get(clave)!.deletedAt == null;
      if (!vive && !seToco(clave, quitados) && !yaNoCabe(clave) && !seDeshizo(clave) && !cierreRetirado(clave)) throw falla("se perdió un movimiento que nadie eliminó:", estan.get(clave) ?? clave);
      // Un gasto eliminado vuelve si en otro aparato se registró su reembolso.
      if (vive && quitados.has(clave) && !seToco(clave, dudosos) && !seToco(clave, corregidos) && !reembolsado(clave) && !volvioDeLaFusion(clave)) throw falla("volvió un movimiento eliminado:", estan.get(clave));
    }
    // Un gasto fusionado o de la casa está en un solo lugar, aunque a la vez se cambie en otro aparato.
    const lugar = new Map<string, string>();
    for (const { eran, es } of reemplazos) for (const era of vivo(estan, es) ? eran : []) {
      /* Pasado dos veces a la casa, y repuesto el primero desde una copia de la casa: se
         ven los dos, y esa vuelta la pidió la persona. */
      const dosVeces = lugar.has(era) && [lugar.get(era)!, es].some((q) => q.includes("~2-"));
      if (vivo(estan, era) || (lugar.has(era) && lugar.get(era) !== es && !dosVeces)) throw falla("un gasto cuenta dos veces:", [era, es, lugar.get(era)]);
      lugar.set(era, es);
    }
    for (const [x, date] of omitidas) {
      if (!fechasDe(x).includes(date)) throw falla("se perdió una fecha omitida:", date);
    }
  };

  for (let paso = 1; paso <= PASOS; paso += 1) {
    banco.reloj.avanzar(1_000 + n(120_000));
    const x = uno(aparatos);
    const dado = azar();
    if (dado < 0.12) x.sinSenal = !x.sinSenal;
    else if (dado < 0.22) await banco.en(x, () => { x.store.switchProfile(n(3) ? x.yo : casa); });
    else if (dado < 0.4) await banco.sincronizar(x);
    // El acto que no se puede hacer deja su turno a otro.
    else for (let intento = 0; intento < 4 && !await actuar(x); intento += 1);
    revisar(x);
    if (paso % 15 === 0) {
      copias.push(structuredClone(libro(x)), structuredClone(libro(x, casa)));
      respaldos.push({ de: x.yo, archivo: structuredClone(banco.leer(x, () => x.store.exportEverything())) });
    }
    if (paso % 30 === 0) await todosAlDia();
  }
  await todosAlDia();
  nadaPerdido();
  return historia.length;
}

describe("actos al azar", () => {
  it.each(Array.from({ length: CUANTAS }, (_, i) => DESDE + i))("semilla %i: cuatro aparatos terminan iguales y sin pérdidas", async (semilla) => {
    // Con muy pocos actos la prueba pasaría sin probar nada.
    expect(await secuencia(semilla)).toBeGreaterThan(PASOS / 5);
  }, 30_000);
});
