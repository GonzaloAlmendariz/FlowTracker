/* El corte entre la puerta y el producto (ADR-0010).
 *
 * Vive por encima de `App` a propósito. Si el corte estuviera dentro, todo el
 * árbol del producto —rutas, store, selectores— se montaría igualmente
 * detrás de la puerta, y «no deberías tener nada al alcance hasta que no te
 * registres» dejaría de ser cierto en el sentido que importa: el de que los
 * datos no se dibujan.
 */

import { lazy, Suspense, useEffect, useSyncExternalStore } from "react";
import { account } from "./account/controller";
import { AccountGate } from "./account/AccountGate";
import { RESET_EVENT, publishAviso, clearInvitationToken, mensajeParaLaPersona, takeInvitationToken, takeResetToken } from "./account/session";

const App = lazy(() => import("./App"));

export function Root() {
  const estado = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);

  /* El tema lo fija `App` desde la preferencia del perfil, pero en la puerta
     todavía no hay perfil que preguntar: sin esto la pantalla de entrada sale
     siempre clara aunque el sistema esté en oscuro. Se sigue al sistema, y
     `App` lo reemplaza en cuanto entra. */
  const anonimo = estado.phase === "anonymous";
  useEffect(() => {
    if (!anonimo) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const aplicar = () => { document.documentElement.dataset.theme = mq.matches ? "dark" : "light"; };
    aplicar();
    mq.addEventListener("change", aplicar);
    return () => mq.removeEventListener("change", aplicar);
  }, [anonimo]);

  /* Abrir el enlace del correo estando dentro: el código sólo lo atiende la
     puerta, así que sin esto se quedaría guardado sin que ninguna pantalla lo
     use y el enlace parecería no hacer nada. Se cierra la sesión y la puerta
     toma el relevo con la pantalla de contraseña nueva. */
  useEffect(() => {
    if (anonimo) return;
    const revisar = () => { if (takeResetToken()) void account.logout(); };
    revisar();
    window.addEventListener(RESET_EVENT, revisar);
    return () => window.removeEventListener(RESET_EVENT, revisar);
  }, [anonimo]);

  /* Un enlace de invitación abierto CON sesión se acepta solo: el código lo
     recogió `captureResetToken` al arrancar y aquí se canjea. Sin sesión no
     se toca — el código espera en `sessionStorage` a que la puerta deje
     entrar, y se canjea en cuanto haya cuenta. */
  useEffect(() => {
    if (anonimo) return;
    let cancelado = false;
    const canjear = () => {
      const codigo = takeInvitationToken();
      if (!codigo) return;
      /* El código se limpia pase lo que pase —si no, un enlace vencido
         reintentaría en bucle en cada render— pero el motivo NO se calla:
         una invitación que falla en silencio deja a alguien esperando un
         espacio que nunca va a aparecer. */
      /* El resultado se DICE en pantalla (lo recoge `App` como aviso): antes
         el éxito era silencioso y el fallo quedaba escrito en Ajustes › Cuenta,
         donde nadie iba a mirar. */
      const avisar = (message: string, tone?: "error", enterProfile?: boolean) => publishAviso({ message, tone, enterProfile });
      void account.acceptInvitation(codigo)
        .then((nombre) => { if (!cancelado) avisar(`Ya formas parte de ${nombre}.`, undefined, true); })
        .catch((causa) => {
          if (cancelado) return;
          const mensaje = mensajeParaLaPersona(causa, "No se pudo aceptar la invitación.");
          account.reportInvitationFailure(mensaje);
          avisar(mensaje, "error");
        })
        .finally(() => clearInvitationToken());
    };
    canjear();
    window.addEventListener(RESET_EVENT, canjear);
    return () => { cancelado = true; window.removeEventListener(RESET_EVENT, canjear); };
  }, [anonimo]);

  if (anonimo) return <AccountGate />;
  /* Con sesión se entra aunque la sincronización todavía no haya terminado o
     haya fallado: la sesión es local y el producto funciona sin red. */
  return <Suspense fallback={null}><App /></Suspense>;
}
