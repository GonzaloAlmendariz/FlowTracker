/* La pregunta antes de sumarse a un espacio compartido. Vive en `Root`, por
 * encima de `App`, porque el enlace se atiende ahí; usa la misma caja que el
 * resto de diálogos cortos y el mismo dibujo que la entrada. */
import { useEffect, useId, useRef } from "react";
import { LockKeyhole, PenLine, UserRound } from "../vendor/lucide-react";
import { ArteUnion } from "./EntradaArte";
import type { VistaInvitacion } from "./session";

export function InvitationPrompt({ vista, onAnswer, leaving = false }: { vista: VistaInvitacion; onAnswer: (acepta: boolean) => void; leaving?: boolean }) {
  const titleId = useId();
  /* El foco entra a la caja y no a "Unirme": la pregunta aparece sola, y un
     Enter que venía de otra parte no puede contestarla. */
  const caja = useRef<HTMLElement>(null);
  useEffect(() => { if (!leaving) caja.current?.focus(); }, [leaving]);
  useEffect(() => {
    if (leaving) return;
    const alEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onAnswer(false); };
    window.addEventListener("keydown", alEscape);
    return () => window.removeEventListener("keydown", alEscape);
  }, [onAnswer, leaving]);

  const quien = vista.inviterName?.trim() || "Alguien";
  /* El nombre lo escribe quien invita; el correo de su cuenta no se puede
     fingir, y es lo que deja reconocerlo cuando la invitación aparece sola. */
  const cuenta = vista.inviterEmail && vista.inviterEmail !== quien ? vista.inviterEmail : null;
  return (
    <div className={`dialog-backdrop${leaving ? " is-leaving" : ""}`} inert={leaving || undefined}>
      <section ref={caja} tabIndex={-1} className="avatar-dialog invitacion" role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-hidden={leaving || undefined}>
        <div className="invitacion-cuerpo">
          <ArteUnion de={vista.inviterName} />
          <h2 id={titleId}>{quien} te invitó a {vista.label}</h2>
          {cuenta && <p className="invitacion-cuenta">Enviada por <strong>{cuenta}</strong></p>}
          <ul>
            <li><PenLine size={18} strokeWidth={1.8} aria-hidden="true" />Acceso a los gastos de {vista.label}</li>
            <li><UserRound size={18} strokeWidth={1.8} aria-hidden="true" />{vista.inviterName?.trim() || "Quien invita"} verá tu nombre, correo y foto</li>
            <li><LockKeyhole size={18} strokeWidth={1.8} aria-hidden="true" />Tu perfil personal no se comparte</li>
          </ul>
        </div>
        <footer className="invitacion-acciones">
          <button className="button-secondary" type="button" onClick={() => onAnswer(false)}>Ahora no</button>
          <button className="button-primary" type="button" onClick={() => onAnswer(true)}>Unirme</button>
        </footer>
      </section>
    </div>
  );
}
