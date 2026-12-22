/**
 * FlowTracker Visual Kit — runtime foundations.
 *
 * CSS tokens remain generated from identity.json. Values that a canvas/SVG or
 * motion engine cannot read reliably from CSS live here once, named by purpose.
 * Feature components must not invent their own visual geometry ladders.
 */

export const KIT_IDENTITY_VERSION = __FLOWTRACKER_IDENTITY_VERSION__;
export const KIT_IDENTITY_HASH = __FLOWTRACKER_IDENTITY_HASH__;

export const KIT_COLOR_ROLES = [
  { role: "INICIO", token: "data-inicio", on: "ink" },
  { role: "INGRESOS", token: "data-income", on: "paper" },
  { role: "GASTOS", token: "data-outflow", on: "paper" },
  { role: "VIVIENDA", token: "data-housing", on: "ink" },
  { role: "ALIMENTACIÓN", token: "data-food", on: "ink" },
  { role: "TRANSPORTE", token: "data-transport", on: "paper" },
  { role: "TIEMPO LIBRE", token: "data-leisure", on: "paper" },
  { role: "OTROS", token: "data-other", on: "ink" }
] as const;

export const KIT_TYPE_STEPS = [
  { token: "display", specification: "28 / 600" },
  { token: "title", specification: "22 / 600" },
  { token: "section", specification: "17 / 600" },
  { token: "body", specification: "15 / 400" },
  { token: "note", specification: "13 / 400" },
  { token: "foot", specification: "12 / 600" },
  { token: "micro", specification: "11 / 500" }
] as const;

export const KIT_SPACE_STEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export const KIT_RADIUS_STEPS = ["control", "card", "panel", "overlay"] as const;
export const KIT_SHADOW_STEPS = ["low", "soft", "medium", "high"] as const;

export const KIT_EASE = {
  out: [0.23, 1, 0.32, 1],
  productive: [0.16, 1, 0.3, 1]
} as const;

export const KIT_MOTION_DURATION = {
  press: 0.12,
  fast: 0.16,
  routeBody: 0.19,
  base: 0.22,
  panel: 0.28,
  slow: 0.42
} as const;

export const KIT_CHART_GEOMETRY = {
  height: 220,
  margin: { top: 8, right: 8, bottom: 0, left: -8 },
  axisWidth: 44,
  seriesStroke: 2,
  activeDotRadius: 4,
  activeDotStroke: 2,
  barGap: 3,
  donutSize: 132,
  donutInnerRatio: 0.62,
  donutOuterInset: 5,
  donutPaddingAngle: 2,
  animationBeginMs: 0,
  axisTargetIntervals: 4,
  axisNiceFactors: [1, 2, 2.5, 5, 10]
} as const;

export const KIT_CAROUSEL_MOTION = {
  dragElastic: 0.16,
  dragThreshold: 34,
  peekOffset: 26,
  reducedPeekOffset: 8,
  detailOffset: 10,
  scaleStep: 0.07,
  opacityStep: 0.42
} as const;

export const KIT_CALENDAR_GEOMETRY = { revealOffset: 6 } as const;

export const KIT_MEDIUM_CHART_COLORS = [
  "var(--color-data-inicio)",
  "var(--color-data-transport)",
  "var(--color-data-food)",
  "var(--color-data-leisure)",
  "var(--color-data-other)",
  "var(--cat-education, var(--color-data-housing))",
  "var(--cat-services, var(--color-data-income))",
  "var(--cat-health, var(--color-data-outflow))"
] as const;
