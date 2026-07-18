import { useEffect, useId, useRef, useState } from "react";
import { IconClose, IconConfirmed, IconInflow, IconOutflow, IconPeriod } from "../lib/icons";
import { todayISO } from "../data/dates";
import { INCOME_KIND_OPTIONS, isExtraordinaryKind, MEDIUM_OPTIONS, type DisplayCategory, type DisplayTx, type LedgerOption, type MovementForm } from "../state/display";
import type { IncomeKind, PaymentMedium } from "../data/model";
import { Select, type SelectGroup } from "./Select";

interface TransactionDialogProps {
  open: boolean;
  categories: DisplayCategory[];
  accounts: LedgerOption[];
  cards: LedgerOption[];
  initialType: "income" | "expense";
  initialMovement?: DisplayTx | null;
  onClose: () => void;
  onSubmit: (form: MovementForm) => void;
}

export function TransactionDialog({ open, categories, accounts, cards, initialType, initialMovement, onClose, onSubmit }: TransactionDialogProps) {
  const titleId = useId();
  const descriptionRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [type, setType] = useState<"income" | "expense">(initialType);
  const [behavior, setBehavior] = useState<"fixed" | "flexible">("flexible");
  const [paymentMethod, setPaymentMethod] = useState<"debit" | "credit">("debit");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [cardId, setCardId] = useState("");
  const [medium, setMedium] = useState<PaymentMedium | "">("");
  const [incomeKind, setIncomeKind] = useState<IncomeKind>("sueldo");
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const firstIncomeId = categories.find((c) => c.isIncome)?.id ?? "";
  const firstExpenseId = categories.find((c) => c.id === "food")?.id ?? categories.find((c) => !c.isIncome)?.id ?? "";
  const defaultCategoryFor = (t: "income" | "expense") => (t === "income" ? firstIncomeId : firstExpenseId);

  useEffect(() => {
    if (!open) return;
    const startType = initialMovement?.type ?? initialType;
    setType(startType);
    setBehavior(initialMovement?.behavior ?? "flexible");
    setPaymentMethod(initialMovement?.paymentMethod ?? "debit");
    setDescription(initialMovement?.description ?? "");
    setAmount(initialMovement ? String(initialMovement.amount) : "");
    setCategoryId(initialMovement?.categoryId ?? defaultCategoryFor(startType));
    setAccountId(initialMovement?.accountId ?? accounts[0]?.id ?? "");
    setCardId(initialMovement?.cardId ?? cards[0]?.id ?? "");
    setMedium(initialMovement?.medium ?? "");
    setIncomeKind(initialMovement?.incomeKind ?? "sueldo");
    setDate(initialMovement?.date ?? todayISO());
    setTime(initialMovement?.time ?? "");
    setErrors([]);
    const previous = document.activeElement as HTMLElement | null;
    const frame = requestAnimationFrame(() => descriptionRef.current?.focus());
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        const dialog = closeRef.current?.closest('[role="dialog"]');
        const focusable = dialog?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]');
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialType, initialMovement, onClose]);

  if (!open) return null;
  const availableCategories = type === "income" ? categories.filter((item) => item.isIncome) : categories.filter((item) => !item.isIncome);
  const selectedCategory = availableCategories.some((item) => item.id === categoryId) ? categoryId : availableCategories[0]?.id ?? "";
  const paymentSourceGroups: SelectGroup[] = [
    { label: "Cuentas · débito", options: accounts.map((o) => ({ value: `acc:${o.id}`, label: o.name, emoji: o.emoji })) },
    ...(cards.length ? [{ label: "Tarjetas · crédito", options: cards.map((o) => ({ value: `card:${o.id}`, label: o.name, emoji: o.emoji })) }] : [])
  ];

  const switchType = (next: "income" | "expense") => {
    setType(next);
    setCategoryId(defaultCategoryFor(next));
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors: string[] = [];
    if (!description.trim()) nextErrors.push("Escribe una descripción breve.");
    if (!Number(amount) || Number(amount) <= 0) nextErrors.push("Ingresa un monto mayor que cero.");
    if (!date) nextErrors.push("Elige una fecha.");
    if (!selectedCategory) nextErrors.push(type === "income" ? "Elige una fuente de ingreso." : "Elige una categoría.");
    if (type === "income" && !accountId) nextErrors.push("Elige la cuenta de destino.");
    if (type === "expense" && paymentMethod === "debit" && !accountId) nextErrors.push("Elige la cuenta de débito.");
    if (type === "expense" && paymentMethod === "credit" && !cardId) nextErrors.push("Elige la tarjeta de crédito.");
    setErrors(nextErrors);
    if (nextErrors.length) return;
    onSubmit({ description: description.trim(), amount, type, behavior, categoryId: selectedCategory, date, time: time || undefined, paymentMethod, accountId, cardId, medium: medium || undefined, incomeKind: type === "income" ? incomeKind : undefined, extraordinary: type === "income" ? isExtraordinaryKind(incomeKind) : undefined });
    setDescription("");
    setAmount("");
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
            <button type="button" className={type === "income" ? "selected" : ""} onClick={() => switchType("income")} aria-pressed={type === "income"}><IconInflow /> Entrada</button>
            <button type="button" className={type === "expense" ? "selected expense" : ""} onClick={() => switchType("expense")} aria-pressed={type === "expense"}><IconOutflow /> Salida</button>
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
            <label className="field">
              <span>Hora <small>opcional</small></span>
              <input type="time" value={time} onChange={(event) => setTime(event.target.value)} aria-label="Hora del movimiento" />
            </label>
          </div>

          {type === "income" && (
            <div className="field">
              <span>Cuenta de destino</span>
              <Select value={accountId} onChange={setAccountId} ariaLabel="Cuenta de destino" options={accounts.map((o) => ({ value: o.id, label: o.name, emoji: o.emoji }))} />
            </div>
          )}
          {type === "income" && (
            <div className="field">
              <span>Tipo de ingreso {isExtraordinaryKind(incomeKind) && <small className="extra-flag">extraordinario · no cuenta para el promedio</small>}</span>
              <Select value={incomeKind} onChange={(v) => setIncomeKind(v as IncomeKind)} ariaLabel="Tipo de ingreso" options={INCOME_KIND_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} />
            </div>
          )}
          {type === "expense" && (
            <div className="field">
              <span>Pagado con</span>
              <Select
                value={paymentMethod === "credit" ? `card:${cardId}` : `acc:${accountId}`}
                onChange={(value) => { if (value.startsWith("card:")) { setPaymentMethod("credit"); setCardId(value.slice(5)); } else { setPaymentMethod("debit"); setAccountId(value.slice(4)); } }}
                ariaLabel="Pagado con"
                groups={paymentSourceGroups}
              />
            </div>
          )}

          {(type === "income" || (type === "expense" && paymentMethod === "debit")) && (
            <div className="field">
              <span>Medio de pago <small>independiente de la cuenta</small></span>
              <Select value={medium} onChange={(v) => setMedium(v as PaymentMedium | "")} ariaLabel="Medio de pago" options={[{ value: "", label: "Sin especificar" }, ...MEDIUM_OPTIONS.map((o) => ({ value: o.value, label: o.label, emoji: o.emoji }))]} />
            </div>
          )}

          {type === "expense" && (
            <fieldset className="behavior-field">
              <legend>Comportamiento</legend>
              {(["fixed", "flexible"] as const).map((value) => (
                <button type="button" key={value} className={behavior === value ? "selected" : ""} onClick={() => setBehavior(value)} aria-pressed={behavior === value}>
                  {behavior === value && <IconConfirmed size={14} />} {value === "fixed" ? "Fijo" : "Flexible"}
                </button>
              ))}
            </fieldset>
          )}

          <fieldset className="category-field">
            <legend>{type === "income" ? "Fuente" : "Categoría"}</legend>
            <div className="category-grid">
              {availableCategories.map((category) => {
                const Icon = category.icon;
                const selected = selectedCategory === category.id;
                return (
                  <button type="button" key={category.id} className={selected ? "selected" : ""} onClick={() => setCategoryId(category.id)} aria-pressed={selected}>
                    <span className="category-icon" style={{ color: category.color }}>{category.emoji ? <span role="img" aria-label={category.name}>{category.emoji}</span> : <Icon aria-hidden="true" />}</span>
                    <span>{category.name}</span>
                    {selected && <IconConfirmed className="category-check" size={14} />}
                  </button>
                );
              })}
            </div>
          </fieldset>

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
