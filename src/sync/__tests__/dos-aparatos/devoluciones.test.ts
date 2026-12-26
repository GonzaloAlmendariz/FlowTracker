/* El aviso de devolución (ADR-0014) entre dos teléfonos: quien recibió el dinero
 * lo envía y quien lo devolvió lo acepta o lo rechaza en el suyo. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { montarBanco, montarCasa, vivos, type Aparato } from "./banco";
import type { ExpenseMovement, Movement, ProfileDocument } from "../../../data/model";
import { refundNoticesFor, rejectedRefundNotices } from "../../../data/refundNotices";
import { accountBalance } from "../../../data/selectors";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const gastos = (doc: ProfileDocument): ExpenseMovement[] => vivos(doc.movements as Movement[]).filter((m): m is ExpenseMovement => m.kind === "expense");
const propia = (doc: ProfileDocument) => ({ accountId: vivos(doc.accounts)[0]!.id, categoryId: vivos(doc.categories).find((c) => !c.archived)!.id });

async function conAviso(opciones?: { lugar?: boolean }) {
  const banco = await montarBanco();
  const casa = await montarCasa(banco, opciones);
  const { g, a, documento, abrir, persona } = casa;
  await abrir(g, g.yo); await abrir(a, a.yo);
  const saldoAntes = accountBalance(documento(a, a.yo), propia(documento(a, a.yo)).accountId);
  await banco.en(g, () => {
    const { accountId, categoryId } = propia(documento(g, g.yo));
    expect(g.store.addMovement({ kind: "expense", amountMinor: 4_000, date: "2026-12-05", paymentMethod: "debit", accountId, categoryId, behavior: "flexible", note: "Taxi" })).toBe(true);
    const taxi = gastos(documento(g, g.yo))[0]!;
    expect(g.store.registerRefund(taxi.id, { accountId, amountMinor: 2_500, date: "2026-12-05", refundBy: "Ale", noticeTo: persona(g, a) })).toBe(true);
  });
  await banco.sincronizar(g, a);
  const pendientes = (x: Aparato) => refundNoticesFor(documento(x), x.yo);
  return { banco, ...casa, pendientes, saldoAntes, reembolso: () => gastos(documento(g, g.yo)).find((m) => m.refundOf)! };
}

describe("aviso de devolución", () => {
  for (const lugar of [false, true]) it(`le llega a la otra persona, que lo acepta desde su cuenta${lugar ? " (con el lugar ya creado en la casa)" : ""}`, async () => {
    const { banco, g, a, documento, pendientes, saldoAntes, reembolso } = await conAviso({ lugar });
    expect(pendientes(g)).toHaveLength(0);
    const [aviso] = pendientes(a);
    expect(aviso).toMatchObject({ label: "Taxi", amountMinor: 2_500, currency: "PEN" });
    // La casa no lleva ninguna cuenta de nadie.
    expect(JSON.stringify(documento(g).refundNotices)).not.toContain("account");
    const mia = propia(documento(a, a.yo));
    await banco.en(a, () => { expect(a.store.answerRefundNotice(aviso!.id, { accept: true, ...mia })).toBe(true); });
    expect(gastos(documento(a, a.yo))).toMatchObject([{ amountMinor: 2_500, ...mia, note: "Devolución a Gonzalo: Taxi" }]);
    expect(accountBalance(documento(a, a.yo), mia.accountId)).toBe(saldoAntes - 2_500);
    await banco.sincronizar(a, g);
    expect(pendientes(a)).toHaveLength(0);
    expect(banco.leer(g, () => g.store.refundNotice(reembolso().refundNoticeId!)?.answer)).toBe("aceptado");
    // Dos veces no: el gasto se escribiría doble.
    await banco.en(a, () => { expect(a.store.answerRefundNotice(aviso!.id, { accept: true, ...mia })).toBe(false); });
    expect(gastos(documento(a, a.yo))).toHaveLength(1);
  });

  it.each(["por cobrar", "a medias, ya recibida"])("también sale al registrarla %s (T-33)", async (camino) => {
    const banco = await montarBanco();
    const { g, a, documento, abrir, persona } = await montarCasa(banco);
    await abrir(g, g.yo); await abrir(a, a.yo);
    await banco.en(g, () => {
      const { accountId, categoryId } = propia(documento(g, g.yo));
      const cena = { kind: "expense", amountMinor: 5_000, date: "2026-12-05", paymentMethod: "debit", accountId, categoryId, behavior: "flexible", note: "Cena", reimbursable: true, owedBy: "Ale", owedMinor: 2_500 } as const;
      const noticeTo = persona(g, a);
      if (camino === "por cobrar") {
        expect(g.store.addMovement(cena)).toBe(true);
        expect(g.store.settleReceivable(gastos(documento(g, g.yo))[0]!.id, { accountId, amountMinor: 2_500, date: "2026-12-05", noticeTo })).toBe(true);
      } else expect(g.store.addMovement(cena, { returnedTo: accountId, noticeTo })).toBe(true);
    });
    await banco.sincronizar(g, a);
    expect(refundNoticesFor(documento(a), a.yo)).toMatchObject([{ label: "Cena", amountMinor: 2_500, currency: "PEN" }]);
    const devuelto = gastos(documento(g, g.yo)).find((m) => m.refundOf)!;
    expect(devuelto).toMatchObject({ amountMinor: 2_500, refundBy: "Ale", refundNoticeId: expect.any(String) });
    // Un solo «Deshacer» quita la devolución y su aviso.
    await banco.en(g, () => { expect(g.store.undo()).toBe(true); });
    await banco.sincronizar(g, a);
    expect(refundNoticesFor(documento(a), a.yo)).toHaveLength(0);
    expect(gastos(documento(g, g.yo)).some((m) => m.refundOf)).toBe(false);
  });

  it("se acepta con la casa abierta, y deshacer devuelve los dos libros", async () => {
    const { banco, a, casa, documento, abrir, pendientes } = await conAviso();
    await abrir(a, casa);
    await banco.en(a, () => { expect(a.store.answerRefundNotice(pendientes(a)[0]!.id, { accept: true, ...propia(documento(a, a.yo)) })).toBe(true); });
    expect(gastos(documento(a, a.yo))).toHaveLength(1);
    expect(pendientes(a)).toHaveLength(0);
    await banco.en(a, () => { expect(a.store.undo()).toBe(true); });
    expect(gastos(documento(a, a.yo))).toHaveLength(0);
    expect(pendientes(a)).toHaveLength(1);
  });

  it("si ya estaba registrado se acepta sin crear otro gasto", async () => {
    const { banco, a, documento, pendientes } = await conAviso();
    await banco.en(a, () => { expect(a.store.answerRefundNotice(pendientes(a)[0]!.id, { accept: true })).toBe(true); });
    expect(gastos(documento(a, a.yo))).toHaveLength(0);
    expect(pendientes(a)).toHaveLength(0);
  });

  it("un rechazo vuelve a quien lo envió hasta que lo cierra", async () => {
    const { banco, g, a, documento, pendientes, reembolso } = await conAviso();
    await banco.en(a, () => { expect(a.store.answerRefundNotice(pendientes(a)[0]!.id, { accept: false })).toBe(true); });
    await banco.sincronizar(a, g);
    const rechazados = () => rejectedRefundNotices(documento(g), g.yo);
    expect(rechazados()).toHaveLength(1);
    expect(reembolso()).toBeTruthy();
    await banco.en(g, () => { expect(g.store.closeRefundNotice(rechazados()[0]!.id)).toBe(true); });
    await banco.sincronizar(g, a, g);
    expect(rechazados()).toHaveLength(0);
  });

  it("corregir el reembolso corrige el aviso y eliminarlo lo retira", async () => {
    const { banco, g, a, pendientes, reembolso } = await conAviso();
    await banco.en(g, () => {
      const { id: _id, createdAt: _c, updatedAt: _u, ...datos } = reembolso();
      expect(g.store.editMovement(reembolso().id, { ...datos, amountMinor: 3_000 })).toBe(true);
    });
    await banco.sincronizar(g, a);
    expect(pendientes(a)).toMatchObject([{ amountMinor: 3_000 }]);
    await banco.en(g, () => { expect(g.store.removeMovement(reembolso().id)).toBe(true); });
    await banco.sincronizar(g, a);
    expect(pendientes(a)).toHaveLength(0);
  });

  it("solo responde quien devolvió, y solo se avisa a un contacto", async () => {
    const { banco, g, documento, reembolso } = await conAviso();
    await banco.en(g, () => {
      expect(g.store.answerRefundNotice(reembolso().refundNoticeId!, { accept: false })).toBe(false);
      const taxi = gastos(documento(g, g.yo)).find((m) => !m.refundOf)!;
      expect(g.store.registerRefund(taxi.id, { accountId: taxi.accountId!, amountMinor: 500, date: "2026-12-05", refundBy: "Otra persona", noticeTo: "nadie" })).toBe(false);
    });
    expect(documento(g).refundNotices).toHaveLength(1);
  });
});
