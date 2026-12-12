// Vista previa (Gonzalo, 2026-12-11: «sería bueno tener disponible un
// prototipo para poder ir validándolo»). Una construcción con
// VITE_VISTA_PREVIA=1 se publica en una URL aparte por rama, NUNCA en la app
// de la casa (.github/workflows/vista-previa.yml).
//
// Esa construcción no tiene cuenta ni sincronización: abre directo, con la
// demo completa cargada, y no habla con el servidor. Lo que se toque en la
// vista previa se queda en ese navegador y en esa dirección, que es otro
// origen: no comparte datos con la app real.

export const VISTA_PREVIA = import.meta.env.VITE_VISTA_PREVIA === "1";

/** La rama o PR de la que salió, para decirlo en pantalla. */
export const VISTA_PREVIA_RAMA: string = import.meta.env.VITE_VISTA_PREVIA_RAMA ?? "";

/** La puerta mira una sesión local; aquí se deja una que no sirve para nada
 *  fuera de este navegador (no hay token válido) y nunca se usa porque el
 *  controlador de la cuenta no arranca. */
export function sembrarSesionDeVistaPrevia() {
  try {
    if (localStorage.getItem("flowtracker.v3.account")) return;
    localStorage.setItem("flowtracker.v3.account", JSON.stringify({
      token: "vista-previa", email: "vista-previa@flowtracker.local", expiresAt: Date.now() + 365 * 86_400_000
    }));
  } catch {
    /* sin almacenamiento la puerta se mostrará; no hay nada más que hacer */
  }
}
