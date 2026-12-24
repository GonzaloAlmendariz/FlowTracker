// Localized date labels (Intl). Dates are built at LOCAL NOON
// (dates.ts convention) so a label never slips a day under the UTC-5 offset. Centralises
// the human-facing month/day strings the UI showed via hand-kept Spanish arrays.

import { financialMonthRange, localNoon, todayISO } from "./dates";
import { NO_FIGURE } from "./money";

/** La fecha que no se puede afirmar, con el mismo guión que el dinero.
 *
 *  Un movimiento guardado sin fecha hacía lanzar a `DateTimeFormat` DURANTE el
 *  render, y React desmonta el árbol: las doce rutas en blanco por un campo
 *  (medido el 2026-09-20). El `ErrorBoundary` ya impide la catástrofe; esto
 *  impide llegar hasta él por algo que se puede decir con un guión. */
export const NO_DATE = "—";

const conFecha = (iso: string, escribir: (fecha: Date) => string): string => {
  const fecha = localNoon(iso);
  return Number.isNaN(fecha.getTime()) ? NO_DATE : escribir(fecha);
};

/* Mes largo y fecha larga con `Intl`, en peruano: «setiembre 2026», «5 de setiembre
   de 2026». Con «es» salía «septiembre», y en la misma pantalla se leían las dos
   formas junto a «5 set.». */
const mesLargo = new Intl.DateTimeFormat("es-PE", { month: "long" });
const fechaLarga = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "long", year: "numeric" });
export const monthLabelLong = (monthKey: string) => conFecha(`${monthKey}-01`, (d) => `${enMinuscula(mesLargo.format(d))} ${d.getFullYear()}`);
/** Sólo el nombre del mes, para cuando el año ya se entiende. En peruano
 *  («setiembre»), porque se lee junto a fechas cortas que dicen «30 set.». */
export const monthName = (monthKey: string) => conFecha(`${monthKey}-01`, (d) => enMinuscula(mesLargo.format(d)));
/* El mes abreviado, en peruano.
 *
 * `date-fns` con la locale `es` abrevia setiembre como «sep», que es la forma
 * de España; el propio `Intl` con `es-PE` escribe «set.», que es la de acá. La
 * app usaba las dos a la vez y el MISMO vencimiento se leía «venció el 20
 * sep» en Hogar › Resumen y «venció el 20 set.» en Hogar › Acuerdos, dos
 * paneles del mismo dominio. Manda la del país del producto. */
const mesCortoPE = new Intl.DateTimeFormat("es-PE", { month: "short" });
const diaYMesPE = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short" });
/* `Intl` devuelve «Set.» con mayúscula inicial; en medio de una frase y en el
   eje de un gráfico va en minúscula. El punto se conserva: es la abreviatura
   de acá, y quitarlo sería inventar una tercera forma. */
const enMinuscula = (texto: string) => texto.charAt(0).toLocaleLowerCase("es-PE") + texto.slice(1);
/** Un nombre con artículo dentro de una frase: «Aporte a la casa», no «a La casa». */
export const enFrase = (nombre: string) => /^(La|El|Los|Las)\s/.test(nombre) ? enMinuscula(nombre) : nombre;
export const monthLabelShort = (monthKey: string) => conFecha(`${monthKey}-01`, (d) => enMinuscula(mesCortoPE.format(d)));
export const dayMonthLabel = (iso: string) => conFecha(iso, (d) => enMinuscula(diaYMesPE.format(d)));
/** La fecha que cierra una oración: «3 dic.» más el punto final decía «3 dic..». */
export const sinPuntoFinal = (texto: string) => texto.replace(/\.$/, "");
/* Un día y un mes, MÁS EL AÑO cuando no es el de hoy.
 *
 * «Próxima: 1 feb.» para una regla anual cuya siguiente fecha cae en 2027
 * se lee como el febrero que ya pasó. Una fecha corta sólo es suficiente
 * dentro del mismo año; fuera de él le falta el dato que la ubica. */
const diaMesAnioPE = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short", year: "numeric" });
export const dayMonthMaybeYear = (iso: string, today = todayISO()): string =>
  conFecha(iso, (d) => enMinuscula(iso.slice(0, 4) === today.slice(0, 4) ? diaYMesPE.format(d) : diaMesAnioPE.format(d)));

/** «21 ene.» no se parte entre dos renglones: el día y su mes quedan unidos dentro de una frase. */
export const fechasEnteras = (texto: string): string =>
  texto.replace(/(\d{1,2}) (?=(?:ene|feb|mar|abr|may|jun|jul|ago|set|oct|nov|dic)\b)/g, "$1\u00a0");

export const dateLong = (iso: string) => conFecha(iso, (d) => fechaLarga.format(d));

/** Los seis sitios que formatean con un `Intl.DateTimeFormat` propio pasan por
 *  aquí para que una fecha ausente no los tumbe tampoco a ellos. */
export const withDate = (formatter: Intl.DateTimeFormat, iso: string): string =>
  conFecha(iso, (d) => formatter.format(d));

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

/* Los NOMBRES de lo que se cuenta, en lugar de ejemplos inventados.
 *
 * Tres casillas de conteo —fuentes de ingreso, medios de pago, préstamos—
 * llevaban debajo una lista de ejemplos hipotéticos: «Sueldo, freelance,
 * extras…», «Billeteras, transferencias, efectivo…», «Vehicular,
 * hipotecario, personal…». Con dos fuentes declaradas, la casilla decía «2»
 * y justo debajo nombraba tres cosas que no eran las suyas: la línea tenía
 * forma de dato y era decorado. El renglón que acompaña a un conteo puede
 * decir QUÉ se contó, y es lo único que ese conteo no dice por sí solo.
 *
 * Se nombran hasta tres y el resto se resume: una casilla no es una lista,
 * y con diez medios declarados la línea no puede crecer sin fin. */
export const namesOfCounted = (names: string[], whenEmpty: string): string => {
  const named = names.map((name) => name.trim()).filter(Boolean);
  if (!named.length) return whenEmpty;
  const shown = named.slice(0, 3).join(" · ");
  return named.length > 3 ? `${shown} · +${named.length - 3} más` : shown;
};

/* La PARTE de un total, redondeada sin afirmar un absoluto.
 *
 * Con siete meses cerrados de gasto, la composición del año imprimía
 * «Transporte · S/ 6.70 · 0%»: una categoría con gasto declarada como cero
 * por ciento, con su propio monto impreso al lado contradiciéndola. Y las
 * cuatro partes sumaban 99 %. El otro extremo es igual de falso: una parte de
 * 99,6 % se imprime «100%» y convierte a la categoría en el gasto entero
 * aunque debajo haya otras tres listadas.
 *
 * «Cero» y «cien» no son cifras redondeadas, son afirmaciones: nada y todo.
 * El redondeo no tiene permiso para hacerlas cuando el valor no las cumple.
 * En esos dos bordes la etiqueta lleva el signo de desigualdad, que es
 * exactamente lo que se sabe. En el resto del recorrido redondear es correcto
 * y se redondea. */
export const sharePercentLabel = (sharePercent: number): string => {
  if (!Number.isFinite(sharePercent)) return NO_FIGURE;
  const rounded = Math.round(sharePercent);
  if (rounded === 0 && sharePercent !== 0) return sharePercent > 0 ? "<1%" : ">-1%";
  if (rounded === 100 && sharePercent < 100) return ">99%";
  if (rounded === -100 && sharePercent > -100) return "<-99%";
  return `${rounded}%`;
};
