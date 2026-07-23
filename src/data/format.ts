// Localized date labels (C2 · date-fns + es locale). Dates are built at LOCAL NOON
// (dates.ts convention) so a label never slips a day under the UTC-5 offset. Centralises
// the human-facing month/day strings the UI showed via hand-kept Spanish arrays.

import { format } from "date-fns";
import { es } from "date-fns/locale";
import { localNoon } from "./dates";

const monthNoon = (monthKey: string) => localNoon(`${monthKey}-01`);

export const monthLabelLong = (monthKey: string) => format(monthNoon(monthKey), "LLLL yyyy", { locale: es });
export const monthLabelShort = (monthKey: string) => format(monthNoon(monthKey), "LLL", { locale: es });
export const dayMonthLabel = (iso: string) => format(localNoon(iso), "d MMM", { locale: es });
export const dateLong = (iso: string) => format(localNoon(iso), "d 'de' MMMM 'de' yyyy", { locale: es });
