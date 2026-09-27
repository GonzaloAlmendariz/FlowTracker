/* Y8 · Último-en-escribir-gana con reloj de pared: un aparato con el reloj
 * adelantado (o un dato corrupto) escribía `updatedAt` en el futuro y ese
 * registro quedaba INMORTAL: ninguna edición posterior le ganaba hasta que el
 * reloj de todos alcanzara esa fecha. En la frontera de la fusión, toda marca
 * se acota a `ahora + 5 min`, y lo fundido guarda la marca ya acotada. */
import { describe, expect, it } from "vitest";
import { mergeDocuments, MAX_CLOCK_SKEW_MS } from "../merge";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../../data/repository";

const ahora = Date.UTC(2026, 8, 27, 12);
const UN_AÑO = 365 * 24 * 60 * 60 * 1000;

function base() {
  const doc = new FlowStore(new MemoryAdapter()).getSnapshot().document;
  const cuenta = doc.accounts[0];
  return { doc, cuenta };
}

describe("una marca del futuro no deja el registro inmortal", () => {
  it("lo que llega del futuro se acota al fundir, y una edición posterior le gana", () => {
    const { doc, cuenta } = base();
    const local = { ...doc, accounts: doc.accounts.map((a) => a.id === cuenta.id ? { ...a, name: "Local", updatedAt: ahora - 1000 } : a) };
    const remoto = { ...doc, accounts: doc.accounts.map((a) => a.id === cuenta.id ? { ...a, name: "Del futuro", updatedAt: ahora + UN_AÑO } : a) };

    const fundido = mergeDocuments(local, remoto, ahora);
    const tras = fundido.accounts.find((a) => a.id === cuenta.id)!;
    expect(tras.name).toBe("Del futuro");
    expect(tras.updatedAt).toBeLessThanOrEqual(ahora + MAX_CLOCK_SKEW_MS);

    /* El aparato de origen también funde (con su reloj ya corregido) y sana
       su propia copia: lo que vuelve a mandar lleva la marca acotada. */
    const origenSanado = mergeDocuments(remoto, local, ahora);
    expect(origenSanado.accounts.find((a) => a.id === cuenta.id)!.updatedAt).toBeLessThanOrEqual(ahora + MAX_CLOCK_SKEW_MS);

    // Diez minutos después alguien la renombra aquí: tiene que ganar a lo que reenvía el origen.
    const luego = ahora + 10 * 60_000;
    const editado = { ...fundido, accounts: fundido.accounts.map((a) => a.id === cuenta.id ? { ...a, name: "Editada después", updatedAt: luego } : a) };
    const otraVez = mergeDocuments(editado, origenSanado, luego);
    expect(otraVez.accounts.find((a) => a.id === cuenta.id)!.name).toBe("Editada después");
  });

  it("sigue siendo conmutativa", () => {
    const { doc, cuenta } = base();
    const a = { ...doc, accounts: doc.accounts.map((x) => x.id === cuenta.id ? { ...x, name: "A", updatedAt: ahora + UN_AÑO } : x) };
    const b = { ...doc, accounts: doc.accounts.map((x) => x.id === cuenta.id ? { ...x, name: "B", updatedAt: ahora + 2 * UN_AÑO } : x) };
    const ab = mergeDocuments(a, b, ahora);
    const ba = mergeDocuments(b, a, ahora);
    expect(ab.accounts).toEqual(ba.accounts);
  });

  it("dentro de la tolerancia no toca nada", () => {
    const { doc, cuenta } = base();
    const local = { ...doc, accounts: doc.accounts.map((x) => x.id === cuenta.id ? { ...x, updatedAt: ahora - 1000 } : x) };
    const remoto = { ...doc, accounts: doc.accounts.map((x) => x.id === cuenta.id ? { ...x, name: "Casi ahora", updatedAt: ahora + 60_000 } : x) };
    expect(mergeDocuments(local, remoto, ahora).accounts.find((x) => x.id === cuenta.id)!.updatedAt).toBe(ahora + 60_000);
  });
});
