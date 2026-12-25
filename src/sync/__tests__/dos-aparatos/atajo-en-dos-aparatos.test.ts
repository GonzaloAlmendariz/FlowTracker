/* Un gasto que llegó por el atajo se confirma en el teléfono y en la PC antes de
   sincronizar: en uno para la casa y en el otro como personal. */
import { afterEach, expect, it, vi } from "vitest";
import { montarBanco, montarCasa, vivos, type Aparato } from "./banco";
import type { Movement } from "../../../data/model";

afterEach(() => { vi.useRealTimers(); });

it.each([["casa", "personal"], ["personal", "casa"], ["casa", "casa"], ["personal", "personal"]] as const)("%s en el teléfono y %s en la PC: cuenta una vez y completo", async (enTelefono, enPc) => {
  const banco = await montarBanco();
  const { g, a, casa } = await montarCasa(banco);
  await banco.en(g, () => { g.store.switchProfile(g.yo); g.store.upsertAccount({ id: "sueldo", name: "Sueldo", currency: "PEN", kind: "bank", openingBalanceMinor: 500_000, openingAsOf: "2026-11-01" }); });
  await banco.sincronizar(g, a, g);
  const estrena = async () => {
    const aparato = await banco.otroAparatoDe(g);
    const { buzon } = await banco.en(aparato, () => import("../../../account/buzon"));
    return { aparato, buzon };
  };
  const telefono = await estrena();
  const pc = await estrena();
  await banco.sincronizar(telefono.aparato, pc.aparato);
  const libro = (x: Aparato, id: string) => banco.leer(x, () => x.store.documentOf(id)!);
  const categoria = (id: string) => vivos(libro(g, id).categories)[0]!.id;
  const confirmar = async ({ aparato, buzon }: typeof telefono, tipo: "casa" | "personal") => {
    banco.reloj.avanzar();
    expect(await banco.en(aparato, () => {
      aparato.store.switchProfile(g.yo);
      return buzon.anotar(aparato.store.documentOf(g.yo)!, { id: "c1", receivedAt: Date.now(), monto: "64.01", moneda: "PEN", comercio: "Plaza Vea" },
        { pagoKey: "acc:sueldo", categoryId: categoria(tipo === "casa" ? casa : g.yo), ...(tipo === "casa" ? { tipo, casaId: casa } : {}) });
    })).toBeNull();
  };
  telefono.aparato.sinSenal = pc.aparato.sinSenal = true;
  await confirmar(telefono, enTelefono);
  await confirmar(pc, enPc);
  telefono.aparato.sinSenal = pc.aparato.sinSenal = false;
  for (let i = 0; i < 3; i += 1) await banco.sincronizar(telefono.aparato, pc.aparato, a);

  const conCasa = enTelefono === "casa" || enPc === "casa";
  const suyos = (x: Aparato, id: string): Movement[] => vivos(libro(x, id).movements).filter((m) => m.note === "Plaza Vea" || m.id.includes("atajo-c1"));
  for (const x of [telefono.aparato, pc.aparato]) {
    expect(suyos(x, g.yo).map((m) => [m.amountMinor, Boolean(m.linkId)])).toEqual([[6_401, conCasa]]);
    expect(suyos(x, casa).map((m) => m.kind).sort()).toEqual(conCasa ? ["expense", "transfer"] : []);
  }
  expect(suyos(a, casa)).toHaveLength(conCasa ? 2 : 0);
});
