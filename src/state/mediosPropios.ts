/* Los medios de quien registra, ofrecidos en «Pagado con» desde la casa (CAS-71).
 *
 * El libro de la casa nunca nombra una cuenta ni una tarjeta de nadie, así que
 * estas opciones salen del libro personal de ESTE aparato y se guardan allí
 * (`addHouseholdAdvance`). Llevan su propio prefijo porque los dos libros
 * pueden tener el mismo id de fábrica. */
import type { ProfileDocument } from "../data/model";
import { frequentPaymentKeys, type InstrumentOption } from "./paymentChoices";
import { accountOptions, cardOptions, instrumentOptions, type LedgerOption } from "./display";

const PREFIJO = "mio:";
export const esMedioPropio = (id: string | undefined): boolean => Boolean(id?.startsWith(PREFIJO));
export const idDelMedioPropio = (id: string): string => (esMedioPropio(id) ? id.slice(PREFIJO.length) : id);

export interface MediosPropios { accounts: LedgerOption[]; cards: LedgerOption[]; instruments: InstrumentOption[]; frequent: string[] }

/** Sólo los que están en la moneda de la casa: un gasto suyo no se guarda en otra. */
export const mediosPropios = (book: ProfileDocument, owner: string, currency: string, since: string): MediosPropios => {
  const accounts = accountOptions(book).filter((option) => option.currency === currency);
  const ids = new Set(accounts.map((option) => option.id));
  return {
    // «Cuenta sueldo · BCP» pasa a «Cuenta sueldo · De Ana, BCP»: el dueño va con el banco.
    accounts: accounts.map((option) => {
      const [name, ...bank] = option.name.split(" · ");
      return { ...option, id: PREFIJO + option.id, name: `${name} · ${[`De ${owner}`, ...bank].join(", ")}` };
    }),
    cards: cardOptions(book).filter((option) => option.currency === currency).map((option) => ({ ...option, id: PREFIJO + option.id, name: `${option.name} · De ${owner}, crédito` })),
    instruments: instrumentOptions(book).filter((option) => option.accountId && ids.has(option.accountId))
      .map((option) => ({ ...option, value: PREFIJO + option.value, label: `${option.label} · De ${owner}`, accountId: PREFIJO + option.accountId })),
    frequent: frequentPaymentKeys(book.movements, "expense", since).map((key) => key.replace(":", `:${PREFIJO}`))
  };
};
