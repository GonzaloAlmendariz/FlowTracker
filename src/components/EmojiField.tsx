// Emoji input: a free-glyph text field plus a curated suggestion row. No picker
// library (honors the no-new-dependency rule). Every suggestion carries an
// aria-label; the stored emoji is a literal glyph (stable across rebrand).

const DEFAULT_SUGGESTIONS = [
  "🏠", "🍽️", "🚌", "❤️", "🎉", "📚", "🧾", "💼",
  "💳", "🏦", "📱", "💵", "🎯", "✈️", "🐱", "🎁",
  "💊", "👕", "☕", "🍺", "⛽", "🎬", "🏋️", "🎓",
  "🛒", "💡", "📶", "🚗", "🎨", "🍼"
];

interface EmojiFieldProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  suggestions?: string[];
}

export function EmojiField({ value, onChange, label = "Emoji", suggestions = DEFAULT_SUGGESTIONS }: EmojiFieldProps) {
  return (
    <div className="emoji-field">
      <label className="field">
        <span>{label} <small>opcional</small></span>
        <input value={value} onChange={(e) => onChange(e.target.value)} maxLength={4} placeholder="🙂" aria-label={label} />
      </label>
      <div className="emoji-suggestions" role="group" aria-label="Sugerencias de emoji">
        {suggestions.map((glyph) => (
          <button type="button" key={glyph} className={value === glyph ? "selected" : ""} onClick={() => onChange(value === glyph ? "" : glyph)} aria-pressed={value === glyph} aria-label={`Usar el emoji ${glyph}`}>
            <span role="img" aria-hidden="true">{glyph}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
