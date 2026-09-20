// Emoji input: a free-glyph field plus a categorised picker popover (~300 glyphs
// grouped by type). No picker library (honors the no-new-dependency rule). Every
// button carries an aria-label; the stored value is a literal glyph (rebrand-stable).

import { useId, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { IconClose } from "../visual-kit/icons";

interface EmojiGroup { id: string; name: string; icon: string; emojis: string[] }

export const EMOJI_GROUPS: EmojiGroup[] = [
  { id: "hogar", name: "Hogar y servicios", icon: "🏠", emojis: ["🏠","🏡","🏢","🛋️","🛏️","🚿","🛁","🚽","🧻","🧼","🧽","🧹","🧺","🔑","🚪","🪑","🖼️","🕯️","💡","🔌","🔋","🧯","🧰","🔨","🪛","🪣","🚰","🧴","🪥","📦"] },
  { id: "comida", name: "Comida y bebida", icon: "🍽️", emojis: ["🍽️","🍔","🍟","🍕","🌮","🌯","🥗","🍜","🍣","🍱","🍚","🥘","🍳","🥞","🥐","🍞","🧀","🥩","🍗","🍤","🥑","🍎","🍌","🍇","🍓","🥕","☕","🍵","🧃","🥤","🧋","🍺","🍷","🍰","🍩","🍫","🍬","🧁"] },
  { id: "transporte", name: "Transporte", icon: "🚗", emojis: ["🚗","🚕","🚙","🛻","🚚","🚌","🏍️","🛵","🚲","🛴","✈️","🚄","🚅","🚆","🚇","🚈","🚝","⛽","🅿️","🚦","🚧","🧳","🚢","⛵","🛺","🚁"] },
  { id: "trabajo", name: "Trabajo y estudio", icon: "💼", emojis: ["💼","🧾","📊","📈","📉","🗂️","📁","📎","🖇️","✏️","🖊️","📝","📚","📖","🎓","🖥️","💻","⌨️","🖨️","📅","📌","📐","🔬","👔","🏢","🗓️","📋"] },
  { id: "ocio", name: "Ocio y entretenimiento", icon: "🎉", emojis: ["🎉","🎊","🎬","🎮","🕹️","🎧","🎵","🎸","🎹","🎨","🎭","🎟️","🎳","🎯","🎲","🧩","📺","🎤","🏕️","🏖️","🎡","🎢","🎠","🪅","♟️","🎱"] },
  { id: "deporte", name: "Deporte y bienestar", icon: "🏋️", emojis: ["🏋️","🧘","🏃","🚴","🏊","⚽","🏀","🏈","⚾","🎾","🏐","🏉","🥊","🥋","⛳","🏓","🏸","🥅","🛹","🏔️","⛷️","🏆","🥇","🥈","🥉"] },
  { id: "salud", name: "Salud y cuidado", icon: "❤️", emojis: ["❤️","💊","🩺","🏥","🩹","💉","🧑‍⚕️","🦷","👓","🧴","🌡️","🧬","♿","🩻","🫀","🧠","👶","🍼","🧸"] },
  { id: "compras", name: "Compras y ropa", icon: "🛍️", emojis: ["🛒","🛍️","👕","👖","👗","👚","🧥","👞","👟","👠","👜","🎒","🧢","🧦","🧤","🧣","🕶️","💄","💍","⌚","👛","👝"] },
  { id: "dinero", name: "Dinero y finanzas", icon: "💰", emojis: ["💵","💴","💶","💷","💰","💳","🏦","🪙","💸","🧾","🤑","💱","🏧","📉","📈","🧮","🔖","🏷️"] },
  { id: "personas", name: "Personas y familia", icon: "👪", emojis: ["👤","👥","👶","🧒","👦","👧","🧑","👨","👩","🧓","👴","👵","💑","👪","🤝","🙋","🧑‍🍳","🧑‍🎓","🧑‍💻","👮","🧑‍🌾"] },
  { id: "tech", name: "Tecnología y comunicación", icon: "📱", emojis: ["📱","📲","💻","🖥️","⌨️","🖱️","🖨️","📷","📸","🎥","📞","☎️","📟","📠","📡","📶","🛜","🎙️","🔊","🔔","🔋","🔌"] },
  { id: "naturaleza", name: "Naturaleza y viajes", icon: "🌳", emojis: ["🌄","🏔️","🌋","🏝️","🏜️","🌊","🌳","🌲","🌴","🌵","🌷","🌻","🌼","🌸","🍀","🔥","❄️","☀️","🌙","⭐","🌈","🐕","🐈","🐾","🌺","🦋"] },
  { id: "simbolos", name: "Símbolos y varios", icon: "✨", emojis: ["🎯","✅","⭐","🔔","🎁","📦","🏷️","🔖","⏰","⏳","🗓️","🔒","🔑","❗","❓","💬","✨","🌟","💫","🏆","🎖️","⚡","🧭","📍","♻️","🆕"] }
];

interface EmojiFieldProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}

export function EmojiField({ value, onChange, label = "Emoji" }: EmojiFieldProps) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState(EMOJI_GROUPS[0].id);
  const [focusIndex, setFocusIndex] = useState(0);
  const labelId = useId();
  const panelId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const emojiRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const pick = (glyph: string) => { onChange(value === glyph ? "" : glyph); setOpen(false); };
  const active = EMOJI_GROUPS.find((g) => g.id === group) ?? EMOJI_GROUPS[0];
  const activeGroupIndex = EMOJI_GROUPS.findIndex((item) => item.id === active.id);
  const rovingIndex = Math.min(focusIndex, active.emojis.length - 1);

  const focusEmoji = (index: number) => {
    const next = Math.max(0, Math.min(index, active.emojis.length - 1));
    setFocusIndex(next);
    emojiRefs.current[next]?.focus();
  };

  const activateGroup = (index: number, focusTab = false) => {
    const next = EMOJI_GROUPS[(index + EMOJI_GROUPS.length) % EMOJI_GROUPS.length];
    const selectedIndex = next.emojis.indexOf(value);
    setGroup(next.id);
    setFocusIndex(selectedIndex >= 0 ? selectedIndex : 0);
    if (focusTab) tabRefs.current[EMOJI_GROUPS.indexOf(next)]?.focus();
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      const selectedGroupIndex = EMOJI_GROUPS.findIndex((item) => item.emojis.includes(value));
      const nextGroup = EMOJI_GROUPS[selectedGroupIndex >= 0 ? selectedGroupIndex : activeGroupIndex];
      const selectedIndex = nextGroup.emojis.indexOf(value);
      setGroup(nextGroup.id);
      setFocusIndex(selectedIndex >= 0 ? selectedIndex : 0);
    }
    setOpen(nextOpen);
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | undefined;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIndex = index + 1;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = index - 1;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = EMOJI_GROUPS.length - 1;
    if (nextIndex === undefined) return;
    event.preventDefault();
    activateGroup(nextIndex, true);
  };

  const handleGridKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const cells = emojiRefs.current.filter((cell): cell is HTMLButtonElement => Boolean(cell));
    const firstTop = cells[0]?.offsetTop;
    const columns = Math.max(1, cells.findIndex((cell) => Math.abs(cell.offsetTop - firstTop) > 1));
    const rowStart = Math.floor(index / columns) * columns;
    const rowEnd = Math.min(rowStart + columns - 1, active.emojis.length - 1);
    let nextIndex: number | undefined;

    if (event.key === "ArrowRight") nextIndex = Math.min(index + 1, active.emojis.length - 1);
    if (event.key === "ArrowLeft") nextIndex = Math.max(index - 1, 0);
    if (event.key === "ArrowDown") nextIndex = Math.min(index + columns, active.emojis.length - 1);
    if (event.key === "ArrowUp") nextIndex = Math.max(index - columns, 0);
    if (event.key === "Home") nextIndex = event.ctrlKey ? 0 : rowStart;
    if (event.key === "End") nextIndex = event.ctrlKey ? active.emojis.length - 1 : rowEnd;
    if (nextIndex === undefined) return;
    event.preventDefault();
    focusEmoji(nextIndex);
  };

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <div className="emoji-field">
        <div className="field">
          <span id={labelId}>{label} <small>opcional</small></span>
          {/* Un solo control. Antes había un campo de texto libre al lado del
              selector: lo que escribías ahí se filtraba a un único emoji y
              cualquier letra desaparecía en silencio, así que ofrecía escribir
              algo que nunca se podía guardar. Con un selector al lado, el campo
              sobra: el recuadro ES el valor, y se toca para cambiarlo. */}
          <span className="emoji-field-row">
            <Popover.Trigger asChild>
              {/* El nombre accesible no cambia con el valor: un control que se
                  renombra solo obliga a reaprenderlo en cada estado. Lo elegido
                  se dice aparte, en la descripción. */}
              <button
                type="button"
                className="emoji-trigger"
                aria-label={`Elegir ${label.toLocaleLowerCase("es-PE")}`}
                aria-description={value ? `Actualmente ${value}` : "Sin elegir"}
              >
                <span className="emoji-trigger-glyph" aria-hidden="true">{value || "😀"}</span>
                <span>{value ? "Cambiar" : "Elegir"}</span>
              </button>
            </Popover.Trigger>
            {value && (
              <button type="button" className="row-action" onClick={() => onChange("")} aria-label={`Quitar ${label.toLocaleLowerCase("es-PE")}`}>
                <IconClose size={15} aria-hidden="true" />
              </button>
            )}
          </span>
        </div>
      </div>
      <Popover.Portal>
        <Popover.Content
          className="emoji-pop"
          role="dialog"
          aria-label="Elegir emoji"
          align="end"
          sideOffset={4}
          collisionPadding={12}
          sticky="always"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            emojiRefs.current[rovingIndex]?.focus();
          }}
        >
          <div className="emoji-pop-tabs" role="tablist" aria-label="Categorías de emoji">
            {EMOJI_GROUPS.map((g, index) => (
              <button
                key={g.id}
                ref={(node) => { tabRefs.current[index] = node; }}
                id={`${panelId}-tab-${g.id}`}
                type="button"
                role="tab"
                tabIndex={g.id === group ? 0 : -1}
                aria-selected={g.id === group}
                aria-controls={panelId}
                className={`emoji-tab ${g.id === group ? "is-on" : ""}`}
                title={g.name}
                aria-label={g.name}
                onClick={() => activateGroup(index)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                <span aria-hidden="true">{g.icon}</span>
              </button>
            ))}
          </div>
          <div className="emoji-pop-body" id={panelId} role="tabpanel" aria-labelledby={`${panelId}-tab-${active.id}`}>
            <p className="emoji-pop-head"><span>{active.name}</span><small>{active.emojis.length} opciones</small></p>
            <div className="emoji-grid" role="grid" aria-label={`Emojis de ${active.name}`}>
              {active.emojis.map((glyph, index) => (
                <button
                  type="button"
                  role="gridcell"
                  key={glyph}
                  ref={(node) => { emojiRefs.current[index] = node; }}
                  tabIndex={index === rovingIndex ? 0 : -1}
                  className={`emoji-cell ${value === glyph ? "selected" : ""}`}
                  onFocus={() => setFocusIndex(index)}
                  onKeyDown={(event) => handleGridKeyDown(event, index)}
                  onClick={() => pick(glyph)}
                  aria-selected={value === glyph}
                  aria-label={`Usar el emoji ${glyph}`}
                >
                  <span role="img" aria-hidden="true">{glyph}</span>
                </button>
              ))}
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
