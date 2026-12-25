import { describe, expect, it } from "vitest";
import { avisoDeArchivadas } from "../archivadas";
import { formatMoney } from "../money";
import { account, emptyDoc, expense } from "./helpers";

const libro = (gastoMinor: number, archived = true) => emptyDoc({
  accounts: [{ ...account("vieja", "PEN", 10_000), name: "Vieja", archived }, account("otra", "PEN", 5_000)],
  movements: [expense({ id: "g", accountId: "vieja", amountMinor: gastoMinor })]
});

describe("aviso de una cuenta archivada con saldo", () => {
  it("lo dice cuando el cambio le deja dinero", () => {
    expect(avisoDeArchivadas(libro(10_000), libro(8_000))).toBe(` La cuenta archivada Vieja quedó con ${formatMoney(2_000, "PEN")}, fuera del total.`);
    expect(avisoDeArchivadas(libro(10_000), { ...libro(10_000), movements: [] })).toContain(formatMoney(10_000, "PEN"));
  });
  it("calla si no cambió, si quedó en cero o si la cuenta sigue en uso", () => {
    expect(avisoDeArchivadas(libro(8_000), libro(8_000))).toBe("");
    expect(avisoDeArchivadas(libro(8_000), libro(10_000))).toBe("");
    expect(avisoDeArchivadas(libro(10_000, false), libro(8_000, false))).toBe("");
  });
});
