/* Qué pasaría al volver el perfil a una copia anterior: qué movimientos
 * vuelven, cuáles se quitan y cuáles cambian. Es la misma cuenta que hace
 * `invertirHacia` al escribir, contada para que la persona la lea antes. */
import { SYNC_ARRAYS, type Movement, type ProfileDocument, type SyncArrayKey, type Versioned } from "../data/model";

export interface DayChanges {
  /** Hoy no están y ese día sí. */
  vuelven: Movement[];
  /** Hoy están y ese día no. */
  seQuitan: Movement[];
  /** Están en los dos, con otro contenido. */
  cambian: Array<{ antes: Movement; ahora: Movement }>;
  /** Lo demás que también vuelve a ese día, dicho en palabras. */
  otros: string[];
}

/** Marcas de guardado: cambian sin que cambie nada que la persona vea. */
const MARCAS = new Set(["updatedAt", "createdAt", "fieldUpdatedAt", "bornAt", "deletedAt"]);

/** El contenido en un orden fijo de claves, sin marcas ni ausentes. */
export const contenido = (valor: unknown): string => JSON.stringify(valor, (clave, v: unknown) => {
  if (MARCAS.has(clave)) return undefined;
  if (v && typeof v === "object" && !Array.isArray(v)) return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)));
  return v;
});

const NOMBRES: Record<Exclude<SyncArrayKey, "movements">, string> = {
  accounts: "cuentas",
  creditCards: "tarjetas",
  loans: "préstamos",
  paymentInstruments: "medios de pago",
  savingsGoals: "ahorro",
  savingsAllocations: "ahorro",
  incomeSources: "categorías",
  categories: "categorías",
  categoryGroups: "categorías",
  recurringRules: "fijos",
  householdPlan: "presupuesto de la casa",
  householdAgreements: "acuerdos de la casa",
  categoryRules: "reglas automáticas",
  assets: "inversiones y bienes",
  movementComments: "comentarios",
  refundNotices: "avisos de devolución",
  juntas: "juntas"
};

const vivos = <T extends Versioned>(lista: readonly T[] | undefined) => new Map((lista ?? []).filter((r) => r.deletedAt == null).map((r) => [r.id, r]));
export const masNuevoPrimero = (a: Movement, b: Movement) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt;

export function dayChanges(ahora: ProfileDocument, antes: ProfileDocument): DayChanges {
  const hoy = vivos(ahora.movements);
  const eseDia = vivos(antes.movements);
  const cambian: DayChanges["cambian"] = [];
  for (const [id, previo] of eseDia) {
    const actual = hoy.get(id);
    if (actual && contenido(actual) !== contenido(previo)) cambian.push({ antes: previo, ahora: actual });
  }
  const otros = new Set<string>();
  for (const clave of SYNC_ARRAYS) {
    if (clave === "movements") continue;
    const a = vivos(ahora[clave] as Versioned[]);
    const b = vivos(antes[clave] as Versioned[]);
    if (a.size !== b.size || [...b].some(([id, r]) => contenido(a.get(id) ?? null) !== contenido(r))) otros.add(NOMBRES[clave]);
  }
  if (contenido(ahora.preferences) !== contenido(antes.preferences)) otros.add("ajustes del perfil");
  return {
    vuelven: [...eseDia.values()].filter((m) => !hoy.has(m.id)).sort(masNuevoPrimero),
    seQuitan: [...hoy.values()].filter((m) => !eseDia.has(m.id)).sort(masNuevoPrimero),
    cambian: cambian.sort((x, y) => masNuevoPrimero(x.antes, y.antes)),
    otros: [...otros]
  };
}

export const sinCambios = (c: DayChanges): boolean => !c.vuelven.length && !c.seQuitan.length && !c.cambian.length && !c.otros.length;
