/* Ajustes › Respaldo: las fotos de los vouchers, que no van en el respaldo ni
 * en la cuenta. Se ven en miniatura, se abren en grande, se bajan y se vuelven
 * a poner. */
import { useEffect, useMemo, useRef, useState } from "react";
import { allAttachments, countAttachments, onAttachmentsChange, withoutCopies, type Attachment } from "../data/attachments";
import { archivoDeFotos, restaurarFotos } from "../data/attachmentsArchive";
import { mensajeParaLaPersona } from "../account/session";
import { abiertaComoApp } from "../account/device";
import { almacenamientoConservado } from "../lib/deviceSafety";
import { descargarArchivo } from "../lib/download";
import { store } from "../state/useStore";
import { IconExport, IconRestore } from "../visual-kit/icons";
import { MiniaturaVoucher, useUrlDe } from "./MiniaturaVoucher";
import { VisorVouchers } from "./VisorVouchers";
import { comoVoucher, porMes, sigueEnElLibro, type Voucher } from "./voucherDatos";
import { DetailSheet } from "./TaskPrimitives";

export const cuantasFotos = (n: number) => (n === 1 ? "1 foto" : `${n} fotos`);

export const textoRestauradas = ({ puestas, omitidas }: { puestas: number; omitidas: number }) => {
  const listas = puestas === 1 ? "1 foto restaurada." : `${puestas} fotos restauradas.`;
  if (!omitidas) return listas;
  return `${listas} ${omitidas === 1 ? "1 no se pudo agregar y sigue" : `${omitidas} no se pudieron agregar y siguen`} en el archivo que descargaste.`;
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

const FILA = 8;
const PAGINA = 60;
const megas = (bytes: number) => (bytes < 100_000 ? "menos de 0.1 MB" : `${(bytes / 1_000_000).toFixed(1)} MB`);

function Miniatura({ voucher, onOpen, conDatos = false }: { voucher: Voucher; onOpen: () => void; conDatos?: boolean }) {
  const url = useUrlDe(voucher.blob);
  const { titulo, fecha, monto } = voucher.datos;
  return (
    <button type="button" className="voucher-mini" aria-haspopup="dialog" onClick={onOpen} aria-label={`Ver ${titulo}${fecha ? `, ${fecha}` : ""}${monto ? `, ${monto}` : ""}`}>
      <span className="voucher-mini-foto"><MiniaturaVoucher type={voucher.type} url={url} datos={voucher.datos} /></span>
      {conDatos && <span className="voucher-mini-datos"><strong>{titulo}</strong><span>{monto ?? fecha}</span></span>}
    </button>
  );
}

/** Las fotos de este aparato, la más nueva primero. */
function useFotos(): Attachment[] {
  const [fotos, setFotos] = useState<Attachment[]>([]);
  useEffect(() => {
    let vivo = true;
    const leer = () => { void allAttachments().then((filas) => { if (vivo) setFotos(withoutCopies(filas, sigueEnElLibro).sort((a, b) => b.createdAt - a.createdAt)); }).catch(() => { /* sin IndexedDB no hay fotos */ }); };
    leer();
    const soltar = onAttachmentsChange(leer);
    return () => { vivo = false; soltar(); };
  }, []);
  return fotos;
}

export function VoucherPhotos({ inicial }: { inicial?: number } = {}) {
  const fotos = useFotos();
  const contadas = useCuantasFotos(inicial);
  const cuantas = fotos.length || contadas;
  const entrada = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [galeria, setGaleria] = useState(false);
  const [viendo, setViendo] = useState<number | null>(null);
  const [visibles, setVisibles] = useState(PAGINA);
  /* Sin esa promesa, Safari vacía lo de una página que no se abre en días. La
     app de la pantalla de inicio queda fuera de esa regla. */
  const [borrable, setBorrable] = useState(false);
  useEffect(() => {
    let vivo = true;
    if (!abiertaComoApp()) void almacenamientoConservado().then((conservado) => { if (vivo) setBorrable(conservado === false); });
    return () => { vivo = false; };
  }, []);
  const hacer = async (accion: () => Promise<string>) => {
    setOcupado(true); setAviso(""); setError("");
    try { setAviso(await accion()); }
    catch (causa) { setError(mensajeParaLaPersona(causa, "No se pudo completar. Inténtalo otra vez.")); }
    finally { setOcupado(false); }
  };
  /* En el orden de la galería: por mes del gasto, lo más nuevo primero. */
  const meses = useMemo(() => porMes(fotos.map(comoVoucher)), [fotos]);
  const vouchers = useMemo(() => meses.flatMap((mes) => mes.vouchers), [meses]);
  const ver = (voucher: Voucher) => setViendo(vouchers.indexOf(voucher));
  return (
    <div className="backup-full vouchers">
      <div className="vouchers-cabeza">
        <div>
          <h3>Fotos de vouchers</h3>
          <p>{cuantas === 0
            ? "Sin fotos en este aparato."
            : `${cuantasFotos(cuantas)}${fotos.length ? `, ${megas(fotos.reduce((suma, foto) => suma + foto.size, 0))}` : ""}. Sin copia en tu cuenta.`}</p>
        </div>
        {fotos.length > 1 && <button className="button-secondary" type="button" aria-haspopup="dialog" onClick={() => setGaleria(true)}>Ver todas</button>}
      </div>
      {cuantas === 0 ? (
        <div className="vouchers-vacio">
          <span className="vouchers-vacio-dibujo" aria-hidden="true"><MiniaturaVoucher type="application/pdf" datos={{ titulo: "Mercado", monto: "S/ 48.90", emoji: "🛒", color: "var(--cat-food)" }} /><MiniaturaVoucher type="application/pdf" datos={{ titulo: "Taxi", monto: "S/ 12.00", emoji: "🚕", color: "var(--cat-transport)" }} /></span>
          <p>Se agregan al registrar un gasto.</p>
        </div>
      ) : (
        <ul className="vouchers-tira">
          {vouchers.slice(0, FILA).map((voucher) => <li key={voucher.id}><Miniatura voucher={voucher} onOpen={() => ver(voucher)} /></li>)}
        </ul>
      )}
      {borrable && cuantas > 0 && <p className="vouchers-aviso">El navegador puede borrarlas si pasan varios días sin abrir la app. Descárgalas para conservarlas.</p>}
      <div className="backup-actions">
        {cuantas > 0 && (
          <button className="button-secondary" type="button" disabled={ocupado} onClick={() => void hacer(async () => `Descargaste ${cuantasFotos(await descargarFotos())}.`)}>
            <IconExport aria-hidden="true" /> Descargar fotos
          </button>
        )}
        <input ref={entrada} className="sr-only" type="file" accept="application/zip,.zip" tabIndex={-1} aria-label="Seleccionar archivo de fotos"
          onChange={(event) => { const archivo = event.target.files?.[0]; event.target.value = ""; if (archivo) void hacer(async () => { return textoRestauradas(await restaurarFotos(archivo)); }); }} />
        <button className="button-secondary" type="button" disabled={ocupado} onClick={() => entrada.current?.click()}>
          <IconRestore aria-hidden="true" /> Restaurar fotos
        </button>
      </div>
      {aviso && <p role="status">{aviso}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}

      <DetailSheet open={galeria} title="Vouchers" onClose={() => setGaleria(false)} action={<span className="voucher-hoja-cuenta">{cuantasFotos(cuantas)}</span>}>
        <div className="voucher-hoja">
          {meses.map(({ mes, titulo, vouchers: delMes }, i) => {
            const antes = meses.slice(0, i).reduce((suma, m) => suma + m.vouchers.length, 0);
            const caben = delMes.slice(0, Math.max(0, visibles - antes));
            return caben.length > 0 && (
              <section key={mes} aria-label={titulo}>
                <h3>{titulo}<span>{delMes.length}</span></h3>
                <ul className="vouchers-galeria">
                  {caben.map((voucher) => <li key={voucher.id}><Miniatura voucher={voucher} conDatos onOpen={() => ver(voucher)} /></li>)}
                </ul>
              </section>
            );
          })}
          {vouchers.length > visibles && <button className="button-secondary" type="button" onClick={() => setVisibles((n) => n + PAGINA)}>Ver más fotos</button>}
        </div>
      </DetailSheet>
      <VisorVouchers vouchers={vouchers} abierto={viendo} onClose={() => setViendo(null)} />
    </div>
  );
}
