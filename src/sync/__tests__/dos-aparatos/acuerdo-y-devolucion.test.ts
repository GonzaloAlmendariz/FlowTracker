/* La casa entre dos personas: el acuerdo cambiado a la vez y el gasto eliminado mientras se devuelve. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { montarBanco, montarCasa, vivos, type Aparato } from "./banco";
import { accountBalance, householdAgreementsOf, householdPositions, householdShares } from "../../../data/selectors";
import { contenidoCompartido } from "../../merge";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("los dos cambian su propio porcentaje a la vez", () => {
  const parte = (x: Aparato, de: string, otro: string, sharePercent: number) =>
    expect(x.store.setHouseholdAgreement(de, { sharePercent }, { restTo: otro, from: "2026-12" })).toBe(true);

  it.each([[null, "g"], [null, "a"], ["g", "g"], ["g", "a"], ["a", "g"], ["a", "a"]] as const)("con el acuerdo previo de %s y primero %s, vale el último y suman 100", async (previo, primero) => {
    const banco = await montarBanco();
    const { g, a, casa, documento, abrir } = await montarCasa(banco);
    await abrir(g, casa); await abrir(a, casa);
    if (previo === "g") await banco.en(g, () => parte(g, g.yo, a.yo, 60));
    if (previo === "a") await banco.en(g, () => parte(g, a.yo, g.yo, 40));
    await banco.sincronizar(g, a);
    const deG = () => banco.en(g, () => parte(g, g.yo, a.yo, 70));
    const deA = () => banco.en(a, () => parte(a, a.yo, g.yo, 60));
    await (primero === "g" ? deG() : deA());
    banco.reloj.avanzar(60_000);
    await (primero === "g" ? deA() : deG());
    await banco.sincronizar(g, a, g, a);
    for (const x of [g, a]) {
      const reparto = householdShares(100_000, [g.yo, a.yo], householdAgreementsOf(documento(x), "2026-12"));
      expect([...reparto.values()]).toEqual(primero === "g" ? [40_000, 60_000] : [70_000, 30_000]);
    }
    expect(contenidoCompartido(documento(g))).toBe(contenidoCompartido(documento(a)));
  });
});

it("elimina su gasto en un aparato y registra la devolución en el otro: el gasto vuelve en los dos libros", async () => {
  const banco = await montarBanco();
  const { g, a, casa, documento, abrir } = await montarCasa(banco);
  const pc = await banco.otroAparatoDe(g);
  await abrir(g, g.yo); await abrir(pc, g.yo);
  const cuenta = documento(g, g.yo).accounts[0].id;
  const antes = accountBalance(documento(g, g.yo), cuenta);
  await banco.en(g, () => { expect(g.store.addHouseholdAdvance({ sharedProfileId: casa, payerProfileId: g.yo, amountMinor: 5_000, date: "2026-12-05", note: "gas",
    sharedCategoryId: vivos(documento(g).categories)[0].id, behavior: "flexible", instrument: { method: "debit", accountId: cuenta } })).toBeTruthy(); });
  await banco.sincronizar(g, pc);
  const salida = vivos(documento(pc, g.yo).movements)[0];
  await banco.en(g, () => { expect(g.store.removeMovement(salida.id)).toBe(true); });
  banco.reloj.avanzar(60_000);
  await banco.en(pc, () => { expect(pc.store.addHouseholdSettlement({ sharedProfileId: casa, memberProfileId: g.yo, amountMinor: 5_000, date: "2026-12-05",
    target: { kind: "account", id: cuenta }, returnOf: salida.linkId })).toBe(true); });
  await banco.sincronizar(g, pc, a, g, pc, a);
  for (const x of [g, pc, a]) expect(householdPositions(documento(x), [g.yo, a.yo])[0]).toMatchObject({ advancedMinor: 5_000, settledMinor: 5_000 });
  for (const x of [g, pc]) expect(accountBalance(documento(x, g.yo), cuenta)).toBe(antes);
  expect(contenidoCompartido(documento(g))).toBe(contenidoCompartido(documento(a)));
  expect(contenidoCompartido(documento(g, g.yo))).toBe(contenidoCompartido(documento(pc, g.yo)));
});
