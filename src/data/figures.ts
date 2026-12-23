/* Una sola verdad para cada cifra (plan 2027, fase 1).
 *
 * El censo del 2026-12-11 encontró cinco preguntas con dos o tres respuestas en
 * la app: «Patrimonio neto» valía S/ 4,444.63 en Cuentas y S/ 8,810.63 en el
 * gráfico de Inicio; «En tus cuentas» S/ 24,264.90 en Inicio y «Saldo actual»
 * S/ 28,630.90 en el Calendario; «A pagar» S/ 0.00 con la Visa vencida. Ninguna
 * cuenta estaba mal: cada pantalla decidía por su lado si sumar los dólares al
 * tipo de cambio, y sólo algunas lo decían.
 *
 * Este módulo fija dos cosas:
 *  1. El LENTE: con qué documento y en qué moneda se leen las cifras. Lo decide
 *     la preferencia «Cómo ver tus montos», una sola vez, y toda cifra de
 *     cabecera, bloque o lectura pasa por aquí. Cuando suma monedas, lleva su
 *     marca de estimado.
 *  2. El GLOSARIO: el nombre y la definición de cada cifra canónica. Una
 *     etiqueta de cifra en la app sale de aquí; la prueba del glosario impide
 *     que dos nombres digan lo mismo o que un nombre diga dos cosas.
 */

import type { ProfileDocument } from "./model";
import { activeCurrencies, convertDocumentTo } from "./selectors";
import { dateLong } from "./format";

export interface MoneyLens {
  /** El documento que leen las cifras: convertido a la base cuando la vista suma monedas. */
  doc: ProfileDocument;
  /** La moneda en que se escriben todas las cifras de esta vista. */
  currency: string;
  /** Suma monedas al tipo de cambio declarado. */
  combined: boolean;
  /** La marca larga, para el pie de un grupo de cifras. Sólo si `combined`. */
  estimate?: string;
  /** La marca corta, para ir junto a una cifra. Sólo si `combined`. */
  estimateShort?: string;
}

const rateFormat = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** Cómo se leen las cifras de este documento. Puro: la misma entrada da el mismo lente. */
export const moneyLens = (doc: ProfileDocument, baseCurrency: string): MoneyLens => {
  const currencies = activeCurrencies(doc);
  const combinedDoc = currencies.length > 1 ? convertDocumentTo(doc, baseCurrency) : null;
  const combined = doc.preferences.combinedCurrencyView !== false && combinedDoc != null;
  const preferred = doc.preferences.preferredCurrency;
  const currency = combined ? baseCurrency : preferred && currencies.includes(preferred) ? preferred : currencies[0] ?? baseCurrency;
  const fx = doc.preferences.manualFxRate;
  const usd = fx?.rates.USD;
  const estimate = combined && usd != null
    ? `Estimado: todo en ${baseCurrency}, con 1 USD = S/ ${rateFormat.format(usd)} declarado el ${dateLong(fx!.asOf)}.`
    : undefined;
  const estimateShort = combined && usd != null ? `estimado · 1 USD = S/ ${rateFormat.format(usd)}` : undefined;
  return { doc: combined ? combinedDoc! : doc, currency, combined, estimate, estimateShort };
};

export type FigureId =
  | "disponible"
  | "capacidadDePago"
  | "enCuentas"
  | "deudaTotal"
  | "cuentasMenosDeudas"
  | "patrimonioNeto"
  | "aPagar"
  | "porAsignar"
  | "diferencia";

export interface FigureDefinition {
  /** El nombre que lleva en pantalla. Ninguna otra cifra lo usa. */
  label: string;
  /** Qué suma, en una frase que entiende quien no lleva contabilidad. */
  definition: string;
}

/** Las cifras canónicas. Cada pregunta tiene una; cada nombre dice una sola cosa. */
export const FIGURES: Record<FigureId, FigureDefinition> = {
  disponible: {
    label: "Disponible",
    definition: "Lo que puedes gastar hasta tu próximo sueldo: lo que hay en tus cuentas menos lo que vence antes. Una compra con tarjeta que se paga con un sueldo posterior sólo lo reduce en lo que ese sueldo no cubra."
  },
  capacidadDePago: {
    label: "Capacidad de pago",
    definition: "Lo que puedes comprar con tarjeta según el sueldo que la paga: el saldo anterior y tus ingresos, menos la casa, los fijos, las cuotas y las compras que se pagan con ese sueldo. El monto es el mismo para todas las tarjetas que paga; lo que no uses pasa al siguiente."
  },
  enCuentas: {
    label: "En tus cuentas",
    definition: "El saldo de tus cuentas y billeteras de uso diario. No incluye CTS, detracciones, ahorro fuera de tus cuentas ni inversiones."
  },
  deudaTotal: {
    label: "Tarjetas y préstamos",
    definition: "Todo lo que debes: la deuda de tus tarjetas, cuotas futuras incluidas, más el saldo de tus préstamos."
  },
  cuentasMenosDeudas: {
    label: "Cuentas menos deudas",
    definition: "En tus cuentas menos tarjetas y préstamos. Es la parte de uso diario del patrimonio."
  },
  patrimonioNeto: {
    label: "Patrimonio neto",
    definition: "Todo aquello de lo que dispones (cuentas, ahorro fuera de tus cuentas, inversiones y bienes) menos todo lo que debes (tarjetas y préstamos)."
  },
  aPagar: {
    label: "A pagar",
    definition: "Los estados de cuenta de tus tarjetas que vencen hasta el fin del ciclo, más los que ya vencieron sin pagarse."
  },
  porAsignar: {
    label: "Por asignar",
    definition: "Lo que todavía no tiene categoría en tu plan del ciclo."
  },
  diferencia: {
    label: "Diferencia",
    definition: "Lo que entró menos lo que salió en el período."
  }
};

export const figureLabel = (id: FigureId): string => FIGURES[id].label;
