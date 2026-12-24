/* Un registro dañado no deja a nadie fuera de la app. Datos inventados. */
import { describe, expect, it } from "vitest";
import { apartarDanados, contarDanados } from "../damagedRecords";
import { profileKey } from "../model";
import { MemoryAdapter } from "../repository";
import { FlowStore } from "../../state/store";

function aparato(romper: (libro: { movements: unknown[]; accounts: unknown[] }) => void) {
  const adapter = new MemoryAdapter();
  const store = new FlowStore(adapter);
  store.loadDemoData();
  const clave = profileKey(store.getSnapshot().document.profileId);
  const libro = JSON.parse(adapter.read(clave)!);
  romper(libro);
  adapter.write(clave, JSON.stringify(libro));
  const datos = Object.fromEntries(adapter.keys().map((k) => [k, adapter.read(k)!]));
  const almacen = { getItem: (k: string) => datos[k] ?? null, setItem: (k: string, v: string) => { datos[k] = v; } };
  return { datos, almacen, clave, antes: libro as { movements: { id: string }[] } };
}

describe("registros dañados", () => {
  it("un libro sano no tiene ninguno", () => {
    expect(contarDanados(aparato(() => {}).almacen)).toBe(0);
  });

  it("separa solo los que no se pueden leer y guarda cómo estaban", () => {
    const roto = { id: "roto", kind: "expense", amountMinor: 1_800, accountId: "x", note: "Pan" };
    const { datos, almacen, clave, antes } = aparato((libro) => { libro.movements.splice(3, 0, null, roto); libro.accounts.push(null); });
    expect(contarDanados(almacen)).toBe(3);
    expect(apartarDanados(almacen, 7)).toBe(true);
    const libro = JSON.parse(datos[clave]);
    expect(libro.movements).toEqual(antes.movements.filter((m) => m && m.id !== "roto"));
    expect(JSON.parse(datos[`flowtracker.apartado.${clave}.7`])).toEqual({ movements: [null, roto], accounts: [null] });
    expect(contarDanados(almacen)).toBe(0);
  });

  it("un registro borrado sin fecha no cuenta: la app no lo muestra", () => {
    expect(contarDanados(aparato((libro) => { libro.movements.push({ id: "x", deletedAt: 5 }); }).almacen)).toBe(0);
  });

  it("sin espacio para la copia no modifica el libro", () => {
    const { datos, almacen, clave } = aparato((libro) => { libro.movements.push(null); });
    const previo = datos[clave];
    expect(apartarDanados({ ...almacen, setItem: () => { throw new Error("QuotaExceededError"); } })).toBe(false);
    expect(datos[clave]).toBe(previo);
  });
});
