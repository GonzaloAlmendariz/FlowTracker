/* Un aparato empieza de nuevo y el otro tenía registros sin subir. */
import { afterEach, expect, it, vi } from "vitest";
import { montarBanco, vivos, type Aparato } from "./banco";
import { accountBalance, cardDebt, loanBalance } from "../../../data/selectors";
import { llegoTarde } from "../../../data/llegoTarde";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const DIA = "2026-12-05";
const montar = async () => {
  const banco = await montarBanco();
  const tel = await banco.aparato("Ana", "a@ejemplo.pe");
  const compra = (x: Aparato, amountMinor: number, date = DIA) => ({ kind: "expense" as const, amountMinor, date, paymentMethod: "credit" as const, cardId: "visa", cardCurrency: "PEN", categoryId: vivos(x.store.documentOf(x.yo)!.categories)[0]!.id, behavior: "flexible" as const });
  const paga = (amountMinor: number) => ({ kind: "transfer" as const, amountMinor, date: DIA, from: { kind: "account" as const, id: "s" }, to: { kind: "card" as const, id: "visa", currency: "PEN" } });
  await banco.en(tel, () => {
    tel.store.upsertAccount({ id: "s", name: "Sueldo", currency: "PEN", kind: "bank", openingBalanceMinor: 500_000, openingAsOf: "2026-11-01" });
    tel.store.upsertCard({ id: "visa", name: "Visa", currency: "PEN", closingDay: 15, dueDay: 5, creditLimitMinor: 900_000, openingAsOf: "2026-11-01" } as never);
    tel.store.upsertLoan({ id: "p", name: "Auto", currency: "PEN", openingBalanceMinor: 300_000, openingAsOf: "2026-11-01", installmentMinor: 10_000, dueDay: 20 });
    expect(tel.store.addMovement(compra(tel, 40_000, "2026-12-01"))).toBe(true);
  });
  const pc = await banco.otroAparatoDe(tel);
  await banco.en(pc, () => { pc.store.switchProfile(tel.yo); });
  const juntar = async () => { for (let i = 0; i < 3; i += 1) await banco.sincronizar(tel, pc); };
  await juntar();
  const libro = (x: Aparato) => banco.leer(x, () => x.store.documentOf(tel.yo)!);
  const hoy = (x: Aparato) => ({ saldo: accountBalance(libro(x), "s"), visa: cardDebt(libro(x), "visa"), auto: loanBalance(libro(x), "p"), tarde: llegoTarde(libro(x)).map((t) => [t.name, t.changeMinor]) });
  const guia = (debts?: object) => pc.store.completeFirstSteps({ balances: vivos(libro(pc).accounts).filter((c) => !c.archived).map((c) => ({ id: c.id, balanceMinor: c.id === "s" ? 480_000 : 0 })), rules: [], ...(debts ? { debts } : {}) });
  const actuar = async (enTelefono: () => boolean, guardarGuia = true, debts?: object) => {
    tel.sinSenal = true; banco.reloj.avanzar(60_000);
    await banco.en(tel, () => { expect(enTelefono()).toBe(true); });
    banco.reloj.avanzar(60_000);
    await banco.en(pc, () => { expect(pc.store.startOver()).toBe(true); });
    banco.reloj.avanzar(60_000);
    if (guardarGuia) await banco.en(pc, () => { expect(guia(debts)).toBe(true); });
    tel.sinSenal = false; await juntar();
  };
  return { banco, tel, pc, hoy, compra, paga, actuar, juntar, libro };
};

it("un pago de tarjeta sin subir no mueve el saldo escrito, y se dice que falta en la deuda", async () => {
  const m = await montar();
  await m.actuar(() => m.tel.store.payCard(m.paga(10_000)));
  for (const x of [m.tel, m.pc]) expect(m.hoy(x)).toEqual({ saldo: 480_000, visa: 40_000, auto: 300_000, tarde: [["Visa", -10_000]] });
  // Descontarlo o dejarlo es ajustar la deuda: con eso deja de avisarse.
  await m.banco.en(m.pc, () => { expect(m.pc.store.retakeFrom({ cards: [{ id: "visa", debtMinorByCurrency: { PEN: 30_000 } }] })).toBe(true); });
  await m.juntar();
  for (const x of [m.tel, m.pc]) expect(m.hoy(x)).toEqual({ saldo: 480_000, visa: 30_000, auto: 300_000, tarde: [] });
});

it("una compra y una cuota de préstamo sin subir también se dicen", async () => {
  const m = await montar();
  await m.actuar(() => m.tel.store.addMovement(m.compra(m.tel, 5_000)) && m.tel.store.payLoan({ kind: "transfer", amountMinor: 10_000, date: DIA, from: { kind: "account", id: "s" }, to: { kind: "loan", id: "p" } }));
  for (const x of [m.tel, m.pc]) expect(m.hoy(x)).toEqual({ saldo: 480_000, visa: 40_000, auto: 300_000, tarde: [["Visa", 5_000], ["Auto", -10_000]] });
});

it("si la deuda se corrigió en la guía, vale lo escrito y no se avisa", async () => {
  const m = await montar();
  await m.actuar(() => m.tel.store.payCard(m.paga(10_000)), true, { cards: [{ id: "visa", debtMinorByCurrency: { PEN: 30_000 } }] });
  for (const x of [m.tel, m.pc]) expect(m.hoy(x)).toMatchObject({ saldo: 480_000, visa: 30_000, tarde: [] });
});

it("lo registrado después de empezar de nuevo cuenta y no se avisa", async () => {
  const m = await montar();
  await m.actuar(() => true);
  m.banco.reloj.avanzar(60_000);
  await m.banco.en(m.tel, () => { expect(m.tel.store.payCard(m.paga(10_000))).toBe(true); });
  await m.juntar();
  for (const x of [m.tel, m.pc]) expect(m.hoy(x)).toEqual({ saldo: 470_000, visa: 30_000, auto: 300_000, tarde: [] });
});

it("deshacer, o ajustar la deuda sin empezar de nuevo, no avisa de nada", async () => {
  const m = await montar();
  await m.actuar(() => m.tel.store.payCard(m.paga(10_000)), false);
  await m.banco.en(m.pc, () => { expect(m.pc.store.undo()).toBe(true); });
  await m.juntar();
  for (const x of [m.tel, m.pc]) expect(m.hoy(x)).toEqual({ saldo: 490_000, visa: 30_000, auto: 300_000, tarde: [] });
  m.banco.reloj.avanzar(60_000);
  await m.banco.en(m.pc, () => { expect(m.pc.store.retakeFrom({ cards: [{ id: "visa", debtMinorByCurrency: { PEN: 25_000 } }] })).toBe(true); });
  await m.juntar();
  expect(m.hoy(m.tel)).toMatchObject({ visa: 25_000, tarde: [] });
});

it("descontarlo en los dos aparatos a la vez lo descuenta una sola vez", async () => {
  const m = await montar();
  await m.actuar(() => m.tel.store.payCard(m.paga(10_000)));
  m.tel.sinSenal = m.pc.sinSenal = true;
  for (const x of [m.tel, m.pc]) {
    m.banco.reloj.avanzar(60_000);
    await m.banco.en(x, () => { expect(x.store.answerLate({ kind: "card", id: "visa", currency: "PEN" }, true)).toBe(true); });
  }
  m.tel.sinSenal = m.pc.sinSenal = false;
  await m.juntar();
  for (const x of [m.tel, m.pc]) expect(m.hoy(x)).toEqual({ saldo: 480_000, visa: 30_000, auto: 300_000, tarde: [] });
});

it("si ya estaba descontado, la deuda no cambia; y se puede deshacer", async () => {
  const m = await montar();
  await m.actuar(() => m.tel.store.payCard(m.paga(10_000)) && m.tel.store.payLoan({ kind: "transfer", amountMinor: 10_000, date: DIA, from: { kind: "account", id: "s" }, to: { kind: "loan", id: "p" } }));
  await m.banco.en(m.pc, () => { expect(m.pc.store.answerLate({ kind: "card", id: "visa", currency: "PEN" }, false)).toBe(true); });
  await m.banco.en(m.pc, () => { expect(m.pc.store.answerLate({ kind: "loan", id: "p", currency: "PEN" }, true)).toBe(true); });
  await m.juntar();
  for (const x of [m.tel, m.pc]) expect(m.hoy(x)).toEqual({ saldo: 480_000, visa: 40_000, auto: 290_000, tarde: [] });
  await m.banco.en(m.pc, () => { expect(m.pc.store.undo()).toBe(true); });
  await m.juntar();
  for (const x of [m.tel, m.pc]) expect(m.hoy(x)).toEqual({ saldo: 480_000, visa: 40_000, auto: 300_000, tarde: [["Auto", -10_000]] });
});
