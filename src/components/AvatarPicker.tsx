/* Poner la foto de un espacio, y encuadrarla.
 *
 * El avatar de esta app es un círculo, así que el recorte también lo es: un
 * cuadrado que luego se ve redondo obliga a adivinar qué se pierde por los
 * lados. Se puede acercar y arrastrar, que es lo único que hace falta para que
 * una cara quede centrada, y nada más — un editor de imagen aquí sería otro
 * producto.
 *
 * El encuadre que se ve y el que se guarda salen del MISMO par de números
 * (`zoom` y `offset`), así que lo que sale no puede diferir de lo que se vio.
 */

import { mensajeParaLaPersona } from "../account/session";
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { IconClose } from "../visual-kit/icons";
import { useAtras } from "../lib/atras";
import { AVATAR_ACCEPT } from "../lib/avatar";
import { primeraLetra } from "../lib/letras";

const VISOR = 240;   // el círculo que se ve, en px
const SALIDA = 360;  // lo que se guarda, en px: nítido a 120 px en pantallas 3x

interface Origen { url: string; ancho: number; alto: number }

export function AvatarPicker({ name, current, onSave, onRemove, onClose, leaving = false }: {
  /** Cerrándose: se apaga sin responder (`useSalida` en quien lo abre). */
  leaving?: boolean;
  name: string;
  current?: string;
  onSave: (dataUrl: string) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const [origen, setOrigen] = useState<Origen | undefined>();
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [error, setError] = useState("");
  const entrada = useRef<HTMLInputElement>(null);
  const arrastre = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const cerrar = useRef<HTMLButtonElement>(null);

  useEffect(() => { cerrar.current?.focus(); }, []);
  useEffect(() => () => { if (origen) URL.revokeObjectURL(origen.url); }, [origen]);

  /** La escala mínima que todavía cubre el círculo: por debajo se verían
   *  huecos, y un avatar con esquinas vacías se lee como un error. */
  const base = origen ? VISOR / Math.min(origen.ancho, origen.alto) : 1;

  const elegir = async (file?: File) => {
    if (!file) return;
    setError("");
    if (!file.type.startsWith("image/")) { setError("Elige una imagen."); return; }
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Este navegador no pudo leer esa imagen."));
        el.src = url;
      });
      setOrigen({ url, ancho: img.naturalWidth, alto: img.naturalHeight });
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    } catch (causa) {
      setError(mensajeParaLaPersona(causa, "No se pudo abrir la imagen."));
    }
  };

  const onPointerDown = (event: React.PointerEvent) => {
    if (!origen) return;
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    arrastre.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
  };
  const onPointerMove = (event: React.PointerEvent) => {
    const a = arrastre.current;
    if (!a) return;
    setOffset({ x: a.ox + (event.clientX - a.x), y: a.oy + (event.clientY - a.y) });
  };
  const onPointerUp = () => { arrastre.current = null; };

  const guardar = useCallback(async () => {
    if (!origen) return;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No se pudo preparar la imagen."));
      el.src = origen.url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = SALIDA;
    canvas.height = SALIDA;
    const ctx = canvas.getContext("2d");
    if (!ctx) { setError("Este navegador no pudo preparar la imagen."); return; }
    /* La misma transformación que el visor, a escala de salida: el círculo del
       visor mide VISOR y el resultado SALIDA, así que todo se multiplica por
       la misma razón y lo guardado es exactamente lo que se vio. */
    const k = SALIDA / VISOR;
    const escala = base * zoom * k;
    ctx.save();
    ctx.beginPath();
    ctx.arc(SALIDA / 2, SALIDA / 2, SALIDA / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(SALIDA / 2 + offset.x * k, SALIDA / 2 + offset.y * k);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, -(origen.ancho * escala) / 2, -(origen.alto * escala) / 2, origen.ancho * escala, origen.alto * escala);
    ctx.restore();
    onSave(canvas.toDataURL("image/jpeg", 0.82));
  }, [base, offset, onSave, origen, zoom]);

  useAtras(!leaving, onClose);
  /* Al final de la página: dentro de Ajustes quedaba detrás de la hoja del perfil en PC. */
  return createPortal(
    <div className={`dialog-backdrop${leaving ? " is-leaving" : ""}`} inert={leaving || undefined} onMouseDown={(event) => event.target === event.currentTarget && !leaving && onClose()}>
      <section className="avatar-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-hidden={leaving || undefined}
        onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); onClose(); } }}>
        <header className="dialog-header">
          <div>
            <span className="eyebrow">Foto del perfil</span>
            <h2 id={titleId}>{name}</h2>
          </div>
          <button ref={cerrar} className="icon-button" onClick={onClose} aria-label="Cerrar"><IconClose size={19} /></button>
        </header>

        <div className="avatar-dialog-body">
          <div
            className={`avatar-stage ${origen ? "has-image" : ""}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            style={{ width: VISOR, height: VISOR }}
          >
            {origen ? (
              <img
                src={origen.url}
                alt=""
                draggable={false}
                style={{
                  width: origen.ancho * base * zoom,
                  height: origen.alto * base * zoom,
                  transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`
                }}
              />
            ) : current ? (
              <img src={current} alt="" className="avatar-stage-current" />
            ) : (
              <span className="avatar-stage-empty">{primeraLetra(name).toLocaleUpperCase("es-PE") || "P"}</span>
            )}
          </div>

          {origen ? (
            <label className="avatar-zoom">
              <span>Acercar</span>
              <input className="loan-plan-slider" type="range" min={1} max={3} step={0.01} value={zoom}
                style={{ "--parte": `${((zoom - 1) / 2) * 100}%` } as CSSProperties} onChange={(event) => setZoom(Number(event.target.value))} />
            </label>
          ) : (
            <p className="avatar-hint">Se guarda solo en este aparato.</p>
          )}
          {origen && <p className="avatar-hint">Arrastra para mover la imagen dentro del círculo.</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>

        <footer className="avatar-dialog-actions">
          <input ref={entrada} className="sr-only" type="file" accept={AVATAR_ACCEPT}
            onChange={(event) => { void elegir(event.target.files?.[0]); event.target.value = ""; }}
            aria-label="Elegir imagen para la foto del perfil" />
          <button className={origen ? "button-secondary" : "button-primary"} type="button" onClick={() => entrada.current?.click()}>
            {origen ? "Elegir otra" : "Elegir imagen"}
          </button>
          {current && !origen && <button className="button-secondary" type="button" onClick={onRemove}>Quitar foto</button>}
          {origen && <button className="button-primary" type="button" onClick={() => void guardar()}>Usar esta foto</button>}
        </footer>
      </section>
    </div>,
    document.body
  );
}
