/* La sesión que deja pasar la puerta (ADR-0010).
 *
 * Desde que entrar es requisito, un navegador sin sesión no monta NADA de la
 * app: los gates no medirían una pantalla vacía, medirían la puerta. Así que
 * la sesión se siembra igual que se siembran los datos, y por la misma vía:
 * `localStorage`, antes del primer `goto`.
 *
 * El token es deliberadamente inválido. Con él la app abre —la puerta sólo
 * mira la sesión local, que es lo que permite usarla sin señal— y la
 * sincronización falla, que es exactamente lo que debe pasar sin un relay
 * detrás. Un token que funcionara escondería el caso sin red.
 *
 * Va por CONTEXTO y no por página: un script con varios contextos
 * (escritorio, teléfono, movimiento reducido) los necesita todos, y olvidar
 * uno se manifiesta como un timeout esperando un botón que nunca aparece.
 */
export const sembrarSesion = (context) => context.addInitScript(() => {
  try {
    localStorage.setItem("flowtracker.v3.account", JSON.stringify({
      token: "qa-local", email: "qa@flowtracker.test", expiresAt: Date.now() + 86_400_000
    }));
  } catch { /* sin localStorage no hay nada que sembrar; la puerta lo dirá */ }
});

/* Ajustes › Respaldo pliega «Conectar con un código» para quien entró con su
 * cuenta y todavía no conectó nada así. Los e2e de los códigos lo abren igual
 * que una persona: tocándolo. */
export const abrirConexionPorCodigo = async (page) => {
  const pliegue = page.locator(".pliegue-ajuste");
  await pliegue.waitFor();
  if (await pliegue.getAttribute("open") === null) await pliegue.locator("summary").first().click();
};

/* La fecha del gate (2026-10-03).
 *
 * Las semillas se escriben relativas a HOY: la demo pone «Café camino al
 * trabajo» quince días atrás, y la casa siembra sus adelantos los días 8 y 12
 * «de este mes». Un 3 de octubre el café cae en el ciclo anterior —la búsqueda
 * mira el ciclo— y los adelantos todavía no ocurrieron, así que dos gates
 * fallaban del 1 al 15 de cada mes y pasaban el resto: verdes o rojos según el
 * calendario, no según el código.
 *
 * Fijar el DÍA del navegador vuelve las semillas una sola, todo el mes. Sólo
 * se corre `Date` hacia esa fecha, y sigue andando a su ritmo: el reloj falso
 * de Playwright —congelado (`setFixedTime`) o andando (`install` + `resume`)—
 * dejaba colgada la salida de las hojas, y tras «Atrás» el velo se quedaba
 * tapando la pantalla. Temporizadores, `performance` y animaciones son los
 * de verdad. `QA_FECHA` la cambia para probar otro día sin tocar el script.
 *
 * Va ANTES de `sembrarSesion`: la sesión vence a un día de su `Date.now()`, y
 * sembrada con la hora real la app ya la veía vencida en la fecha fijada. */
export const FECHA_QA = "2026-10-22T15:00:00-05:00";
export const fijarFecha = (context, fecha = process.env.QA_FECHA || FECHA_QA) => context.addInitScript((objetivo) => {
  const Real = Date;
  const desfase = objetivo - Real.now();
  class Corrida extends Real {
    constructor(...args) { if (args.length === 0) super(Real.now() + desfase); else super(...args); }
    static now() { return Real.now() + desfase; }
  }
  globalThis.Date = Corrida;
}, new Date(fecha).getTime());
