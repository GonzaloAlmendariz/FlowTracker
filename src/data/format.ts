// Localized date labels (C2 · date-fns + es locale). Dates are built at LOCAL NOON
// (dates.ts convention) so a label never slips a day under the UTC-5 offset. Centralises
// the human-facing month/day strings the UI showed via hand-kept Spanish arrays.

import { format } from "date-fns";
import { es } from "date-fns/locale";
import { financialMonthRange, localNoon } from "./dates";

const monthNoon = (monthKey: string) => localNoon(`${monthKey}-01`);

export const monthLabelLong = (monthKey: string) => format(monthNoon(monthKey), "LLLL yyyy", { locale: es });
export const monthLabelShort = (monthKey: string) => format(monthNoon(monthKey), "LLL", { locale: es });
export const dayMonthLabel = (iso: string) => format(localNoon(iso), "d MMM", { locale: es });
export const dateLong = (iso: string) => format(localNoon(iso), "d 'de' MMMM 'de' yyyy", { locale: es });

/** El rango real de un ciclo financiero: «26 set – 25 oct».
 *
 *  `financialMonthRange` etiqueta el ciclo por el mes en que TERMINA, así que
 *  con un inicio el 26 la app decía «octubre» a secas para algo que empieza en
 *  setiembre. Es cierto y es engañoso a la vez; el rango no deja lugar a duda.
 *  Con inicio el 1 no hay nada que aclarar y devuelve el nombre del mes. */
export const financialMonthLabel = (monthKey: string, startDay: number): string => {
  if ((startDay ?? 1) === 1) return monthLabelLong(monthKey);
  const range = financialMonthRange(monthKey, startDay);
  return `${dayMonthLabel(range.startDate)} – ${dayMonthLabel(range.endDate)}`;
};
