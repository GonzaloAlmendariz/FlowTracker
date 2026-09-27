/* La traducción de personas en la frontera del sync.
 *
 * Lo que estas pruebas cuidan: que no quede NI UNA referencia local cruzando
 * al otro aparato, y que la vuelta deje el documento igual que estaba. Una
 * referencia olvidada en el sentido de salida se escribe en el relay para
 * siempre; una olvidada al entrar le atribuye a alguien los gastos del otro.
 */
import { describe, expect, it } from "vitest";
import { matchPeopleByName, toLocalProfiles, toPeople } from "../people";
import { emptyDoc, account, expense, transfer } from "../../../data/__tests__/helpers";
import type { ProfileDocument } from "../../../data/model";

const MAPA = { "yo-local": "persona-gonzalo", "otro-local": "persona-renzo" };

const libroDeLaCasa = (): ProfileDocument => emptyDoc({
  accounts: [{ ...account("comun"), holderProfileIds: ["yo-local", "otro-local"] }],
  householdAgreements: [{ id: "ag1", profileId: "otro-local", capMinor: 50_000, updatedAt: 1 }],
  preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: 1,
    householdSplitRule: [{ profileId: "otro-local", capMinor: 50_000 }] },
  movements: [
    expense({ id: "g1", amountMinor: 24_500, date: "2026-09-08", accountId: "comun", paidBy: "yo-local",
      split: { mode: "custom", shares: { "yo-local": 60, "otro-local": 40 } },
      paidWith: { ownerProfileId: "yo-local", label: "Visa", kind: "card" } }),
    transfer({ id: "t1", amountMinor: 50_000, date: "2026-09-04",
      from: { kind: "account", id: "otro-local", profileId: "otro-local" }, to: { kind: "account", id: "comun" } })
  ]
} as Partial<ProfileDocument>);

/** Todo lo que en el documento es un identificador de persona. Si mañana
 *  aparece un campo nuevo y la traducción lo olvida, esta lista lo caza. */
const referencias = (doc: ProfileDocument): string[] => [
  ...(doc.accounts[0].holderProfileIds ?? []),
  ...(doc.householdAgreements ?? []).map((a) => a.profileId),
  ...(doc.preferences.householdSplitRule ?? []).map((r) => r.profileId),
  ...doc.movements.flatMap((m) => [
    m.paidBy, m.paidWith?.ownerProfileId,
    ...Object.keys(m.split?.shares ?? {}),
    ...(m.kind === "transfer" ? [m.from.profileId, m.to.profileId] : [])
  ])
].filter((value): value is string => Boolean(value));

describe("al salir, ninguna referencia local cruza al otro aparato", () => {
  it("todas se vuelven la persona de la casa", () => {
    const enviado = toPeople(libroDeLaCasa(), MAPA);

    expect(referencias(enviado).every((id) => id.startsWith("persona-"))).toBe(true);
    expect(referencias(enviado)).toContain("persona-gonzalo");
    expect(referencias(enviado)).toContain("persona-renzo");
  });

  it("y al entrar vuelven a ser perfiles de ESTE aparato", () => {
    const suyo = { "mi-perfil": "persona-gonzalo", "el-otro": "persona-renzo" };
    const recibido = toLocalProfiles(toPeople(libroDeLaCasa(), MAPA), suyo);

    expect(referencias(recibido).every((id) => id === "mi-perfil" || id === "el-otro")).toBe(true);
  });

  it("ida y vuelta con el mismo mapa deja el documento exactamente igual", () => {
    const original = libroDeLaCasa();

    expect(toLocalProfiles(toPeople(original, MAPA), MAPA)).toEqual(original);
  });

  /* Lo que no se puede traducir se deja tal cual: quien lo lea verá una
     referencia que no reconoce, y eso es mejor que ver a la persona
     equivocada. */
  it("una persona que no está en el mapa se queda como está, sin inventar", () => {
    const doc = libroDeLaCasa();
    doc.movements[0] = { ...doc.movements[0], paidBy: "alguien-que-no-mapea" };

    expect(toPeople(doc, MAPA).movements[0].paidBy).toBe("alguien-que-no-mapea");
  });
});

describe("emparejar a cada persona con un perfil local", () => {
  const gente = [{ id: "p-g", displayName: "Gonzalo" }, { id: "p-r", displayName: "Renzo" }];

  it("empareja por nombre, sin importar mayúsculas ni espacios", () => {
    const { map, unmatched } = matchPeopleByName(gente, [{ id: "l1", name: " gonzalo " }, { id: "l2", name: "RENZO" }]);

    expect(map).toEqual({ l1: "p-g", l2: "p-r" });
    expect(unmatched).toEqual([]);
  });

  /* Emparejar por orden, o por «el que sobra», acabaría atribuyéndole a
     alguien los gastos del otro. Lo que no coincide se pregunta. */
  it("lo que no coincide se devuelve para preguntarlo, no se adivina", () => {
    const { map, unmatched } = matchPeopleByName(gente, [{ id: "l1", name: "Gonzalo" }, { id: "l2", name: "Mi pareja" }]);

    expect(map).toEqual({ l1: "p-g" });
    expect(unmatched.map((person) => person.displayName)).toEqual(["Renzo"]);
  });

  it("y dos perfiles con el mismo nombre no se usan dos veces", () => {
    const { map } = matchPeopleByName(gente, [{ id: "l1", name: "Gonzalo" }, { id: "l2", name: "Gonzalo" }]);

    expect(Object.keys(map)).toEqual(["l1"]);
  });
});

/* Y12 · `paidWith.ref` es el id de la tarjeta o cuenta en el libro PERSONAL de
 * quien pagó: nadie lo lee en la casa, pero viajaba a la pareja por el relay.
 * ADR-0009: el libro compartido nunca nombra una cuenta ajena. */
describe("lo privado de quien pagó no cruza", () => {
  it("al salir, paidWith conserva la etiqueta pero pierde el id de la tarjeta", () => {
    const conRef = libroDeLaCasa();
    conRef.movements = conRef.movements.map((m) => m.kind === "expense" && m.paidWith ? { ...m, paidWith: { ...m.paidWith, ref: "tarjeta-personal-secreta" } } : m);
    const enviado = toPeople(conRef, MAPA);
    expect(JSON.stringify(enviado)).not.toContain("tarjeta-personal-secreta");
    const gasto = enviado.movements.find((m) => m.id === "g1");
    expect(gasto?.kind === "expense" && gasto.paidWith).toMatchObject({ label: "Visa", kind: "card", ownerProfileId: "persona-gonzalo" });
  });
});
