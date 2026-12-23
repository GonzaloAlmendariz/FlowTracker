/* El corte entre la puerta y el producto (ADR-0010).
 *
 * Vive por encima de `App` a propósito. Si el corte estuviera dentro, todo el
 * árbol del producto —rutas, store, selectores— se montaría igualmente
 * detrás de la puerta, y «no deberías tener nada al alcance hasta que no te
 * registres» dejaría de ser cierto en el sentido que importa: el de que los
 * datos no se dibujan.
 */

import { lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { account } from "./account/controller";
import { AccountGate } from "./account/AccountGate";
import { InvitationPrompt } from "./account/InvitationPrompt";
import { canjearInvitacion, responderRecibida } from "./account/invitationFlow";
import { dejarParaLuego, invitacionPorPreguntar, invitacionesParaLuego } from "./account/received";
import { Apertura } from "./components/Apertura";
import { useSalida } from "./lib/salida";
import { CasaSoloAqui } from "./account/localWipe";
import { RESET_EVENT, publishAviso, clearInvitationToken, mensajeParaLaPersona, previewInvitation, takeInvitationToken, takeResetToken, type VistaInvitacion } from "./account/session";

const App = lazy(() => import("./App"));

/** Al volver a la app, cada cuánto se pregunta si llegó una invitación. */
const CADA_CUANTO_BUSCAR = 5 * 60_000;

export function Root() {
  const estado = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);

  /* El tema lo fija `App` desde la preferencia del perfil, pero en la puerta
     todavía no hay perfil que preguntar: sin esto la pantalla de entrada sale
     siempre clara aunque el sistema esté en oscuro. Se sigue al sistema, y
     `App` lo reemplaza en cuanto entra. */
  const anonimo = estado.phase === "anonymous";
  useEffect(() => {
    /* Con sesión y sin tema todavía (la app no llegó a cargar), la pregunta de
       la invitación salía clara sobre la carga oscura: se fija una vez. */
    if (!anonimo && document.documentElement.dataset.theme) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const aplicar = () => { document.documentElement.dataset.theme = mq.matches ? "dark" : "light";
      /* Y la franja de la barra de estado, que si no queda de otro color. */
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", mq.matches ? "#0C0C0B" : "#E7E5E0"); };
    aplicar();
    if (!anonimo) return;
    mq.addEventListener("change", aplicar);
    return () => mq.removeEventListener("change", aplicar);
  }, [anonimo]);

  /* Abrir el enlace del correo estando dentro: el código sólo lo atiende la
     puerta, así que sin esto se quedaría guardado sin que ninguna pantalla lo
     use y el enlace parecería no hacer nada. Se cierra la sesión y la puerta
     toma el relevo con la pantalla de contraseña nueva. */
  useEffect(() => {
    if (anonimo) return;
    const revisar = () => {
      if (!takeResetToken()) return;
      /* Cerrar sesión ahora borra lo local; con cambios sin subir no se pierde
         nada en silencio: se avisa y el enlace sigue sirviendo después. Las
         fotos de los vouchers se quedan: es la misma persona y va a volver a
         entrar ahora mismo. */
      void account.logout({ fotos: "conservar" }).catch((causa) => publishAviso({
        message: causa instanceof CasaSoloAqui ? causa.message : "Tienes cambios sin subir a tu cuenta. Conéctate, espera a que suban y vuelve a abrir el enlace del correo.",
        tone: "error"
      }));
    };
    revisar();
    window.addEventListener(RESET_EVENT, revisar);
    return () => window.removeEventListener(RESET_EVENT, revisar);
  }, [anonimo]);

  /* Un enlace de invitación abierto CON sesión se canjea aquí, pero ya no
     solo: primero se ve quién invita y a qué, y se pregunta. Sin sesión no se
     toca — el código espera en `sessionStorage` a que la puerta deje entrar
     (y la puerta ya le muestra la invitación antes de entrar). */
  /* Quien abrió el enlace SIN sesión ya vio la invitación en la puerta
     («Gonzalo te invitó a Hogar») y entró por ella: eso es el sí, y
     preguntarle otra vez sería ruido. */
  const pasoPorLaPuerta = useRef(anonimo);
  if (anonimo) pasoPorLaPuerta.current = true;
  const [pregunta, setPregunta] = useState<{ vista: VistaInvitacion; responder: (acepta: boolean) => void } | null>(null);
  /* La pregunta se apaga al responderla en vez de cortarse. */
  const salidaPregunta = useSalida(pregunta);
  const responder = useCallback((acepta: boolean) => {
    setPregunta((actual) => { actual?.responder(acepta); return null; });
  }, []);
  useEffect(() => {
    if (anonimo) return;
    let cancelado = false;
    const canjear = () => {
      const codigo = takeInvitationToken();
      if (!codigo) return;
      /* El resultado se DICE en pantalla (lo recoge `App` como aviso), y el
         fallo también: una invitación que falla en silencio deja a alguien
         esperando un espacio que nunca va a aparecer. */
      void canjearInvitacion(codigo, {
        ver: previewInvitation,
        confirmar: (vista) => new Promise<boolean>((resolve) => {
          if (cancelado) { resolve(false); return; }
          if (pasoPorLaPuerta.current) { resolve(true); return; }
          setPregunta({ vista, responder: resolve });
        }),
        aceptar: (c) => account.acceptInvitation(c),
        avisar: (message, tone, enterProfile) => { if (!cancelado) publishAviso({ message, tone, enterProfile }); },
        fallo: (causa) => {
          const mensaje = mensajeParaLaPersona(causa, "No se pudo aceptar la invitación.");
          account.reportInvitationFailure(mensaje);
          return mensaje;
        },
        limpiar: clearInvitationToken
      });
    };
    canjear();
    window.addEventListener(RESET_EVENT, canjear);
    return () => { cancelado = true; window.removeEventListener(RESET_EVENT, canjear); };
  }, [anonimo]);

  /* Y las que esperan en el servidor a este correo: quien abrió el enlace en
     Safari y entró por la app instalada nunca le trajo el código. Se mira tras
     la primera sincronización y al volver a la app, sin tapar otra ventana
     abierta. Si falla, no se dice nada: siguen en Ajustes › Perfiles. */
  const alDia = estado.lastSyncedAt != null;
  useEffect(() => {
    if (anonimo || !alDia) return;
    let cancelado = false;
    let mirando = false;
    let ultima = 0;
    let espera: ReturnType<typeof setTimeout> | undefined;
    const tapada = () => Boolean(document.querySelector('[aria-modal="true"]'));
    /* Con otra ventana abierta no se pregunta encima: se vuelve a mirar luego. */
    const masTarde = () => { clearTimeout(espera); espera = setTimeout(() => { ultima = 0; void mirar(); }, 20_000); };
    const mirar = async () => {
      if (cancelado || mirando || Date.now() - ultima < CADA_CUANTO_BUSCAR || takeInvitationToken()) return;
      if (tapada()) { masTarde(); return; }
      mirando = true;
      ultima = Date.now();
      try {
        const inv = invitacionPorPreguntar(await account.receivedInvitations().catch(() => []), invitacionesParaLuego());
        if (!inv || cancelado) return;
        // Entre pedirla y recibirla se pudo abrir el formulario de un gasto.
        if (tapada()) { masTarde(); return; }
        await responderRecibida(inv, {
          confirmar: (vista) => new Promise<boolean>((resolve) => { if (cancelado) resolve(false); else setPregunta({ vista, responder: resolve }); }),
          aceptar: () => account.acceptInvitation({ id: inv.id }),
          luego: () => { if (!cancelado) dejarParaLuego(inv.id); },
          avisar: (message, tone, enterProfile) => { if (!cancelado) publishAviso({ message, tone, enterProfile }); },
          fallo: (causa) => mensajeParaLaPersona(causa, "No se pudo aceptar la invitación.")
        });
      } finally { mirando = false; }
    };
    const alVolver = () => { if (document.visibilityState === "visible") void mirar(); };
    void mirar();
    document.addEventListener("visibilitychange", alVolver);
    return () => { cancelado = true; clearTimeout(espera); document.removeEventListener("visibilitychange", alVolver); };
  }, [anonimo, alDia]);

  if (anonimo) return <AccountGate />;
  /* Con sesión se entra aunque la sincronización todavía no haya terminado o
     haya fallado: la sesión es local y el producto funciona sin red. */
  return (
    <>
      <Suspense fallback={<Apertura />}><App /></Suspense>
      {salidaPregunta.shown && <InvitationPrompt vista={salidaPregunta.shown.vista} onAnswer={responder} leaving={salidaPregunta.leaving} />}
    </>
  );
}
