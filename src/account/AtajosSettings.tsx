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
    await subirCategoriasDelAtajo(store.getSnapshot().document, { forzar: true }).catch(() => {});
    recargar();
  });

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
          <p className="account-note">Copia la clave ahora: no se vuelve a mostrar. Pégala en tus atajos junto con la dirección.</p>
          <label>Dirección
            <input readOnly value={direccionDelBuzon()} onFocus={(e) => e.currentTarget.select()} />
          </label>
          <button className="button-secondary" type="button" onClick={() => copiar(direccionDelBuzon(), "Dirección")}>Copiar dirección</button>
          <label>Clave
            <input readOnly value={clave} onFocus={(e) => e.currentTarget.select()} />
          </label>
          <button className="button-secondary" type="button" onClick={() => copiar(clave, "Clave")}>Copiar clave</button>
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
          <p className="account-note">En los tres, la acción es <strong>Obtener contenido de URL</strong> con la dirección de arriba, el encabezado <code>Authorization</code> con el valor <code>Bearer</code>, un espacio y tu clave, y un cuerpo <strong>JSON</strong>.</p>
          <ol className="account-note">
            <li><strong>Apple Pay:</strong> Automatización › Wallet, con tus tarjetas y «Ejecutar inmediatamente». Método POST; campos <code>monto</code>, <code>comercio</code> y <code>tarjeta</code> con las variables del pago.</li>
            <li><strong>Gasto rápido:</strong> un atajo que pide la lista a la dirección terminada en <code>/categories</code> (método GET), te deja elegir una con «Elegir de la lista», pide el monto y manda <code>monto</code>, <code>categoria</code> y <code>medio</code> (la entrada del atajo). Ponlo como widget de Atajos.</li>
            <li><strong>Yape y Plin:</strong> Automatización › App › Yape › «Se cierra», que ejecuta Gasto rápido con la entrada <code>Yape</code>. Igual con Plin.</li>
          </ol>
        </details>
      )}

      {aviso && <p className="account-note" role="status">{aviso}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
