import { expect, it } from "vitest";
import { readFileSync } from "node:fs";

/* Al guardar, la hoja de registro se vaciaba antes de irse: por un instante se
 * leía «0.00» en lugar del monto guardado. Se vacía al volver a abrir, también si
 * se abre mientras la anterior todavía sale. */
const codigo = readFileSync(new URL("../TransactionDialog.tsx", import.meta.url), "utf8");

it("guardar no vacía el formulario mientras la hoja sale", () => {
  const alGuardar = codigo.split("setSaved(true)").slice(0, -1).map((antes) => antes.slice(-260));
  expect(alGuardar).toHaveLength(4);
  for (const antes of alGuardar) expect(antes).not.toMatch(/setAmount\(""\)|setDescription\(""\)/);
});

it("cada apertura vuelve a los valores iniciales", () => {
  expect(codigo).toMatch(/\[open, vez, initialType/);
  expect(codigo).toContain("if (props.open) setVez(vez + 1);");
});
