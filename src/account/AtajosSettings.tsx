/* Ajustes › Cuenta › Anotar gastos desde el iPhone (ADR-0012).
 *
 * Escrito para quien no maneja herramientas técnicas (Gonzalo, 2026-12-20:
 * «la app la usa alguien que no tiene idea de cómo manejar algunas
 * herramientas»). Por eso: pasos numerados, botones y palabras de todos los
 * días. Nada de «clave», «dirección», «buzón» ni comandos en el camino
 * principal; lo técnico (armar los atajos en la Mac, crear un enlace nuevo,
 * apagarlo) queda plegado en «Más opciones», para quien configura.
 *
 * El enlace personal lleva dentro la llave del buzón. El servidor guarda sólo
 * su hash, así que se puede volver a copiar únicamente en el aparato donde se
 * activó (se recuerda junto a la sesión de la cuenta). Si se pierde, se crea
 * uno nuevo y el anterior deja de servir. */

import { useCallback, useEffect, useState } from "react";
import { account } from "./controller";
import { direccionDelBuzon, mensajeParaLaPersona, type EstadoBuzon } from "./session";
import { subirCategoriasDelAtajo } from "./buzon";
import { ENLACES_DE_ATAJOS, hayEnlacesDeAtajos } from "./atajosEnlaces";
import { store } from "../state/useStore";

const CLAVE_LOCAL = "flowtracker.buzon.clave";

/** La llave vive en este aparato junto a la sesión de la cuenta, que ya da
 *  más acceso que ella: dejarla aquí no abre nada nuevo. Si se crea otra en
 *  otro aparato, la de aquí deja de coincidir y no se ofrece. */
function claveGuardada(): { clave: string; createdAt: number } | null {
  try {
    const valor = JSON.parse(localStorage.getItem(CLAVE_LOCAL) ?? "null") as { clave?: unknown; createdAt?: unknown } | null;
    return valor && typeof valor.clave === "string" && /^fta_[A-Za-z0-9_-]{43}$/.test(valor.clave) && typeof valor.createdAt === "number"
      ? { clave: valor.clave, createdAt: valor.createdAt } : null;
  } catch { return null; }
}
function guardarClave(valor: { clave: string; createdAt: number } | null): void {
  try { if (valor) localStorage.setItem(CLAVE_LOCAL, JSON.stringify(valor)); else localStorage.removeItem(CLAVE_LOCAL); } catch { /* sin almacenamiento */ }
}

const fecha = (ms: number) => new Date(ms).toLocaleString("es-PE", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/** `inicial`: el estado con que se dibuja antes de preguntar al servidor; lo
 *  usan la prueba de la pantalla y la vista previa. */
export function AtajosSettings({ inicial }: { inicial?: { estado?: EstadoBuzon; clave?: string } } = {}) {
  const [estado, setEstado] = useState<EstadoBuzon | null>(inicial?.estado ?? null);
  const [claveNueva, setClaveNueva] = useState<string | null>(inicial?.clave ?? null);
  const [confirmando, setConfirmando] = useState<"nuevo" | "apagar" | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");

  /* La llave que conoce este aparato: la recién creada, o la guardada si sigue
     siendo la vigente. */
  const guardada = claveGuardada();
  const clave = claveNueva ?? (guardada && estado?.active && estado.createdAt === guardada.createdAt ? guardada.clave : null);
  const enlace = clave ? `${direccionDelBuzon()}/${clave}` : "";
  const comandoPersonal = enlace ? `npm run atajos:armar -- "${enlace}"` : "";

  const recargar = useCallback(() => {
    account.captureKeyStatus().then(setEstado).catch(() => setEstado(null));
  }, []);
  useEffect(() => { if (!inicial?.estado) recargar(); }, [recargar, inicial?.estado]);

  const hacer = async (accion: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true); setError(""); setAviso("");
    try { await accion(); }
    catch (causa) { setError(mensajeParaLaPersona(causa, "No se pudo completar. Revisa tu conexión e inténtalo otra vez.")); }
    finally { setOcupado(false); setConfirmando(null); }
  };

  const activar = () => void hacer(async () => {
    const nueva = await account.createCaptureKey();
    setClaveNueva(nueva.key);
    guardarClave({ clave: nueva.key, createdAt: nueva.createdAt });
    /* La lista de categorías del atajo vive junto a la llave: se sube ya.
       Sólo desde un perfil personal, porque los gastos se anotan ahí; desde
       la casa se sube al abrir Inicio en el perfil personal. */
    const { registry, document } = store.getSnapshot();
    if (registry.profiles.find((p) => p.id === registry.activeProfileId)?.kind !== "shared") {
      await subirCategoriasDelAtajo(document, { forzar: true }).catch(() => {});
    }
    recargar();
  });

  const copiar = (texto: string, listo: string) => {
    setError("");
    navigator.clipboard?.writeText(texto)
      .then(() => setAviso(listo))
      .catch(() => setError("No se pudo copiar. Mantén presionado el texto de abajo y toca «Copiar»."));
  };

  const activo = Boolean(estado?.active || claveNueva);

  return (
    <div className="account-houses atajos-settings">
      <h3>Anotar gastos desde el iPhone</h3>
      <p className="account-note">
        Anota un gasto en dos toques desde la pantalla de inicio, o mandando la captura del comprobante de Yape o Plin.
        Todo llega a Inicio para que lo revises: nada se anota solo.
      </p>

      {!activo ? (
        <div className="panel-actions">
          <button className="button-primary" type="button" disabled={ocupado || !estado} onClick={activar}>Activar</button>
        </div>
      ) : (
        <ol className="atajos-pasos">
          <li>
            <strong>Copia tu enlace</strong>
            {clave ? (
              <>
                <span className="account-note">Es solo tuyo: no lo compartas.</span>
                <button className="button-primary" type="button" onClick={() => copiar(enlace, "Listo, tu enlace está copiado.")}>Copiar mi enlace</button>
                <input className="atajos-enlace" readOnly value={enlace} aria-label="Tu enlace" onFocus={(e) => e.currentTarget.select()} />
              </>
            ) : (
              <span className="account-note">
                Tu enlace solo se puede copiar en el aparato donde lo activaste. Para copiarlo aquí, abre «Más opciones» y toca «Crear un enlace nuevo»; después vuelve a agregar los atajos.
              </span>
            )}
          </li>
          <li>
            <strong>Agrega los atajos</strong>
            {hayEnlacesDeAtajos() ? (
              <>
                <span className="account-note">
                  Se abre la app Atajos. Toca «Agregar atajo». Cuando te pida tu enlace, mantén presionado el espacio en blanco, toca «Pegar» y luego «Listo».
                </span>
                {ENLACES_DE_ATAJOS.gastoRapido && <a className="button-secondary" href={ENLACES_DE_ATAJOS.gastoRapido} target="_blank" rel="noreferrer">Agregar «Gasto rápido»</a>}
                {ENLACES_DE_ATAJOS.comprobante && <a className="button-secondary" href={ENLACES_DE_ATAJOS.comprobante} target="_blank" rel="noreferrer">Agregar «Comprobante»</a>}
              </>
            ) : (
              <span className="account-note">
                Los atajos todavía no están listos para agregar con un toque. Quien configura FlowTracker puede prepararlos desde «Más opciones».
              </span>
            )}
          </li>
          <li>
            <strong>Ponlo en tu pantalla de inicio</strong>
            <span className="account-note">
              Mantén presionado un espacio vacío de la pantalla de inicio, toca «Editar» y luego «Agregar widget». Busca «Atajos» y elige «Gasto rápido».
            </span>
          </li>
          <li>
            <strong>Para mandar un comprobante</strong>
            <span className="account-note">
              Abre la captura del comprobante de Yape o Plin, toca el botón de compartir y elige «Comprobante».
            </span>
          </li>
        </ol>
      )}

      {estado?.active && (
        <p className="account-note atajos-estado">
          {estado.lastUsedAt
            ? `Funcionando: el último gasto llegó el ${fecha(estado.lastUsedAt)}.`
            : "Todavía no llega ningún gasto. Prueba con «Gasto rápido»."}
        </p>
      )}

      {activo && (
        <details className="atajos-guia">
          <summary>Más opciones</summary>

          <p className="account-note"><strong>Anotar solo cuando pagas con Apple Pay o Yape.</strong> El iPhone no deja agregarlo con un toque; se arma una vez en la app Atajos, en la pestaña «Automatización»:</p>
          <ol className="account-note">
            <li>Toca «Nueva automatización» y elige «App». Elige Yape y marca «Se cierra». Elige «Ejecutar inmediatamente». Como acción, elige «Ejecutar atajo», luego «Gasto rápido», y escribe <code>Yape</code> donde dice entrada.</li>
            <li>Plin está dentro de la app de tu banco: haz lo mismo con esa app y escribe <code>Plin</code>.</li>
            <li>Para Apple Pay, elige «Wallet» y tus tarjetas. Los pasos están en la guía de FlowTracker; conviene que los haga quien configura la app.</li>
          </ol>

          <p className="account-note"><strong>Para quien configura FlowTracker.</strong> En la Mac, dentro de la carpeta de FlowTracker, <code>npm run atajos:armar</code> arma los dos atajos para compartir y los deja en iCloud Drive. Agrégalos en tu iPhone, copia el enlace de iCloud de cada uno y ponlos en <code>src/account/atajosEnlaces.ts</code>: entonces el paso 2 muestra los botones. La guía completa está en <code>docs/atajos-ios.md</code>.</p>
          {comandoPersonal && (
            <>
              <p className="account-note">Para armarlos con este enlace ya puesto (sin la pregunta al agregarlos):</p>
              <button className="button-secondary" type="button" onClick={() => copiar(comandoPersonal, "Comando copiado.")}>Copiar comando para la Mac</button>
            </>
          )}

          {confirmando === "nuevo" ? (
            <div className="panel-actions">
              <p className="account-note">Los atajos que ya agregaste dejan de funcionar hasta que los vuelvas a agregar con el enlace nuevo.</p>
              <button className="button-secondary" type="button" disabled={ocupado} onClick={activar}>Sí, crear uno nuevo</button>
              <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(null)}>Cancelar</button>
            </div>
          ) : confirmando === "apagar" ? (
            <div className="panel-actions">
              <p className="account-note">Los atajos dejan de mandar gastos. Lo que ya llegó sigue en Inicio.</p>
              <button className="button-secondary" type="button" disabled={ocupado} onClick={() => void hacer(async () => {
                await account.deleteCaptureKey();
                setClaveNueva(null);
                guardarClave(null);
                setAviso("Listo, quedó apagado.");
                recargar();
              })}>Sí, apagar</button>
              <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(null)}>Cancelar</button>
            </div>
          ) : (
            <div className="panel-actions">
              <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando("nuevo")}>Crear un enlace nuevo</button>
              <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando("apagar")}>Apagar</button>
            </div>
          )}
        </details>
      )}

      {aviso && <p className="account-note" role="status">{aviso}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
