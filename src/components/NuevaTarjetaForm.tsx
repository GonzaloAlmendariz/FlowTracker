/* Deudas › Tarjetas › Nueva tarjeta. Primero lo que dice el plástico y el estado
 * de cuenta; lo que casi nadie cambia, plegado.
 *
 * Los días van vacíos: con un 15 y un 5 puestos, quien no los cambiaba recibía
 * fechas de otra tarjeta (DEU-62). Con deuda y un estado cerrado que aún no
 * vence, se pide también el pago de este mes; sin él, toda la deuda va a la
 * fecha más próxima, porque pagar antes no genera mora (DEU-31). */
import { useId, useState } from "react";
import { compareISO, todayISO } from "../data/dates";
import { withDate } from "../data/format";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { cardCloseOf, cardDueForClose, cardLastClose } from "../data/selectors";
import { dateLabel } from "../state/display";
import { store } from "../state/useStore";
import { IconDisclosure } from "../visual-kit/icons";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { OverdueFields, overdueDraft, readOverdue } from "./OverdueForm";
import { Select } from "./Select";
import { issuerMonogram } from "./TaskPrimitives";
import { HojaPie } from "./HojaPie";

type Moneda = "PEN" | "USD";
type Campo = "name" | "limit" | "closingDay" | "dueDay" | "PEN" | "USD" | "mesPEN" | "mesUSD";
const PALABRA: Record<Moneda, string> = { PEN: "soles", USD: "dólares" };
const dia = (text: string): number | undefined => { const n = Number(text); return text.trim() && Number.isInteger(n) && n >= 1 && n <= 31 ? n : undefined; };

export function NuevaTarjetaForm({ onDone }: { onDone: () => void }) {
  const id = useId();
  const today = todayISO();
  const [name, setName] = useState("");
  const [issuer, setIssuer] = useState("");
  const [shortLabel, setShortLabel] = useState("");
  const [cardCurrencies, setCardCurrencies] = useState<"PEN_USD" | Moneda>("PEN_USD");
  const [lineCurrency, setLineCurrency] = useState<Moneda>("PEN");
  const [limit, setLimit] = useState("");
  const [closingDay, setClosingDay] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [debt, setDebt] = useState<Record<Moneda, string>>({ PEN: "", USD: "" });
  const [month, setMonth] = useState<Record<Moneda, string>>({ PEN: "", USD: "" });
  const [overdue, setOverdue] = useState(overdueDraft);
  const [overdueError, setOverdueError] = useState<string>();
  const [errors, setErrors] = useState<Partial<Record<Campo, string>>>({});
  const clear = (campo: Campo) => setErrors((current) => ({ ...current, [campo]: undefined }));

  const currencies: Moneda[] = cardCurrencies === "PEN_USD" ? ["PEN", "USD"] : [cardCurrencies];
  const debts = Object.fromEntries(currencies.map((currency) => [currency, parseMoneyToMinor(debt[currency] || "0", currency) ?? 0]));
  const closing = dia(closingDay);
  const due = dia(dueDay);
  const cycle = closing && due ? { closingDay: closing, dueDay: due } : undefined;
  const nextClose = cycle && cardCloseOf(cycle, today);
  const lastClose = cycle && cardLastClose(cycle, today);
  /* Hay un estado cerrado que todavía no vence: parte de la deuda se paga ya. */
  const payableOn = cycle && lastClose && compareISO(cardDueForClose(cycle, lastClose), today) >= 0 ? cardDueForClose(cycle, lastClose) : undefined;
  const withDebt = currencies.filter((currency) => debts[currency]! > 0);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const limitMinor = parseMoneyToMinor(limit || "0", lineCurrency);
    const statement: Record<string, number> = {};
    const next: Partial<Record<Campo, string>> = {
      name: name.trim() ? undefined : "Escribe un nombre para la tarjeta.",
      limit: limitMinor != null && limitMinor > 0 ? undefined : "Ingresa una línea mayor que cero.",
      closingDay: closing ? undefined : "Ingresa un día del 1 al 31.",
      dueDay: due ? undefined : "Ingresa un día del 1 al 31."
    };
    for (const currency of currencies) {
      const minor = parseMoneyToMinor(debt[currency] || "0", currency);
      if (minor == null || minor < 0) next[currency] = `Ingresa una deuda válida en ${PALABRA[currency]}.`;
      if (!payableOn || !minor || minor < 0) continue;
      const typed = month[currency].trim() ? parseMoneyToMinor(month[currency], currency) : minor;
      if (typed == null || typed < 0) next[`mes${currency}`] = "Ingresa un monto válido.";
      else if (typed > minor) next[`mes${currency}`] = "No puede superar la deuda de hoy.";
      else statement[currency] = typed;
    }
    if (Object.values(next).some(Boolean)) { setErrors(next); focusFirstInvalid(event.currentTarget); return; }
    const late = withDebt.length ? readOverdue(overdue, debts) : {};
    if (late.error) { setOverdueError(late.error); return; }
    const short = withDebt.find((currency) => payableOn && (late.value?.minorByCurrency[currency] ?? 0) > statement[currency]!);
    if (short) { setErrors({ [`mes${short}`]: `Ingresa ${formatMoney(late.value!.minorByCurrency[short]!, short)} o más: incluye la deuda vencida.` }); return; }
    const saved = store.upsertCard({
      openingOverdue: late.value,
      negotiatingSince: late.value && overdue.negotiating ? today : undefined,
      name: name.trim(),
      issuerName: issuer.trim() || undefined,
      shortLabel,
      currency: currencies[0]!,
      currencies,
      creditLineCurrency: lineCurrency,
      creditLimitMinor: limitMinor ?? 0,
      closingDay: closing!,
      dueDay: due!,
      openingDebtMinor: debts[currencies[0]!] ?? 0,
      openingDebtMinorByCurrency: debts
    }, payableOn && withDebt.length ? statement : undefined);
    if (!saved) { setErrors({ name: store.getSnapshot().notice?.message ?? "No se pudo guardar la tarjeta." }); return; }
    onDone();
  };

  const attrs = (campo: Campo) => ({ "aria-invalid": Boolean(errors[campo]), "aria-describedby": errors[campo] ? `${id}-${campo}-error` : undefined });
  const caja = (campo: Campo) => `field ${errors[campo] ? "is-error" : ""}`.trim();
  const error = (campo: Campo) => <FieldError id={`${id}-${campo}-error`}>{errors[campo]}</FieldError>;

  return (
    <form className="inline-category-form panel-form card-create-form" onSubmit={submit}>
      <div className="cuenta-par">
        <label className={caja("name")}><span>Nombre</span><input autoFocus value={name} onChange={(e) => { setName(e.target.value); clear("name"); }} placeholder="Ej. Visa BCP" {...attrs("name")} />{error("name")}</label>
        <label className="field"><span>Emisor <small>opcional</small></span><input value={issuer} onChange={(e) => setIssuer(e.target.value)} placeholder="Ej. BCP" /></label>
      </div>
      <div className="cuenta-par">
        <label className={caja("limit")}><span>Línea de crédito</span><span className="input-affix"><b>{simboloDeMoneda(lineCurrency)}</b><input inputMode="decimal" value={limit} onChange={(e) => { setLimit(e.target.value); clear("limit"); }} placeholder="0.00" {...attrs("limit")} /></span>{error("limit")}</label>
        <label className="field"><span>Moneda de la línea</span><Select value={lineCurrency} onChange={(value) => { setLineCurrency(value as Moneda); clear("limit"); }} ariaLabel="Moneda de la línea compartida" options={[{ value: "PEN", label: "Soles (PEN)" }, { value: "USD", label: "Dólares (USD)" }]} /></label>
      </div>
      <div className="cuenta-par">
        <label className={caja("closingDay")}><span>Día de cierre</span><input inputMode="numeric" value={closingDay} placeholder="Día" onChange={(e) => { setClosingDay(e.target.value); clear("closingDay"); }} {...attrs("closingDay")} />{error("closingDay")}</label>
        <label className={caja("dueDay")}><span>Día de pago</span><input inputMode="numeric" value={dueDay} placeholder="Día" onChange={(e) => { setDueDay(e.target.value); clear("dueDay"); }} {...attrs("dueDay")} />{error("dueDay")}</label>
      </div>
      {cycle && nextClose
        ? (
          <section className="linea-de-compra" aria-label="Compra de hoy" aria-live="polite">
            <h3>Compra de hoy</h3>
            <ol>
              <li><span>Compra</span><b>{withDate(dateLabel, today)}</b></li>
              <li><span>Cierre</span><b>{withDate(dateLabel, nextClose)}</b></li>
              <li><span>Pago</span><b>{withDate(dateLabel, cardDueForClose(cycle, nextClose))}</b></li>
            </ol>
          </section>
        )
        : <p className="card-ledger-hint">Los dos días figuran en tu estado de cuenta como fecha de cierre y último día de pago.</p>}
      <div className="cuenta-par">
        {currencies.map((currency) => (
          <label key={currency} className={caja(currency)}><span>Deuda de hoy en {PALABRA[currency]}</span><span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input inputMode="decimal" value={debt[currency]} onChange={(e) => { setDebt((current) => ({ ...current, [currency]: e.target.value })); clear(currency); clear(`mes${currency}`); }} placeholder="0.00" {...attrs(currency)} /></span>{error(currency)}</label>
        ))}
      </div>
      {payableOn && withDebt.length > 0 && (
        <div className="cuenta-par">
          {withDebt.map((currency) => (
            <label key={currency} className={caja(`mes${currency}`)}><span>Pago de este mes en {PALABRA[currency]}</span>
              <span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input inputMode="decimal" value={month[currency]} onChange={(e) => { setMonth((current) => ({ ...current, [currency]: e.target.value })); clear(`mes${currency}`); }} placeholder={formatMoney(debts[currency]!, currency).replace(/^\D+/, "")} {...attrs(`mes${currency}`)} /></span>
              {error(`mes${currency}`)}
            </label>
          ))}
          <small className="field-hint">Sin monto se usa toda la deuda, con pago el {withDate(dateLabel, payableOn)}</small>
        </div>
      )}
      <OverdueFields card label="Deuda vencida" debts={debts} draft={overdue} onChange={(draft) => { setOverdue(draft); setOverdueError(undefined); }} error={overdueError} />
      <details className="tarjeta-mas">
        <summary>Más opciones <IconDisclosure size={16} aria-hidden="true" /></summary>
        <div className="cuenta-par">
          <label className="field"><span>Monedas de consumo</span><Select value={cardCurrencies} onChange={(value) => { setCardCurrencies(value as "PEN_USD" | Moneda); setErrors({}); }} ariaLabel="Monedas de consumo de la tarjeta" options={[{ value: "PEN_USD", label: "Soles y dólares" }, { value: "PEN", label: "Solo soles" }, { value: "USD", label: "Solo dólares" }]} /></label>
          <label className="field"><span>Abreviatura <small>hasta 3 letras</small></span><input value={shortLabel} maxLength={3} autoCapitalize="characters" onChange={(e) => setShortLabel(e.target.value.toLocaleUpperCase("es-PE"))} placeholder={name.trim() || issuer.trim() ? issuerMonogram(issuer, name) : "Ej. VS"} /></label>
        </div>
        <p className="card-ledger-hint">Las monedas comparten una sola línea. Cada consumo se paga en su moneda.</p>
      </details>
      <HojaPie><button className="button-primary" type="submit">Crear tarjeta</button></HojaPie>
    </form>
  );
}
