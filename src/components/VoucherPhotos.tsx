/* Ajustes › Respaldo: las fotos de los vouchers, que no van en el respaldo ni
 * en la cuenta. Bajarlas y volver a ponerlas. */
import { useEffect, useRef, useState } from "react";
import { countAttachments, onAttachmentsChange } from "../data/attachments";
import { archivoDeFotos, restaurarFotos } from "../data/attachmentsArchive";
import { mensajeParaLaPersona } from "../account/session";
import { descargarArchivo } from "../lib/download";
import { store } from "../state/useStore";
import { IconExport, IconRestore } from "../visual-kit/icons";

export const cuantasFotos = (n: number) => (n === 1 ? "1 foto" : `${n} fotos`);

export const textoRestauradas = ({ puestas, omitidas }: { puestas: number; omitidas: number }) => {
  const listas = puestas === 1 ? "1 foto restaurada." : `${puestas} fotos restauradas.`;
  if (!omitidas) return listas;
  return `${listas} ${omitidas === 1 ? "1 no se pudo poner; sigue" : `${omitidas} no se pudieron poner; siguen`} en el archivo que descargaste.`;
};

/** Baja todas las fotos de este aparato en un archivo. Lo usan esta sección y
 *  el aviso de Ajustes › Cuenta antes de cerrar sesión. */
export async function descargarFotos(): Promise<number> {
  const { archivo, cuantas } = await archivoDeFotos((id) => store.documentOf(id));
  descargarArchivo(archivo, `flowtracker-fotos-${new Date().toLocaleDateString("en-CA")}.zip`, "application/zip");
  return cuantas;
}

export function useCuantasFotos(inicial = 0): number {
  const [cuantas, setCuantas] = useState(inicial);
  useEffect(() => {
    let vivo = true;
    const contar = () => { void countAttachments().then((n) => { if (vivo) setCuantas(n); }); };
    contar();
    const soltar = onAttachmentsChange(contar);
    return () => { vivo = false; soltar(); };
  }, []);
  return cuantas;
}

export function VoucherPhotos({ inicial }: { inicial?: number } = {}) {
  const cuantas = useCuantasFotos(inicial);
  const entrada = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const hacer = async (accion: () => Promise<string>) => {
    setOcupado(true); setAviso(""); setError("");
    try { setAviso(await accion()); }
    catch (causa) { setError(mensajeParaLaPersona(causa, "No se pudo completar. Inténtalo otra vez.")); }
    finally { setOcupado(false); }
  };
  return (
    <div className="backup-full">
      <h3>Fotos de vouchers</h3>
      <p>{cuantas === 0
        ? "No hay fotos en este aparato. Si tienes un archivo con tus fotos, puedes restaurarlo aquí."
        : `Hay ${cuantasFotos(cuantas)} solo en este aparato: no van en el respaldo ni en tu cuenta.`}</p>
      <div className="backup-actions">
        <button className="button-secondary" type="button" disabled={ocupado || cuantas === 0} onClick={() => void hacer(async () => `Descargaste ${cuantasFotos(await descargarFotos())}.`)}>
          <IconExport aria-hidden="true" /> Descargar fotos
        </button>
        <input ref={entrada} className="sr-only" type="file" accept="application/zip,.zip" tabIndex={-1} aria-label="Seleccionar archivo de fotos"
          onChange={(event) => { const archivo = event.target.files?.[0]; event.target.value = ""; if (archivo) void hacer(async () => { return textoRestauradas(await restaurarFotos(archivo)); }); }} />
        <button className="button-secondary" type="button" disabled={ocupado} onClick={() => entrada.current?.click()}>
          <IconRestore aria-hidden="true" /> Restaurar fotos
        </button>
      </div>
      {aviso && <p role="status">{aviso}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
