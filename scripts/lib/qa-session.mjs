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
