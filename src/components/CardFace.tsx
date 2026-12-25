/* La cara de una tarjeta en su detalle (Gonzalo, 2026-12-23): banco, nombre, lo
 * que se debe y sus dos fechas, sobre el color que la persona le puso y el trazo
 * del logo de FlowTracker. Sin logos de bancos ni de marcas: no son nuestros. */
import type { CSSProperties, ReactNode } from "react";
import type { CardView } from "../state/views";
import { FtMark } from "./Brand";
import { IconEdit } from "../visual-kit/icons";

export function CardFace({ card, action, onAdjust }: { card: CardView; action?: ReactNode; onAdjust?: () => void }) {
  return (
    <div className="card-cara" style={{ "--badge-bg": card.color } as CSSProperties}>
      <FtMark className="card-cara-trazo" />
      <div className="card-cara-alto"><span>{card.issuerName ?? "Tarjeta de crédito"}</span>{action}</div>
      <h3 className={card.name.length > 18 ? "is-largo" : undefined}>{card.name}</h3>
      <dl>
        <div className="card-cara-deuda"><dt>Deuda total</dt>{card.currencyLanes.map((lane, index) => <dd key={lane.currency}>{lane.debtLabel}{index === 0 && onAdjust && <button type="button" className="card-menu-button card-cara-ajuste" onClick={onAdjust} aria-haspopup="dialog" aria-label={`Ajustar deuda de ${card.name}`} title="Ajustar deuda"><IconEdit size={16} aria-hidden="true" /></button>}</dd>)}</div>
        <div><dt>Cierre</dt><dd>Día {card.closingDay}</dd></div>
        <div><dt>Pago</dt><dd>Día {card.dueDay}</dd></div>
      </dl>
    </div>
  );
}
