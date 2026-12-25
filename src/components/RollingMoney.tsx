// Las cifras que ruedan (plan 2027, fase 2, paso 2 del informe «Liquid glass a
// fondo»): con el material «motor», un monto que cambia —otro mes, un gasto
// recién registrado— gira dígito a dígito con `GlassCounter` de la librería
// (bilalgursen/liquid-glass). No es vidrio: ni motor ni foto de la página.
// Un dígito que no cambia se queda quieto.
//
// Recibe el texto ya formateado («S/ 21,291.77», «−S/ 420.00»), así que no
// cambia ni una cifra de lo que la app ya dice: separa lo que va antes y
// después del número, y el número rueda con el mismo formato es-PE. Si el
// texto no es un número (el guion de «sin cifra»), se imprime tal cual.

import { lazy, Suspense, useRef } from "react";
import { useMaterial } from "../lib/material";
import { Cifra } from "./Cifra";

const GlassCounter = lazy(() => import("../vendor/liquid-glass/glass-counter").then((m) => ({ default: m.GlassCounter })));

const NUMBER = /^(.*?)(\d{1,3}(?:,\d{3})*(?:\.(\d+))?)(\D*)$/;

export function parseMoneyText(text: string) {
  const match = NUMBER.exec(text);
  if (!match) return null;
  const [, before, digits, decimals = "", after] = match;
  const value = Number(digits.replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  return { before, value, decimals: decimals.length, after };
}

export function RollingMoney({ text, className, rueda }: { text: string; className?: string; /** Ver `Cifra`. */ rueda?: string }) {
  const material = useMaterial();
  const parts = material === "motor" ? parseMoneyText(text) : null;
  if (!parts) return <span className={className}><Cifra texto={text} rueda={rueda} /></span>;
  return (
    <span className={className}>
      {parts.before}
      <Suspense fallback={text.slice(parts.before.length, text.length - parts.after.length || undefined)}>
        <GlassCounter value={parts.value} locales="es-PE" format={{ minimumFractionDigits: parts.decimals, maximumFractionDigits: parts.decimals }} />
      </Suspense>
      {parts.after}
    </span>
  );
}

/* Un monto que cambia delante de ti (P2 de microinteracciones, «pago de
   tarjeta que se ve»). Con «motor» gira dígito a dígito con RollingMoney; en
   los demás materiales la cifra nueva baja a su sitio desde arriba —la deuda
   «rueda hacia abajo»— en 260 ms. La primera vez que se pinta no se mueve: sólo
   anima lo que cambió mientras mirabas. Con movimiento reducido, nada. */
export function MontoQueCambia({ text, as = "span", className, cifra = false }: { text: string; as?: "span" | "strong"; className?: string; /** La cifra grande de la vista: símbolo y céntimos en chico. */ cifra?: boolean }) {
  const material = useMaterial();
  const primero = useRef(text);
  const Tag = as;
  if (material === "motor") return <Tag className={className}><RollingMoney text={text} /></Tag>;
  const cambio = text !== primero.current;
  const pintado = cifra ? <Cifra texto={text} /> : text;
  return (
    <Tag className={className}>
      {cambio ? <span key={text} className="monto-rueda">{pintado}</span> : pintado}
    </Tag>
  );
}
