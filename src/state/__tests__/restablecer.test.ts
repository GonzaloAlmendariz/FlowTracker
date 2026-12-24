/* AJU-12 (AJU-30): «Restablecer» decía que borraba, y al sincronizar volvía todo.
 * En la casa, además, cambiaba el perfil de las dos personas. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { mergeDocuments } from "../../sync/merge";
import { todayISO } from "../../data/dates";

const vivos = <T extends { deletedAt?: number }>(filas: T[]) => filas.filter((fila) => fila.deletedAt == null);

describe("restablecer un perfil", () => {
  it("lo borrado no vuelve al unirse con la copia de la cuenta", async () => {
    const s = new FlowStore(new MemoryAdapter());
    s.loadDemoData();
    s.addMovement({ kind: "expense", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 1_500, date: todayISO() } as never);
    const enLaCuenta = s.getSnapshot().document;
    expect(vivos(enLaCuenta.movements).length).toBeGreaterThan(0);
    await new Promise((listo) => setTimeout(listo, 5));

    expect(s.resetActiveToSeed()).toBe(true);
    const restablecido = s.getSnapshot().document;
    for (const fundido of [restablecido, mergeDocuments(enLaCuenta, restablecido), mergeDocuments(restablecido, enLaCuenta)]) {
      expect(vivos(fundido.movements)).toEqual([]);
      expect(vivos(fundido.accounts).map((cuenta) => cuenta.id).sort()).toEqual(["acc-bank", "acc-cash"]);
      expect(vivos(fundido.creditCards ?? [])).toEqual([]);
    }

    expect(s.undo()).toBe(true);
    expect(vivos(s.getSnapshot().document.movements)).toHaveLength(vivos(enLaCuenta.movements).length);
  });

  it("en la casa se niega y no toca nada", () => {
    const s = new FlowStore(new MemoryAdapter());
    const casa = s.createProfile("Casa", "shared", [s.getSnapshot().document.profileId])!.id;
    s.switchProfile(casa);
    const antes = JSON.stringify(s.getSnapshot().document);
    expect(s.resetActiveToSeed()).toBe(false);
    expect(JSON.stringify(s.getSnapshot().document)).toBe(antes);
  });
});
