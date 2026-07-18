// Accessible custom select — replaces native <select> so the OPEN dropdown matches
// the app (native option lists are OS-rendered and unstyleable). Pattern: a
// combobox button + a role=listbox popover, focus stays on the button via
// aria-activedescendant. Keyboard: ArrowUp/Down, Home/End, Enter/Space, Escape;
// click-outside closes.

import { Fragment, useEffect, useId, useRef, useState } from "react";
import { IconDisclosure } from "../lib/icons";

export interface SelectOption {
  value: string;
  label: string;
  emoji?: string;
}
export interface SelectGroup {
  label: string;
  options: SelectOption[];
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options?: SelectOption[];
  groups?: SelectGroup[];
  ariaLabel?: string;
  placeholder?: string;
}

export function Select({ value, onChange, options, groups, ariaLabel, placeholder }: SelectProps) {
  const baseId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const flat: SelectOption[] = groups ? groups.flatMap((g) => g.options) : options ?? [];
  const selected = flat.find((o) => o.value === value);
  const optionId = (idx: number) => `${baseId}-opt-${idx}`;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      const idx = flat.findIndex((o) => o.value === value);
      setActive(idx >= 0 ? idx : 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (open) (listRef.current?.querySelector(`[data-idx="${active}"]`) as HTMLElement | null)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const commit = (idx: number) => {
    const opt = flat[idx];
    if (opt) onChange(opt.value);
    setOpen(false);
    btnRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(true); }
      return;
    }
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(flat.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(flat.length - 1); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); commit(active); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); btnRef.current?.focus(); }
    else if (e.key === "Tab") setOpen(false);
  };

  let cursor = -1;
  const renderOption = (opt: SelectOption) => {
    cursor += 1;
    const i = cursor;
    return (
      <li key={opt.value} id={optionId(i)} data-idx={i} role="option" aria-selected={opt.value === value} className={`select-option ${i === active ? "active" : ""} ${opt.value === value ? "selected" : ""}`} onMouseEnter={() => setActive(i)} onClick={() => commit(i)}>
        {opt.emoji && <span className="select-emoji" aria-hidden="true">{opt.emoji}</span>}
        <span>{opt.label}</span>
      </li>
    );
  };

  return (
    <div className="select" ref={rootRef}>
      <button ref={btnRef} type="button" className="select-button" aria-haspopup="listbox" aria-expanded={open} aria-label={ariaLabel} aria-activedescendant={open ? optionId(active) : undefined} onClick={() => setOpen((o) => !o)} onKeyDown={onKeyDown}>
        <span className="select-value">{selected ? <>{selected.emoji && <span className="select-emoji" aria-hidden="true">{selected.emoji}</span>}{selected.label}</> : <span className="select-placeholder">{placeholder ?? "Elegir…"}</span>}</span>
        <IconDisclosure size={16} aria-hidden="true" />
      </button>
      {open && (
        <ul ref={listRef} className="select-list" role="listbox" aria-label={ariaLabel} tabIndex={-1}>
          {groups
            ? groups.map((g) => <Fragment key={g.label}><li role="presentation" className="select-group-label">{g.label}</li>{g.options.map(renderOption)}</Fragment>)
            : (options ?? []).map(renderOption)}
        </ul>
      )}
    </div>
  );
}
