/* Y7 · Un solo movimiento inválido del teléfono bloqueaba la sync para
 * siempre: `mergeRemoteMovements` rechazaba el lote entero, el motor no
 * avanzaba el cursor y cada vuelta volvía a fallar con el mismo evento. Lo
 * válido tampoco entraba. Ahora entra lo válido, se deja fuera sólo lo que no
 * se puede aplicar, y se avisa cuántos cambios quedaron fuera. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";

const gasto = (amountMinor: number) => ({ kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor } as const);

describe("lo del teléfono entra aunque venga algo inválido", () => {
  it("entra lo válido, queda fuera lo inválido y se avisa", () => {
    const escritorio = new FlowStore(new MemoryAdapter());
    escritorio.addMovement(gasto(100));
    const base = structuredClone(escritorio.getSnapshot().document);

    const telefono = new FlowStore(new MemoryAdapter());
    telefono.replaceActive(base);
    telefono.addMovement(gasto(250));
    const delTelefono = structuredClone(telefono.getSnapshot().document);
    const valido = delTelefono.movements.find((m) => m.amountMinor === 250)!;
    const invalido = { ...valido, id: "mov-cuenta-borrada", amountMinor: 999, accountId: "cuenta-que-no-existe", updatedAt: valido.updatedAt + 1 };
    delTelefono.movements.push(invalido as typeof valido);

    expect(escritorio.mergeRemoteMovements(delTelefono)).toBe(true);

    const ids = escritorio.getSnapshot().document.movements.map((m) => m.id);
    expect(ids).toContain(valido.id);
    expect(ids).not.toContain("mov-cuenta-borrada");
    expect(escritorio.getSnapshot().notice?.message).toMatch(/1 cambio del teléfono no se pudo aplicar/);
  });

  it("un cambio inválido a un movimiento que ya existe deja la versión local", () => {
    const escritorio = new FlowStore(new MemoryAdapter());
    escritorio.addMovement(gasto(100));
    const base = structuredClone(escritorio.getSnapshot().document);
    const original = base.movements[0];
    const roto = { ...original, accountId: "cuenta-que-no-existe", amountMinor: 1, updatedAt: original.updatedAt + 10 };

    expect(escritorio.mergeRemoteMovements({ ...base, movements: [roto] })).toBe(true);
    expect(escritorio.getSnapshot().document.movements.find((m) => m.id === original.id)).toMatchObject({ accountId: "acc-bank", amountMinor: 100 });
  });

  it("si todo es válido, no hay aviso de nada dejado fuera", () => {
    const escritorio = new FlowStore(new MemoryAdapter());
    const base = structuredClone(escritorio.getSnapshot().document);
    const telefono = new FlowStore(new MemoryAdapter());
    telefono.replaceActive(base);
    telefono.addMovement(gasto(70));
    expect(escritorio.mergeRemoteMovements(telefono.getSnapshot().document)).toBe(true);
    expect(escritorio.getSnapshot().notice?.message ?? "").not.toMatch(/no se pudo aplicar/);
  });
});
