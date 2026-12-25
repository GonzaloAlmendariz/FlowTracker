/* Dos aparatos de la misma cuenta con la hora distinta: vale lo último que hizo la persona. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { montarBanco, vivos, type Aparato } from "./banco";
import { accountBalance } from "../../../data/selectors";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const MIN = 60_000;
const DIA = "2026-12-05";

/** `conHora`: el servidor manda la cabecera `Date`, como en la web. La app de escritorio no la ve. */
const montar = async (desfase: number, conHora = true) => {
  const banco = await montarBanco();
  let corrido = 0;
  if (conHora) {
    const pedir = globalThis.fetch;
    vi.stubGlobal("fetch", async (...entrada: Parameters<typeof fetch>) => {
      const r = await pedir(...entrada);
      const headers = new Headers(r.headers);
      headers.set("Date", new Date(Date.now() - corrido).toUTCString());
      return new Response(r.status === 204 ? null : await r.text(), { status: r.status, headers });
    });
  }
  const tel = await banco.aparato("Ana", "a@ejemplo.pe");
  await banco.en(tel, () => { tel.store.upsertAccount({ id: "s", name: "Sueldo", currency: "PEN", kind: "bank", openingBalanceMinor: 500_000, openingAsOf: "2026-11-01" }); });
  const pc = await banco.otroAparatoDe(tel);
  const en = async (x: Aparato, tarea: () => unknown) => {
    const real = Date.now();
    if (x === pc) { corrido = desfase; vi.setSystemTime(real + desfase); }
    try { await banco.en(x, tarea as () => void); } finally { corrido = 0; vi.setSystemTime(real); }
  };
  const juntar = async () => { for (let i = 0; i < 3; i += 1) for (const x of [tel, pc]) { banco.reloj.avanzar(); await en(x, () => x.account.syncNow()); } };
  await en(pc, () => { pc.store.switchProfile(tel.yo); });
  await juntar();
  const libro = (x: Aparato) => banco.leer(x, () => x.store.documentOf(tel.yo)!);
  const cena = (amountMinor: number) => ({ kind: "expense" as const, amountMinor, date: DIA, note: "Cena", paymentMethod: "debit" as const, accountId: "s", categoryId: vivos(libro(tel).categories)[0]!.id, behavior: "flexible" as const });
  const montos = () => [tel, pc].map((x) => vivos(libro(x).movements).map((m) => m.amountMinor));
  const saldos = () => [tel, pc].map((x) => accountBalance(libro(x), "s"));
  return { banco, tel, pc, en, juntar, cena, montos, saldos, id: () => libro(tel).movements[0]!.id };
};

describe.each([["10 minutos atrasada", -10 * MIN], ["10 minutos adelantada", 10 * MIN], ["un día atrasada", -1440 * MIN], ["un día adelantada", 1440 * MIN]])("la PC %s", (_nombre, desfase) => {
  it("la última corrección queda en los dos, la haga quien la haga", async () => {
    const m = await montar(desfase);
    await m.en(m.tel, () => m.tel.store.addMovement(m.cena(5_000)));
    await m.juntar();
    for (const [x, monto] of [[m.pc, 6_000], [m.tel, 7_000], [m.pc, 8_000]] as const) {
      m.banco.reloj.avanzar(MIN);
      await m.en(x, () => { expect(x.store.editMovement(m.id(), m.cena(monto))).toBe(true); });
      await m.juntar();
      expect(m.montos()).toEqual([[monto], [monto]]);
    }
  });
  it.each([["tel", "pc"], ["pc", "tel"]] as const)("lo que registra %s y elimina %s no vuelve", async (uno, otro) => {
    const m = await montar(desfase);
    await m.en(m[uno], () => m[uno].store.addMovement(m.cena(5_000)));
    await m.juntar();
    await m.en(m[otro], () => { m[otro].store.removeMovement(m.id()); });
    await m.juntar();
    expect(m.montos()).toEqual([[], []]);
  });
  it("un gasto posterior al saldo guardado lo descuenta", async () => {
    const m = await montar(desfase);
    await m.en(m.tel, () => { expect(m.tel.store.retakeFrom({ accounts: [{ id: "s", balanceMinor: 100_000 }] })).toBe(true); });
    await m.juntar();
    await m.en(m.pc, () => m.pc.store.addMovement(m.cena(5_000)));
    await m.juntar();
    expect(m.saldos()).toEqual([95_000, 95_000]);
  });
});

it("sin la hora del servidor, dos minutos de diferencia no revierten una corrección", async () => {
  const m = await montar(-2 * MIN, false);
  await m.en(m.tel, () => m.tel.store.addMovement(m.cena(5_000)));
  await m.juntar();
  await m.en(m.pc, () => { m.pc.store.editMovement(m.id(), m.cena(6_000)); });
  await m.juntar();
  expect(m.montos()).toEqual([[6_000], [6_000]]);
});

it("un pago hecho antes de empezar de nuevo en una PC atrasada no baja el saldo escrito", async () => {
  const m = await montar(-10 * MIN);
  m.tel.sinSenal = true;
  await m.en(m.tel, () => m.tel.store.addMovement(m.cena(5_000)));
  m.banco.reloj.avanzar(MIN);
  await m.en(m.pc, () => { expect(m.pc.store.startOver()).toBe(true); });
  await m.en(m.pc, () => { expect(m.pc.store.completeFirstSteps({ balances: vivos(m.pc.store.getSnapshot().document.accounts).filter((c) => !c.archived).map((c) => ({ id: c.id, balanceMinor: c.id === "s" ? 480_000 : 0 })), rules: [] })).toBe(true); });
  m.tel.sinSenal = false;
  await m.juntar();
  expect(m.saldos()).toEqual([480_000, 480_000]);
});
