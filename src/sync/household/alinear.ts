/* El libro personal, al día con lo que la otra persona hizo en la casa.
 *
 * Un gasto que adelantas o un abono vive en dos libros: la casa y el tuyo. En
 * este aparato un borrado o una corrección cambian los dos a la vez. Pero si
 * quien lo borra o lo corrige es la OTRA persona, desde su teléfono sólo puede
 * tocar la casa —tu libro no está allí, y así debe ser—: la casa decía que el
 * gas ya no existía y tu cuenta seguía con esos S/ 70 fuera, para siempre.
 *
 * Aquí tu aparato termina el acto cuando baja la casa: hace en tu libro lo
 * mismo que habrías visto si lo hubieran hecho aquí. Sólo mira piernas tuyas
 * que ya apuntan a esa casa, y nunca inventa una que no estaba. */
import type { ExpenseMovement, Movement, ProfileDocument } from "../../data/model";
import { conCambios, copiarCampos, marcaDeCampo, marcasDe } from "../camposMarcados";

export interface CambioDeLaCasa {
  tipo: "borrado" | "repuesto" | "corregido" | "devuelto";
  etiqueta: string;
  antesMinor: number;
  ahoraMinor: number;
  currency: string;
}

/** La moneda de un movimiento es la de la cuenta o tarjeta que toca. */
function monedaDe(doc: ProfileDocument, m: Movement): string {
  if (m.kind === "expense" && m.cardId) return m.cardCurrency ?? doc.creditCards.find((c) => c.id === m.cardId)?.currency ?? "PEN";
  const cuenta = m.kind === "transfer" ? [m.from.id, m.to.id] : [m.accountId];
  return doc.accounts.find((a) => cuenta.includes(a.id))?.currency ?? "PEN";
}

const vivo = (m: { deletedAt?: number }) => m.deletedAt == null;

/** ¿Esta pierna del libro personal es la mitad de un acto de esa casa? */
const apuntaALaCasa = (m: Movement, casaId: string): boolean =>
  m.kind === "transfer" ? m.from.profileId === casaId || m.to.profileId === casaId
    : m.kind === "expense" && (m.advanceFor === casaId || m.forHousehold?.profileId === casaId);

/** Un gasto tuyo pasó a la casa en un aparato y en otro se le registró un
 *  reembolso: al juntarse vuelve a tu libro (`reparar.ts`), y con la casa contaría
 *  dos veces. Un gasto con reembolso no puede pasar a la casa, así que sale de ella. */
export function gastosQueVuelven(personal: ProfileDocument, casa: ProfileDocument): { personal: ProfileDocument; casa: ProfileDocument; cambios: CambioDeLaCasa[] } | undefined {
  const aqui = new Set(personal.movements.filter(vivo).map((m) => m.id));
  const enLaCasa = new Set(casa.movements.filter(vivo).map((m) => m.linkId));
  const piernas = personal.movements.filter((m) => vivo(m) && m.linkId && enLaCasa.has(m.linkId) && apuntaALaCasa(m, casa.profileId) && m.insteadOf?.some((id) => aqui.has(id)));
  if (!piernas.length) return undefined;
  const actos = new Set(piernas.map((m) => m.linkId));
  const sinEllos = (doc: ProfileDocument): ProfileDocument => ({ ...doc, movements: doc.movements.map((m) =>
    vivo(m) && m.linkId && actos.has(m.linkId) ? conCambios(m, { deletedAt: m.updatedAt + 1 }, m.updatedAt + 1) : m) });
  return {
    personal: sinEllos(personal), casa: sinEllos(casa),
    cambios: piernas.map((m) => ({ tipo: "devuelto", etiqueta: m.note?.trim() || m.forHousehold?.categoryLabel || "un gasto", antesMinor: m.amountMinor, ahoraMinor: m.amountMinor, currency: monedaDe(personal, m) }))
  };
}

export function alinearConLaCasa(personal: ProfileDocument, casa: ProfileDocument): { document: ProfileDocument; cambios: CambioDeLaCasa[] } {
  const actos = new Map<string, Movement[]>();
  for (const m of casa.movements) if (m.linkId) actos.set(m.linkId, [...(actos.get(m.linkId) ?? []), m]);

  const cambios: CambioDeLaCasa[] = [];
  const movements = personal.movements.map((mio): Movement => {
    if (!mio.linkId || !apuntaALaCasa(mio, casa.profileId)) return mio;
    const acto = actos.get(mio.linkId);
    if (!acto) return mio; // La casa no lo conoce: no hay nada que decir de él.
    const vivas = acto.filter(vivo);
    const currency = monedaDe(personal, mio);
    const etiqueta = mio.note?.trim() || mio.forHousehold?.categoryLabel || "un gasto";

    if (!vivas.length) {
      if (!vivo(mio)) return mio;
      /* Sólo una reposición mía posterior al borrado lo mantiene. Que el
         registro sea más nuevo no alcanza: refrescar el nombre de su categoría
         también lo es, y el gasto borrado seguía bajando mi saldo. */
      const mias = marcasDe(mio);
      const borrado = Math.max(...acto.map((m) => marcaDeCampo(m, "deletedAt")));
      if ((mias ? mias.deletedAt ?? 0 : mio.updatedAt) > borrado) return mio;
      cambios.push({ tipo: "borrado", etiqueta, antesMinor: mio.amountMinor, ahoraMinor: 0, currency });
      return copiarCampos(mio, { deletedAt: borrado }, () => borrado);
    }
    /* La casa lo tiene vivo con algo más nuevo que mi borrado: alguien lo
       repuso. Con mi borrado más nuevo, lo que falta es que llegue a la casa. */
    let siguiente = mio;
    if (!vivo(mio)) {
      /* La misma marca con que la casa decidió que sigue vivo: al restaurar un respaldo
         completo es la de todo el registro, no una propia de la eliminación. */
      const repuesto = Math.max(...vivas.map((m) => marcaDeCampo(m, "deletedAt")));
      if (repuesto <= marcaDeCampo(mio, "deletedAt")) return mio;
      siguiente = copiarCampos(mio, { deletedAt: undefined }, () => repuesto);
      cambios.push({ tipo: "repuesto", etiqueta, antesMinor: 0, ahoraMinor: mio.amountMinor, currency });
    }

    const fuente = vivas.find((m): m is ExpenseMovement => m.kind === "expense") ?? vivas[0];
    /* Sólo lo que la casa EDITÓ con marca propia. Una diferencia sin marca es
       de antes de que existieran, y reescribir en silencio un saldo viejo no es
       decisión de una sincronización. */
    const editado = (campo: "amountMinor" | "date" | "note" | "time") =>
      fuente.fieldUpdatedAt?.[campo] != null && fuente.fieldUpdatedAt[campo] > marcaDeCampo(siguiente, campo);
    const nuevo: Partial<ExpenseMovement> = {};
    const enCuotas = siguiente.kind === "expense" && Boolean(siguiente.installments);
    if (editado("amountMinor") && fuente.amountMinor !== siguiente.amountMinor && !enCuotas) nuevo.amountMinor = fuente.amountMinor;
    if (editado("date") && fuente.date !== siguiente.date && !enCuotas) nuevo.date = fuente.date;
    if (editado("note") && (fuente.note ?? "") !== (siguiente.note ?? "")) nuevo.note = fuente.note;
    if (siguiente.kind === "expense" && fuente.kind === "expense" && editado("time") && fuente.time !== siguiente.time) nuevo.time = fuente.time;
    if (!Object.keys(nuevo).length) return siguiente;
    if (nuevo.amountMinor != null) cambios.push({ tipo: "corregido", etiqueta, antesMinor: siguiente.amountMinor, ahoraMinor: nuevo.amountMinor, currency });
    return copiarCampos(siguiente, nuevo as Partial<Movement>, (campo) => marcaDeCampo(fuente, campo));
  });

  /* Las cuotas que ya venían en la tarjeta y se declararon de la casa: si la
     casa las borró, dejan de estar «declaradas» y se pueden volver a llevar. */
  const creditCards = personal.creditCards.map((tarjeta) => {
    const planes = tarjeta.openingInstallments;
    if (!planes?.some((plan) => plan.forHousehold?.profileId === casa.profileId)) return tarjeta;
    let ultima = 0;
    const siguientes = planes.map((plan) => {
      const acto = plan.forHousehold?.profileId === casa.profileId ? actos.get(plan.forHousehold.linkId) : undefined;
      if (!acto || acto.some(vivo)) return plan;
      ultima = Math.max(ultima, ...acto.map((m) => m.updatedAt));
      const { forHousehold: _deLaCasa, ...suelto } = plan;
      return suelto;
    });
    return ultima ? { ...tarjeta, openingInstallments: siguientes, updatedAt: Math.max(tarjeta.updatedAt, ultima) + 1 } : tarjeta;
  });

  const tocado = movements.some((m, i) => m !== personal.movements[i]) || creditCards.some((c, i) => c !== personal.creditCards[i]);
  return tocado ? { document: { ...personal, movements, creditCards }, cambios } : { document: personal, cambios: [] };
}
