import type { HTMLAttributes } from "react";

// FT monogram. The compiled asset (`/generated/ft-mark.png`, from identity.json
// logo-assets) is a single-color alpha silhouette used as a CSS mask, so the mark
// recolors to `currentColor` / the active section hue — never multi-ink.
export function FtMark({ className = "", ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={`ft-mark ${className}`.trim()} role="img" aria-label="FlowTracker" {...props} />;
}

export function FlowSculpture({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 480 210" preserveAspectRatio="none" aria-hidden="true">
      <path className="flow-line flow-line-in" d="M-15 182 H72 L132 112 H214 L284 40 H452 M421 17 L454 40 L420 66" />
      <path className="flow-line flow-line-out" d="M-18 34 H98 L162 92 H268 L342 165 H491 M455 137 L488 166 L454 192" />
      <path className="flow-rail" d="M60 0 V64 M231 74 V137 M380 102 V211" />
      <circle className="flow-node" cx="231" cy="102" r="6" />
      <circle className="flow-core" cx="231" cy="102" r="2" />
    </svg>
  );
}
