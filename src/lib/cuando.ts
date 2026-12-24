/* Un momento pasado, dicho como se dice hablando: «Hace 5 horas», «Ayer»,
 * «Hace 3 días», «21 de noviembre». Lo usan los aparatos conectados, el estado
 * de la cuenta y las fotos. */
const DIA = 86_400_000;
const inicioDelDia = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);

/** Días de calendario entre los dos momentos: anoche a las 11 fue ayer. */
export const diasDesde = (ms: number, ahora = Date.now()) => Math.max(0, Math.round((inicioDelDia(ahora) - inicioDelDia(ms)) / DIA));

export const fechaLarga = (ms: number, ahora = Date.now()) => new Date(ms).toLocaleDateString("es-PE", {
  day: "numeric", month: "long", ...(new Date(ms).getFullYear() === new Date(ahora).getFullYear() ? {} : { year: "numeric" })
});

export function haceCuanto(ms: number, ahora = Date.now()): string {
  const horas = Math.floor((ahora - ms) / 3_600_000);
  if (horas < 1) return "Hace menos de una hora";
  const dias = diasDesde(ms, ahora);
  if (dias === 0) return horas === 1 ? "Hace 1 hora" : `Hace ${horas} horas`;
  if (dias === 1) return "Ayer";
  if (dias < 7) return `Hace ${dias} días`;
  return fechaLarga(ms, ahora);
}

/** «12:04 p. m.», sin que la hora se parta en dos renglones. */
export const horaDe = (ms: number): string => new Date(ms).toLocaleTimeString("es-PE", { hour: "numeric", minute: "2-digit" }).replace(/\s/g, "\u00a0");

/** Con la hora: «hoy, 6:40 a. m.», «ayer, 9:12 p. m.», «3 de diciembre, 8:00 a. m.». */
export function diaYHora(ms: number, ahora = Date.now()): string {
  const hora = horaDe(ms);
  const dias = diasDesde(ms, ahora);
  return `${dias === 0 ? "hoy" : dias === 1 ? "ayer" : fechaLarga(ms, ahora)}, ${hora}`;
}
