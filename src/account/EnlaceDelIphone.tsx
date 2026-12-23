/* El enlace de los atajos: crear otro o apagarlo, y la pregunta que sale
 * cuando cambió la contraseña y el enlace es de antes (ADR-0012, punto 13).
 *
 * Cada acción es una fila entera que se aprieta y dice qué pasa ANTES de
 * tocarla; al tocarla, la confirmación ocupa el mismo sitio con sus dos
 * botones. Vive aparte de `AtajosSettings`, que sólo la monta: arriba, dentro
 * de la pregunta, o al final de «Más opciones». */

import { useEffect, useRef, useState } from "react";
import { enlaceRevisado, queCambio, type EnlacePorRevisar } from "./enlaceVivo";
import { IconOpen, IconPower, IconSync, IconWarning } from "../visual-kit/icons";

type Accion = "nuevo" | "apagar";

const ACCIONES = {
  nuevo: {
    icono: IconSync,
    titulo: "Crear un enlace nuevo",
    detalle: "El actual deja de funcionar.",
    pregunta: "¿Crear un enlace nuevo?",
    consecuencia: "Los atajos que agregaste dejan de funcionar hasta que los vuelvas a agregar. El total del mes se apaga.",
    boton: "Crear enlace"
  },
  apagar: {
    icono: IconPower,
    titulo: "Apagar los atajos",
    detalle: "Dejan de enviar gastos.",
    pregunta: "¿Apagar los atajos?",
    consecuencia: "Los atajos dejan de enviar gastos. Lo que ya llegó sigue en Movimientos, Por anotar.",
    boton: "Apagar"
  }
} as const;

interface Props {
  ocupado: boolean;
  /** Terminan cuando el servidor respondió, bien o mal: ahí se cierra la confirmación. */
  onNuevo: () => Promise<void>;
  onApagar: () => Promise<void>;
  /** Para la prueba de la pantalla. */
  inicial?: Accion;
}

export function AccionesDelEnlace({ ocupado, onNuevo, onApagar, inicial }: Props) {
  const [confirmando, setConfirmando] = useState<Accion | null>(inicial ?? null);
  /* La fila tocada desaparece al confirmar: el foco pasa a la pregunta y, al
     cancelar, vuelve a la fila de donde salió. */
  const pregunta = useRef<HTMLDivElement>(null);
  const filas = useRef<Partial<Record<Accion, HTMLButtonElement | null>>>({});
  const volverA = useRef<Accion | null>(null);
  useEffect(() => {
    if (confirmando) { if (volverA.current) pregunta.current?.focus(); }
    else if (volverA.current) { filas.current[volverA.current]?.focus(); volverA.current = null; }
  }, [confirmando]);

  if (confirmando) {
    const accion = ACCIONES[confirmando];
    return (
      <div className="enlace-confirmar" role="group" aria-labelledby="enlace-confirmar-titulo" aria-describedby="enlace-confirmar-detalle" tabIndex={-1} ref={pregunta}>
        <strong id="enlace-confirmar-titulo">{accion.pregunta}</strong>
        <p id="enlace-confirmar-detalle">{accion.consecuencia}</p>
        <div className="enlace-botones">
          <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(null)}>Cancelar</button>
          <button className="button-primary" type="button" disabled={ocupado}
            onClick={() => void (confirmando === "nuevo" ? onNuevo() : onApagar()).finally(() => setConfirmando(null))}>{accion.boton}</button>
        </div>
      </div>
    );
  }
  return (
    <ul className="enlace-acciones">
      {(["nuevo", "apagar"] as const).map((cual) => {
        const { icono: Icono, titulo, detalle } = ACCIONES[cual];
        return (
          <li key={cual}>
            <button className="enlace-accion" type="button" disabled={ocupado} ref={(nodo) => { filas.current[cual] = nodo; }}
              onClick={() => { volverA.current = cual; setConfirmando(cual); }}>
              <span className="setting-icon"><Icono aria-hidden="true" /></span>
              <span className="enlace-accion-texto"><strong>{titulo}</strong><small>{detalle}</small></span>
              <IconOpen className="enlace-accion-flecha" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** La pregunta: el enlace es de antes del cambio de contraseña y sigue activo. */
export function EnlacePorRevisarAviso({ revision, ...acciones }: Props & { revision: EnlacePorRevisar }) {
  return (
    <section className="enlace-aviso" aria-labelledby="enlace-aviso-titulo">
      <div className="enlace-aviso-cabeza" role="status">
        <span className="enlace-aviso-icono"><IconWarning aria-hidden="true" /></span>
        <div>
          <strong id="enlace-aviso-titulo">Tu enlace sigue activo</strong>
          <p>{queCambio(revision.motivo)}, pero este enlace funciona aparte. Si alguien más pudo verlo, cámbialo o apágalo.</p>
        </div>
      </div>
      <AccionesDelEnlace {...acciones} />
      <div className="enlace-aviso-pie">
        <button className="button-primary" type="button" disabled={acciones.ocupado} onClick={enlaceRevisado}>Mantener el enlace</button>
      </div>
    </section>
  );
}
