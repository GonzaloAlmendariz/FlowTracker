/* La forma de pago, a la vista y elegida cada vez (Gonzalo, 2026-12-13: «la
 * forma de pago sí es algo que siempre debo agregar al registrar un gasto o
 * ingreso»). El formulario corto la escondía en el renglón de abajo y ponía
 * sola la última cuenta usada en el aparato, así que un gasto podía quedar en
 * la cuenta equivocada sin que nadie lo eligiera.
 *
 * Aquí se arma la fila de botones: cuentas, medios que salen de una cuenta
 * (Yape, Plin…) y tarjetas, las que más usas primero. Nada viene marcado: el
 * diálogo pide un toque antes de guardar. */
import type { Movement } from "../data/model";
import type { LedgerOption } from "./display";

export type PaymentChoiceKind = "account" | "medio" | "card";

export interface PaymentChoice {
  /** `acc:{id}`, `medio:{id}` o `card:{id}:{moneda}`: el mismo vocabulario que el selector. */
  key: string;
  kind: PaymentChoiceKind;
  id: string;
  label: string;
  emoji?: string;
  /** La cuenta de la que sale (cuenta: ella misma; medio: la que declara). */
  accountId?: string;
  /** Moneda de la tarjeta para esta opción. */
  currency?: string;
}

export interface InstrumentOption { value: string; label: string; emoji?: string; accountId?: string }

const conMoneda = (name: string, currency: string | undefined) =>
  currency && currency !== "PEN" ? `${name} · ${currency}` : name;

/* Las tarjetas se cuentan por tarjeta, no por moneda: los gastos antiguos no
   guardan la moneda de la tarjeta. */
const rankKey = (choice: PaymentChoice) => choice.kind === "card" ? `card:${choice.id}` : choice.key;

export const paymentKey = {
  account: (id: string) => `acc:${id}`,
  medio: (id: string) => `medio:${id}`,
  card: (id: string, currency: string) => `card:${id}:${currency}`
};

/** Las opciones de la fila, en orden: primero las más usadas, luego cuentas, medios y tarjetas. */
export function paymentChoices(input: {
  type: "income" | "expense";
  accounts: LedgerOption[];
  cards: LedgerOption[];
  instruments: InstrumentOption[];
  frequent?: string[];
}): PaymentChoice[] {
  const accounts = input.accounts.filter((account) => !account.archived);
  const accountIds = new Set(accounts.map((account) => account.id));
  const base: PaymentChoice[] = accounts.map((account) => ({ key: paymentKey.account(account.id), kind: "account", id: account.id, label: conMoneda(account.name, account.currency), emoji: account.emoji, accountId: account.id }));
  if (input.type === "expense") {
    /* Sólo los medios que declaran una cuenta viva: elegir uno ya dice de
       dónde salió la plata. Los que no la declaran siguen en «Más detalles». */
    for (const instrument of input.instruments) {
      if (!instrument.accountId || !accountIds.has(instrument.accountId)) continue;
      base.push({ key: paymentKey.medio(instrument.value), kind: "medio", id: instrument.value, label: instrument.label, emoji: instrument.emoji, accountId: instrument.accountId });
    }
    for (const card of input.cards) {
      if (card.archived) continue;
      base.push({ key: paymentKey.card(card.id, card.currency), kind: "card", id: card.id, label: conMoneda(card.name, card.currency), emoji: card.emoji, currency: card.currency });
    }
  }
  const rank = new Map((input.frequent ?? []).map((key, index) => [key, index]));
  const rankOf = (choice: PaymentChoice) => rank.get(rankKey(choice)) ?? Infinity;
  return base
    .map((choice, index) => ({ choice, index }))
    .sort((a, b) => rankOf(a.choice) - rankOf(b.choice) || a.index - b.index)
    .map(({ choice }) => choice);
}

/** Con qué se pagó (o a dónde entró) cada movimiento de los últimos meses, de más a menos usado. */
export function frequentPaymentKeys(movements: readonly Movement[], kind: "income" | "expense", since: string): string[] {
  const counts = new Map<string, number>();
  for (const movement of movements) {
    if (movement.deletedAt != null || movement.date < since) continue;
    let key: string | undefined;
    if (kind === "expense" && movement.kind === "expense") {
      if (movement.paymentMethod === "credit" && movement.cardId) key = `card:${movement.cardId}`;
      else if (movement.instrumentId) key = paymentKey.medio(movement.instrumentId);
      else if (movement.accountId) key = paymentKey.account(movement.accountId);
    } else if (kind === "income" && movement.kind === "income" && movement.accountId) {
      key = paymentKey.account(movement.accountId);
    }
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].sort((x, y) => y[1] - x[1]).map(([key]) => key);
}
