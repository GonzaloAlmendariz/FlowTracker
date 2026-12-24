/* Elegir el ícono de una categoría, un grupo, una cuenta, una fuente o un medio
 * (Gonzalo, 2026-12-23). Reemplaza al selector de emojis: ofrecía dibujos que
 * la app ya no pintaba, y flotaba sobre la hoja y tapaba «Guardar». Aquí el panel se abre dentro del formulario, con
 * los mismos dibujos de dos tonos que salen en las listas.
 *
 * Guarda el emoji, como siempre. Los que no tienen dibujo siguen en «Emojis». */
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import type { ColorRole } from "../data/model";
import { IconClose } from "../visual-kit/icons";
import { glyphOf } from "../visual-kit/categoryGlyphs";
import { categoryColor, colorChoices } from "../visual-kit/categoryVisual";
import { ICON_GROUPS, iconChoiceOf, searchIcons, suggestIcons, type IconChoice } from "../visual-kit/iconCatalog";
import { OTHER_EMOJIS } from "../visual-kit/otherEmojis";
import { FlowSearch } from "./FlowSearch";
import { Glifo } from "./Glifo";

const EMOJIS = "emojis";
const plain = (emoji: string) => emoji.replace(/\uFE0F/g, "");
const same = (a: string, b: string) => Boolean(a) && (plain(a) === plain(b) || (glyphOf(a) != null && glyphOf(a)?.icon === glyphOf(b)?.icon));

interface IconFieldProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  /** Color con que se verá: el de la categoría o el del grupo. */
  color?: string;
  /** El nombre que se está escribiendo: con él se ofrecen los que más se parecen. */
  name?: string;
  /** Va pegado al dibujo, en la misma fila: el campo «Nombre» de una categoría. */
  children?: ReactNode;
}

export function IconField({ value, onChange, label = "Ícono", color, name = "", children }: IconFieldProps) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState(ICON_GROUPS[0].id);
  const [query, setQuery] = useState("");
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  // El que ya está puesto no se sugiere: es el que se quiere cambiar.
  const suggested = useMemo(() => (open ? suggestIcons(name).filter((choice) => !same(value, choice.emoji)) : []), [open, name, value]);
  const found = useMemo(() => searchIcons(query), [query]);
  const searching = query.trim().length > 0;
  const current = iconChoiceOf(value);

  useEffect(() => {
    if (!open) return;
    panel.current?.scrollIntoView?.({ block: "nearest" });
    // En el teléfono la fila de grupos corre de lado: el del ícono puesto tiene que verse.
    const tabs = panel.current?.querySelector<HTMLElement>(".icon-panel-groups");
    const on = tabs?.querySelector<HTMLElement>("[aria-pressed='true']");
    if (tabs && on) tabs.scrollLeft = on.offsetLeft - tabs.offsetLeft - (tabs.clientWidth - on.offsetWidth) / 2;
  }, [open]);

  const toggle = () => {
    if (!open) {
      setQuery("");
      const near = value || suggestIcons(name, 1)[0]?.emoji || ICON_GROUPS[0].icons[0].emoji;
      setGroup(ICON_GROUPS.find((entry) => entry.icons.some((choice) => same(near, choice.emoji)))?.id ?? EMOJIS);
    }
    setOpen(!open);
  };
  const close = () => { setOpen(false); trigger.current?.focus(); };
  const pick = (emoji: string) => { onChange(emoji); close(); };
  const onKeyDown = (event: KeyboardEvent) => {
    // Escape cierra el panel, no la hoja; Enter en el buscador no guarda el formulario.
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
    if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault();
  };

  const shown = ICON_GROUPS.find((entry) => entry.id === group);
  return (
    <div className="icon-field" style={color ? ({ "--tono": color } as CSSProperties) : undefined}>
      <div className="icon-field-row">
        <button ref={trigger} type="button" className="icon-field-current" data-valor={value ?? ""} onClick={toggle} aria-expanded={open} aria-controls={open ? id : undefined}
          aria-label={`Cambiar ${label.toLocaleLowerCase("es-PE")}`} aria-description={value ? `Actual: ${current?.name ?? value}` : "Sin ícono"}>
          <span className="ficha" aria-hidden="true"><Glifo emoji={value} fallback="•" /></span>
          {!children && <span className="icon-field-text"><b>{label}</b><small>{value ? current?.name ?? "Emoji" : "Opcional"}</small></span>}
          <span className="icon-field-hint" aria-hidden="true">{open ? "Ocultar" : value ? "Cambiar" : "Elegir"}</span>
        </button>
        {children}
      </div>
      {open && (
        <div ref={panel} id={id} className="icon-panel" role="group" aria-label={`Elegir ${label.toLocaleLowerCase("es-PE")}`} onKeyDown={onKeyDown}>
          <FlowSearch id={`${id}-buscar`} value={query} onChange={setQuery} label="Buscar un ícono" placeholder="Buscar ícono" quietSummary
            resultText={searching ? `${found.length} ${found.length === 1 ? "ícono" : "íconos"}` : ""} />
          {searching
            ? found.length > 0 ? <IconGrid label="Resultados" choices={found} value={value} onPick={pick} /> : <p className="icon-panel-empty">Sin resultados</p>
            : <>
              {suggested.length > 0 && <section><h4>Sugeridos</h4><IconGrid label="Sugeridos" choices={suggested} value={value} onPick={pick} /></section>}
              <div className="icon-panel-groups" role="group" aria-label="Grupos de íconos">
                {[...ICON_GROUPS, { id: EMOJIS, name: "Emojis" }].map((entry) => (
                  <button key={entry.id} type="button" className="house-chip is-pick" data-vista="" aria-pressed={entry.id === group} onClick={(event) => { setGroup(entry.id); event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "center" }); }}>{entry.name}</button>
                ))}
              </div>
              {shown
                ? <IconGrid key={group} label={shown.name} choices={shown.icons} value={value} onPick={pick} />
                : <IconGrid key={group} label="Emojis" choices={OTHER_EMOJIS} value={value} onPick={pick} scroll />}
            </>}
          {value && <button type="button" className="button-secondary icon-panel-clear" onClick={() => pick("")}><IconClose size={15} aria-hidden="true" /> Quitar ícono</button>}
        </div>
      )}
    </div>
  );
}

/* Una sola parada de tabulador por rejilla; adentro se recorre con las flechas. */
function IconGrid({ label, choices, value, onPick, scroll = false }: { label: string; choices: readonly IconChoice[]; value: string; onPick: (emoji: string) => void; scroll?: boolean }) {
  const chosen = choices.findIndex((choice) => same(value, choice.emoji));
  const [focus, setFocus] = useState(Math.max(0, chosen));
  const stop = Math.min(focus, choices.length - 1);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const cells = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
    const next = cells.findIndex((cell) => cell.offsetTop !== cells[0]?.offsetTop);
    const columns = next < 0 ? cells.length : next;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[event.key];
    const target = step != null ? stop + step : event.key === "Home" ? 0 : event.key === "End" ? cells.length - 1 : undefined;
    if (target === undefined) return;
    event.preventDefault();
    const index = Math.max(0, Math.min(cells.length - 1, target));
    setFocus(index);
    cells[index]?.focus();
  };
  return (
    <div className={`icon-grid${scroll ? " is-scroll" : ""}`} role="group" aria-label={label} onKeyDown={onKeyDown}>
      {choices.map((choice, index) => (
        <button key={choice.emoji} type="button" className="icon-cell" tabIndex={index === stop ? 0 : -1} aria-pressed={index === chosen} aria-label={choice.name} title={choice.name}
          onFocus={() => setFocus(index)} onClick={() => onPick(choice.emoji)}><Glifo emoji={choice.emoji} /></button>
      ))}
    </div>
  );
}

/** El color de una categoría, entre los de la paleta de gráficos. */
export function ColorField({ item, note, onChange }: { item: { id?: string; emoji?: string; colorRole?: ColorRole }; note?: string; onChange: (role: ColorRole) => void }) {
  const now = categoryColor(item);
  return (
    <div className="field color-field" role="group" aria-label="Color">
      <span>Color</span>
      <div className="color-field-row">
        {colorChoices(item).map((choice) => (
          <button key={choice.role} type="button" className="color-dot" style={{ "--tono": choice.color } as CSSProperties} aria-pressed={choice.color === now}
            aria-label={`Color de ${choice.name}`} title={choice.name} onClick={() => onChange(choice.role)} />
        ))}
      </div>
      {note && <small className="color-field-note" aria-live="polite">{note}</small>}
    </div>
  );
}
