/* Y6 · Restaurar el escritorio en un aparato nuevo con el código.
 *
 * El escritorio restaurado tiene el MISMO deviceId que el perdido, así que el
 * camino normal saltaba justo sus eventos (los que traen el libro). Mientras se
 * restaura, la base es la instantánea más nueva del escritorio y el resto se
 * funde en orden de tiempo —el motor entrega el lote ordenado por aparato, no
 * por hora—, y lo del teléfono entra como siempre: sólo sus movimientos. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../../../state/store";
import { MemoryAdapter } from "../../../data/repository";
import type { ProfileDocument } from "../../../data/model";
import { aplicarRestauracion, type InstantaneaRemota } from "../restore";

const gasto = (amountMinor: number) => ({ kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor } as const);
const montos = (doc: ProfileDocument) => doc.movements.filter((m) => m.deletedAt == null).map((m) => m.amountMinor).sort((a, b) => a - b);
const stamp = (wallTime: number, deviceId: string) => ({ wallTime, counter: 0, deviceId });

function historia() {
  const escritorio = new FlowStore(new MemoryAdapter());
  escritorio.addMovement(gasto(100));
  const viejo = structuredClone(escritorio.getSnapshot().document);
  escritorio.addMovement(gasto(200));
  const nuevo = structuredClone(escritorio.getSnapshot().document);
  const telefono = new FlowStore(new MemoryAdapter());
  telefono.replaceActive(viejo);
  telefono.addMovement(gasto(300));
  const delTelefono = structuredClone(telefono.getSnapshot().document);
  return { viejo, nuevo, delTelefono };
}

describe("restaurar el escritorio desde el relay", () => {
  it("el libro vuelve entero aunque el lote llegue ordenado por aparato", () => {
    const { viejo, nuevo, delTelefono } = historia();
    const lote: InstantaneaRemota[] = [
      // «aaa» (teléfono) antes que «zzz» (escritorio): el orden en que los entrega el motor.
      { deviceId: "aaa-telefono", role: "phone-capture", stamp: stamp(3, "aaa-telefono"), document: delTelefono },
      { deviceId: "zzz-escritorio", role: "desktop", stamp: stamp(1, "zzz-escritorio"), document: viejo },
      { deviceId: "zzz-escritorio", role: "desktop", stamp: stamp(2, "zzz-escritorio"), document: nuevo }
    ];
    const aparatoNuevo = new FlowStore(new MemoryAdapter());
    aparatoNuevo.createProfile("Gonzalo", "personal");
    const perfil = aparatoNuevo.getSnapshot().registry.profiles.find((p) => p.name === "Gonzalo")!.id;
    aparatoNuevo.switchProfile(perfil);

    expect(aplicarRestauracion(aparatoNuevo, lote, false)).toBe(true);

    expect(aparatoNuevo.getSnapshot().document.profileId).toBe(perfil);
    expect(montos(aparatoNuevo.getSnapshot().document)).toEqual([100, 200, 300]);
  });

  it("en páginas siguientes (ya hidratado) no reemplaza: funde", () => {
    const { nuevo, delTelefono } = historia();
    const aparato = new FlowStore(new MemoryAdapter());
    aplicarRestauracion(aparato, [{ deviceId: "d", role: "desktop", stamp: stamp(2, "d"), document: nuevo }], false);
    aplicarRestauracion(aparato, [{ deviceId: "t", role: "phone-capture", stamp: stamp(3, "t"), document: delTelefono }], true);
    expect(montos(aparato.getSnapshot().document)).toEqual([100, 200, 300]);
  });
});
