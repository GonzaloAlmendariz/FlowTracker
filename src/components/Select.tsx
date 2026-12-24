// Accessible select on Radix primitives (C4) — replaces the OS-rendered native
// option list with a fully token-styled listbox. Radix owns focus-trap, typeahead,
// keyboard (Arrow/Home/End/Enter/Esc), ARIA, and collision-aware positioning; we
// import ZERO Radix styles and paint every part with our own classes. API unchanged.

import * as RSelect from "@radix-ui/react-select";
import { lazy, Suspense, type Ref } from "react";
import { useMaterial } from "../lib/material";

/* Con «motor», la lista sale del botón como vidrio (SelectVidrio). */
const SelectVidrio = lazy(() => import("./SelectVidrio"));
import { IconConfirmed, IconDisclosure } from "../visual-kit/icons";
import { Glifo } from "./Glifo";
import { MarcaCategoria } from "./MarcaCategoria";

export interface SelectOption {
  value: string;
  label: string;
  emoji?: string;
  /** El color de una categoría, que va en lugar del dibujo. */
  color?: string;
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
  /** Un selector de texto dentro del contenido, sin cápsula de vidrio (el de Inicio). */
  quiet?: boolean;
}

/* Radix no admite una opción que valga "" —la usa para «sin elegir» y avisa un
 * cambio a "" al montarse—. La opción «Sin especificar» viaja con otro nombre
 * y vuelve a ser "" al salir, así un aviso del montaje no se confunde con ella. */
const NONE = "__sin-valor__";
const toRadix = (value: string) => (value === "" ? NONE : value);

function Item({ opt }: { opt: SelectOption }) {
  return (
    <RSelect.Item value={toRadix(opt.value)} className="select-option">
      <RSelect.ItemText>
        {opt.color && <MarcaCategoria color={opt.color} antes />}
        {opt.emoji && <span className="select-emoji" aria-hidden="true"><Glifo emoji={opt.emoji} /></span>}
        {opt.label}
      </RSelect.ItemText>
      <RSelect.ItemIndicator className="select-check"><IconConfirmed size={14} /></RSelect.ItemIndicator>
    </RSelect.Item>
  );
}

export function Select({ value, onChange, options, groups, ariaLabel, placeholder, invalid, describedBy, triggerRef, quiet }: SelectProps) {
  /* Radix avisa de un cambio a "" al montarse —dos veces, medido el 2026-09-19—
   * y ese aviso no lo hizo nadie: ninguna opción vale cadena vacía. Propagarlo
   * borraba el estado de quien escucha. En el diálogo de movimientos eso vaciaba
   * la cuenta recién sembrada y, al guardar, cambiaba la cuenta de pago del gasto
   * a la primera de la lista: dos saldos falseados sin aviso.
   *
   * Un cambio a un valor que este control no ofrece no es una elección: se calla. */
  const emit = (raw: string) => { if (raw !== "") choose(raw === NONE ? "" : raw); };
  const choose = (next: string) => {
    if (next === value) return;
    const known = groups ? groups.some((group) => group.options.some((option) => option.value === next)) : (options ?? []).some((option) => option.value === next);
    if (!known) return;
    onChange(next);
  };
  const material = useMaterial();
  const hasNone = (groups ? groups.flatMap((group) => group.options) : options ?? []).some((option) => option.value === "");
  const radix = (
    <RSelect.Root value={value === "" && hasNone ? NONE : value} onValueChange={emit}>
      <RSelect.Trigger ref={triggerRef} data-valor={value} className={quiet ? "select-button is-quiet" : "select-button"} data-glass-host={quiet ? "" : undefined} aria-label={ariaLabel} aria-invalid={invalid || undefined} aria-describedby={describedBy}>
        <span className="select-value">
          <RSelect.Value placeholder={<span className="select-placeholder">{placeholder ?? "Elegir"}</span>} />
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
  if (material !== "motor" || quiet) return radix;
  return (
    <Suspense fallback={radix}>
      <SelectVidrio value={value} emit={choose} options={options} groups={groups} ariaLabel={ariaLabel} placeholder={placeholder} invalid={invalid} describedBy={describedBy} triggerRef={triggerRef} />
    </Suspense>
  );
}
