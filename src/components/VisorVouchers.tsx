/* El voucher a pantalla completa, por encima de todo: la hoja, el formulario o
 * la página desde donde se abrió siguen ahí al cerrarlo.
 *
 * Es un `<dialog>` del navegador, que ya encierra el foco y lo devuelve. Pasar
 * de uno a otro es desplazar: el dedo lo hace solo y las flechas también. */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { descargarArchivo } from "../lib/download";
import { useAtras } from "../lib/atras";
import { SALIDA_MS, sinMovimiento } from "../lib/salida";
import { IconBack, IconClose, IconExport, IconOpen } from "../visual-kit/icons";
import { MiniaturaVoucher, SelloVoucher, useUrlDe } from "./MiniaturaVoucher";
import type { Voucher } from "./voucherDatos";

/** Cuántas miniaturas se dibujan a cada lado: con cien fotos no van las cien. */
const VECINAS = 12;

function Lamina({ voucher, cerca, activa }: { voucher: Voucher; cerca: boolean; activa: boolean }) {
  const url = useUrlDe(cerca ? voucher.blob : undefined);
  const [grande, setGrande] = useState(false);
  useEffect(() => { if (!activa) setGrande(false); }, [activa]);
  const esPdf = voucher.type === "application/pdf";
  return (
    <div className={`visor-lamina ${grande ? "is-grande" : ""}`.trim()} aria-hidden={!activa} inert={!activa}>
      {esPdf ? (
        <div className="visor-pdf">
          <span className="visor-pdf-papel"><MiniaturaVoucher type={voucher.type} url={url} datos={voucher.datos} /></span>
          <a className="visor-boton" href={url} target="_blank" rel="noreferrer">Abrir el PDF</a>
        </div>
      ) : cerca && (
        <button type="button" className="visor-foto" aria-label={grande ? "Ver entera" : "Acercar"} aria-pressed={grande} onClick={(event) => {
          /* Acerca hacia donde se tocó, no hacia la esquina. */
          const caja = event.currentTarget.getBoundingClientRect();
          const x = event.detail ? (event.clientX - caja.left) / caja.width : 0.5;
          const y = event.detail ? (event.clientY - caja.top) / caja.height : 0;
          const lamina = event.currentTarget.parentElement!;
          setGrande(!grande);
          if (!grande) requestAnimationFrame(() => lamina.scrollTo(x * lamina.scrollWidth - lamina.clientWidth / 2, y * lamina.scrollHeight - lamina.clientHeight / 2));
        }}><MiniaturaVoucher type={voucher.type} url={url} datos={voucher.datos} /></button>
      )}
    </div>
  );
}

function EnTira({ voucher, activa, onIr }: { voucher: Voucher; activa: boolean; onIr: () => void }) {
  const url = useUrlDe(voucher.blob);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const tira = ref.current?.parentElement;
    if (activa && tira && ref.current) tira.scrollTo({ left: ref.current.offsetLeft - (tira.clientWidth - ref.current.offsetWidth) / 2, behavior: sinMovimiento() ? "auto" : "smooth" });
  }, [activa]);
  return <button ref={ref} type="button" className="visor-mini" aria-label={`Ver ${voucher.datos.titulo}`} aria-current={activa ? "true" : undefined} onClick={onIr}><MiniaturaVoucher type={voucher.type} url={url} datos={voucher.datos} /></button>;
}

function Visor({ vouchers, inicial, onClose }: { vouchers: readonly Voucher[]; inicial: number; onClose: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const riel = useRef<HTMLDivElement>(null);
  const [indice, setIndice] = useState(Math.min(inicial, vouchers.length - 1));
  const [saliendo, setSaliendo] = useState(false);
  const actual = vouchers[Math.min(indice, vouchers.length - 1)];

  const cerrar = useCallback(() => {
    if (sinMovimiento()) { onClose(); return; }
    setSaliendo(true);
    window.setTimeout(onClose, SALIDA_MS);
  }, [onClose]);
  /* Adónde se pidió ir. Hasta llegar, el desplazamiento no decide el índice. */
  const destino = useRef<number | null>(null);
  const vigente = useRef(indice);
  vigente.current = indice;
  const ir = useCallback((n: number, suave = true) => {
    const nuevo = Math.max(0, Math.min(vouchers.length - 1, n));
    const vecina = Math.abs(nuevo - vigente.current) === 1;
    /* Primero se dibuja la lámina y después se desplaza: al revés, el cambio de
       contenido a mitad de camino devolvía el riel a la anterior. */
    destino.current = nuevo;
    if (nuevo !== vigente.current) flushSync(() => setIndice(nuevo));
    riel.current?.scrollTo({ left: nuevo * riel.current.clientWidth, behavior: suave && vecina && !sinMovimiento() ? "smooth" : "instant" });
  }, [vouchers.length]);
  const soltarDestino = () => { destino.current = null; };

  useEffect(() => {
    const d = dialogo.current;
    if (d && !d.open) d.showModal();
    riel.current?.scrollTo({ left: vigente.current * riel.current.clientWidth, behavior: "instant" });
    return () => d?.close();
    // Sólo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* Al girar el teléfono la lámina cambia de ancho y el riel quedaba entre dos. */
  useEffect(() => {
    const alMedir = () => ir(vigente.current, false);
    window.addEventListener("resize", alMedir);
    return () => window.removeEventListener("resize", alMedir);
  }, [ir]);
  useAtras(!saliendo, cerrar);
  /* Las teclas se quedan aquí: Escape cerraba también la hoja de abajo. */
  useEffect(() => {
    const d = dialogo.current;
    const alTeclear = (event: KeyboardEvent) => {
      if (event.key === "Tab" || event.key === "Enter" || event.key === " ") { event.stopPropagation(); return; }
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); cerrar(); }
      if (event.key === "ArrowLeft") { event.preventDefault(); ir(vigente.current - 1); }
      if (event.key === "ArrowRight") { event.preventDefault(); ir(vigente.current + 1); }
    };
    d?.addEventListener("keydown", alTeclear);
    return () => d?.removeEventListener("keydown", alTeclear);
  }, [cerrar, ir]);

  const { titulo, fecha, categoria, monto } = actual.datos;
  const desde = Math.max(0, indice - VECINAS);
  return (
    <dialog ref={dialogo} role="dialog" className={`voucher-visor ${saliendo ? "is-leaving" : ""}`.trim()} aria-label={`Voucher de ${titulo}`}
      onCancel={(event) => { event.preventDefault(); cerrar(); }}>
      <header className="visor-cabeza">
        <button type="button" className="visor-redondo" aria-label="Cerrar" onClick={cerrar}><IconClose aria-hidden="true" /></button>
        <span aria-live="polite">{vouchers.length > 1 ? `${indice + 1} de ${vouchers.length}` : ""}</span>
        <button type="button" className="visor-redondo" aria-label="Guardar una copia" onClick={() => descargarArchivo(actual.blob, actual.name, actual.type)}><IconExport aria-hidden="true" /></button>
      </header>
      <div className="visor-centro">
        <div ref={riel} className="visor-riel" onPointerDown={soltarDestino} onWheel={soltarDestino} onScroll={(event) => {
          const { scrollLeft, clientWidth } = event.currentTarget;
          if (destino.current != null) {
            if (Math.abs(scrollLeft - destino.current * clientWidth) < 2) destino.current = null;
            return;
          }
          const n = Math.max(0, Math.min(vouchers.length - 1, Math.round(scrollLeft / Math.max(1, clientWidth))));
          if (n !== indice) setIndice(n);
        }}>
          {vouchers.map((voucher, i) => <Lamina key={voucher.id} voucher={voucher} activa={i === indice} cerca={Math.abs(i - indice) <= 1} />)}
        </div>
        {vouchers.length > 1 && (
          <>
            <button type="button" className="visor-redondo visor-paso is-antes" aria-label="Anterior" disabled={indice === 0} onClick={() => ir(indice - 1)}><IconBack aria-hidden="true" /></button>
            <button type="button" className="visor-redondo visor-paso is-despues" aria-label="Siguiente" disabled={indice === vouchers.length - 1} onClick={() => ir(indice + 1)}><IconOpen aria-hidden="true" /></button>
          </>
        )}
      </div>
      <footer className="visor-pie">
        <div className="visor-datos">
          <SelloVoucher datos={actual.datos} />
          <div><strong>{titulo}</strong><span>{categoria && categoria !== titulo && <span>{categoria}</span>}{fecha && <span>{fecha}</span>}</span></div>
          {monto && <b>{monto}</b>}
        </div>
        {vouchers.length > 1 && (
          <div className="visor-tira">
            {vouchers.slice(desde, indice + VECINAS + 1).map((voucher, i) => <EnTira key={voucher.id} voucher={voucher} activa={desde + i === indice} onIr={() => ir(desde + i)} />)}
          </div>
        )}
      </footer>
    </dialog>
  );
}

/** `abierto`: el índice que se mira, o `null` si está cerrado. */
export function VisorVouchers({ vouchers, abierto, onClose }: { vouchers: readonly Voucher[]; abierto: number | null; onClose: () => void }) {
  if (abierto == null || !vouchers.length) return null;
  /* React lleva los eventos por el árbol de componentes, no por el de la
     página: sin esto, un clic aquí llegaba al formulario que lo abrió. */
  return createPortal(
    <div onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}><Visor vouchers={vouchers} inicial={abierto} onClose={onClose} /></div>,
    document.body
  );
}
