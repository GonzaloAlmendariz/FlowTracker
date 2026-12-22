/* El buzón de Atajos (ADR-0012, guía en docs/atajos-ios.md).
 *
 * FlowTracker en el iPhone es una web instalada: no puede tener una acción
 * propia en Atajos ni recibir un enlace con datos de forma confiable (abrir
 * una URL desde Atajos abre Safari, que no comparte el almacenamiento con la
 * app de la pantalla de inicio). Lo que sí puede un atajo, sin abrir nada, es
 * «Obtener contenido de URL». Así que el gasto viaja por aquí:
 *
 *   atajo ──POST /capture (clave del buzón)──▶ buzón ──▶ la app lo recoge
 *   al abrirse y lo muestra en Inicio › Por revisar ──▶ Anotar o Descartar.
 *
 * Tres decisiones que conviene leer antes de tocar esto:
 *
 * 1. **Nada de aquí toca un saldo.** El disparador de Wallet a veces llega
 *    tarde o se dispara con un pago rechazado; por eso el buzón guarda una
 *    propuesta y es la persona, en la app, quien la convierte en gasto.
 * 2. **La clave del buzón no es la sesión.** Va pegada dentro de un atajo, que
 *    se comparte o se respalda sin pensarlo. Sólo deja ESCRIBIR en el buzón y
 *    LEER la lista de categorías del atajo; no abre la cuenta ni sus datos. Se
 *    cambia o se apaga desde Ajustes › Cuenta.
 * 3. **El monto se valida aquí sin intentar ser contable.** Lo justo para que
 *    el atajo reciba un «no entendí el monto» en el momento; la lectura exacta
 *    en céntimos la hace la app con `parseMoneyToMinor`, la única puerta de
 *    entrada de montos, al anotarlo en la moneda de la cuenta elegida.
 */

import { bearerToken, bytesToBase64Url, emptyResponse, jsonResponse, readJson } from "./util.js";
import { hashToken } from "./accounts.js";

const fallo = (status, code, message) => Object.assign(new Error(message), { status, code });

/** Lo que el buzón guarda como mucho por cuenta. Lleno, el atajo recibe un
 *  aviso claro en vez de seguir acumulando lo que nadie abre. */
export const CAPTURE_MAX_PENDING = 300;
/** Lo que nadie miró en este tiempo se va en la limpieza diaria. */
export const CAPTURE_RETENTION_DAYS = 60;
/** Lo mismo dentro de esta ventana es un disparo repetido, no otro gasto. */
export const CAPTURE_REPEAT_WINDOW_MS = 2 * 60_000;
/** Envíos seguidos que acepta una clave: de sobra para una persona que paga
 *  varias cosas en un rato, y un freno si una automatización se dispara sin
 *  parar o alguien más tiene la clave. */
export const CAPTURE_BURST = Object.freeze({ max: 30, windowMs: 10 * 60_000 });
/** Categorías que el atajo ofrece en su lista de un toque. */
export const CAPTURE_MAX_CATEGORIES = 12;

const LARGOS = Object.freeze({ monto: 40, comercio: 120, tarjeta: 80, medio: 40, categoria: 80, nota: 200, operacion: 40, texto: 4000 });

/* Lo que se escribió con letras o con símbolo. «S/», «soles» y «PEN» son lo
   mismo; «$» solo se lee como dólar, que es como lo muestra Wallet cuando la
   moneda no es la de la región. */
const MONEDAS = [
  [/^(?:pen|s\/\.?|soles?|nuevos soles)$/i, "PEN"],
  [/^(?:usd|us\$|\$|d[oó]lar(?:es)?)$/i, "USD"],
  [/^(?:eur|€|euros?)$/i, "EUR"]
];
const SIMBOLO_INICIAL = /^(S\/\.?|US\$|\$|€|PEN|USD|EUR)\s*/i;
const SIMBOLO_FINAL = /\s*(S\/\.?|US\$|\$|€|PEN|USD|EUR|soles?|d[oó]lares)$/i;

const monedaDe = (texto) => {
  const limpio = String(texto ?? "").trim();
  if (!limpio) return null;
  for (const [patron, codigo] of MONEDAS) if (patron.test(limpio)) return codigo;
  return null;
};

/** Texto de una persona: sin caracteres de control, sin espacios de sobra y
 *  con tope. Vacío o ausente se omite; demasiado largo es un error, no un
 *  recorte callado. */
const texto = (valor, campo) => {
  if (valor == null) return undefined;
  if (typeof valor !== "string" && typeof valor !== "number") throw fallo(400, "invalid-field", `El campo "${campo}" debe ser texto.`);
  // eslint-disable-next-line no-control-regex
  const limpio = String(valor).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!limpio) return undefined;
  if (limpio.length > LARGOS[campo]) throw fallo(400, "field-too-long", `El campo "${campo}" es demasiado largo.`);
  return limpio;
};

const fechaValida = (valor) => {
  if (valor == null || valor === "") return undefined;
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) throw fallo(400, "invalid-date", "La fecha debe ir como AAAA-MM-DD.");
  const [y, m, d] = valor.split("-").map(Number);
  const real = new Date(Date.UTC(y, m - 1, d));
  if (real.getUTCFullYear() !== y || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) throw fallo(400, "invalid-date", "Esa fecha no existe.");
  return valor;
};

/** Una fecha que el atajo mandó explícita: ni de más de un día adelante (el
 *  reloj del teléfono y el del servidor pueden diferir unas horas) ni de hace
 *  más de un año. Una fecha así casi siempre es un campo mal elegido en la
 *  automatización, y es mejor decirlo que anotar el gasto en otro año. */
const fechaCercana = (iso, ahora) => {
  if (!iso) return iso;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  if (ms > ahora + 86_400_000) throw fallo(400, "future-date", "Esa fecha está en el futuro. Revisa la fecha que manda el atajo.");
  if (ms < ahora - 366 * 86_400_000) throw fallo(400, "old-date", "Esa fecha es de hace más de un año. Revisa la fecha que manda el atajo.");
  return iso;
};

/** El texto de una captura conserva sus saltos de línea: la lectura se guía
 *  por ellos. Sólo se quitan los demás caracteres de control. */
const textoDeConstancia = (valor) => {
  if (valor == null || valor === "") return undefined;
  if (typeof valor !== "string") throw fallo(400, "invalid-field", 'El campo "texto" debe ser texto.');
  if (valor.length > LARGOS.texto) throw fallo(400, "field-too-long", "El texto de la constancia es demasiado largo.");
  // eslint-disable-next-line no-control-regex
  const limpio = valor.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim();
  return limpio || undefined;
};

const operacionValida = (valor) => {
  const limpio = texto(valor, "operacion")?.replace(/\s+/g, "").toUpperCase();
  if (limpio === undefined) return undefined;
  if (!/^[A-Z0-9-]{4,40}$/.test(limpio)) throw fallo(400, "invalid-operation", "El número de operación sólo lleva letras, números y guiones.");
  return limpio;
};

/** El monto tal como lo mandó el atajo, limpio de símbolos, y la moneda si el
 *  símbolo la decía. Devuelve el texto (no un número): la conversión exacta a
 *  céntimos es de la app. */
export function leerMonto(valor) {
  const devolucion = () => fallo(400, "refund-not-expense", "Eso parece una devolución, no un gasto: no se anotó.");
  if (typeof valor === "number") {
    if (valor < 0) throw devolucion();
    if (!Number.isFinite(valor) || valor < 0.01 || valor > 100_000_000) throw fallo(400, "invalid-amount", "No entendí el monto: debe ser mayor que cero.");
    /* toFixed y no String: 1e-7 o 0.1 + 0.2 no son montos que la app lea. */
    return { monto: valor.toFixed(2), moneda: null };
  }
  const crudo = texto(valor, "monto");
  if (!crudo) throw fallo(400, "missing-amount", "Falta el monto.");
  /* Wallet marca con signo menos un reembolso o una devolución. */
  if (/^[-\u2212]/.test(crudo)) throw devolucion();
  let resto = crudo.replace(/\u00a0/g, " ");
  let moneda = null;
  const inicio = SIMBOLO_INICIAL.exec(resto);
  if (inicio) { moneda = monedaDe(inicio[1]); resto = resto.slice(inicio[0].length); }
  const fin = SIMBOLO_FINAL.exec(resto);
  if (fin) { moneda = moneda ?? monedaDe(fin[1]); resto = resto.slice(0, fin.index); }
  resto = resto.trim();
  if (!/^[\d.,\s']+$/.test(resto) || !/[1-9]/.test(resto)) throw fallo(400, "invalid-amount", "No entendí el monto: debe ser un número mayor que cero.");
  /* La misma forma que acepta la app al anotarlo (parseMoneyToMinor): miles
     agrupados de a tres, a lo más dos decimales y un solo separador decimal.
     Sin esto, «1.2.3» o «0.001» decían «Listo» y la fila nunca se anotaba. */
  const compacto = resto.replace(/[\s']/g, "");
  const formas = [
    [/^\d+(?:[.,]\d{1,2})?$/, (t) => t.replace(",", ".")],
    [/^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d{1,2})?$/, (t) => t.replace(/,/g, "")],
    [/^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d{1,2})?$/, (t) => t.replace(/\./g, "").replace(",", ".")]
  ];
  const forma = formas.find(([patron]) => patron.test(compacto));
  if (!forma) throw fallo(400, "invalid-amount", "No entendí el monto: escríbelo como 12.50 o 1,234.90.");
  const valorNumerico = Number(forma[1](compacto));
  if (!(valorNumerico >= 0.01)) throw fallo(400, "invalid-amount", "No entendí el monto: debe ser mayor que cero.");
  if (valorNumerico > 100_000_000) throw fallo(400, "invalid-amount", "Ese monto es demasiado grande.");
  return { monto: resto, moneda };
}

/** El monto ya guardado (lo que devolvió `leerMonto`) en céntimos, para sumar
 *  el total del mes. Las mismas formas que acepta `leerMonto`; lo que no
 *  encaja no suma, en vez de sumar algo inventado. */
export function montoEnCentimos(monto) {
  const compacto = String(monto ?? "").replace(/[\s']/g, "");
  const formas = [
    [/^\d+(?:[.,]\d{1,2})?$/, (t) => t.replace(",", ".")],
    [/^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d{1,2})?$/, (t) => t.replace(/,/g, "")],
    [/^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d{1,2})?$/, (t) => t.replace(/\./g, "").replace(",", ".")]
  ];
  const forma = formas.find(([patron]) => patron.test(compacto));
  if (!forma) return null;
  const [entero, decimales = ""] = forma[1](compacto).split(".");
  return Number(entero) * 100 + Number(decimales.padEnd(2, "0"));
}

/* ---- La constancia de Yape o Plin, leída de una captura -------------------
 *
 * El atajo «Desde captura» recibe la imagen que la persona comparte, usa
 * «Extraer texto de la imagen» y manda ese texto en `texto`. Aquí se sacan el
 * monto, a quién se pagó, la fecha, el número de operación y el medio. El
 * texto en sí NO se guarda: trae nombres y números de celular ajenos que el
 * gasto no necesita.
 *
 * Se escribió con el formato habitual de las constancias de Yape y Plin
 * («S/ 25», el nombre debajo, «Nro. de operación»). El reconocimiento de
 * texto de iOS a veces parte una línea o junta dos; lo que no se encuentra se
 * deja vacío y la persona lo completa en Por revisar. */
const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, set: 9, sep: 9, oct: 10, nov: 11, dic: 12 };
const ETIQUETA_NOMBRE = /^(?:enviado a|enviaste a|pagado a|pagaste a|le pagaste a|transferido a|transferiste a|yapeaste a|plineaste a|para|destinatario|nombre del destinatario|beneficiario|a nombre de|comercio|nombre)\s*:?\s*(.*)$/i;
const ETIQUETA_OPERACION = /(?:n(?:ro|ú?m(?:ero)?)?\.?\s*[°º]?\s*(?:de\s*)?operaci[oó]n|c[oó]d(?:igo)?\.?\s*(?:de\s*)?operaci[oó]n|operaci[oó]n\s*n[°º.]?|n[°º]\s*op\.?|(?:id|c[oó]d(?:igo)?\.?|n(?:ro|ú?m(?:ero)?)?\.?\s*[°º]?)\s*(?:de\s*)?transacci[oó]n)\s*:?\s*(.*)$/i;
const NO_ES_NOMBRE = /yape|plin|pago|exitos|enviad|fecha|hora|c[oó]digo|operaci|celular|destino|datos|transacci|comisi|monto|total|seguridad|compart|listo|cuenta|constancia|saldo|importe|ver detalle|volver|inicio|descargar/i;
/* Un monto con su símbolo. El reconocimiento de texto a veces lee la «S» como
   «5»; «5/ 25.00» con espacio es S/, «5/12/2026» sin espacio es una fecha. */
const MONTO_EN_LINEA = /(S\/\.?|5\/(?=\s)|US\$|\$|€)\s*(\d[\d.,\sOo']*)/i;
const SOLO_SIMBOLO = /^(S\/\.?|5\/|US\$|\$|€)$/i;
/* Líneas con montos que no son lo pagado: el saldo de la cuenta, la comisión,
   el tipo de cambio o los puntos que da el banco. */
const NO_ES_EL_MONTO = /saldo|disponible|comisi[oó]n|l[ií]mite|tipo de cambio|cashback|puntos|millas|cuota/i;
/* Líneas que dicen «esto es lo pagado»: si una trae monto, ésa gana. */
const ES_EL_MONTO = /monto|importe|total|yapeaste|plineaste|pagaste|enviaste|transferiste/i;

const dosDigitos = (n) => String(n).padStart(2, "0");

/* Día y mes en palabras: «20 dic. 2026», «20 de diciembre de 2026», «20 dic.
   10:15». El mes tiene que ser la palabra entera o su abreviatura: «Maria»,
   «Marcos» o «Agostina» no son meses. El día no puede ser parte de un monto
   («S/ 25», «12.50»). Sin año, detrás no puede venir otra palabra: «12 Julio
   Ramos» es un nombre. */
const DIA_Y_MES = /(?<![\d.,/])(?<!(?:S\/\.?|5\/|\$|€)\s*)(\d{1,2})[ -]*(?:de )?(ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|set(?:iembre)?|sept?(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)(?!\p{L})\.?(?:[ ,-]*(?:del? )?(\d{4})(?!\d)|(?! *(?!a las? )\p{L}))/giu;
const CON_BARRAS = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\b/g;
const CON_GUIONES = /\b(\d{4})-(\d{2})-(\d{2})\b/g;

/** La fecha de la constancia, si es una fecha posible: ni más de un día en el
 *  futuro (el reloj del teléfono y el del servidor no siempre coinciden) ni de
 *  hace más de un año, que es más bien otra captura vieja.
 *
 *  Se busca línea por línea: juntas, el monto y el nombre de abajo («S/ 25» y
 *  «Maria Lopez») se leían como 25 de marzo. Una fecha con año gana sobre una
 *  sin año, que puede ser el nombre de un local («Bodega 2 de Mayo»), y si la
 *  primera no es posible se prueba la siguiente. */
const fechaDe = (lineas, ahora) => {
  const enPalabras = lineas.flatMap((linea) => [...linea.matchAll(DIA_Y_MES)])
    .map((m) => [Number(m[1]), MESES[m[2].slice(0, 3).toLowerCase()], m[3] ? Number(m[3]) : null]);
  const candidatas = [
    ...enPalabras.filter(([, , y]) => y),
    ...lineas.flatMap((linea) => [...linea.matchAll(CON_BARRAS)]).map((m) => [Number(m[1]), Number(m[2]), m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])]),
    ...lineas.flatMap((linea) => [...linea.matchAll(CON_GUIONES)]).map((m) => [Number(m[3]), Number(m[2]), Number(m[1])]),
    ...enPalabras.filter(([, , y]) => !y)
  ];
  for (const [d, m, delTexto] of candidatas) {
    /* Sin año («20 dic. 10:15»): el de hoy, o el anterior si así cae en el futuro. */
    let y = delTexto;
    if (!y) {
      y = new Date(ahora).getUTCFullYear();
      if (Date.UTC(y, m - 1, d) > ahora + 86_400_000) y -= 1;
    }
    const ms = Date.UTC(y, m - 1, d);
    if (ms > ahora + 86_400_000 || ms < ahora - 366 * 86_400_000) continue;
    try { return fechaValida(`${y}-${dosDigitos(m)}-${dosDigitos(d)}`); } catch { /* 31 de febrero: se prueba la siguiente */ }
  }
  return undefined;
};

/** El monto de una línea, si lo tiene y no es cero. «25.OO» es «25.00». */
const montoDeLinea = (simbolo, cifras) => {
  const limpio = cifras.replace(/\s+/g, "").replace(/[Oo]/g, "0").replace(/[.,']+$/, "");
  try {
    return leerMonto(`${/^5\/$/.test(simbolo) ? "S/" : simbolo} ${limpio}`);
  } catch { return null; }
};

/** Quién: sin asteriscos de enmascarado («Juan Pér***») y con tope. */
const nombreLimpio = (valor) => {
  /* «a Rosa Quispe»: la preposición queda en la línea del nombre. */
  const limpio = String(valor ?? "").replace(/\*+/g, "").replace(/\s+/g, " ").trim().replace(/^(?:a|para)\s+(?=\p{Lu})/u, "");
  if (!/\p{L}{2}/u.test(limpio) || NO_ES_NOMBRE.test(limpio) || /\d{3}/.test(limpio)) return undefined;
  return limpio.slice(0, LARGOS.comercio);
};

export function leerConstancia(texto, ahora = Date.now()) {
  const lineas = String(texto ?? "").split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const todo = lineas.join("\n");
  const fuera = {};

  /* El medio es el de quien pagó. «Destino: Plin» en una constancia de Yape
     dice adónde llegó la plata, no con qué se pagó: esas líneas no cuentan. */
  const propias = lineas.filter((l, i) => !/destino/i.test(l) && !/^destino\b/i.test(lineas[i - 1] ?? ""));
  const enPropias = propias.join("\n");
  const yape = enPropias.search(/yape/i);
  const plin = enPropias.search(/plin/i);
  if (yape >= 0 && (plin < 0 || yape <= plin)) fuera.medio = "Yape";
  else if (plin >= 0) fuera.medio = "Plin";
  else if (/yape/i.test(todo)) fuera.medio = "Yape";
  else if (/plin/i.test(todo)) fuera.medio = "Plin";

  /* El monto: los que no son saldo ni comisión; de ésos, el de una línea que
     dice «monto», «total» o «yapeaste» si la hay, y si no el primero. Si el
     símbolo quedó solo en su línea, el número viene en la siguiente. */
  const candidatos = [];
  for (let i = 0; i < lineas.length; i += 1) {
    const linea = lineas[i];
    const anterior = lineas[i - 1] ?? "";
    let simbolo = null;
    let cifras = null;
    let ultima = i;
    const enLinea = MONTO_EN_LINEA.exec(linea);
    if (enLinea) { simbolo = enLinea[1]; cifras = enLinea[2]; }
    else if (SOLO_SIMBOLO.test(linea) && /^\d[\d.,\sOo']*$/.test(lineas[i + 1] ?? "")) { simbolo = linea; cifras = lineas[i + 1]; ultima = i + 1; }
    if (!simbolo) continue;
    /* La etiqueta puede estar en la misma línea o en la de arriba. */
    if (NO_ES_EL_MONTO.test(linea) || (NO_ES_EL_MONTO.test(anterior) && !MONTO_EN_LINEA.test(anterior))) continue;
    const leido = montoDeLinea(simbolo, cifras);
    if (!leido) continue;
    const marcado = ES_EL_MONTO.test(linea) || (ES_EL_MONTO.test(anterior) && !MONTO_EN_LINEA.test(anterior));
    candidatos.push({ ...leido, marcado, ultima });
  }
  const elegido = candidatos.find((c) => c.marcado) ?? candidatos[0];
  let lineaDelMonto = -1;
  if (elegido) {
    fuera.monto = elegido.monto;
    if (elegido.moneda) fuera.moneda = elegido.moneda;
    lineaDelMonto = elegido.ultima;
  }

  /* A quién: primero una etiqueta («Enviado a», «Para»); si no, la línea
     que sigue al monto, que en Yape es el nombre. */
  for (let i = 0; i < lineas.length && !fuera.comercio; i += 1) {
    const etiqueta = ETIQUETA_NOMBRE.exec(lineas[i]);
    if (!etiqueta) continue;
    const nombre = nombreLimpio(etiqueta[1] || lineas[i + 1] || "");
    if (nombre) fuera.comercio = nombre;
  }
  if (!fuera.comercio && lineaDelMonto >= 0) {
    const siguiente = lineas[lineaDelMonto + 1] ?? "";
    const nombre = /\d/.test(siguiente) ? undefined : nombreLimpio(siguiente);
    if (nombre) fuera.comercio = nombre;
  }

  const fecha = fechaDe(lineas, ahora);
  if (fecha) fuera.fecha = fecha;

  for (let i = 0; i < lineas.length && !fuera.operacion; i += 1) {
    const etiqueta = ETIQUETA_OPERACION.exec(lineas[i]);
    if (!etiqueta) continue;
    const valor = (etiqueta[1] || lineas[i + 1] || "").replace(/\s+/g, "");
    if (/^[A-Z0-9-]{4,40}$/i.test(valor) && /\d/.test(valor)) fuera.operacion = valor.toUpperCase();
  }
  return fuera;
}

/** El cuerpo que manda el atajo, ya revisado. Las claves van en castellano
 *  porque son las que la persona escribe en Atajos. */
export function normalizarCaptura(body, ahora = Date.now()) {
  /* Con `texto` (una constancia leída de una captura), lo que el atajo no
     mandó explícito sale de ahí; lo explícito siempre gana. */
  const crudo = textoDeConstancia(body.texto);
  const leido = crudo ? leerConstancia(crudo, ahora) : {};
  if (crudo && body.monto == null && !leido.monto) throw fallo(400, "amount-not-found", 'No pude leer el monto en la captura. Prueba con otra captura más nítida, o usa "Gasto rápido".');
  body = { ...leido, ...Object.fromEntries(Object.entries(body).filter(([k, v]) => k !== "texto" && v != null && v !== "")) };
  const { monto, moneda: delSimbolo } = leerMonto(body.monto);
  const explicita = body.moneda == null || body.moneda === "" ? null : monedaDe(body.moneda);
  if (body.moneda != null && body.moneda !== "" && !explicita) throw fallo(400, "invalid-currency", "La moneda debe ser soles, dólares o euros (PEN, USD o EUR).");
  const captura = {
    monto,
    moneda: explicita ?? delSimbolo ?? undefined,
    comercio: texto(body.comercio, "comercio"),
    tarjeta: texto(body.tarjeta, "tarjeta"),
    medio: texto(body.medio, "medio"),
    categoria: body.categoria === CATEGORIA_PARA_DESPUES ? undefined : texto(body.categoria, "categoria"),
    nota: texto(body.nota, "nota"),
    operacion: operacionValida(body.operacion),
    fecha: fechaCercana(fechaValida(body.fecha), ahora)
  };
  return Object.fromEntries(Object.entries(captura).filter(([, v]) => v !== undefined));
}

const nuevoId = () => crypto.randomUUID().replace(/-/g, "");
const nuevaClave = () => `fta_${bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)))}`;

/** La clave viaja en el encabezado o dentro de la dirección. La dirección con
 *  la clave dentro existe para que armar un atajo sea pegar UNA cosa: en
 *  Atajos, añadir un encabezado son cinco toques más y el primer tropiezo. */
const CLAVE_EN_RUTA = /^fta_[A-Za-z0-9_-]{43}$/;

async function claveDe(request, store, enRuta) {
  const token = enRuta ?? bearerToken(request);
  if (!token) throw fallo(401, "missing-capture-key", "Este atajo no está conectado a FlowTracker. Vuelve a agregarlo desde FlowTracker › Ajustes › Cuenta.");
  const clave = await store.captureKeyByHash(await hashToken(token));
  if (!clave) throw fallo(401, "invalid-capture-key", "Este atajo ya no está conectado a tu FlowTracker. Vuelve a agregarlo desde FlowTracker › Ajustes › Cuenta.");
  return clave;
}

const SIMBOLOS = { PEN: "S/", USD: "US$", EUR: "€" };
const MENORES = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "en"]);
const COLA_DE_LUGAR = /(?:\s+(?:lima|lim|pe|per|peru|callao|arequipa|cusco|trujillo|piura))+$/i;
/** El nombre del comercio para el aviso del iPhone. Wallet lo manda en
 *  mayúsculas y con la sucursal («TAMBO+ 0345 LARCO LIMA PE»): se le quitan
 *  los números y la ciudad y se escribe con mayúscula inicial («Tambo+
 *  Larco»). Lo que escribió una persona se deja tal cual. La app hace la
 *  misma limpieza, con las marcas que conoce, en `src/data/comercios.ts`. */
export function nombreParaAviso(comercio) {
  const original = String(comercio ?? "").trim();
  const letras = original.replace(/[^\p{L}]/gu, "");
  if (!letras || letras !== letras.toLocaleUpperCase("es-PE")) return original;
  const limpio = original.replace(/[*#_]+/g, " ").split(/\s+/).filter((p) => !/\d/.test(p)).join(" ")
    .replace(COLA_DE_LUGAR, "").replace(/[\s.,/-]+$/, "").trim().toLocaleLowerCase("es-PE");
  if (!limpio) return original;
  return limpio.split(" ").map((p, i) => (i > 0 && MENORES.has(p) ? p : p.replace(/^\p{L}/u, (a) => a.toLocaleUpperCase("es-PE")))).join(" ");
}
/** Lo que no es un gasto llega por su propia ruta (`/capture/fta_…/ingreso`) y
 *  no como un campo del cuerpo: un servidor que todavía no la conoce contesta
 *  un error, en vez de guardar un ingreso como gasto. */
const TIPOS_EN_RUTA = new Set(["ingreso", "traslado"]);
const describir = (captura) => [
  `${captura.tipo === "ingreso" ? "ingreso de " : ""}${SIMBOLOS[captura.moneda] ?? "S/"} ${captura.monto}`,
  captura.tipo === "traslado" ? "entre tus cuentas" : captura.tipo ? null : captura.comercio ? `en ${nombreParaAviso(captura.comercio)}` : captura.categoria ? `en ${captura.categoria}` : null
].filter(Boolean).join(" ");

/** POST /capture: el atajo deja un gasto; con `tipo`, un ingreso o dinero
 *  movido entre las cuentas de la persona. */
async function recibir(request, env, store, enRuta, tipo) {
  const { accountId, summary } = await claveDe(request, store, enRuta);
  const ahora = Date.now();
  /* Se cuenta antes de leer el cuerpo: también los envíos mal armados. */
  if (await store.countCaptureAttempt(accountId, ahora, CAPTURE_BURST.windowMs) > CAPTURE_BURST.max) {
    throw fallo(429, "too-many-captures", "Llegaron demasiados gastos seguidos. Espera unos minutos y vuelve a intentarlo.");
  }
  const captura = { ...normalizarCaptura(await readJson(request), ahora), ...(tipo ? { tipo } : {}) };
  const payload = JSON.stringify(captura);
  /* Wallet a veces dispara dos veces el mismo pago. El mismo pago de Wallet,
     de nuevo y en menos de dos minutos, es el mismo gasto: se contesta con el
     que ya estaba en vez de guardar otro. */
  /* La misma constancia compartida dos veces lleva el mismo número de
     operación: es el mismo gasto, llegue cuando llegue mientras esté pendiente. */
  /* La ventana de dos minutos sólo vale para lo que trae tarjeta (Wallet):
     dos cafés iguales anotados con «Gasto rápido» uno tras otro son dos. */
  const previo = (captura.operacion ? await store.captureIdByOperation(accountId, captura.operacion) : null)
    ?? (captura.tarjeta ? await store.recentCaptureId(accountId, payload, ahora - CAPTURE_REPEAT_WINDOW_MS) : null);
  if (previo) {
    return jsonResponse(request, env, { ok: true, id: previo, repetido: true, mensaje: `Ya lo tenías en FlowTracker: ${describir(captura)}.` });
  }
  const id = nuevoId();
  const guardado = await store.addCaptureItem(accountId, { id, payload, receivedAt: ahora, operacion: captura.operacion }, CAPTURE_MAX_PENDING);
  if (!guardado) {
    /* No entró: o la misma constancia llegó a la vez por otro lado (ya está
       pendiente), o el buzón está lleno. */
    const mismo = captura.operacion ? await store.captureIdByOperation(accountId, captura.operacion) : null;
    if (mismo) return jsonResponse(request, env, { ok: true, id: mismo, repetido: true, mensaje: `Ya lo tenías en FlowTracker: ${describir(captura)}.` });
    throw fallo(429, "inbox-full", "Tienes muchos gastos sin revisar. Abre FlowTracker y revísalos en Inicio.");
  }
  await store.touchCaptureKey(accountId, ahora);
  /* Con el total encendido, el aviso dice también cuánto va del mes. Si algo
     falla al sumarlo, el gasto ya quedó guardado: se contesta sin el total. */
  const total = summary && !tipo ? await lineaDelTotal(store, accountId, summary, ahora).catch(() => null) : null;
  return jsonResponse(request, env, { ok: true, id, mensaje: `Listo: ${describir(captura)}. ${total ?? "Revísalo en FlowTracker."}` }, 201);
}

/* ---- El total del mes (ADR-0012, punto 13) --------------------------------
 *
 * Apagado al empezar. Encendido, la app sube al abrirse cuánto va gastado en
 * el periodo (por moneda) y las fechas del periodo; aquí se le suma lo que
 * espera en el buzón, que todavía no está en el libro. Quien tenga el enlace
 * del atajo puede leer este número: por eso se enciende a pedido, con ese
 * aviso en Ajustes, y crear un enlace nuevo lo apaga.
 */

const MONEDAS_DEL_TOTAL = new Set(["PEN", "USD", "EUR"]);
const NOMBRES_DE_MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const ZONA_POR_DEFECTO = "America/Lima";

const esFecha = (valor) => {
  try { return typeof valor === "string" && fechaValida(valor) === valor; } catch { return false; }
};
const zonaValida = (zona) => {
  if (typeof zona !== "string" || !/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){0,2}$/.test(zona)) return null;
  try { new Intl.DateTimeFormat("en-CA", { timeZone: zona }); return zona; } catch { return null; }
};

/** La fecha (AAAA-MM-DD) de un instante en la zona de la persona. */
export function fechaEn(zona, ms) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zona || ZONA_POR_DEFECTO, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
  } catch {
    return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA_POR_DEFECTO, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
  }
}

const ultimoDia = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
/** El periodo que contiene `hoy` cuando el mes empieza el día `dia`. Sólo se
 *  usa si la app no se abrió desde que cambió el periodo. */
export function periodoDe(hoy, dia) {
  const [y, m, d] = hoy.split("-").map(Number);
  let iy = y, im = m;
  if (d < Math.min(dia, ultimoDia(y, m))) { im -= 1; if (im < 1) { im = 12; iy -= 1; } }
  const desde = iso(iy, im, Math.min(dia, ultimoDia(iy, im)));
  let ny = iy, nm = im + 1; if (nm > 12) { nm = 1; ny += 1; }
  const siguiente = Date.UTC(ny, nm - 1, Math.min(dia, ultimoDia(ny, nm)));
  return { desde, hasta: new Date(siguiente - 86_400_000).toISOString().slice(0, 10) };
}

/** Lo que manda la app, revisado. `null` si no es un resumen. */
export function leerResumen(valor) {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return null;
  const { desde, hasta, diaDeInicio, base, gastado, zona, incluidos } = valor;
  if (!esFecha(desde) || !esFecha(hasta) || desde > hasta) return null;
  if (!Number.isInteger(diaDeInicio) || diaDeInicio < 1 || diaDeInicio > 31) return null;
  if (!MONEDAS_DEL_TOTAL.has(base)) return null;
  if (!gastado || typeof gastado !== "object" || Array.isArray(gastado)) return null;
  const montos = {};
  for (const [moneda, minor] of Object.entries(gastado)) {
    if (!MONEDAS_DEL_TOTAL.has(moneda) || !Number.isSafeInteger(minor) || Math.abs(minor) > 1e13) return null;
    montos[moneda] = minor;
  }
  /* Los gastos del buzón que el libro ya cuenta: si alguno sigue pendiente
     (la limpieza falló), no se suma otra vez. */
  if (incluidos != null && (!Array.isArray(incluidos) || incluidos.length > CAPTURE_MAX_PENDING || !incluidos.every((id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id)))) return null;
  return { desde, hasta, diaDeInicio, base, gastado: montos, ...(incluidos?.length ? { incluidos } : {}), zona: zonaValida(zona) ?? ZONA_POR_DEFECTO };
}

const enSoles = (minor, moneda) => {
  const valor = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100);
  return `${SIMBOLOS[moneda] ?? moneda} ${valor}`;
};

/** Cuánto va en el periodo: lo que dijo la app más lo que espera en el buzón. */
export function totalDelPeriodo(summary, items, ahora) {
  if (!summary?.desde) return null;
  const hoy = fechaEn(summary.zona, ahora);
  let { desde, hasta } = summary;
  let totales = { ...summary.gastado };
  /* El periodo cambió y la app no se abrió desde entonces: lo del libro es del
     periodo anterior. Se cuenta sólo lo que llegó en el nuevo. */
  const enElLibro = new Set(summary.incluidos ?? []);
  if (hoy < desde || hoy > hasta) { ({ desde, hasta } = periodoDe(hoy, summary.diaDeInicio)); totales = {}; enElLibro.clear(); }
  for (const item of items) {
    if (enElLibro.has(item.id)) continue;
    let captura;
    try { captura = JSON.parse(item.payload); } catch { continue; }
    if (captura.tipo) continue; // ingreso o traslado: no es gasto
    const fecha = captura.fecha ?? fechaEn(summary.zona, item.receivedAt);
    if (fecha < desde || fecha > hasta) continue;
    const moneda = captura.moneda ?? summary.base;
    const minor = montoEnCentimos(captura.monto);
    if (minor == null || !MONEDAS_DEL_TOTAL.has(moneda)) continue;
    totales[moneda] = (totales[moneda] ?? 0) + minor;
  }
  return { desde, diaDeInicio: summary.diaDeInicio, base: summary.base, totales };
}

/** «Este mes llevas S/ 1,234.50.» o, si el mes empieza otro día, «Desde el
 *  15 de diciembre llevas …». Con más de una moneda, cada una aparte. */
export function fraseDelTotal({ desde, diaDeInicio, base, totales }) {
  const monedas = Object.keys(totales).filter((m) => totales[m] !== 0).sort((a, b) => (a === base ? -1 : b === base ? 1 : a.localeCompare(b)));
  const montos = monedas.length ? monedas.map((m) => enSoles(totales[m], m)) : [enSoles(0, base)];
  const lista = montos.length > 1 ? `${montos.slice(0, -1).join(", ")} y ${montos.at(-1)}` : montos[0];
  const [, mes, dia] = desde.split("-").map(Number);
  const cuando = diaDeInicio === 1 ? "Este mes" : `Desde el ${dia} de ${NOMBRES_DE_MES[mes - 1]}`;
  return `${cuando} llevas ${lista}.`;
}

async function lineaDelTotal(store, accountId, summary, ahora) {
  const total = totalDelPeriodo(summary, await store.captureItems(accountId), ahora);
  return total ? fraseDelTotal(total) : null;
}

/** GET /capture/total: el atajo «¿Cuánto llevo?». Como la lista de
 *  categorías, contesta siempre con `mensaje`, que es lo que muestra el aviso. */
async function cuantoLlevo(request, env, store, enRuta) {
  try {
    const { accountId, summary } = await claveDe(request, store, enRuta);
    if (!summary) return jsonResponse(request, env, { mensaje: "El total del mes está apagado. Se enciende en FlowTracker › Ajustes › Cuenta." });
    const linea = await lineaDelTotal(store, accountId, summary, Date.now());
    return jsonResponse(request, env, { mensaje: linea ?? "Abre FlowTracker una vez para que el total del mes esté al día." });
  } catch (error) {
    if (Number(error?.status) !== 401) throw error;
    return jsonResponse(request, env, { mensaje: error.message });
  }
}

/** Lo que el atajo ofrece si la app todavía no subió las categorías (nunca
 *  se abrió Inicio en el perfil personal). Elegirlo manda el gasto sin
 *  categoría y se elige en la app. */
export const CATEGORIA_PARA_DESPUES = "Elegir después en FlowTracker";

/** GET /capture/categories: la lista de un toque del atajo.
 *
 *  Atajos no sabe leer un error aquí: «Elegir de la lista» con una lista vacía
 *  o ausente se cae con un mensaje que nadie entiende. Por eso esta ruta
 *  contesta SIEMPRE una lista. Sin categorías, una sola opción para elegir
 *  después. Con el atajo desconectado, una sola opción que dice el problema;
 *  al elegirla, el envío recibe el mismo motivo y el aviso lo muestra. No
 *  entrega ningún dato: sólo texto fijo. */
async function categoriasDelAtajo(request, env, store, enRuta) {
  try {
    const { categories } = await claveDe(request, store, enRuta);
    return jsonResponse(request, env, { categorias: categories.length ? categories : [CATEGORIA_PARA_DESPUES] });
  } catch (error) {
    if (Number(error?.status) !== 401) throw error;
    return jsonResponse(request, env, { categorias: [error.message], mensaje: error.message });
  }
}

/** Lo de la clave y del buzón visto desde dentro de la cuenta. `sesion` ya
 *  viene comprobada por account-routes. */
export async function handleCaptureAccountRoute(request, env, store, parts, sesionDe) {
  const m = request.method;
  if (parts[1] === "capture-key" && parts.length === 2) {
    const sesion = await sesionDe(request, store);
    if (m === "GET") {
      const actual = await store.captureKeyOf(sesion.accountId);
      return jsonResponse(request, env, actual
        ? { active: true, createdAt: actual.createdAt, lastUsedAt: actual.lastUsedAt ?? null, categories: actual.categories, total: Boolean(actual.total) }
        : { active: false });
    }
    if (m === "POST") {
      const clave = nuevaClave();
      const ahora = Date.now();
      await store.putCaptureKey(sesion.accountId, await hashToken(clave), ahora);
      return jsonResponse(request, env, { key: clave, createdAt: ahora }, 201);
    }
    if (m === "DELETE") {
      await store.deleteCaptureKey(sesion.accountId);
      return emptyResponse(request, env);
    }
  }
  /* La app de escritorio sólo sabe pedir GET y POST al relay (preload de
     Electron): por eso cada DELETE tiene su gemelo en POST «…/delete». */
  if (m === "POST" && parts[1] === "capture-key" && parts[2] === "delete" && parts.length === 3) {
    const sesion = await sesionDe(request, store);
    await store.deleteCaptureKey(sesion.accountId);
    return emptyResponse(request, env);
  }
  if (m === "POST" && parts[1] === "capture-key" && parts[2] === "categories" && parts.length === 3) {
    const sesion = await sesionDe(request, store);
    const body = await readJson(request);
    if (!Array.isArray(body.categories)) throw fallo(400, "invalid-categories", "Se esperaba una lista de categorías.");
    const limpias = [...new Set(body.categories.map((nombre) => {
      if (typeof nombre !== "string") throw fallo(400, "invalid-categories", "Cada categoría debe ser texto.");
      return texto(nombre, "categoria");
    }).filter(Boolean))].slice(0, CAPTURE_MAX_CATEGORIES);
    await store.setCaptureCategories(sesion.accountId, limpias);
    return emptyResponse(request, env);
  }
  /* Encender o apagar el total del mes. Encendido, con lo que la app ya sabe
     (o vacío hasta que suba el primero). */
  if (m === "POST" && parts[1] === "capture-key" && parts[2] === "total" && parts.length === 3) {
    const sesion = await sesionDe(request, store);
    const body = await readJson(request);
    if (typeof body.activo !== "boolean") throw fallo(400, "invalid-total", "Se esperaba encender o apagar el total.");
    await store.setCaptureTotal(sesion.accountId, body.activo ? (leerResumen(body.resumen) ?? {}) : null);
    return emptyResponse(request, env);
  }
  /* Lo que sube la app al abrirse. Con el total apagado no se guarda nada. */
  if (m === "POST" && parts[1] === "capture-key" && parts[2] === "summary" && parts.length === 3) {
    const sesion = await sesionDe(request, store);
    const resumen = leerResumen((await readJson(request)).resumen);
    if (!resumen) throw fallo(400, "invalid-summary", "El resumen del mes no se entiende.");
    await store.updateCaptureSummary(sesion.accountId, resumen);
    return emptyResponse(request, env);
  }
  if (parts[1] === "captures") {
    const sesion = await sesionDe(request, store);
    if (m === "GET" && parts.length === 2) {
      const filas = await store.captureItems(sesion.accountId);
      const items = filas.map((fila) => {
        try { return { id: fila.id, receivedAt: fila.receivedAt, ...JSON.parse(fila.payload) }; } catch { return null; }
      }).filter(Boolean);
      return jsonResponse(request, env, { items });
    }
    if ((m === "DELETE" && parts.length === 3) || (m === "POST" && parts.length === 4 && parts[3] === "delete")) {
      /* Quien lo borra es quien lo anota: si dos aparatos tocan «Anotar» a la
         vez, sólo el que de verdad lo sacó del buzón recibe el 204. El otro
         recibe 404 y no escribe nada, o el gasto quedaría dos veces. */
      const borrado = await store.deleteCaptureItem(sesion.accountId, parts[2]);
      if (!borrado) throw fallo(404, "capture-gone", "Ese gasto ya se anotó o se descartó desde otro aparato.");
      return emptyResponse(request, env);
    }
  }
  return null;
}

/** Las rutas que usa el atajo, sin sesión: la clave del buzón es la capability. */
export async function handleCaptureRoute(request, env, store, parts) {
  if (parts[0] !== "capture") return null;
  /* El atajo muestra `mensaje` en su aviso. Un error que sólo trajera
     `error.message` haría fallar el atajo con «no se encontró el valor», que
     no le dice nada a nadie: el motivo va también en `mensaje`. */
  try {
    return await rutaDelAtajo(request, env, store, parts);
  } catch (error) {
    const status = Number(error?.status) || 500;
    if (status >= 500) throw error;
    const mensaje = String(error?.message ?? "No se pudo mandar el gasto.");
    return jsonResponse(request, env, { error: { code: error?.code ?? "request-failed", message: mensaje }, mensaje }, status);
  }
}

async function rutaDelAtajo(request, env, store, parts) {
  /* /capture/fta_…[/categories|/total]: la dirección personal, con la clave dentro. */
  const enRuta = parts[1] && CLAVE_EN_RUTA.test(parts[1]) ? parts[1] : undefined;
  const resto = enRuta ? [parts[0], ...parts.slice(2)] : parts;
  if (request.method === "POST" && resto.length === 1) return await recibir(request, env, store, enRuta);
  if (request.method === "POST" && resto.length === 2 && TIPOS_EN_RUTA.has(resto[1])) return await recibir(request, env, store, enRuta, resto[1]);
  if (request.method === "GET" && resto.length === 2 && resto[1] === "categories") return await categoriasDelAtajo(request, env, store, enRuta);
  if (request.method === "GET" && resto.length === 2 && resto[1] === "total") return await cuantoLlevo(request, env, store, enRuta);
  throw fallo(404, "route-not-found", "Este atajo no está bien armado. Vuelve a agregarlo desde FlowTracker › Ajustes › Cuenta.");
}
