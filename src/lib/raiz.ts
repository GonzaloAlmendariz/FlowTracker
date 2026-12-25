/* Lo que las pantallas leen de <html>, puesto ANTES del primer dibujo. Cada
   escritura en la raíz obliga a recalcular el estilo de toda la página, y al
   abrir se escribía y se medía por turnos: cinco recálculos seguidos donde
   basta uno. Los efectos que mantienen estos valores escriben lo mismo, y
   repetir un valor no recalcula nada. */
export function prepararRaiz(doc: Document = document) {
  const raiz = doc.documentElement;
  const ventana = doc.defaultView;
  raiz.style.setProperty("--barra-ancho", `${anchoDeBarra(doc)}px`);
  raiz.dataset.motion = "on";
  raiz.dataset.chrome = "shown";
  const visor = ventana?.visualViewport;
  if (ventana && visor) escribirVisor(ventana, visor, raiz);
}

/** Lo que ocupa la barra de desplazamiento, medido con una caja de prueba. */
export function anchoDeBarra(doc: Document = document) {
  const prueba = doc.createElement("div");
  prueba.style.cssText = "position:absolute;visibility:hidden;width:100px;height:100px;overflow:auto;scrollbar-gutter:stable";
  doc.body.append(prueba);
  const ancho = prueba.offsetWidth - prueba.clientWidth;
  prueba.remove();
  return ancho;
}

/** Cuánto recorta el navegador por abajo y si está abierto el teclado. */
export function escribirVisor(ventana: Window, visor: VisualViewport, raiz: HTMLElement) {
  const tapado = Math.max(0, Math.round(ventana.innerHeight - visor.height - visor.offsetTop));
  const alto = Math.round(visor.height);
  raiz.style.setProperty("--visual-bottom", `${tapado}px`);
  raiz.style.setProperty("--visual-height", `${alto}px`);
  // Un recorte grande sólo lo produce el teclado; la barra del navegador es
  // mucho más baja que esto.
  raiz.dataset.keyboard = tapado > 150 ? "open" : "closed";
}
