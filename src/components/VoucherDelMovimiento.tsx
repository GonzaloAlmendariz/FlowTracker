/* El voucher dentro del detalle de un movimiento: el papel a la vista, no una
 * línea que diga que existe. */
import { useMemo, useState } from "react";
import { store } from "../state/useStore";
import { IconOpen } from "../visual-kit/icons";
import { MiniaturaVoucher, useUrlDe } from "./MiniaturaVoucher";
import { VisorVouchers } from "./VisorVouchers";
import { comoVoucher, sitioDelVoucher, useVouchersDe } from "./voucherDatos";

export function VoucherDelMovimiento({ movementId }: { movementId: string }) {
  const { profileId } = store.getSnapshot().document;
  const sitio = useMemo(() => sitioDelVoucher(profileId, movementId), [profileId, movementId]);
  const filas = useVouchersDe(sitio.profileId, sitio.movementId);
  const vouchers = useMemo(() => filas.map(comoVoucher), [filas]);
  const [abierto, setAbierto] = useState<number | null>(null);
  const primero = vouchers[0];
  const url = useUrlDe(primero?.blob);
  if (!primero) return null;
  return (
    <>
      <button type="button" className="voucher-detalle" aria-haspopup="dialog" onClick={() => setAbierto(0)}>
        <span className="voucher-detalle-foto"><MiniaturaVoucher type={primero.type} url={url} datos={primero.datos} /></span>
        <span className="voucher-detalle-pie"><strong>{vouchers.length === 1 ? "Ver voucher" : `Ver ${vouchers.length} vouchers`}</strong><IconOpen aria-hidden="true" /></span>
      </button>
      <VisorVouchers vouchers={vouchers} abierto={abierto} onClose={() => setAbierto(null)} />
    </>
  );
}
