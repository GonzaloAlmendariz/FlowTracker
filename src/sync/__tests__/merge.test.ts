import { describe, expect, it } from "vitest";
import { mergeById, mergeDocuments, pruneTombstones, mergeRegistries } from "../merge";
import { emptyDoc, expense } from "../../data/__tests__/helpers";
import type { Profile, ProfileDocument, Registry, Versioned } from "../../data/model";

describe("LWW mergeById", () => {
  it("newest updatedAt wins", () => {
    expect(mergeById([{ id: "x", updatedAt: 1 }], [{ id: "x", updatedAt: 2 }])[0].updatedAt).toBe(2);
  });

  it("is commutative on an updatedAt tie", () => {
    const a = [{ id: "x", updatedAt: 5, v: "a" }];
    const b = [{ id: "x", updatedAt: 5, v: "b" }];
    expect(mergeById(a, b)).toEqual(mergeById(b, a));
  });

  it("a delete wins over a live edit on a tie, either order", () => {
    const live: Versioned[] = [{ id: "x", updatedAt: 5 }];
    const del: Versioned[] = [{ id: "x", updatedAt: 5, deletedAt: 5 }];
    expect(mergeById(live, del)[0].deletedAt).toBe(5);
    expect(mergeById(del, live)[0].deletedAt).toBe(5);
  });
});

describe("mergeDocuments guards", () => {
  it("does not blind-merge across schema versions", () => {
    const local = emptyDoc();
    const remote = emptyDoc({ meta: { updatedAt: 999, schemaVersion: 2 as ProfileDocument["meta"]["schemaVersion"] } });
    expect(mergeDocuments(local, remote)).toBe(local);
  });

  it("propagates a remote tombstone for the same record", () => {
    const local = emptyDoc({ movements: [expense({ id: "m", amountMinor: 100, updatedAt: 1 })] });
    const remote = emptyDoc({ movements: [expense({ id: "m", amountMinor: 100, updatedAt: 5, deletedAt: 5 })] });
    expect(mergeDocuments(local, remote).movements[0].deletedAt).toBe(5);
  });
});

describe("pruneTombstones", () => {
  it("drops old tombstones, keeps recent tombstones and live records", () => {
    const now = 1_700_000_000_000;
    const day = 24 * 60 * 60 * 1000;
    const doc = emptyDoc({
      movements: [
        expense({ id: "live", amountMinor: 100 }),
        expense({ id: "old", amountMinor: 100, deletedAt: now - 100 * day }),
        expense({ id: "recent", amountMinor: 100, deletedAt: now - 1000 })
      ]
    });
    const ids = pruneTombstones(doc, now).movements.map((m) => m.id);
    expect(ids).toContain("live");
    expect(ids).toContain("recent");
    expect(ids).not.toContain("old");
  });
});

/* Esta prueba es la razón por la que el plan del ciclo es UNA FILA POR LÍNEA y
 * no un registro por ciclo. Con un solo objeto por ciclo el merge LWW se queda
 * con el más nuevo y descarta el otro entero: Rocco marcando Antonia mientras
 * Gonzalo ajusta el alquiler perdería un edit sin que nada lo diga. */
describe("el plan del ciclo se fusiona por línea, no por ciclo", () => {
  const linea = (id: string, over: Record<string, unknown>) => ({
    id, cycle: "2026-09", label: id, plannedMinor: 0, included: true, updatedAt: 1, ...over
  });

  it("dos dispositivos editan líneas distintas del mismo ciclo y no se pierde ninguna", () => {
    const base = [linea("alq", { label: "Alquiler", plannedMinor: 150000 }), linea("ant", { label: "Antonia", plannedMinor: 8900 })];
    // Gonzalo sube el alquiler; Rocco, a la vez, excluye a Antonia de este ciclo.
    const deGonzalo = emptyDoc({ householdPlan: [{ ...base[0], plannedMinor: 155000, updatedAt: 10 }, base[1]] });
    const deRocco = emptyDoc({ householdPlan: [base[0], { ...base[1], included: false, updatedAt: 11 }] });

    const fusionado = mergeDocuments(deGonzalo, deRocco).householdPlan;
    expect(fusionado.find((line) => line.id === "alq")?.plannedMinor).toBe(155000);
    expect(fusionado.find((line) => line.id === "ant")?.included).toBe(false);
  });

  /* Como CONJUNTO, no como lista: el orden del array no significa nada —para
     eso está `sortOrder`— y exigirlo convertiría una prueba de convergencia en
     una prueba de implementación. */
  it("y da lo mismo en qué orden se fusionen", () => {
    const a = emptyDoc({ householdPlan: [linea("alq", { plannedMinor: 155000, updatedAt: 10 })] });
    const b = emptyDoc({ householdPlan: [linea("ant", { plannedMinor: 8900, updatedAt: 11 })] });
    const porId = (lines: { id: string }[]) => [...lines].sort((x, y) => x.id.localeCompare(y.id));
    expect(porId(mergeDocuments(a, b).householdPlan)).toEqual(porId(mergeDocuments(b, a).householdPlan));
  });

  it("una línea retirada en un dispositivo se queda retirada al fusionar", () => {
    const viva = emptyDoc({ householdPlan: [linea("alq", { updatedAt: 5 })] });
    const retirada = emptyDoc({ householdPlan: [linea("alq", { updatedAt: 5, deletedAt: 5 })] });
    expect(mergeDocuments(viva, retirada).householdPlan[0].deletedAt).toBe(5);
  });
});

/* El acuerdo de la casa vive en `preferences`, y `preferences` se fusiona como
 * UN objeto entero por `updatedAt`. Es justo el campo que dos personas editan a
 * la vez, porque es el acuerdo ENTRE ellas: uno pone el día en que abre el
 * ciclo y el otro el tope de lo que puede poner. Con la fusión actual, el que
 * guarda primero pierde su edición sin que nada lo diga.
 *
 * Esta prueba deja el hecho medido. Se escribe con el resultado REAL, no con el
 * deseado: convertirla en `toBe(26)` la haría fallar y no arreglaría nada. */
/* Lo que se ve es de cada aparato; lo que se acuerda es de la casa. */
describe("el tema y la densidad no viajan", () => {
  const conPrefs = (prefs: Record<string, unknown>) => ({
    ...emptyDoc({}),
    preferences: { motion: true, compact: false, startDayOfMonth: 1, ...prefs }
  } as unknown as ProfileDocument);

  it("la laptop conserva su tema aunque gane el documento del teléfono", () => {
    const laptop = conPrefs({ theme: "light", compact: false, startDayOfMonth: 26, updatedAt: 100 });
    const telefono = conPrefs({ theme: "dark", compact: true, startDayOfMonth: 1, updatedAt: 200 });

    const merged = mergeDocuments(laptop, telefono);

    expect(merged.preferences.theme).toBe("light");   // lo mío se queda
    expect(merged.preferences.compact).toBe(false);
    expect(merged.preferences.startDayOfMonth).toBe(1); // y lo compartido sí gana
  });

  it("y por eso fusionar en un sentido y en el otro NO da lo mismo, a propósito", () => {
    const laptop = conPrefs({ theme: "light", updatedAt: 100 });
    const telefono = conPrefs({ theme: "dark", updatedAt: 200 });

    expect(mergeDocuments(laptop, telefono).preferences.theme).toBe("light");
    expect(mergeDocuments(telefono, laptop).preferences.theme).toBe("dark");
  });

  it("si este aparato no ha elegido tema, no hereda el del otro", () => {
    const sinTema = conPrefs({ updatedAt: 100 });
    const conTema = conPrefs({ theme: "dark", updatedAt: 200 });

    const merged = mergeDocuments(sinTema, conTema);

    expect(merged.preferences.theme).toBeUndefined();
    // Y no queda como clave fantasma en lo que se guarda y se envía.
    expect(JSON.parse(JSON.stringify(merged.preferences))).not.toHaveProperty("theme");
  });

  it("cómo se leen los montos tampoco viaja: es una lente, no un hecho", () => {
    const mio = conPrefs({ combinedCurrencyView: false, preferredCurrency: "PEN", updatedAt: 100 });
    const suyo = conPrefs({ combinedCurrencyView: true, preferredCurrency: "USD", updatedAt: 200 });

    const merged = mergeDocuments(mio, suyo);

    expect(merged.preferences.combinedCurrencyView).toBe(false);
    expect(merged.preferences.preferredCurrency).toBe("PEN");
  });
});

describe("el acuerdo del hogar y la fusión de preferencias", () => {
  const conPrefs = (prefs: Record<string, unknown>) => ({
    ...emptyDoc({}),
    preferences: { motion: true, compact: false, ...prefs }
  } as unknown as ProfileDocument);

  /* El defecto, tal como se midió antes de repararlo: con el acuerdo DENTRO de
     `preferences`, el día de inicio que puso Gonzalo desaparecía. Se deja escrito
     porque es lo que justifica que el acuerdo sea un array.
     Y SIGUE VIVO para lo que queda en el objeto: quitadas las claves de cada
     aparato, la fusión por objeto entero todavía arbitra `startDayOfMonth`
     —el ciclo de la casa—, `monthlyExpenseBudgetMinor` y `manualFxRate`. Los
     dos primeros son acuerdos entre dos personas y merecen el mismo trato que
     el tope: una fila propia. Pendiente anotado, no reparado aquí. */
  it("con el acuerdo dentro de preferences, una de las dos ediciones se perdía", () => {
    const gonzalo = conPrefs({ startDayOfMonth: 26, householdSplitRule: [{ profileId: "rocco", capMinor: 50_000 }], updatedAt: 100 });
    const rocco = conPrefs({ startDayOfMonth: 1, householdSplitRule: [{ profileId: "rocco", capMinor: 70_000 }], updatedAt: 200 });

    const merged = mergeDocuments(gonzalo, rocco);

    expect(merged.preferences.householdSplitRule?.[0].capMinor).toBe(70_000);
    expect(merged.preferences.startDayOfMonth).toBe(1); // la edición de Gonzalo, evaporada
  });

  /* La reparación general: cada preferencia lleva su propia marca, así que dos
     ediciones de campos DISTINTOS ya no compiten. El caso que abre este bloque
     —el ciclo de la casa contra el tope— era sólo el más visible. */
  it("dos preferencias distintas, editadas a la vez, llegan las dos", () => {
    // Gonzalo mueve el inicio del ciclo al 26, y su documento es el más viejo.
    const gonzalo = conPrefs({ startDayOfMonth: 26, monthlyExpenseBudgetMinor: 650_000,
      fieldUpdatedAt: { startDayOfMonth: 300 }, updatedAt: 300 });
    // Rocco, sin sincronizar, sube el presupuesto del mes.
    const rocco = conPrefs({ startDayOfMonth: 1, monthlyExpenseBudgetMinor: 900_000,
      fieldUpdatedAt: { monthlyExpenseBudgetMinor: 400 }, updatedAt: 400 });

    const merged = mergeDocuments(gonzalo, rocco);

    expect(merged.preferences.startDayOfMonth).toBe(26);
    expect(merged.preferences.monthlyExpenseBudgetMinor).toBe(900_000);
    expect(mergeDocuments(rocco, gonzalo).preferences).toEqual(merged.preferences);
  });

  it("si los dos tocan el MISMO campo, gana el último, que es la regla de siempre", () => {
    const antes = conPrefs({ startDayOfMonth: 26, fieldUpdatedAt: { startDayOfMonth: 300 }, updatedAt: 300 });
    const despues = conPrefs({ startDayOfMonth: 15, fieldUpdatedAt: { startDayOfMonth: 400 }, updatedAt: 400 });

    expect(mergeDocuments(antes, despues).preferences.startDayOfMonth).toBe(15);
    expect(mergeDocuments(despues, antes).preferences.startDayOfMonth).toBe(15);
  });

  /* El empate al milisegundo es raro y por eso mismo tiene que ser
     determinista: si se resolviera «el mío gana», los dos aparatos quedarían
     con valores distintos para siempre, cada uno convencido de tener razón, y
     ninguna sincronización posterior los volvería a juntar. */
  it("con la misma marca al milisegundo, los dos aparatos acaban igual", () => {
    const uno = conPrefs({ startDayOfMonth: 26, fieldUpdatedAt: { startDayOfMonth: 500 }, updatedAt: 500 });
    const otro = conPrefs({ startDayOfMonth: 15, fieldUpdatedAt: { startDayOfMonth: 500 }, updatedAt: 500 });

    expect(mergeDocuments(uno, otro).preferences.startDayOfMonth)
      .toBe(mergeDocuments(otro, uno).preferences.startDayOfMonth);
  });

  it("un documento sin marcas por clave se fusiona como antes", () => {
    const viejo = conPrefs({ startDayOfMonth: 26, updatedAt: 100 });
    const nuevo = conPrefs({ startDayOfMonth: 15, updatedAt: 200 });

    expect(mergeDocuments(viejo, nuevo).preferences.startDayOfMonth).toBe(15);
  });

  it("y la marca de una clave es la más alta de las dos, para que no retroceda", () => {
    const uno = conPrefs({ startDayOfMonth: 26, fieldUpdatedAt: { startDayOfMonth: 300 }, updatedAt: 300 });
    const otro = conPrefs({ startDayOfMonth: 26, fieldUpdatedAt: { startDayOfMonth: 500 }, updatedAt: 500 });

    expect(mergeDocuments(uno, otro).preferences.fieldUpdatedAt?.startDayOfMonth).toBe(500);
    expect(mergeDocuments(otro, uno).preferences.fieldUpdatedAt?.startDayOfMonth).toBe(500);
  });

  it("como fila sincronizable, las dos ediciones llegan", () => {
    const base = emptyDoc({});
    // Gonzalo mueve el inicio del ciclo; su preferencia es más vieja y pierde…
    const gonzalo: ProfileDocument = { ...base,
      preferences: { ...base.preferences, startDayOfMonth: 26, updatedAt: 300 },
      householdAgreements: [{ id: "ag-rocco", profileId: "rocco", capMinor: 50_000, updatedAt: 100 }]
    } as unknown as ProfileDocument;
    // …y Rocco, sin sincronizar, sube su tope.
    const rocco: ProfileDocument = { ...base,
      preferences: { ...base.preferences, startDayOfMonth: 1, updatedAt: 200 },
      householdAgreements: [{ id: "ag-rocco", profileId: "rocco", capMinor: 70_000, updatedAt: 400 }]
    } as unknown as ProfileDocument;

    const merged = mergeDocuments(gonzalo, rocco);

    expect(merged.householdAgreements?.[0].capMinor).toBe(70_000); // lo último de Rocco
    expect(merged.preferences.startDayOfMonth).toBe(26);           // y el ciclo de Gonzalo, intacto
    expect(mergeDocuments(rocco, gonzalo)).toEqual(merged);        // y da igual quién sincronice primero
  });

  /* El caso que de verdad ocurre en un sync entre dos personas: el otro equipo
     todavía corre una versión de la app que no conocía este array, así que su
     documento no trae la clave. Sin tolerarlo, la fusión ENTERA muere con
     «local is not iterable» y el sync se para en seco — no en esta clave: en
     todas. Por eso el guardia vive en el recorrido genérico. */
  it("no se rompe si el otro documento ni siquiera trae la clave", () => {
    const base = emptyDoc({});
    const nuevo: ProfileDocument = { ...base, householdAgreements: [
      { id: "ag-rocco", profileId: "rocco", capMinor: 50_000, updatedAt: 200 }
    ] } as unknown as ProfileDocument;
    const viejo = { ...base } as Record<string, unknown>;
    delete viejo.householdAgreements;

    expect(mergeDocuments(nuevo, viejo as unknown as ProfileDocument).householdAgreements).toHaveLength(1);
    expect(mergeDocuments(viejo as unknown as ProfileDocument, nuevo).householdAgreements).toHaveLength(1);
  });

  it("y el acuerdo de cada quien es una fila distinta, así que no compiten", () => {
    const base = emptyDoc({});
    const gonzalo: ProfileDocument = { ...base, householdAgreements: [
      { id: "ag-yo", profileId: "yo", contributionDay: 5, updatedAt: 100 }
    ] } as unknown as ProfileDocument;
    const rocco: ProfileDocument = { ...base, householdAgreements: [
      { id: "ag-rocco", profileId: "rocco", capMinor: 50_000, contributionDay: 30, updatedAt: 200 }
    ] } as unknown as ProfileDocument;

    expect(mergeDocuments(gonzalo, rocco).householdAgreements).toHaveLength(2);
  });

  it("en cambio el plan del ciclo, que es un array, conserva las dos ediciones", () => {
    const base = emptyDoc({});
    const gonzalo: ProfileDocument = { ...base, householdPlan: [
      { id: "l1", cycle: "2026-09", label: "Alquiler", plannedMinor: 150_000, included: true, updatedAt: 100 }
    ] } as unknown as ProfileDocument;
    const rocco: ProfileDocument = { ...base, householdPlan: [
      { id: "l2", cycle: "2026-09", label: "Antonia", plannedMinor: 8_900, included: false, updatedAt: 200 }
    ] } as unknown as ProfileDocument;

    expect(mergeDocuments(gonzalo, rocco).householdPlan).toHaveLength(2);
  });
});

describe("el registro de perfiles también se funde", () => {
  const perfil = (id: string, name: string, updatedAt: number): Profile =>
    ({ id, name, kind: "personal", currency: "PEN", locale: "es-PE", createdAt: 1, updatedAt });
  const registro = (activeProfileId: string, profiles: Profile[]): Registry =>
    ({ schemaVersion: 3, activeProfileId, profiles });

  it("el nombre más nuevo gana, venga de donde venga", () => {
    // El caso que reportó Gonzalo: renombró, cerró sesión y al volver era
    // «Personal» otra vez, porque el registro de la cuenta se imponía entero.
    const local = registro("p1", [perfil("p1", "Gonzalo", 200)]);
    const remoto = registro("p1", [perfil("p1", "Personal", 100)]);
    expect(mergeRegistries(local, remoto).profiles[0].name).toBe("Gonzalo");
    // Y al revés: si el cambio se hizo en el otro aparato, gana el otro.
    expect(mergeRegistries(registro("p1", [perfil("p1", "Personal", 100)]),
                           registro("p1", [perfil("p1", "Gonzalo", 200)])).profiles[0].name).toBe("Gonzalo");
  });

  it("un navegador estrenado toma los perfiles de la cuenta y no aporta el suyo vacío", () => {
    const local = registro("sembrado", [perfil("sembrado", "Personal", 100)]);
    const remoto = registro("p-cuenta", [perfil("p-cuenta", "Gonzalo", 100)]);
    const fundido = mergeRegistries(local, remoto);
    expect(fundido.profiles.map((p) => p.id)).toEqual(["p-cuenta"]);
    // Y se abre el de la cuenta: el sembrado no sobrevive, así que manda el remoto.
    expect(fundido.activeProfileId).toBe("p-cuenta");
  });

  it("un aparato que ya pertenece a la cuenta sí aporta un perfil nuevo suyo", () => {
    const local = registro("p2", [perfil("p1", "Gonzalo", 100), perfil("p2", "Hogar", 300)]);
    const remoto = registro("p1", [perfil("p1", "Gonzalo", 100)]);
    const fundido = mergeRegistries(local, remoto);
    expect(fundido.profiles.map((p) => p.id).sort()).toEqual(["p1", "p2"]);
    // Y conserva el espacio que este aparato tenía abierto.
    expect(fundido.activeProfileId).toBe("p2");
  });

  it("con la cuenta vacía se conserva todo lo local", () => {
    // Registrarse con datos ya en el navegador: no hay nada que fundir.
    const local = registro("p1", [perfil("p1", "Gonzalo", 100), perfil("p2", "Hogar", 100)]);
    const fundido = mergeRegistries(local, registro("", []));
    expect(fundido.profiles).toHaveLength(2);
    expect(fundido.activeProfileId).toBe("p1");
  });
});

/* Un empate no es neutral: una ausencia le ganaba a un valor.
 *
 * Lo destapó una prueba intermitente. `mergePreferences` desempata por
 * serialización —estable y sin depender del orden—, pero es ciega:
 * `"null" >= "900000"` es cierto, así que un aparato que NUNCA tocó el
 * presupuesto le ganaba al que acababa de ponerlo y la cifra se perdía sin
 * decir nada. Dos aparatos escribiendo campos distintos en el mismo
 * milisegundo es raro y posible; perder un dato frente a la nada no es
 * «último en escribir gana», es borrar. */
describe("un empate de marcas no borra un valor con una ausencia", () => {
  const conPreferencias = (over: Record<string, unknown>): ProfileDocument =>
    ({ ...emptyDoc({}), preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: 10, ...over } } as unknown as ProfileDocument);

  it("con la misma marca, el que tiene la cifra gana en los dos sentidos", () => {
    const puesto = conPreferencias({ monthlyExpenseBudgetMinor: 900_000, fieldUpdatedAt: { monthlyExpenseBudgetMinor: 2_000 } });
    const vacío = conPreferencias({ fieldUpdatedAt: { monthlyExpenseBudgetMinor: 2_000 } });

    expect(mergeDocuments(puesto, vacío).preferences.monthlyExpenseBudgetMinor).toBe(900_000);
    expect(mergeDocuments(vacío, puesto).preferences.monthlyExpenseBudgetMinor).toBe(900_000);
  });

  it("con los dos definidos y la misma marca, el desempate sigue siendo estable", () => {
    const uno = conPreferencias({ monthlyExpenseBudgetMinor: 900_000, fieldUpdatedAt: { monthlyExpenseBudgetMinor: 2_000 } });
    const otro = conPreferencias({ monthlyExpenseBudgetMinor: 100_000, fieldUpdatedAt: { monthlyExpenseBudgetMinor: 2_000 } });

    const ida = mergeDocuments(uno, otro).preferences.monthlyExpenseBudgetMinor;
    const vuelta = mergeDocuments(otro, uno).preferences.monthlyExpenseBudgetMinor;
    expect(ida).toBe(vuelta);
  });

  it("una marca mayor sigue mandando sobre el valor presente", () => {
    const viejoConCifra = conPreferencias({ monthlyExpenseBudgetMinor: 900_000, fieldUpdatedAt: { monthlyExpenseBudgetMinor: 1_000 } });
    const nuevoSinCifra = conPreferencias({ fieldUpdatedAt: { monthlyExpenseBudgetMinor: 5_000 } });

    expect(mergeDocuments(nuevoSinCifra, viejoConCifra).preferences.monthlyExpenseBudgetMinor).toBeUndefined();
  });
});
