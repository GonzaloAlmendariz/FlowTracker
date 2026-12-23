/* Calendario de gastos: en qué tono va cada día.
 *
 * Tres tonos y nada más: el ojo no distingue diez. Los cortes salen de los
 * propios días —un tercio en cada tono— y se redondean a un monto que se pueda
 * leer en la leyenda. Con el máximo como vara, el día del alquiler dejaba a
 * todos los demás en el tono más claro. */
const NICE = [1, 1.5, 2, 3, 4, 5, 6, 8, 10];

/** El monto redondo más cercano por arriba. */
const niceAbove = (value: number): number => {
  const power = 10 ** Math.floor(Math.log10(value));
  return NICE.map((unit) => unit * power).find((candidate) => candidate >= value - 1e-9) ?? power * 10;
};

/** Hasta dónde llegan el primer y el segundo tono. Nada sin días con gasto. */
export const heatCuts = (days: readonly number[]): [number, number] | undefined => {
  const spent = days.filter((value) => value > 0).sort((a, b) => a - b);
  if (!spent.length) return undefined;
  const at = (share: number) => spent[Math.max(0, Math.ceil(spent.length * share) - 1)];
  const low = niceAbove(at(1 / 3));
  const high = niceAbove(at(2 / 3));
  return [low, high > low ? high : niceAbove(low * 1.01)];
};

export const heatLevel = (value: number, cuts: readonly [number, number] | undefined): 0 | 1 | 2 | 3 =>
  value <= 0 || !cuts ? 0 : value <= cuts[0] ? 1 : value <= cuts[1] ? 2 : 3;
