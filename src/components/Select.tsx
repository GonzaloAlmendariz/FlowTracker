// Accessible select on Radix primitives (C4) — replaces the OS-rendered native
// option list with a fully token-styled listbox. Radix owns focus-trap, typeahead,
// keyboard (Arrow/Home/End/Enter/Esc), ARIA, and collision-aware positioning; we
// import ZERO Radix styles and paint every part with our own classes. API unchanged.

import * as RSelect from "@radix-ui/react-select";
import type { Ref } from "react";
import { IconConfirmed, IconDisclosure } from "../visual-kit/icons";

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
  invalid?: boolean;
  describedBy?: string;
  triggerRef?: Ref<HTMLButtonElement>;
}

function Item({ opt }: { opt: SelectOption }) {
  return (
    <RSelect.Item value={opt.value} className="select-option">
      <RSelect.ItemText>
        {opt.emoji && <span className="select-emoji" aria-hidden="true">{opt.emoji}</span>}
        {opt.label}
      </RSelect.ItemText>
      <RSelect.ItemIndicator className="select-check"><IconConfirmed size={14} /></RSelect.ItemIndicator>
    </RSelect.Item>
  );
}

export function Select({ value, onChange, options, groups, ariaLabel, placeholder, invalid, describedBy, triggerRef }: SelectProps) {
  return (
    <RSelect.Root value={value} onValueChange={onChange}>
      <RSelect.Trigger ref={triggerRef} className="select-button" aria-label={ariaLabel} aria-invalid={invalid || undefined} aria-describedby={describedBy}>
        <span className="select-value">
          <RSelect.Value placeholder={<span className="select-placeholder">{placeholder ?? "Elegir…"}</span>} />
        </span>
        <RSelect.Icon asChild><IconDisclosure size={16} aria-hidden="true" /></RSelect.Icon>
      </RSelect.Trigger>
      <RSelect.Portal>
        <RSelect.Content className="select-list" position="popper" sideOffset={4}>
          <RSelect.Viewport className="select-viewport">
            {groups
              ? groups.map((g) => (
                  <RSelect.Group key={g.label}>
                    <RSelect.Label className="select-group-label">{g.label}</RSelect.Label>
                    {g.options.map((o) => <Item key={o.value} opt={o} />)}
                  </RSelect.Group>
                ))
              : (options ?? []).map((o) => <Item key={o.value} opt={o} />)}
          </RSelect.Viewport>
        </RSelect.Content>
      </RSelect.Portal>
    </RSelect.Root>
  );
}
