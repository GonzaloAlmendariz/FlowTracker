import type { SVGProps } from "react";

export function CatchMark({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true" {...props}>
      <path className="mark-in" d="M4 22 L12 14 L17 19 L28 8 M22 8 H28 V14" />
      <path className="mark-out" d="M4 9 L11 16 L16 11 L28 23 M22 23 H28 V17" />
      <circle className="mark-catch" cx="16" cy="15" r="2.5" />
      <circle className="mark-core" cx="16" cy="15" r="0.8" />
    </svg>
  );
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
