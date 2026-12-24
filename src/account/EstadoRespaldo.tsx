/* Ajustes › Respaldo, arriba: qué está guardado y qué falta. Tres hechos, sin
 * juicio: hasta cuándo llegó la cuenta, cuándo se bajó el último archivo y
 * cuántas fotos viven solo en este aparato. */
import { useSyncExternalStore } from "react";
import { SectionHeading, SettingRow } from "../components/ProductPrimitives";
import { useCuantasFotos } from "../components/VoucherPhotos";
import { diaYHora } from "../lib/cuando";
import { lastBackupAt, onBackup } from "../lib/deviceSafety";
import { IconDocument, IconPhoto, IconSync } from "../visual-kit/icons";
import { account } from "./controller";
import { nombreDelAparato } from "./device";
import { leerSubido } from "./localWipe";

const mayuscula = (texto: string) => texto.replace(/^./, (letra) => letra.toUpperCase());

export interface HechosDelRespaldo { alDia: boolean; revisado?: number; archivo?: number; fotos: number }

/** El renglón de la lista de Ajustes: solo dice «al día» si se acaba de comprobar. */
export const resumenDelRespaldo = ({ alDia, fotos }: HechosDelRespaldo): string =>
  `${fotos ? (alDia ? "Al día" : "Sin actualizar") : alDia ? "Cuenta al día" : "Cuenta sin actualizar"}${fotos ? `, ${fotos === 1 ? "1 foto" : `${fotos} fotos`} sin copia` : ""}`;

export const detalleDeLaCuenta = ({ alDia, revisado }: HechosDelRespaldo, ahora = Date.now()): string =>
  !revisado ? "Sin sincronizar todavía"
    : `${alDia ? "Al día" : "Última revisión"}, ${diaYHora(revisado, ahora)}`;

export function useRespaldo(): HechosDelRespaldo & { conCuenta: boolean } {
  const estado = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const fotos = useCuantasFotos();
  const archivo = useSyncExternalStore(onBackup, lastBackupAt, lastBackupAt);
  const guardado = leerSubido()?.at || undefined;
  /* Mientras sincroniza vale lo último comprobado: si no, parpadeaba. */
  const alDia = estado.phase === "ready" || (estado.phase === "working" && estado.lastSyncedAt != null);
  return { conCuenta: estado.phase !== "anonymous", alDia, revisado: estado.lastSyncedAt ?? guardado, archivo, fotos };
}

export function EstadoRespaldo({ hechos }: { hechos: HechosDelRespaldo & { conCuenta: boolean } }) {
  const { conCuenta, archivo, fotos } = hechos;
  return (
    <section className="paper-section route-surface settings-section estado-respaldo">
      <SectionHeading title="Estado del respaldo" />
      {conCuenta && <SettingRow icon={IconSync} title="Cuenta" detail={detalleDeLaCuenta(hechos)}>{null}</SettingRow>}
      <SettingRow icon={IconDocument} title="Último archivo" detail={archivo ? mayuscula(diaYHora(archivo)) : `Ninguno desde ${nombreDelAparato(true)}`}>{null}</SettingRow>
      <SettingRow icon={IconPhoto} title="Fotos de vouchers" detail={fotos === 0 ? "Sin fotos" : `${fotos === 1 ? "1 foto" : `${fotos} fotos`} solo en ${nombreDelAparato(true)}, sin copia`}>{null}</SettingRow>
    </section>
  );
}
