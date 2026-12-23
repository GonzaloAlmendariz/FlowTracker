/* La etiqueta de estado (Gonzalo, 2026-12-23): una sola en toda la app. Ícono,
 * palabra y tono, para que el color no vaya solo. La fecha va al lado, en letra
 * normal, nunca adentro. */
import type { ComponentType } from "react";
import { IconConfirmed, IconDeltaUp, IconPeriod, IconRecurring, IconWarning } from "../visual-kit/icons";

type Icono = ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
const ESTADOS = {
  "al-dia": { text: "Al día", tone: "good", icon: IconConfirmed },
  completado: { text: "Completado", tone: "good", icon: IconConfirmed },
  "por-vencer": { text: "Por vencer", tone: "warn", icon: IconPeriod },
  "por-confirmar": { text: "Por confirmar", tone: "warn", icon: IconRecurring },
  "por-exceder": { text: "Por exceder", tone: "warn", icon: IconWarning },
  pendiente: { text: "Pendiente", tone: "warn", icon: IconPeriod },
  vencido: { text: "Vencido", tone: "bad", icon: IconWarning },
  vencida: { text: "Vencida", tone: "bad", icon: IconWarning },
  excedido: { text: "Excedido", tone: "bad", icon: IconDeltaUp }
} as const satisfies Record<string, { text: string; tone: "good" | "warn" | "bad"; icon: Icono }>;

export type Estado = keyof typeof ESTADOS;

export function EstadoTag({ estado, nuevo = false }: {
  estado: Estado;
  /** Acaba de pasar a este estado: entra con su animación. */
  nuevo?: boolean;
}) {
  const { text, tone, icon: Icon } = ESTADOS[estado];
  return <span className={`estado-tag is-${tone}${nuevo ? " is-nuevo" : ""}`}><Icon size={13} aria-hidden={true} />{text}</span>;
}
