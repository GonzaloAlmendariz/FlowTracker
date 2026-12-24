/* Quién es quién, cuando el libro cruza de un aparato a otro.
 *
 * El libro de la casa nombra a las personas con el identificador del PERFIL
 * LOCAL: los titulares de la cuenta común, quién pagó un gasto, cómo se
 * reparte, el acuerdo de cada quien. Esos identificadores nacieron en un
 * aparato y no significan nada en el otro. El ensayo de dos navegadores lo
 * dijo con todas sus letras al intentar aplicar el documento de Gonzalo en el
 * teléfono de Rocco: «La cuenta "Cuenta común" incluye un titular que no
 * pertenece al perfil compartido».
 *
 * La identidad común existe y es el `personId` del directorio de colaboración,
 * que los dos aparatos comparten desde la invitación. Aquí se traduce en la
 * FRONTERA del sync: al salir, los identificadores locales se vuelven
 * `personId`; al entrar, `personId` vuelve a ser local. El documento guardado
 * en disco no cambia nunca, que es donde ADR-0009 puso el «handle opaco».
 *
 * Lo que no se puede traducir NO se inventa: se deja tal cual y quien lo lee
 * verá una referencia que no reconoce, en vez de una persona equivocada.
 */

import type { Account, LedgerRef, Movement, ProfileDocument } from "../../data/model";

/** Perfil local → persona de la casa. La inversa se deriva. */
export type PersonMap = Record<string, string>;

const invertir = (map: PersonMap): PersonMap => {
  const out: PersonMap = {};
  for (const [local, person] of Object.entries(map)) out[person] = local;
  return out;
};

const traducirCuenta = (account: Account, con: (id: string) => string): Account => {
  if (!account.holderProfileIds?.length) return account;
  return { ...account, holderProfileIds: account.holderProfileIds.map(con) };
};

const traducirMovimiento = (movement: Movement, con: (id: string) => string): Movement => {
  let next = movement;
  if (next.paidBy) next = { ...next, paidBy: con(next.paidBy) };
  if (next.paidWith) next = { ...next, paidWith: { ...next.paidWith, ownerProfileId: con(next.paidWith.ownerProfileId) } };
  if (next.split?.shares) {
    const shares: Record<string, number> = {};
    for (const [id, weight] of Object.entries(next.split.shares)) shares[con(id)] = weight;
    next = { ...next, split: { ...next.split, shares } };
  }
  if (next.kind === "transfer") {
    const pierna = (leg: LedgerRef): LedgerRef => leg.profileId ? { ...leg, profileId: con(leg.profileId) } : leg;
    next = { ...next, from: pierna(next.from), to: pierna(next.to) };
  }
  return next;
};

/** Traduce TODAS las referencias a personas de un documento de la casa.
 *
 *  Una sola función para los dos sentidos: el mapa decide hacia dónde. Tenerla
 *  partida en dos invitaba a que una de las dos olvidara un campo, y la que
 *  olvidara el campo de salida escribiría un identificador local en el relay
 *  para siempre. */
export function translateHouseholdPeople(document: ProfileDocument, map: PersonMap): ProfileDocument {
  const con = (id: string): string => map[id] ?? id;
  return {
    ...document,
    accounts: document.accounts.map((account) => traducirCuenta(account, con)),
    movements: document.movements.map((movement) => traducirMovimiento(movement, con)),
    householdAgreements: (document.householdAgreements ?? []).map((agreement) => ({ ...agreement, profileId: con(agreement.profileId) })),
    /* Quién escribió cada comentario. Sin traducirlo, el comentario de Rocco
       llegaría al teléfono de Gonzalo firmado por nadie que él conozca. */
    movementComments: (document.movementComments ?? []).map((comment) => ({ ...comment, authorProfileId: con(comment.authorProfileId) })),
    refundNotices: (document.refundNotices ?? []).map((notice) => ({ ...notice, fromProfileId: con(notice.fromProfileId), toProfileId: con(notice.toProfileId) })),
    preferences: document.preferences.householdSplitRule
      ? { ...document.preferences, householdSplitRule: document.preferences.householdSplitRule.map((rule) => ({ ...rule, profileId: con(rule.profileId) })) }
      : document.preferences
  };
}

/* Al salir, además de traducir, se quita `paidWith.ref`: es el id de la tarjeta
   o cuenta en el libro PERSONAL de quien pagó, nadie lo lee en la casa y no
   tiene por qué llegar a la pareja (ADR-0009, Y12). */
const sinRefPrivada = (movement: Movement): Movement => {
  if (movement.kind !== "expense" || !movement.paidWith?.ref) return movement;
  const { ref: _privada, ...paidWith } = movement.paidWith;
  return { ...movement, paidWith };
};

export const toPeople = (document: ProfileDocument, map: PersonMap): ProfileDocument => {
  const traducido = translateHouseholdPeople(document, map);
  return { ...traducido, movements: traducido.movements.map(sinRefPrivada) };
};

/** Al entrar, además de traducir hay que sanear.
 *
 *  El primer documento que el anfitrión empuja sale ANTES de conocer a nadie,
 *  así que lleva referencias suyas que aquí no se pueden resolver. Un titular
 *  que este aparato no reconoce no es una persona de esta casa, y dejarlo
 *  pasar hace que la validación rechace la cuenta entera y el sync se pare
 *  para siempre. Se quitan; si no queda ninguno, la cuenta de la casa es de
 *  los miembros de la casa, que es lo que significa ser una cuenta común. */
export function toLocalProfiles(document: ProfileDocument, map: PersonMap, localMembers: string[] = []): ProfileDocument {
  const traducido = translateHouseholdPeople(document, invertir(map));
  const conocidos = new Set(Object.keys(map));
  return {
    ...traducido,
    accounts: traducido.accounts.map((account) => {
      if (!account.holderProfileIds?.length) return account;
      const vivos = account.holderProfileIds.filter((id) => conocidos.has(id));
      return { ...account, holderProfileIds: vivos.length ? vivos : localMembers };
    })
  };
}

/** Empareja a cada persona de la casa con un perfil local, por nombre.
 *
 *  El nombre lo escribió la propia persona al entrar y el del perfil lo
 *  escribió quien lo creó, así que coincidir es lo normal y no coincidir es
 *  información: se devuelve aparte para que la pantalla pregunte en vez de
 *  adivinar. Emparejar por orden, o por «el que sobra», acabaría atribuyéndole
 *  a alguien los gastos del otro. */
export function matchPeopleByName(
  people: { id: string; displayName: string }[],
  profiles: { id: string; name: string }[]
): { map: PersonMap; unmatched: { id: string; displayName: string }[] } {
  const normalizar = (value: string) => value.trim().toLocaleLowerCase("es-PE");
  const map: PersonMap = {};
  const unmatched: { id: string; displayName: string }[] = [];
  const disponibles = [...profiles];
  for (const person of people) {
    const index = disponibles.findIndex((profile) => normalizar(profile.name) === normalizar(person.displayName));
    if (index < 0) { unmatched.push(person); continue; }
    map[disponibles[index].id] = person.id;
    disponibles.splice(index, 1);
  }
  return { map, unmatched };
}
