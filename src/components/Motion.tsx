import { useMaterial } from "../lib/material";
import { RollingMoney } from "./RollingMoney";
// Motion primitives (C5 · Motion). One governed duration/easing ladder for route,
// reveal, count-up and data transitions. System reduced motion and FlowTracker's
// in-app preference are composed through MotionConfig; no primitive bypasses it.

import { animate, motion, MotionConfigContext, useReducedMotionConfig } from "motion/react";
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { KIT_EASE, KIT_MOTION_DURATION } from "../visual-kit/foundations";

export const EASE_OUT = KIT_EASE.out;
export const EASE_PRODUCTIVE = KIT_EASE.productive;
export const MOTION_DURATION = KIT_MOTION_DURATION;

/** True when either the OS or the in-app policy requests immediate state. */
export function useMotionReduced(): boolean {
  const [systemReduced, setSystemReduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const systemOrConfig = useReducedMotionConfig();
  const { skipAnimations } = useContext(MotionConfigContext);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setSystemReduced(query.matches);
    query.addEventListener("change", sync);
    sync();
    return () => query.removeEventListener("change", sync);
  }, []);
  return Boolean(systemReduced || systemOrConfig || skipAnimations);
}

// Fade + rise into view, once. Use around cards, panels, hero surfaces.
export function Reveal({ children, delay = 0, y = 12, className }: { children: ReactNode; delay?: number; y?: number; className?: string }) {
  const reduced = useMotionReduced();
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: MOTION_DURATION.slow, delay, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  );
}

// Stagger children into view. Wrap items in <motion.div variants={staggerItem}>.
export function Stagger({ children, className, gap = 0.04 }: { children: ReactNode; className?: string; gap?: number }) {
  const reduced = useMotionReduced();
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "-40px" }}
      variants={{ show: { transition: { staggerChildren: gap } } }}
    >
      {children}
    </motion.div>
  );
}
export const staggerItem = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { duration: MOTION_DURATION.base, ease: EASE_OUT } } };

// Productive count-up for money / KPI values. It settles inside the 420ms ceiling.
export function AnimatedNumber({ value, format, className }: { value: number; format?: (n: number) => string; className?: string }) {
  const reduced = useMotionReduced();
  const material = useMaterial();
  const [display, setDisplay] = useState(value);
  const prev = useRef(value);
  useEffect(() => {
    if (reduced || prev.current === value) { setDisplay(value); prev.current = value; return; }
    const controls = animate(prev.current, value, {
      duration: MOTION_DURATION.slow, ease: EASE_PRODUCTIVE,
      onUpdate: (v) => setDisplay(v)
    });
    prev.current = value;
    return () => controls.stop();
  }, [value, reduced]);
  const text = format ? format(display) : Math.round(display).toString();
  /* Con el motor, el número rueda dígito a dígito (RollingMoney) en vez de
     contar de corrido. */
  if (material === "motor" && format) return <RollingMoney className={className} text={format(value)} />;
  return <span className={className}>{text}</span>;
}

export { motion, AnimatePresence, MotionConfig } from "motion/react";
