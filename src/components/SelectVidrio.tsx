// El Select de la app con el material «motor» (plan 2027, fase 2, paso 3 del
// informe «Liquid glass a fondo», aprobado por Gonzalo el 2026-12-12): la
// lista sale del botón como una gota, con un cuello que se estira y se corta,
// y las opciones entran una tras otra. Es el bloque `GlassPopup` de
// bilalgursen/liquid-glass sobre el Select de UI SDK, armado como el
// `GlassSelect` de la librería pero con el marcado de la app (sin rótulo
// visible, con grupos y emoji), que la skill de la librería permite para
// esto («Bring your own markup with the building blocks»).
//
// Misma API que Select.tsx; con «actual» o «vidrio» sigue el de Radix.

import { Select, SelectContent, SelectGroup, SelectGroupLabel, SelectItem, SelectList, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import type { CSSProperties, Ref } from "react";
import { GlassPopupAnchor, GlassPopupSurface, useGlassPopup } from "../vendor/liquid-glass/glass-popup";
import "../vendor/liquid-glass/kit.css";
import "./glassTuning";
import { IconConfirmed, IconDisclosure } from "../visual-kit/icons";
import type { SelectGroup as Group, SelectOption } from "./Select";
import { Glifo } from "./Glifo";
import { MarcaCategoria } from "./MarcaCategoria";

export interface SelectVidrioProps {
  value: string;
  emit: (value: string) => void;
  options?: SelectOption[];
  groups?: Group[];
  ariaLabel?: string;
  placeholder?: string;
  invalid?: boolean;
  describedBy?: string;
  triggerRef?: Ref<HTMLButtonElement>;
}

/* UI SDK reserva null para «nada elegido»: una opción que vale "" (la
   categoría principal) viaja con otro nombre. */
const VACIO = "\u0000vacío";
const enc = (v: string) => (v === "" ? VACIO : v);
const dec = (v: string) => (v === VACIO ? "" : v);

export default function SelectVidrio({ value, emit, options, groups, ariaLabel, placeholder, invalid, describedBy, triggerRef }: SelectVidrioProps) {
  const popup = useGlassPopup({ matchWidth: true, opening: "grow" });
  let index = 0;
  // El ícono de la opción elegida va delante en el botón, como en el de Radix:
  // SelectValue de UI SDK sólo repite el texto.
  const chosen = (options ?? groups?.flatMap((g) => g.options) ?? []).find((o) => o.value === value);
  const item = (opt: SelectOption) => (
    <SelectItem key={opt.value} value={enc(opt.value)} className="select-option" style={{ "--glass-i": index++ } as CSSProperties}>
      {opt.color && <MarcaCategoria color={opt.color} antes />}
      {opt.emoji && <span className="select-emoji" aria-hidden="true"><Glifo emoji={opt.emoji} /></span>}
      {opt.label}
      <span className="select-check" aria-hidden="true"><IconConfirmed size={14} /></span>
    </SelectItem>
  );
  return (
    <Select value={value === "" && !(options ?? groups?.flatMap((g) => g.options) ?? []).some((o) => o.value === "") ? null : enc(value)} onValueChange={(next: unknown) => { if (typeof next === "string") emit(dec(next)); }} placeholder={placeholder ?? "Elegir"}>
      <SelectTrigger ref={triggerRef} data-glass-host="" className="select-button select-vidrio" aria-label={ariaLabel} aria-invalid={invalid || undefined} aria-describedby={describedBy}>
        <GlassPopupAnchor popup={popup} />
        <span className="select-value">{chosen?.color && <MarcaCategoria color={chosen.color} antes />}{chosen?.emoji && <span className="select-emoji" aria-hidden="true"><Glifo emoji={chosen.emoji} /></span>}<SelectValue /></span>
        <IconDisclosure size={16} aria-hidden="true" />
      </SelectTrigger>
      <SelectContent data-glass-popup="" data-glass-skip="" sideOffset={10} className="select-list select-list-vidrio">
        <GlassPopupSurface popup={popup} />
        <SelectList className="select-viewport">
          {groups
            ? groups.map((g) => (
                <SelectGroup key={g.label}>
                  <SelectGroupLabel className="select-group-label">{g.label}</SelectGroupLabel>
                  {g.options.map(item)}
                </SelectGroup>
              ))
            : (options ?? []).map(item)}
        </SelectList>
      </SelectContent>
    </Select>
  );
}
