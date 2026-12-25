/* Volver el libro personal a un día anterior sin separarlo de la casa.
 *
 * Un aporte o un gasto de la casa vive en dos libros. Reponer sólo el personal
 * quitaba de tu cuenta un aporte que la casa sigue contando, y tu saldo mostraba
 * ese dinero de más; al revés, un gasto ya eliminado en los dos volvía a restar.
 *
 * Aquí manda la casa: lo que ella tiene vivo se conserva y lo que eliminó no
 * vuelve. La casa no se toca, porque también es de la otra persona. Para volver
 * también en ella está su propio «Volver a un día anterior», que ajusta las
 * mitades personales (`alinearConLaCasa`). */
import type { Movement, OpeningInstallmentPlan, ProfileDocument, Versioned } from "../../data/model";
import { contenido, masNuevoPrimero } from "../../state/dayChanges";

const vivo = (r: { deletedAt?: number }) => r.deletedAt == null;

const casaDe = (m: Movement): string[] =>
  m.kind === "transfer" ? [m.from.profileId, m.to.profileId].filter((id): id is string => Boolean(id))
    : m.kind === "expense" ? [m.advanceFor, m.forHousehold?.profileId].filter((id): id is string => Boolean(id)) : [];

/** Con `ids` vivos en `lista`: el que falta o está eliminado llega de `hoy`. */
function conLosQueUsa<T extends Versioned>(lista: T[], hoy: readonly T[], ids: ReadonlySet<string | undefined>): T[] {
  const estan = new Set(lista.filter(vivo).map((r) => r.id));
  const faltan = new Map(hoy.filter((r) => vivo(r) && ids.has(r.id) && !estan.has(r.id)).map((r) => [r.id, r]));
  return faltan.size ? [...lista.filter((r) => !faltan.has(r.id)), ...faltan.values()] : lista;
}

export function volverSinTocarLaCasa(foto: ProfileDocument, hoy: ProfileDocument, casas: readonly ProfileDocument[]): { document: ProfileDocument; conservados: Movement[] } {
  /** Por casa y acto, si ella lo tiene vivo. Un acto que no conoce no está. */
  const actos = new Map<string, boolean>();
  for (const casa of casas) {
    for (const m of casa.movements) {
      if (!m.linkId) continue;
      const clave = `${casa.profileId}|${m.linkId}`;
      actos.set(clave, Boolean(actos.get(clave)) || vivo(m));
    }
  }
  const conocidas = new Set(casas.map((casa) => casa.profileId));
  if (!conocidas.size) return { document: foto, conservados: [] };
  const enLaCasa = (linkId: string | undefined, ids: readonly string[]): boolean | undefined => {
    for (const id of ids) {
      const estado = linkId ? actos.get(`${id}|${linkId}`) : undefined;
      if (estado !== undefined) return estado;
    }
    return undefined;
  };

  const deHoy = new Map(hoy.movements.map((m) => [m.id, m]));
  const conservados: Movement[] = [];
  const vistos = new Set<string>();
  const movements: Movement[] = [];
  /* El gasto que después pasó a la casa: vuelve sólo si ella ya no lo cuenta. */
  const enSuLugar = new Set(hoy.movements.flatMap((m) => (vivo(m) && m.insteadOf && enLaCasa(m.linkId, casaDe(m)) ? m.insteadOf : [])));
  for (const previo of foto.movements) {
    vistos.add(previo.id);
    const actual = deHoy.get(previo.id);
    if (enSuLugar.has(previo.id)) { if (actual) movements.push(actual); continue; }
    const estado = enLaCasa(previo.linkId, casaDe(previo)) ?? (actual && enLaCasa(actual.linkId, casaDe(actual)));
    if (estado === undefined) {
      /* Está en la copia y ni este libro ni la casa lo conocen: se registró en otro
         aparato y llega a los dos al sincronizar. Traer sólo una mitad, y deshacerlo
         después, lo eliminaba de aquí con la casa contándolo. */
      if (actual || !previo.linkId || !casaDe(previo).some((id) => conocidas.has(id))) movements.push(previo);
      continue;
    }
    // Vivo en la casa y perdido aquí por una vuelta anterior: lo repone la copia.
    const queda = estado && !(actual && vivo(actual)) ? previo : actual;
    if (!queda) continue;
    movements.push(queda);
    if (vivo(queda) !== vivo(previo) || (vivo(queda) && contenido(previo) !== contenido(queda))) conservados.push(vivo(queda) ? queda : previo);
  }
  for (const actual of hoy.movements) {
    if (vistos.has(actual.id) || !vivo(actual) || enLaCasa(actual.linkId, casaDe(actual)) === undefined) continue;
    movements.push(actual);
    conservados.push(actual);
  }

  /* Las cuotas que ya venían en la tarjeta y se llevaron a la casa: sin su marca
     se podrían llevar otra vez. */
  const marcaDeHoy = new Map(hoy.creditCards.flatMap((c) => (c.openingInstallments ?? []).map((plan) => [`${c.id}|${plan.id}`, plan.forHousehold] as const)));
  const creditCards = foto.creditCards.map((tarjeta) => {
    if (!tarjeta.openingInstallments?.length) return tarjeta;
    let cambia = false;
    const planes = tarjeta.openingInstallments.map((plan): OpeningInstallmentPlan => {
      const marca = [marcaDeHoy.get(`${tarjeta.id}|${plan.id}`), plan.forHousehold].find((m) => m && enLaCasa(m.linkId, [m.profileId]) === true);
      if (marca) {
        if (plan.forHousehold?.linkId === marca.linkId) return plan;
        cambia = true;
        return { ...plan, forHousehold: marca };
      }
      if (!plan.forHousehold || enLaCasa(plan.forHousehold.linkId, [plan.forHousehold.profileId]) !== false) return plan;
      cambia = true;
      const { forHousehold: _eliminada, ...suelto } = plan;
      return suelto;
    });
    return cambia ? { ...tarjeta, openingInstallments: planes } : tarjeta;
  });

  // Lo conservado puede usar una cuenta o una tarjeta que ese día no existía.
  const usa = new Set<string | undefined>();
  for (const m of movements) {
    if (!vivo(m) || enLaCasa(m.linkId, casaDe(m)) === undefined) continue;
    if (m.kind === "transfer") { usa.add(m.from.id); usa.add(m.to.id); }
    else {
      usa.add(m.accountId);
      if (m.kind === "expense") { usa.add(m.cardId); usa.add(m.categoryId); usa.add(m.instrumentId); }
      else usa.add(m.sourceId);
    }
  }
  const categories = conLosQueUsa(foto.categories, hoy.categories, usa);
  const grupos = new Set(categories.filter((c) => vivo(c) && usa.has(c.id)).map((c) => c.groupId));
  return {
    document: {
      ...foto,
      movements,
      accounts: conLosQueUsa(foto.accounts, hoy.accounts, usa),
      creditCards: conLosQueUsa(creditCards, hoy.creditCards, usa),
      paymentInstruments: conLosQueUsa(foto.paymentInstruments ?? [], hoy.paymentInstruments ?? [], usa),
      incomeSources: conLosQueUsa(foto.incomeSources, hoy.incomeSources, usa),
      categories,
      categoryGroups: conLosQueUsa(foto.categoryGroups, hoy.categoryGroups, grupos)
    },
    conservados: conservados.sort(masNuevoPrimero)
  };
}
