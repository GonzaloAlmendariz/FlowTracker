import { useEffect, useId, useRef, useState } from "react";
import { IconClose, IconConfirmed, IconInflow, IconOutflow, IconPeriod } from "../lib/icons";
import type { Category, ExpenseBehavior, MovementType, NewMovement, Transaction } from "../types";

interface TransactionDialogProps {
  open: boolean;
  categories: Category[];
  initialType: MovementType;
  initialMovement?: Transaction | null;
  onClose: () => void;
  onSubmit: (movement: NewMovement) => void;
}

const today = "2026-07-16";

export function TransactionDialog({ open, categories, initialType, initialMovement, onClose, onSubmit }: TransactionDialogProps) {
  const titleId = useId();
  const descriptionRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [type, setType] = useState<MovementType>(initialType);
  const [behavior, setBehavior] = useState<ExpenseBehavior>("flexible");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("food");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setType(initialMovement?.type ?? initialType);
    setBehavior(initialMovement?.behavior ?? "flexible");
    setDescription(initialMovement?.description ?? "");
    setAmount(initialMovement ? String(initialMovement.amount) : "");
    setCategoryId(initialMovement?.categoryId ?? (initialType === "income" ? "income" : "food"));
    setDate(initialMovement?.date ?? today);
    setNote(initialMovement?.note ?? "");
    setErrors([]);
    const previous = document.activeElement as HTMLElement | null;
    const frame = requestAnimationFrame(() => descriptionRef.current?.focus());
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        const dialog = closeRef.current?.closest('[role="dialog"]');
        const focusable = dialog?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex="0"]');
        if (!focusable?.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", handleKey);
    document.body.classList.add("dialog-open");
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKey);
      document.body.classList.remove("dialog-open");
      previous?.focus();
    };
  }, [open, initialType, initialMovement, onClose]);

  if (!open) return null;
  const availableCategories = type === "income" ? categories.filter((item) => item.id === "income") : categories.filter((item) => item.id !== "income");
  const selectedCategory = availableCategories.some((item) => item.id === categoryId) ? categoryId : availableCategories[0]?.id ?? "other";

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors: string[] = [];
    if (!description.trim()) nextErrors.push("Escribe una descripción breve.");
    if (!Number(amount) || Number(amount) <= 0) nextErrors.push("Ingresa un monto mayor que cero.");
    if (!date) nextErrors.push("Elige una fecha.");
    setErrors(nextErrors);
    if (nextErrors.length) return;
    onSubmit({
      description: description.trim(),
      amount: Number(amount),
      type,
      behavior,
      categoryId: selectedCategory,
      date,
      note: note.trim()
    });
    setDescription("");
    setAmount("");
    setNote("");
    setErrors([]);
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="movement-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="dialog-header">
          <div>
            <span className="eyebrow">{initialMovement ? "CORREGIR MOVIMIENTO" : "REGISTRAR MOVIMIENTO"}</span>
            <h2 id={titleId}>{initialMovement ? `Editar ${type === "income" ? "entrada" : "salida"}` : type === "income" ? "Dinero que entra" : "Dinero que sale"}</h2>
          </div>
          <button ref={closeRef} className="icon-button" onClick={onClose} aria-label="Cerrar formulario"><IconClose size={19} /></button>
        </header>
        <form onSubmit={submit} noValidate>
          <div className="movement-switch" aria-label="Tipo de movimiento">
            <button type="button" className={type === "income" ? "selected" : ""} onClick={() => { setType("income"); setCategoryId("income"); }} aria-pressed={type === "income"}><IconInflow /> Entrada</button>
            <button type="button" className={type === "expense" ? "selected expense" : ""} onClick={() => { setType("expense"); setCategoryId("food"); }} aria-pressed={type === "expense"}><IconOutflow /> Salida</button>
          </div>

          {errors.length > 0 && (
            <div className="form-error" role="alert">
              <strong>Revisa {errors.length === 1 ? "este detalle" : "estos detalles"}:</strong>
              <ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul>
            </div>
          )}

          <div className="form-grid">
            <label className="field field-wide">
              <span>Descripción</span>
              <input ref={descriptionRef} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Ej. mercado semanal" maxLength={72} />
            </label>
            <label className="field money-input">
              <span>Monto</span>
              <span className="input-affix"><b>S/</b><input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="0.00" aria-label="Monto en soles" /></span>
            </label>
            <label className="field">
              <span>Fecha</span>
              <span className="input-icon"><IconPeriod aria-hidden="true" /><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></span>
            </label>
          </div>

          {type === "expense" && (
            <fieldset className="behavior-field">
              <legend>Comportamiento</legend>
              {(["fixed", "flexible"] as const).map((value) => (
                <button type="button" key={value} className={behavior === value ? "selected" : ""} onClick={() => setBehavior(value as ExpenseBehavior)} aria-pressed={behavior === value}>
                  {behavior === value && <IconConfirmed size={14} />} {value === "fixed" ? "Fijo" : "Flexible"}
                </button>
              ))}
            </fieldset>
          )}

          <fieldset className="category-field">
            <legend>Categoría</legend>
            <div className="category-grid">
              {availableCategories.map((category) => {
                const Icon = category.icon;
                const selected = selectedCategory === category.id;
                return (
                  <button type="button" key={category.id} className={selected ? "selected" : ""} onClick={() => setCategoryId(category.id)} aria-pressed={selected}>
                    <span className="category-icon" style={{ color: category.color }}><Icon /></span>
                    <span>{category.name}</span>
                    {selected && <IconConfirmed className="category-check" size={14} />}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <label className="field">
            <span>Nota <small>opcional</small></span>
            <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Algo que quieras recordar" rows={2} />
          </label>

          <footer className="dialog-actions">
            <span>{initialMovement ? "El balance se recalculará al guardar." : "Se guardará sólo en este navegador."}</span>
            <button type="button" className="button-secondary" onClick={onClose}>Cancelar</button>
            <button type="submit" className={`button-primary ${type === "expense" ? "expense" : ""}`}>{initialMovement ? "Guardar cambios" : `Guardar ${type === "income" ? "entrada" : "salida"}`}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}
