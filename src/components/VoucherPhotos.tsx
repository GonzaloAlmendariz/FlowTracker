/* Ajustes › Respaldo: las fotos de los vouchers, que no van en el respaldo ni
 * en la cuenta. Se ven en miniatura, se abren en grande, se bajan y se vuelven
 * a poner. */
import { useEffect, useRef, useState } from "react";
import { allAttachments, countAttachments, onAttachmentsChange, type Attachment } from "../data/attachments";
import { archivoDeFotos, restaurarFotos } from "../data/attachmentsArchive";
import { mensajeParaLaPersona } from "../account/session";
import { dayMonthMaybeYear } from "../data/format";
import { formatMoney } from "../data/money";
import { fechaLarga } from "../lib/cuando";
import { descargarArchivo } from "../lib/download";
import { store } from "../state/useStore";
import { IconBack, IconExport, IconOpen, IconPhoto, IconRestore } from "../visual-kit/icons";
import { MiniaturaVoucher, useUrlDe } from "./MiniaturaVoucher";
import { DetailSheet } from "./TaskPrimitives";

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

const FILA = 8;
const PAGINA = 60;
const megas = (bytes: number) => (bytes < 100_000 ? "menos de 0.1 MB" : `${(bytes / 1_000_000).toFixed(1)} MB`);

/** De qué movimiento es la foto, para nombrarla. Si ya se borró, queda su fecha. */
function datosDe(foto: Attachment) {
  const doc = store.documentOf(foto.profileId);
  const mov = doc?.movements.find((m) => m.id === foto.movementId && m.deletedAt == null);
  const categoria = mov && "categoryId" in mov ? doc?.categories.find((c) => c.id === mov.categoryId)?.name : undefined;
  const moneda = mov && doc ? (mov.kind === "expense" && mov.paymentMethod === "credit" ? mov.cardCurrency : doc.accounts.find((a) => "accountId" in mov && a.id === mov.accountId)?.currency) ?? doc.preferences.preferredCurrency ?? "PEN" : "PEN";
  return {
    titulo: mov?.note?.trim() || categoria || "Voucher",
    fecha: mov ? dayMonthMaybeYear(mov.date) : fechaLarga(foto.createdAt),
    monto: mov ? formatMoney(mov.amountMinor, moneda) : undefined
  };
}

function Miniatura({ foto, onOpen, conDatos = false }: { foto: Attachment; onOpen: () => void; conDatos?: boolean }) {
  const url = useUrlDe(foto.blob);
  const { titulo, fecha, monto } = datosDe(foto);
  return (
    <button type="button" className="voucher-mini" onClick={onOpen} aria-label={`Ver ${titulo}, ${fecha}${monto ? `, ${monto}` : ""}`}>
      <span className="voucher-mini-foto"><MiniaturaVoucher type={foto.type} url={url} /></span>
      {conDatos && <span className="voucher-mini-datos"><strong>{titulo}</strong><span>{monto ?? fecha}</span></span>}
    </button>
  );
}

function Visor({ fotos, indice, onIr }: { fotos: Attachment[]; indice: number; onIr: (indice: number) => void }) {
  const foto = fotos[indice];
  const url = useUrlDe(foto.blob);
  const { titulo, fecha, monto } = datosDe(foto);
  useEffect(() => {
    const alTeclear = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" && indice > 0) onIr(indice - 1);
      if (event.key === "ArrowRight" && indice < fotos.length - 1) onIr(indice + 1);
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [indice, fotos.length, onIr]);
  return (
    <div className="voucher-visor">
      <div className="voucher-visor-datos">
        <div><strong>{titulo}</strong><span>{fecha}</span></div>
        {monto && <b>{monto}</b>}
      </div>
      <a className="voucher-visor-foto" href={url} target="_blank" rel="noreferrer" aria-label={`Abrir ${titulo} en grande`}><MiniaturaVoucher type={foto.type} url={url} /></a>
      {fotos.length > 1 && (
        <div className="voucher-visor-pasos">
          <button type="button" className="icon-button" aria-label="Foto anterior" disabled={indice === 0} onClick={() => onIr(indice - 1)}><IconBack aria-hidden="true" /></button>
          <span aria-live="polite">{indice + 1} de {fotos.length}</span>
          <button type="button" className="icon-button" aria-label="Foto siguiente" disabled={indice === fotos.length - 1} onClick={() => onIr(indice + 1)}><IconOpen aria-hidden="true" /></button>
        </div>
      )}
    </div>
  );
}

/** Las fotos de este aparato, la más nueva primero. */
function useFotos(): Attachment[] {
  const [fotos, setFotos] = useState<Attachment[]>([]);
  useEffect(() => {
    let vivo = true;
    const leer = () => { void allAttachments().then((filas) => { if (vivo) setFotos(filas.sort((a, b) => b.createdAt - a.createdAt)); }).catch(() => { /* sin IndexedDB no hay fotos */ }); };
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
  const hacer = async (accion: () => Promise<string>) => {
    setOcupado(true); setAviso(""); setError("");
    try { setAviso(await accion()); }
    catch (causa) { setError(mensajeParaLaPersona(causa, "No se pudo completar. Inténtalo otra vez.")); }
    finally { setOcupado(false); }
  };
  const abrir = (indice: number | null) => { setViendo(indice); setGaleria(true); };
  const enVisor = viendo != null && viendo < fotos.length ? viendo : null;
  return (
    <div className="backup-full vouchers">
      <div className="vouchers-cabeza">
        <div>
          <h3>Fotos de vouchers</h3>
          <p>{cuantas === 0
            ? "Aún no hay fotos en este aparato."
            : `${cuantasFotos(cuantas)}${fotos.length ? `, ${megas(fotos.reduce((suma, foto) => suma + foto.size, 0))}` : ""}. Solo en este aparato: no van en el respaldo ni en tu cuenta.`}</p>
        </div>
        {fotos.length > 1 && <button className="button-secondary" type="button" aria-haspopup="dialog" onClick={() => abrir(null)}>Ver todas</button>}
      </div>
      {cuantas === 0 ? (
        <div className="vouchers-vacio">
          <span className="aparato-icono"><IconPhoto aria-hidden="true" /></span>
          <p>Adjunta la foto o el PDF al registrar un gasto y aparecerá aquí. Si descargaste tus fotos antes, puedes restaurarlas.</p>
        </div>
      ) : (
        <ul className="vouchers-tira">
          {fotos.slice(0, FILA).map((foto, i) => <li key={foto.id}><Miniatura foto={foto} onOpen={() => abrir(i)} /></li>)}
        </ul>
      )}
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

      <DetailSheet open={galeria} title={enVisor == null ? cuantasFotos(cuantas) : "Voucher"} onClose={() => setGaleria(false)}
        action={enVisor != null && fotos.length > 1 ? <button className="button-secondary" type="button" onClick={() => setViendo(null)}>Ver todas</button> : undefined}>
        <div className="voucher-hoja">
          {enVisor != null ? <Visor fotos={fotos} indice={enVisor} onIr={setViendo} /> : (
            <>
              <ul className="vouchers-galeria">
                {fotos.slice(0, visibles).map((foto, i) => <li key={foto.id}><Miniatura foto={foto} conDatos onOpen={() => setViendo(i)} /></li>)}
              </ul>
              {fotos.length > visibles && <button className="button-secondary" type="button" onClick={() => setVisibles((n) => n + PAGINA)}>Ver más fotos</button>}
            </>
          )}
        </div>
      </DetailSheet>
    </div>
  );
}
