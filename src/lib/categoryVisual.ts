// Compatibility boundary for non-product callers. New product code imports the
// semantic resolver from the Visual Kit, which owns icon and color resolution.
export { colorVar, iconComponentFor } from "../visual-kit/categoryVisual";
