import type { HTMLAttributes } from "react";

// FT monogram. The compiled asset (`/generated/ft-mark.png`, from identity.json
// logo-assets) is a single-color alpha silhouette used as a CSS mask, so the mark
// recolors to `currentColor` / the active section hue — never multi-ink.
export function FtMark({ className = "", ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={`ft-mark ${className}`.trim()} role="img" aria-label="FlowTracker" {...props} />;
}
