/* Los atajos de FlowTracker, armados por código (ADR-0012, docs/atajos-ios.md).
 *
 * Armar un atajo a mano en el iPhone son decenas de toques: buscar acciones,
 * poner el método, escribir cada campo del JSON. Aquí se describen como datos
 * y salen como el archivo `.shortcut` que la app Atajos sabe importar. Llevan
 * el enlace personal ya puesto o, en la versión para compartir, lo preguntan.
 *
 * Cinco atajos, los que se pueden importar:
 *   · «Pago con Apple Pay»: corre solo al pagar y manda monto, comercio y
 *     tarjeta. Desde iOS 27 lleva dentro su automatización de Wallet, que llega
 *     apagada: la persona la enciende una vez. En iOS 26 o anterior se agrega
 *     sin ella y la automatización se arma a mano (docs/atajos-ios.md).
 *   · «Gasto rápido»: elige categoría, escribe el monto, listo.
 *     Es el del widget y el que corre la automatización de Plin (con la
 *     entrada «Plin»), y la de Yape en iOS 26 o anterior.
 *   · «Registrar movimiento de Yape»: pregunta al salir de Yape. Con Confirm Before Run
 *     encendido, el aviso se toca o se deja pasar. Pide qué fue (gasto, ingreso
 *     o entre mis cuentas) y el monto, sin abrir FlowTracker. Lleva dentro su
 *     automatización.
 *   · «Comprobante»: en la hoja de Compartir de una imagen;
 *     lee el texto de la constancia de Yape o Plin y lo manda.
 *   · «¿Cuánto llevo?»: dice el total del mes. Sólo contesta un
 *     número si la persona encendió el total en Ajustes; si no, dice que está
 *     apagado (ADR-0012, punto 13).
 *
 * Dos versiones:
 *   · personal: con una dirección ya puesta (la de quien los arma);
 *   · para compartir (sin dirección): al agregarlo, Atajos le PREGUNTA a cada
 *     persona su enlace. Es la que se publica con un enlace de iCloud para que
 *     alguien sin experiencia lo agregue con un toque desde FlowTracker. Nunca
 *     lleva el enlace de nadie: una pregunta de importación muestra el valor
 *     que tenía el atajo, y ese valor sería la llave del buzón ajeno.
 *
 * Los interruptores de una automatización (encendida, confirmar antes) no
 * viajan en el archivo: cada persona los pone en su iPhone.
 *
 * El formato del archivo es el plist de Atajos (WFWorkflowActions). iOS sólo
 * importa archivos firmados: `armar-atajos.mjs` los firma en la Mac con
 * `shortcuts sign`, que viene con macOS.
 */

import { randomUUID } from "node:crypto";

const OBJ = "\uFFFC"; // el marcador que Atajos usa para «aquí va una variable»

/** Una variable: la salida de una acción anterior, o la entrada del atajo. */
const salida = (uuid, nombre) => ({ Type: "ActionOutput", OutputUUID: uuid, OutputName: nombre });
const entradaDelAtajo = () => ({ Type: "ExtensionInput" });

/** Texto con variables dentro: `partes` mezcla textos y variables. */
export function textoConVariables(...partes) {
  let string = "";
  const attachmentsByRange = {};
  for (const parte of partes) {
    if (typeof parte === "string") { string += parte; continue; }
    attachmentsByRange[`{${string.length}, 1}`] = parte;
    string += OBJ;
  }
  return { Value: { string, attachmentsByRange }, WFSerializationType: "WFTextTokenString" };
}

/** Una variable sola, como entrada de una acción. */
const variable = (valor) => ({ Value: valor, WFSerializationType: "WFTextTokenAttachment" });

/** El cuerpo JSON de «Obtener contenido de URL»: campos de texto. */
const cuerpoJson = (campos) => ({
  Value: {
    WFDictionaryFieldValueItems: Object.entries(campos).map(([clave, valor]) => ({
      WFItemType: 0,
      WFKey: textoConVariables(clave),
      WFValue: textoConVariables(valor)
    }))
  },
  WFSerializationType: "WFDictionaryFieldValue"
});

const accion = (id, parametros) => ({ WFWorkflowActionIdentifier: `is.workflow.actions.${id}`, WFWorkflowActionParameters: parametros });

/** El final común: muestra lo que contestó el buzón («Listo para revisar…»). */
function avisoDeRespuesta(respuesta) {
  const mensaje = randomUUID();
  return [
    accion("getvalueforkey", { UUID: mensaje, WFInput: variable(salida(respuesta, "Contents of URL")), WFDictionaryKey: "mensaje", WFGetDictionaryValueType: "Value" }),
    accion("notification", { WFNotificationActionTitle: "FlowTracker", WFNotificationActionBody: textoConVariables(salida(mensaje, "Dictionary Value")) })
  ];
}

export const PREGUNTA_ENLACE = "Pega aquí tu enlace de FlowTracker. Se copia en Ajustes, Cuenta, Anotar desde el iPhone.";

/** La pregunta que hace Atajos al agregar la versión para compartir: llena
 *  la primera acción (el texto con el enlace). */
const preguntaDelEnlace = () => [{ ActionIndex: 0, Category: "Parameter", DefaultValue: "", ParameterKey: "WFTextActionText", Text: PREGUNTA_ENLACE }];

const comun = (acciones, { clases, tipos, glifo, color, preguntas = [], disparadores }) => ({
  WFWorkflowClientVersion: disparadores ? "4528.0.4.3" : "2302.0.4",
  ...(disparadores ? { WFWorkflowTriggers: disparadores } : {}),
  WFWorkflowMinimumClientVersion: 900,
  WFWorkflowMinimumClientVersionString: "900",
  WFWorkflowIcon: { WFWorkflowIconStartColor: color, WFWorkflowIconGlyphNumber: glifo },
  WFWorkflowImportQuestions: preguntas,
  WFWorkflowInputContentItemClasses: clases,
  WFWorkflowOutputContentItemClasses: [],
  WFWorkflowTypes: tipos,
  WFQuickActionSurfaces: [],
  WFWorkflowHasShortcutInputVariables: true,
  WFWorkflowHasOutputFallback: false,
  WFWorkflowActions: acciones
});

/** La dirección personal: `https://…/api/sync/v1/capture/fta_…`. */
export function validarDireccion(direccion) {
  const url = new URL(direccion);
  if (url.protocol !== "https:" && !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) throw new Error("La dirección debe empezar con https://");
  if (!/\/api\/sync\/v1\/capture\/fta_[A-Za-z0-9_-]{43}$/.test(url.pathname)) {
    throw new Error("Ese no parece el enlace personal: cópialo en FlowTracker, Ajustes, Cuenta, Anotar desde el iPhone.");
  }
  return `${url.origin}${url.pathname}`;
}

/** Un dato del pago que Wallet le entrega a la automatización. Se piden de a
 *  uno: la entrada entera, convertida en texto, es sólo el nombre del pago. Los
 *  nombres van en inglés en el archivo aunque el iPhone esté en español. */
const delPago = (dato) => ({ Type: "ExtensionInput", Aggrandizements: [{ Type: "WFPropertyVariableAggrandizement", PropertyName: dato }] });

/** La automatización de Wallet de iOS 27, como la guarda la propia app Atajos:
 *  cualquier tarjeta y los tipos de comercio 1 a 6. Los mismos que exportan
 *  otros atajos de pagos, que dejan fuera el transporte porque no trae monto. */
const alPagarConWallet = () => [{
  WFTriggerIdentifier: "WFWalletTransactionTrigger",
  WFTriggerSerializedParameters: { WFWalletMerchantTypes: [1, 2, 3, 4, 5, 6].map((merchantType) => ({ merchantType })) },
  WFTriggerUUID: randomUUID().toUpperCase()
}];

/** El pago del supermercado se manda solo, sin tocar el teléfono. */
export function pagoConApplePay(direccion) {
  const base = randomUUID(), envio = randomUUID();
  return comun([
    accion("gettext", { UUID: base, WFTextActionText: direccion ?? "" }),
    accion("downloadurl", {
      UUID: envio,
      WFURL: textoConVariables(salida(base, "Text")),
      WFHTTPMethod: "POST",
      WFHTTPBodyType: "JSON",
      WFJSONValues: cuerpoJson({ monto: delPago("Amount"), comercio: delPago("Merchant"), tarjeta: delPago("Card or Pass") })
    }),
    ...avisoDeRespuesta(envio)
  ], { clases: ["WFAppContentItem", "WFGenericFileContentItem", "WFRichTextContentItem", "WFStringContentItem", "WFURLContentItem"], tipos: ["WFWorkflowTypeShowInSearch"], glifo: 59458, color: 4282601983, preguntas: direccion ? [] : preguntaDelEnlace(), disparadores: alPagarConWallet() });
}

const preguntarMonto = (uuid, pregunta) =>
  /* Con decimales (12.50) y sin negativos: el teclado de números de iOS
     muestra el punto sólo si se pide. */
  accion("ask", { UUID: uuid, WFAskActionPrompt: pregunta, WFInputType: "Number", WFAskActionAllowsDecimalNumbers: true, WFAskActionAllowsNegativeNumbers: false });

const mandar = (uuid, base, ruta, campos) => accion("downloadurl", {
  UUID: uuid,
  WFURL: ruta ? textoConVariables(salida(base, "Text"), ruta) : textoConVariables(salida(base, "Text")),
  WFHTTPMethod: "POST",
  WFHTTPBodyType: "JSON",
  WFJSONValues: cuerpoJson(campos)
});

/** Elige categoría, escribe el monto y lo manda. `medio` dice con qué se pagó:
 *  la entrada del atajo, o un texto fijo. */
function pasosDeGasto(base, medio) {
  const lista = randomUUID(), categorias = randomUUID(), elegida = randomUUID(), monto = randomUUID(), envio = randomUUID();
  return [
    accion("downloadurl", { UUID: lista, WFURL: textoConVariables(salida(base, "Text"), "/categories"), WFHTTPMethod: "GET" }),
    accion("getvalueforkey", { UUID: categorias, WFInput: variable(salida(lista, "Contents of URL")), WFDictionaryKey: "categorias", WFGetDictionaryValueType: "Value" }),
    accion("choosefromlist", { UUID: elegida, WFInput: variable(salida(categorias, "Dictionary Value")), WFChooseFromListActionPrompt: "¿En qué gastaste?" }),
    preguntarMonto(monto, "¿Cuánto pagaste?"),
    mandar(envio, base, "", { monto: salida(monto, "Provided Input"), categoria: salida(elegida, "Chosen Item"), medio }),
    ...avisoDeRespuesta(envio)
  ];
}

/** Lo que no es gasto: sólo el monto. La fuente o la otra cuenta se eligen en
 *  Por anotar. Va por su propia ruta para que nunca se guarde como gasto. */
function pasosDeOtro(base, ruta, pregunta, medio) {
  const monto = randomUUID(), envio = randomUUID();
  return [preguntarMonto(monto, pregunta), mandar(envio, base, ruta, { monto: salida(monto, "Provided Input"), medio }), ...avisoDeRespuesta(envio)];
}

/** «Elegir del menú»: cada opción con sus pasos. */
function menu(pregunta, opciones) {
  const grupo = randomUUID();
  const parte = (modo, mas = {}) => accion("choosefrommenu", { GroupingIdentifier: grupo, WFControlFlowMode: modo, ...mas });
  return [
    parte(0, { WFMenuPrompt: pregunta, WFMenuItems: opciones.map(([titulo]) => titulo) }),
    ...opciones.flatMap(([titulo, pasos]) => [parte(1, { WFMenuItemTitle: titulo }), ...pasos]),
    parte(2, { UUID: randomUUID() })
  ];
}

/** Sin `direccion`, la versión para compartir: pregunta el enlace al agregarse. */
export function gastoRapido(direccion) {
  const base = randomUUID();
  return comun([
    accion("gettext", { UUID: base, WFTextActionText: direccion ?? "" }),
    ...pasosDeGasto(base, entradaDelAtajo())
  ], { clases: ["WFStringContentItem"], tipos: ["NCWidget", "WatchKit"], glifo: 59511, color: 4282601983, preguntas: direccion ? [] : preguntaDelEnlace() });
}

/** Al salir de Yape. Sólo el identificador de la app: con el nombre y sin el
 *  equipo de Apple que la firma, Atajos la cambia por otra (visto en macOS 27). */
const alCerrarYape = () => [{
  WFTriggerIdentifier: "WFAppInFocusTrigger",
  WFTriggerSerializedParameters: { WFAppState: "closed", WFSelectedApps: { BundleIdentifier: "com.bcp.innovacxion.yapeapp" } },
  WFTriggerUUID: randomUUID().toUpperCase()
}];

/** Primero qué fue: al salir de Yape pudo haber un gasto, dinero que llegó,
 *  dinero entre cuentas propias o nada (Gonzalo, 22 dic.; el nombre también lo
 *  eligió él). */
export function movimientoDeYape(direccion) {
  const base = randomUUID();
  return comun([
    accion("gettext", { UUID: base, WFTextActionText: direccion ?? "" }),
    ...menu("¿Qué movimiento hiciste en Yape?", [
      ["Gasto", pasosDeGasto(base, "Yape")],
      ["Ingreso", pasosDeOtro(base, "/ingreso", "¿Cuánto recibiste?", "Yape")],
      ["Entre mis cuentas", pasosDeOtro(base, "/traslado", "¿Cuánto moviste?", "Yape")],
      ["Ninguno", []]
    ])
  ], { clases: ["WFAppContentItem", "WFStringContentItem"], tipos: ["WFWorkflowTypeShowInSearch"], glifo: 59511, color: 4282601983, preguntas: direccion ? [] : preguntaDelEnlace(), disparadores: alCerrarYape() });
}

export function comprobante(direccion) {
  const base = randomUUID(), texto = randomUUID(), envio = randomUUID();
  return comun([
    accion("gettext", { UUID: base, WFTextActionText: direccion ?? "" }),
    accion("extracttextfromimage", { UUID: texto, WFImage: variable(entradaDelAtajo()) }),
    accion("downloadurl", {
      UUID: envio,
      WFURL: textoConVariables(salida(base, "Text")),
      WFHTTPMethod: "POST",
      WFHTTPBodyType: "JSON",
      WFJSONValues: cuerpoJson({ texto: salida(texto, "Text from Image") })
    }),
    ...avisoDeRespuesta(envio)
  ], { clases: ["WFImageContentItem"], tipos: ["ActionExtension"], glifo: 59446, color: 4282601983, preguntas: direccion ? [] : preguntaDelEnlace() });
}

/** «¿Cuánto llevo?»: pregunta el total del mes y lo muestra en un aviso. No
 *  manda nada; con el total apagado, el aviso dice dónde encenderlo. */
export function cuantoLlevo(direccion) {
  const base = randomUUID(), consulta = randomUUID();
  return comun([
    accion("gettext", { UUID: base, WFTextActionText: direccion ?? "" }),
    accion("downloadurl", { UUID: consulta, WFURL: textoConVariables(salida(base, "Text"), "/total"), WFHTTPMethod: "GET" }),
    ...avisoDeRespuesta(consulta)
  ], { clases: ["WFStringContentItem"], tipos: ["NCWidget", "WatchKit"], glifo: 59775, color: 4282601983, preguntas: direccion ? [] : preguntaDelEnlace() });
}

export const ATAJOS = [
  { archivo: "Pago con Apple Pay.shortcut", armar: pagoConApplePay },
  { archivo: "Gasto rápido.shortcut", armar: gastoRapido },
  { archivo: "Registrar movimiento de Yape.shortcut", armar: movimientoDeYape },
  { archivo: "Comprobante.shortcut", armar: comprobante },
  { archivo: "¿Cuánto llevo?.shortcut", armar: cuantoLlevo }
];

/* ---- plist XML, sin dependencias ---- */
const escapar = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function nodo(valor, sangria) {
  const s = "\t".repeat(sangria);
  if (valor === true) return `${s}<true/>`;
  if (valor === false) return `${s}<false/>`;
  if (typeof valor === "number") return `${s}<integer>${Math.trunc(valor)}</integer>`;
  if (typeof valor === "string") return `${s}<string>${escapar(valor)}</string>`;
  if (Array.isArray(valor)) return valor.length ? `${s}<array>\n${valor.map((v) => nodo(v, sangria + 1)).join("\n")}\n${s}</array>` : `${s}<array/>`;
  const claves = Object.keys(valor);
  if (!claves.length) return `${s}<dict/>`;
  return `${s}<dict>\n${claves.map((k) => `${s}\t<key>${escapar(k)}</key>\n${nodo(valor[k], sangria + 1)}`).join("\n")}\n${s}</dict>`;
}
export const plist = (valor) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n${nodo(valor, 0)}\n</plist>\n`;
