/* Lo que toca pagar de las tarjetas en el ciclo (cabecera de Deudas › Tarjetas).
 *
 * Antes sólo contaba los vencimientos de HOY en adelante: un estado que venció
 * el 5 sin pagarse desaparecía de la cabecera, que decía «A pagar: S/ 0.00»,
 * mientras la fila de la tarjeta mostraba S/ 283.33 y el Calendario lo marcaba
 * vencido. Un estado vencido e impago es lo PRIMERO que toca pagar: entra al
 * total y se marca como vencido. */
import type { CardView } from "./views";

export interface CardDue {
  cardId: string;
  date: string;
  currency: string;
  amountMinor: number;
  /** Venció antes de hoy y sigue sin pagarse. */
  overdue: boolean;
  /** Vencido en negociación: se muestra, pero no entra a lo que toca pagar. */
  aside?: boolean;
}

export const cardDuesInCycle = (cards: readonly CardView[], cycle: { startDate: string; endDate: string }, today: string): CardDue[] =>
  cards.flatMap((card) => card.currencyLanes.flatMap((lane) => {
    const dues: CardDue[] = [];
    if (lane.currentMinor > 0) {
      /* Lo vencido va con su fecha (`overdueStatement`, la vara de la fila de la
         tarjeta): con el estado vencido el 5 y el vigente ya corrido al mes
         siguiente, mirar sólo `dueOfCurrent` dejaba la cabecera en «A pagar:
         S/ 0.00» mientras la fila decía «venció 5 dic.» (barrido, 2026-12-17).
         Sólo esa parte es vencida; lo que queda del estado vigente conserva su
         fecha y su corte de ciclo. */
      const overdueMinor = Math.min(lane.overdueMinor, lane.currentMinor);
      if (overdueMinor > 0) dues.push({ cardId: card.id, date: lane.overdueOn ?? card.dueOfCurrent, currency: lane.currency, amountMinor: overdueMinor, overdue: true, ...(lane.overdueAside ? { aside: true } : {}) });
      const rest = lane.currentMinor - overdueMinor;
      const overdue = card.dueOfCurrent < today;
      // Vencido: cuenta aunque haya vencido en un ciclo anterior; lo que vence más
      // allá del fin del ciclo no es de este ciclo.
      // Dos estados cerrados sin vencer: el día en que uno cierra y el anterior vence.
      const ahead = !overdue && lane.closedAhead?.length ? lane.closedAhead : [{ date: card.dueOfCurrent, amountMinor: rest }];
      for (const { date, amountMinor } of ahead) {
        if (amountMinor > 0 && (overdue || date <= cycle.endDate)) dues.push({ cardId: card.id, date, currency: lane.currency, amountMinor, overdue });
      }
    }
    if (lane.nextMinor > 0 && card.dueOfNext >= today && card.dueOfNext >= cycle.startDate && card.dueOfNext <= cycle.endDate) {
      dues.push({ cardId: card.id, date: card.dueOfNext, currency: lane.currency, amountMinor: lane.nextMinor, overdue: false });
    }
    return dues;
  }));

export const dueTotalsByCurrency = (dues: readonly CardDue[]): Map<string, { totalMinor: number; overdueMinor: number }> =>
  dues.reduce((map, due) => {
    const entry = map.get(due.currency) ?? { totalMinor: 0, overdueMinor: 0 };
    entry.totalMinor += due.amountMinor;
    if (due.overdue) entry.overdueMinor += due.amountMinor;
    return map.set(due.currency, entry);
  }, new Map<string, { totalMinor: number; overdueMinor: number }>());
