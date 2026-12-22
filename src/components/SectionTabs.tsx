import { useRef, type KeyboardEvent } from "react";
import { useEdgeFade } from "./ShellPrimitives";
import type { IconOverview } from "../visual-kit/icons";

export type SectionTabsVariant = "compact" | "rail";

export interface SectionTabDefinition<TId extends string = string> {
  id: TId;
  label: string;
  /** Cuántos esperan en esa vista. */
  count?: number;
  icon?: typeof IconOverview;
}

export interface SectionTabsProps<TId extends string = string> {
  tabs: readonly SectionTabDefinition<TId>[];
  value: string;
  onChange: (value: TId) => void;
  panelId: string;
  ariaLabel: string;
  preview?: boolean;
  variant?: SectionTabsVariant;
}

export function SectionTabs<TId extends string>({
  tabs,
  value,
  onChange,
  panelId,
  ariaLabel,
  preview = false,
  variant = "compact"
}: SectionTabsProps<TId>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const listRef = useRef<HTMLDivElement>(null);
  useEdgeFade(listRef);
  const selectedIndex = tabs.findIndex((tab) => tab.id === value);
  const rovingIndex = selectedIndex >= 0 ? selectedIndex : 0;

  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!tabs.length) return;

    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % tabs.length;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + tabs.length) % tabs.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = tabs.length - 1;
    if (next == null) return;

    event.preventDefault();
    onChange(tabs[next].id);
    window.requestAnimationFrame(() => refs.current[next]?.focus());
  };

  const rootClass = variant === "rail"
    ? "nav-subtabs"
    : `compact-subtabs ${preview ? "kit-compact-subtabs" : ""}`;

  return (
    <div
      ref={listRef}
      className={rootClass}
      role="tablist"
      aria-label={ariaLabel}
      aria-orientation={variant === "rail" ? "vertical" : undefined}
    >
      {tabs.map((tab, index) => {
        const TabIcon = tab.icon;
        const selected = tab.id === value;
        const tabStop = index === rovingIndex;
        return (
          <button
            ref={(node) => { refs.current[index] = node; }}
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={tabStop ? 0 : -1}
            className={`${variant === "rail" ? "nav-subtab" : ""} ${TabIcon ? "" : "is-text-only"} ${selected ? "current" : ""}`.trim()}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => move(event, index)}
          >
            {TabIcon && <TabIcon aria-hidden="true" />}
            <span>{tab.label}{tab.count ? <b className="tab-cuenta">{tab.count}</b> : null}</span>
          </button>
        );
      })}
    </div>
  );
}
