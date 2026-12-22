/* La pregunta antes de sumarse a un espacio compartido. Vive en `Root`, por
 * encima de `App`, porque el enlace se atiende ahí; usa la misma caja que el
 * resto de diálogos cortos. */
import { useEffect, useId, useRef } from "react";
import type { VistaInvitacion } from "./session";

export function InvitationPrompt({ vista, onAnswer, leaving = false }: { vista: VistaInvitacion; onAnswer: (acepta: boolean) => void; leaving?: boolean }) {
  const titleId = useId();
  const unirse = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (leaving) return;
    unirse.current?.focus();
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
      <section className="avatar-dialog" role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-hidden={leaving || undefined}>
        <header className="dialog-header">
          <div>
            <span className="eyebrow">INVITACIÓN</span>
            <h2 id={titleId}>{quien} te invitó a "{vista.label}"</h2>
          </div>
        </header>
        <div className="avatar-dialog-body">
          {cuenta && <p className="avatar-hint">La envía la cuenta <strong>{cuenta}</strong>.</p>}
          <p className="avatar-hint">Al unirte, verás y escribirás en ese espacio, y quien te invitó verá tu nombre, tu correo y tu foto. Tu libro personal sigue siendo sólo tuyo.</p>
        </div>
        <footer className="avatar-dialog-actions">
          <button className="button-secondary" type="button" onClick={() => onAnswer(false)}>Ahora no</button>
          <button ref={unirse} className="button-primary" type="button" onClick={() => onAnswer(true)}>Unirme</button>
        </footer>
      </section>
    </div>
  );
}
