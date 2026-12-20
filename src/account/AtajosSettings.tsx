/* Ajustes › Cuenta › Atajos del iPhone (ADR-0012).
 *
 * La clave del buzón se ve UNA vez, al crearla: el servidor guarda sólo su
 * hash, igual que con las sesiones. Si se pierde, se crea otra y la anterior
 * deja de servir; es también lo que hay que hacer si el atajo se compartió
 * con alguien por error. */

import { useCallback, useEffect, useState } from "react";
import { account } from "./controller";
import { direccionDelBuzon, mensajeParaLaPersona, type EstadoBuzon } from "./session";
import { subirCategoriasDelAtajo } from "./buzon";
import { store } from "../state/useStore";

const fecha = (ms: number) => new Date(ms).toLocaleString("es-PE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** `inicial`: el estado con que se dibuja antes de preguntar al servidor; lo
 *  usan la prueba de la pantalla y la vista previa. */
export function AtajosSettings({ inicial }: { inicial?: { estado?: EstadoBuzon; clave?: string } } = {}) {
  const [estado, setEstado] = useState<EstadoBuzon | null>(inicial?.estado ?? null);
  const [clave, setClave] = useState<string | null>(inicial?.clave ?? null);
  const [confirmando, setConfirmando] = useState<"cambiar" | "apagar" | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");

  const recargar = useCallback(() => {
    account.captureKeyStatus().then(setEstado).catch(() => setEstado(null));
  }, []);
  useEffect(() => { recargar(); }, [recargar]);

  const hacer = async (accion: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true); setError(""); setAviso("");
    try { await accion(); }
    catch (causa) { setError(mensajeParaLaPersona(causa, "No se pudo completar.")); }
    finally { setOcupado(false); setConfirmando(null); }
  };

  const crear = () => void hacer(async () => {
    const nueva = await account.createCaptureKey();
    setClave(nueva.key);
    /* La lista de un toque vive junto a la clave: se sube ya, sin esperar a Inicio. */
    const { registry, document } = store.getSnapshot();
    /* Sólo desde un perfil personal: los gastos del atajo se anotan ahí, y las
       categorías de la casa no existen en ese libro. Desde la casa, la lista
       se sube al abrir Inicio en el perfil personal. */
    if (registry.profiles.find((p) => p.id === registry.activeProfileId)?.kind !== "shared") {
      await subirCategoriasDelAtajo(document, { forzar: true }).catch(() => {});
    }
    recargar();
  });

  /* La dirección con la clave dentro: una sola cosa que pegar en Atajos. */
  const personal = clave ? `${direccionDelBuzon()}/${clave}` : "";
  const comando = personal ? `npm run atajos:armar -- "${personal}"` : "";

  const copiar = (texto: string, que: string) => {
    navigator.clipboard?.writeText(texto)
      .then(() => setAviso(`${que} copiada.`))
      .catch(() => setError("No se pudo copiar. Mantén presionado el texto para copiarlo."));
  };

  return (
    <div className="account-houses atajos-settings">
      <h3>Atajos del iPhone</h3>
      <p className="account-note">
        Un atajo puede dejar aquí lo que pagas con Apple Pay, Yape o Plin. Lo encuentras en Inicio › Por revisar y decides si se anota. Nada se anota solo.
        Lo que manda el atajo se guarda en el servidor, igual que tus perfiles, hasta que lo anotas o lo descartas.
      </p>

      {clave && (
        <div className="account-form" role="status">
          <p className="account-note">
            Ésta es tu dirección personal: lleva la clave dentro, así que es lo único que necesitan tus atajos.
            Cópiala ahora, porque no se vuelve a mostrar. Si la pierdes, crea otra.
          </p>
          <label>Tu dirección personal
            <input readOnly value={personal} onFocus={(e) => e.currentTarget.select()} />
          </label>
          <button className="button-primary" type="button" onClick={() => copiar(personal, "Dirección")}>Copiar dirección</button>
          <p className="account-note">
            <strong>La forma rápida, con tu Mac:</strong> en la carpeta de FlowTracker, corre este comando. Deja en tu Escritorio los atajos «Gasto rápido» y «Desde captura» ya armados y firmados; pásalos al iPhone por AirDrop y tócalos para importarlos.
          </p>
          <label>Comando para la Mac
            <input readOnly value={comando} onFocus={(e) => e.currentTarget.select()} />
          </label>
          <button className="button-secondary" type="button" onClick={() => copiar(comando, "Comando")}>Copiar comando</button>
        </div>
      )}

      {estado?.active ? (
        <p className="account-note">
          Buzón activo desde el {fecha(estado.createdAt ?? Date.now())}.{" "}
          {estado.lastUsedAt ? `Último gasto recibido: ${fecha(estado.lastUsedAt)}.` : "Todavía no llega ningún gasto."}
        </p>
      ) : estado && !clave ? (
        <p className="account-note">Todavía no tienes clave para tus atajos.</p>
      ) : null}

      {confirmando === "cambiar" ? (
        <div className="panel-actions">
          <p className="account-note">Los atajos que usan la clave actual dejan de funcionar hasta que les pegues la nueva.</p>
          <button className="button-secondary" type="button" disabled={ocupado} onClick={crear}>Sí, crear otra</button>
          <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(null)}>Cancelar</button>
        </div>
      ) : confirmando === "apagar" ? (
        <div className="panel-actions">
          <p className="account-note">Tus atajos dejan de poder mandar gastos. Lo que ya llegó sigue en Inicio.</p>
          <button className="button-secondary" type="button" disabled={ocupado} onClick={() => void hacer(async () => {
            await account.deleteCaptureKey();
            setClave(null);
            setAviso("Buzón apagado.");
            recargar();
          })}>Sí, apagar</button>
          <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(null)}>Cancelar</button>
        </div>
      ) : estado?.active ? (
        <div className="panel-actions">
          <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando("cambiar")}>Crear otra clave</button>
          <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando("apagar")}>Apagar el buzón</button>
        </div>
      ) : (
        <div className="panel-actions">
          <button className="button-secondary" type="button" disabled={ocupado || !estado} onClick={crear}>Crear clave para Atajos</button>
        </div>
      )}

      {(estado?.active || clave) && (
        <details className="atajos-guia">
          <summary>Cómo armar los atajos</summary>
          <p className="account-note">Con la forma rápida sólo quedan las automatizaciones, que iOS no deja importar. Se crean en Atajos › Automatización › Nueva, con «Ejecutar inmediatamente»:</p>
          <ol className="account-note">
            <li><strong>Al cerrar Yape:</strong> App › Yape › «Se cierra». Acción: Ejecutar atajo › FlowTracker · Gasto rápido, con la entrada <code>Yape</code>. Igual con Plin.</li>
            <li><strong>Apple Pay:</strong> Wallet, con tus tarjetas. Acción: Obtener contenido de URL a tu dirección personal, método POST, cuerpo JSON con <code>monto</code>, <code>comercio</code> y <code>tarjeta</code> tomados del pago.</li>
            <li><strong>Widget:</strong> mantén presionada la pantalla de inicio › Agregar widget › Atajos › FlowTracker · Gasto rápido.</li>
          </ol>
          <p className="account-note">Sin Mac, los dos atajos se arman a mano: los pasos están en la guía de FlowTracker (docs/atajos-ios.md).</p>
        </details>
      )}

      {aviso && <p className="account-note" role="status">{aviso}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
