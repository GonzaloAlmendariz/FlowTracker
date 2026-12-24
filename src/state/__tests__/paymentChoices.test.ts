import { describe, expect, it } from "vitest";
import { frequentPaymentKeys, medioAlGuardar, opcionesDeCuotas, paymentChoices } from "../paymentChoices";
import type { Movement } from "../../data/model";

const accounts = [
  { id: "a1", name: "Efectivo", currency: "PEN" },
  { id: "a2", name: "Cuenta sueldo · BCP", currency: "PEN", emoji: "🏦" },
  { id: "a3", name: "Ahorros", currency: "USD" },
  { id: "a4", name: "Vieja", currency: "PEN", archived: true }
];
const cards = [{ id: "v1", name: "Visa", currency: "PEN" }, { id: "v1", name: "Visa", currency: "USD" }];
const instruments = [
  { value: "yape", label: "Yape", emoji: "📱", accountId: "a2" },
  { value: "suelto", label: "Otro medio" },
  { value: "huerfano", label: "Plin", accountId: "no-existe" }
];

describe("la fila de la forma de pago", () => {
  it("en un gasto trae cuentas, medios con cuenta y tarjetas, sin las archivadas", () => {
    const keys = paymentChoices({ type: "expense", accounts, cards, instruments }).map((choice) => choice.key);
    expect(keys).toEqual(["acc:a1", "acc:a2", "acc:a3", "medio:yape", "card:v1:PEN", "card:v1:USD"]);
  });
  it("en un ingreso trae solo cuentas", () => {
    const keys = paymentChoices({ type: "income", accounts, cards, instruments }).map((choice) => choice.key);
    expect(keys).toEqual(["acc:a1", "acc:a2", "acc:a3"]);
  });
  it("el medio lleva la cuenta de la que sale, y la moneda solo se dice si no es soles", () => {
    const choices = paymentChoices({ type: "expense", accounts, cards, instruments });
    expect(choices.find((choice) => choice.key === "medio:yape")?.accountId).toBe("a2");
    expect(choices.find((choice) => choice.key === "acc:a3")?.label).toBe("Ahorros · USD");
    expect(choices.find((choice) => choice.key === "acc:a1")?.label).toBe("Efectivo");
  });
  it("las más usadas van primero y el resto guarda su orden", () => {
    const keys = paymentChoices({ type: "expense", accounts, cards, instruments, frequent: ["medio:yape", "card:v1", "acc:a3"] }).map((choice) => choice.key);
    expect(keys).toEqual(["medio:yape", "card:v1:PEN", "card:v1:USD", "acc:a3", "acc:a1", "acc:a2"]);
  });
});

describe("dos botones iguales para la misma plata", () => {
  it("si sólo hay Efectivo y viene elegido, guarda su medio aunque nadie lo toque", () => {
    const [unica, ...otras] = paymentChoices({ type: "expense", accounts: [accounts[0]!], cards: [], instruments: [{ value: "cash", label: "Efectivo", accountId: "a1" }] });
    expect(otras).toEqual([]);
    expect(medioAlGuardar("", unica)).toBe("cash");
    expect(medioAlGuardar("suelto", unica)).toBe("suelto");
    expect(medioAlGuardar("", undefined)).toBe("");
  });
  it("el medio que se llama como su cuenta no se repite, y lo usado cuenta", () => {
    const con = [...instruments, { value: "cash", label: "efectivo", accountId: "a1" }];
    const keys = paymentChoices({ type: "expense", accounts, cards, instruments: con, frequent: ["medio:cash", "medio:yape"] }).map((choice) => choice.key);
    expect(keys).toEqual(["acc:a1", "medio:yape", "acc:a2", "acc:a3", "card:v1:PEN", "card:v1:USD"]);
    // Y elegirla guarda el medio: el gasto sigue contando como pagado en efectivo.
    expect(paymentChoices({ type: "expense", accounts, cards, instruments: con })[0]).toMatchObject({ key: "acc:a1", instrumentId: "cash" });
  });
});

describe("con qué pagas más", () => {
  const base = { createdAt: 0, amountMinor: 100, description: "x" };
  const movements = [
    { ...base, id: "1", kind: "expense", date: "2026-12-01", paymentMethod: "debit", accountId: "a2", instrumentId: "yape", categoryId: "c" },
    { ...base, id: "2", kind: "expense", date: "2026-12-02", paymentMethod: "debit", accountId: "a2", instrumentId: "yape", categoryId: "c" },
    { ...base, id: "3", kind: "expense", date: "2026-12-03", paymentMethod: "credit", cardId: "v1", categoryId: "c" },
    { ...base, id: "4", kind: "expense", date: "2026-12-04", paymentMethod: "debit", accountId: "a1", categoryId: "c", deletedAt: 5 },
    { ...base, id: "5", kind: "expense", date: "2026-01-01", paymentMethod: "debit", accountId: "a1", categoryId: "c" },
    { ...base, id: "6", kind: "income", date: "2026-12-05", accountId: "a2", sourceId: "s" }
  ] as unknown as Movement[];
  it("cuenta los gastos vivos desde la fecha, por medio, tarjeta o cuenta", () => {
    expect(frequentPaymentKeys(movements, "expense", "2026-08-01")).toEqual(["medio:yape", "card:v1"]);
  });
  it("en ingresos cuenta la cuenta a la que entró", () => {
    expect(frequentPaymentKeys(movements, "income", "2026-08-01")).toEqual(["acc:a2"]);
  });
});

/* Desde la tarjeta una compra pasa a cualquier número de cuotas. Al corregirla
   después, el campo sólo conocía los usuales y salía vacío. */
it("una compra en 10 cuotas las ve en su campo al corregirla", () => {
  expect(opcionesDeCuotas(10).map((o) => o.value)).toEqual(["1", "2", "3", "6", "9", "10", "12", "18", "24", "36"]);
  expect(opcionesDeCuotas().map((o) => o.value)).toEqual(opcionesDeCuotas(12).map((o) => o.value));
});
