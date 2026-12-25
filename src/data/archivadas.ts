import type { ProfileDocument } from "./model";
import { formatMoney } from "./money";
import { accountBalance } from "./selectors";

/** Corregir o eliminar un movimiento de una cuenta archivada le devuelve saldo, y ese
 *  dinero no entra en ningún total. El aviso del cambio lo dice, con espacio delante. */
export const avisoDeArchivadas = (antes: ProfileDocument, despues: ProfileDocument): string => despues.accounts
  .filter((account) => account.archived && account.deletedAt == null)
  .flatMap((account) => {
    const saldo = accountBalance(despues, account.id);
    return saldo === 0 || saldo === accountBalance(antes, account.id) ? [] : [` La cuenta archivada ${account.name} quedó con ${formatMoney(saldo, account.currency)}, fuera del total.`];
  })
  .join("");
