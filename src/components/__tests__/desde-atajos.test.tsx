import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/* Por resolver abre su hoja de retomar con un portal, que no se dibuja en el
   servidor: aquí basta con que no esté. */
vi.mock("../TaskPrimitives", async (original) => ({ ...(await original<typeof import("../TaskPrimitives")>()), DetailSheet: () => null }));
import { renderToStaticMarkup } from "react-dom/server";
import { Glifo } from "../Glifo";
import { DesdeAtajos } from "../DesdeAtajos";
import { PorAnotarAviso, PorAnotarView } from "../PorAnotar";
import { displayTransactions } from "../../state/display";
import { PorResolver } from "../PorResolver";
import { AtajosSettings, cuandoLlego } from "../../account/AtajosSettings";
import { AccionesDelEnlace } from "../../account/EnlaceDelIphone";
import { EnlaceDeAtajosVivo } from "../../account/EnlaceDeAtajosVivo";
import { enlacePorRevisar, enlaceRevisado, pedirRevisarEnlace } from "../../account/enlaceVivo";
import type { Category } from "../../data/model";
import type { DisplayCategory } from "../../state/display";
import type { CapturaDelAtajo } from "../../data/captures";
import { T0, account, card, emptyDoc, expense } from "../../data/__tests__/helpers";

/* «Por anotar» (ADR-0012): lo que la persona ve antes de anotar. */
const cat = (id: string, name: string, emoji: string) => ({ id, name, emoji, colorRole: "other", iconKey: "other", updatedAt: T0 } as Category);
const doc = emptyDoc({
  accounts: [{ ...account("bcp"), name: "BCP Ahorros" }],
  creditCards: [{ ...card("visa"), name: "Visa BCP" }],
  categories: [cat("comida", "Comida", "🍔"), cat("taxi", "Taxi", "🚕")],
  categoryRules: [{ id: "r1", match: "tambo", type: "expense", categoryId: "comida", updatedAt: T0 }]
});
const categories = [
  { id: "comida", name: "Comida", emoji: "🍔", color: "olive", icon: () => null, isIncome: false },
  { id: "taxi", name: "Taxi", emoji: "🚕", color: "olive", icon: () => null, isIncome: false },
  { id: "super", name: "Supermercado", emoji: "🛒", color: "olive", icon: () => null, isIncome: false }
] as unknown as DisplayCategory[];
const llegada = Date.UTC(2026, 11, 20, 14, 41); // 9:41 a. m. en Lima
/* «hoy» para estas pruebas es el día en que llegaron los gastos de ejemplo. */
beforeAll(() => { vi.useFakeTimers({ now: new Date(2026, 11, 20, 15, 0), toFake: ["Date"] }); });
afterAll(() => { vi.useRealTimers(); });
const captura = (over: Partial<CapturaDelAtajo>): CapturaDelAtajo => ({ id: "c1", receivedAt: llegada, monto: "12.50", ...over });
const pintar = (items: CapturaDelAtajo[], d = doc, abiertas = false) =>
  renderToStaticMarkup(<DesdeAtajos doc={d} categories={categories} estado={{ items, ocupados: new Set() }} abiertas={abiertas} />);
const abiertas = (items: CapturaDelAtajo[], d = doc) => pintar(items, d, true);

describe("Por anotar", () => {
  it("un ingreso pide su fuente y a qué cuenta llegó, no una categoría de gasto", () => {
    const html = abiertas([captura({ tipo: "ingreso", medio: "Yape" })]);
    expect(html).toContain("Falta la fuente");
    expect(html).toContain("<span>Cuenta de destino</span>");
    expect(html).not.toContain("Categoría");
    expect(html).not.toContain("Pagado con");
  });

  it("dinero entre mis cuentas pide de dónde salió y a dónde llegó", () => {
    const html = abiertas([captura({ tipo: "traslado", medio: "Yape" })]);
    expect(html).toContain("Entre mis cuentas");
    expect(html).toContain("<span>Cuenta de origen</span>");
    expect(html).toContain("<span>Cuenta de destino</span>");
    expect(html).not.toContain("Visa BCP");
  });

  it("con casa, el gasto elige su tipo y llega marcado tras tres compras de la casa en ese comercio", () => {
    const casa = { id: "casa", name: "La casa", otro: "Rocco", categories: [{ id: "limpieza", name: "Limpieza", emoji: "🧹", color: "olive", icon: () => null, isIncome: false }] as unknown as DisplayCategory[],
      doc: emptyDoc({ categories: [cat("limpieza", "Limpieza", "🧹")], movements: [expense({ id: "h1", amountMinor: 2000, date: "2026-12-12", accountId: "caja", note: "Plaza Vea", categoryId: "limpieza" } as never)] }) };
    const compra = (id: string, date: string) => ({ id, kind: "transfer", amountMinor: 2000, date, note: "Plaza Vea", from: { kind: "account", id: "bcp" }, to: { kind: "account", id: "caja", profileId: "casa" }, forHousehold: { profileId: "casa" }, createdAt: T0, updatedAt: T0 } as never);
    const con = (movements: never[], abierta = true) => renderToStaticMarkup(<DesdeAtajos doc={{ ...doc, movements }} casa={casa} categories={categories} estado={{ items: [captura({ comercio: "Plaza Vea", tarjeta: "Visa" })], ocupados: new Set() }} abiertas={abierta} />);
    const tres = con([compra("a", "2026-12-12"), compra("b", "2026-12-05"), compra("c", "2026-11-28")]);
    expect(tres).toContain("Limpieza, La casa");
    expect(tres).toContain("3 compras anteriores para la casa en Plaza Vea.");
    expect(tres).toMatch(/aria-checked="true"[^>]*><span>La casa/);
    const dos = con([compra("a", "2026-12-12"), compra("b", "2026-12-05")]);
    expect(dos).toMatch(/aria-checked="true"[^>]*><span>Personal/);
    expect(dos).toContain("A medias");
    // Con qué se pagó: como en su último gasto de la casa.
    const medio = (paidWith?: object) => {
      const suya = { ...(compra("t1", "2026-09-10") as object), linkId: "l1" } as never;
      const libro = { ...casa.doc, movements: [{ id: "g1", kind: "expense", linkId: "l1", ...(paidWith ? { paidWith } : {}) }] } as never;
      const html = renderToStaticMarkup(<DesdeAtajos doc={{ ...doc, movements: [suya, compra("t2", "2026-09-09"), compra("t3", "2026-09-08")] }} casa={{ ...casa, doc: libro }} categories={categories} estado={{ items: [captura({ comercio: "Plaza Vea", tarjeta: "Visa" })], ocupados: new Set() }} abiertas />);
      return html.match(/<button[^>]*Mostrar a la casa el medio[^>]*>/)?.[0].match(/aria-checked="(\w+)"/)?.[1];
    };
    expect(medio({ kind: "card", label: "Visa", ownerProfileId: "ana" })).toBe("true");
    expect(medio()).toBe("false");
    // Sin casa, el control no existe.
    expect(abiertas([captura({ comercio: "Plaza Vea" })])).not.toContain("A medias");
  });

  it("sin nada en el buzón no dibuja nada", () => {
    expect(pintar([])).toBe("");
  });

  it("muestra el comercio, el monto, la tarjeta de Wallet y lo propuesto", () => {
    const html = pintar([captura({ comercio: "Tambo Larco", tarjeta: "BCP Visa" })]);
    expect(html).toMatch(/Listos <span class="por-resolver-count"[^>]*>1<\/span>/);
    // El monto se corrige al abrir la fila, en su propio renglón.
    expect(abiertas([captura({ comercio: "Tambo Larco", tarjeta: "BCP Visa" })])).toContain('aria-label="Monto de Tambo Larco"');
    expect(html).not.toContain("<input");
    // Cerrada: la categoría en una línea y con qué se pagó en otra; la fila entera la abre.
    expect(html).toContain("<small>Comida</small><small>Visa BCP, 09:41</small>");
    expect(html).toMatch(/<button type="button" class="llego-abrir" aria-expanded="false"/);
    // «Anotar» va al lado de ese botón, nunca adentro (guía, sección 3).
    expect(html.slice(html.indexOf('class="llego-abrir"'), html.indexOf("Anotar</button>"))).toContain("</button>");
    expect(html).not.toContain("<span>Pagado con</span>");
    // Abierta, los campos y de dónde llegó.
    expect(abiertas([captura({ comercio: "Tambo Larco", tarjeta: "BCP Visa" })])).toContain("Apple Pay, hoy 09:41.");
    // Sin punto medio en títulos y rótulos, y con comillas rectas (guía, secciones 5 y 8).
    expect(html).not.toMatch(/ · |«|»/);
    expect(html).toContain("Tambo Larco");
    expect(html).toMatch(/12[.,]50/);
    // La regla puso Comida: su dibujo encabeza la fila.
    expect(html).toContain(renderToStaticMarkup(<Glifo emoji="🍔" />));
    expect(html).toContain("Anotar</button>");
    // Descartar no compite en la lista: aparece al abrir la fila.
    expect(html).not.toContain("Descartar</button>");
    expect(abiertas([captura({ comercio: "Tambo Larco", tarjeta: "BCP Visa" })])).toContain("Descartar</button>");
    // La regla ya dice Comida: no hace falta ofrecer «Siempre…».
    expect(html).not.toContain("siempre Comida");
  });

  it("con tarjeta de crédito pregunta en cuántas cuotas, y con una cuenta no", () => {
    const conTarjeta = abiertas([captura({ comercio: "Saga Falabella", tarjeta: "Visa BCP" })]);
    expect(conTarjeta).toContain("<span>Cuotas</span>");
    expect(conTarjeta).toContain('aria-label="Número de cuotas de Saga Falabella"');
    expect(conTarjeta).not.toMatch(/type="checkbox"|text-button/);
    const conYape = abiertas([captura({ medio: "Yape" })]);
    expect(conYape).not.toContain("<span>Cuotas</span>");
  });

  it("limpia el nombre que manda Wallet y reconoce un fijo de Plan", () => {
    const conFijo = emptyDoc({ ...doc, recurringRules: [{ id: "nf", label: "Netflix", type: "expense", amountMinor: 4_490, cadence: "monthly", dueDay: 18, startDate: "2026-01-01", categoryId: "taxi", updatedAt: T0 } as never] });
    // Corta, lo dice en una línea; abierta, con su interruptor.
    expect(pintar([captura({ comercio: "NETFLIX.COM", monto: "44.90", tarjeta: "Visa BCP" })], conFijo)).toContain("<small>Taxi, gasto fijo</small>");
    const html = abiertas([captura({ comercio: "NETFLIX.COM", monto: "44.90", tarjeta: "Visa BCP" })], conFijo);
    expect(html).toContain("<strong>Netflix<");
    expect(html).toContain("Contar como el gasto fijo &quot;Netflix&quot;, venció el 18 dic.");
    // El interruptor de la app, encendido; nunca una casilla del navegador.
    expect(html).toMatch(/class="toggle on"[^>]*role="switch" aria-checked="true"/);
    expect(html).not.toContain('type="checkbox"');
  });

  it("avisa cuando la categoría es sólo la sugerencia de la base de comercios", () => {
    const conMercado = emptyDoc({ ...doc, categories: [...doc.categories, cat("super", "Supermercado", "🛒")] });
    const html = pintar([captura({ comercio: "PLAZA VEA SAN ISIDRO", tarjeta: "Visa BCP" })], conMercado);
    expect(html).toContain("<strong>Plaza Vea<");
    expect(html).toContain("<small>Supermercado, sugerida</small>");
    expect(abiertas([captura({ comercio: "PLAZA VEA SAN ISIDRO", tarjeta: "Visa BCP" })], conMercado)).toContain("Subcategoría sugerida por el tipo de comercio");
  });

  it("usa sólo piezas de la app: interruptores y botones del kit, sin casillas ni botones con forma de enlace", () => {
    const muchas = Array.from({ length: 7 }, (_, i) => captura({ id: `x${i}`, comercio: "Oxxo", categoria: "🚕 Taxi", monto: String(10 + i) }));
    const html = abiertas(muchas);
    expect(html).toContain('role="switch"');
    expect(html).not.toMatch(/type="checkbox"|text-button|button-danger/);
  });

  it("avisa cuando un gasto lleva casi dos meses sin anotarse", () => {
    const viejo = captura({ comercio: "Oxxo", receivedAt: new Date(2026, 9, 25, 9, 0).getTime() });
    expect(pintar([viejo])).toContain("Se descarta sin anotar el 24 dic.</p>");
    expect(pintar([captura({ comercio: "Oxxo" })])).not.toContain("se borra solo");
  });

  it("ofrece recordar la categoría cuando no hay regla para el comercio", () => {
    const html = abiertas([captura({ comercio: "Oxxo", categoria: "🚕 Taxi" })]);
    expect(html).toContain("Usar siempre Taxi para &quot;Oxxo&quot;");
  });

  it("avisa si el libro ya tiene un gasto igual, y entonces no ofrece anotar todos", () => {
    const conGasto = { ...doc, movements: [expense({ amountMinor: 1250, date: "2026-12-20", accountId: "bcp", note: "Tambo Larco", categoryId: "comida" })] };
    const html = pintar([captura({ comercio: "Tambo Larco", tarjeta: "BCP Visa" }), captura({ id: "c2", monto: "7", comercio: "Tambo Larco", tarjeta: "BCP Visa" })], conGasto);
    expect(html).toContain("Existe un gasto igual");
    // El aviso trae sus dos salidas; la fila repetida no lleva el «Anotar» de siempre.
    expect(html).toContain("Anotar como distinto</button>");
    expect(html).not.toContain("Anotar todos");
    // Una sola vez el punto, aunque la fecha ya termine en punto.
    expect(html).not.toMatch(/\.\. Si es el mismo/);
    const ayer = pintar([captura({ comercio: "Tambo Larco" })], { ...doc, movements: [expense({ amountMinor: 1250, date: "2026-12-19", accountId: "bcp", note: "Tambo Larco", categoryId: "comida" })] });
    expect(ayer).toMatch(/del 19 dic\. Si es el mismo, descártalo\./);
  });

  it("anotar todos va junto a «Listos», como botón del kit", () => {
    const html = pintar([captura({ id: "x", comercio: "Tambo Larco", tarjeta: "BCP Visa" }), captura({ id: "y", comercio: "Tambo Miraflores", tarjeta: "BCP Visa", monto: "8" })]);
    // Es la única acción principal mientras no haya una fila abierta (guía, sección 2).
    expect(html).toMatch(/<button type="button" class="button-primary"[^>]*>Anotar todos<\/button>/);
    expect(html.match(/class="button-primary"/g)).toHaveLength(1);
    expect(html.slice(0, html.indexOf("</header>"))).toContain("Anotar todos");
    // Abiertas: Pagado con, Categoría y Cuotas en filas con su nombre, no dos menús apretados.
    expect(abiertas([captura({ id: "x", comercio: "Tambo Larco", tarjeta: "BCP Visa" })])).toContain('<div class="llego-campo"><span>Pagado con</span>');
  });

  it("sin categoría, ofrece las más probables a un toque y lleva el icono neutro de la app", () => {
    const html = pintar([captura({ medio: "Yape", comercio: "Rosa Quispe M." })], { ...doc, categoryRules: [] });
    expect(html).toContain("<small>Falta la subcategoría</small>");
    expect(html).toMatch(/role="group" aria-label="Subcategoría de [^"]+"><button type="button" class="chip">.*Comida.*Taxi.*>Otra<\/button>/);
    expect(html).not.toContain("Anotar</button>");
    expect(html).not.toContain('aria-hidden="true">•</span>');
    expect(html).toMatch(/<span class="llego-icono is-vacio" aria-hidden="true"><svg/);
  });

  it("con dos o más completos ofrece anotarlos de un toque", () => {
    const html = pintar([captura({ comercio: "Tambo", tarjeta: "BCP Visa" }), captura({ id: "c2", monto: "8", categoria: "Taxi", tarjeta: "BCP Visa" })]);
    expect(html).toContain("Anotar todos");
  });
});

describe("Movimientos › Por anotar y su aviso en Inicio", () => {
  const conItems = (items: CapturaDelAtajo[]) => ({ items, ocupados: new Set<string>() });
  const aviso = (items: CapturaDelAtajo[], d = doc) => renderToStaticMarkup(<PorAnotarAviso doc={d} estado={conItems(items)} onOpen={() => {}} />);
  const vista = (items: CapturaDelAtajo[], d = doc) => renderToStaticMarkup(
    <PorAnotarView doc={d} categories={categories} estado={conItems(items)} transactions={displayTransactions(d)} onEdit={() => {}} />);

  it("el aviso dice cuántos movimientos son, en singular y en plural", () => {
    expect(aviso([captura({})])).toContain("<strong>1 movimiento por anotar</strong>");
    expect(aviso([captura({}), captura({ id: "c2", tipo: "ingreso", monto: "50" })])).toContain("<strong>2 movimientos por anotar</strong>");
  });

  it("sin nada pendiente el aviso no existe", () => {
    expect(aviso([])).toBe("");
  });

  it("suma sólo gastos y no mezcla monedas", () => {
    const html = aviso([captura({ monto: "10", moneda: "PEN" }), captura({ id: "c2", monto: "5", moneda: "USD" }), captura({ id: "c3", monto: "999", tipo: "ingreso" })]);
    expect(html).toMatch(/10[.,]00 y [^<]*5[.,]00 en gastos/);
    expect(html).not.toContain("999");
    expect(aviso([captura({ tipo: "ingreso" })])).not.toContain("en gastos");
  });

  it("separa lo listo, lo que falta completar y lo que parece repetido", () => {
    const conGasto = { ...doc, movements: [expense({ amountMinor: 1250, date: "2026-12-20", accountId: "bcp", note: "Tambo Larco", categoryId: "comida" })] };
    const html = vista([captura({ comercio: "Tambo Larco" }), captura({ id: "c2", monto: "7", comercio: "Tambo Larco", tarjeta: "BCP Visa" }), captura({ id: "c3", monto: "9", medio: "Yape" })], conGasto);
    const orden = ["Listos <", "Por completar <", "Posibles repetidos <"].map((t) => html.indexOf(t));
    expect(orden.every((i) => i >= 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
  });

  it("sin pendientes lo dice, y lista lo ya registrado desde el iPhone con sus traslados", () => {
    const ahora = Date.now();
    const libro = { ...doc,
      accounts: [...doc.accounts, { ...account("efe"), name: "Efectivo" }],
      movements: [
        { ...expense({ amountMinor: 1850, date: "2026-12-01", accountId: "bcp", note: "Taxi al centro", categoryId: "taxi" }), id: "atajo-a1", createdAt: ahora },
        { id: "atajo-a2", kind: "transfer", amountMinor: 8000, date: "2026-12-20", from: { kind: "account", id: "bcp" }, to: { kind: "account", id: "efe" }, createdAt: ahora - 1, updatedAt: ahora } as never,
        { ...expense({ amountMinor: 700, date: "2026-12-20", accountId: "bcp", note: "A mano", categoryId: "comida" }), id: "m1", createdAt: ahora },
        { ...expense({ amountMinor: 900, date: "2026-12-02", accountId: "bcp", note: "Hace mucho", categoryId: "comida" }), id: "atajo-a3", createdAt: ahora - 9 * 86_400_000 },
        { ...expense({ amountMinor: 900, date: "2026-12-20", accountId: "bcp", note: "Borrado", categoryId: "comida" }), id: "atajo-a4", createdAt: ahora, deletedAt: ahora }
      ] };
    const html = vista([], libro);
    expect(html).toContain("Sin movimientos por anotar");
    // Cuenta desde que se anotó, no desde la fecha del gasto.
    expect(html).toContain("Taxi al centro");
    expect(html).toContain("De BCP Ahorros a Efectivo");
    for (const fuera of ["A mano", "Hace mucho", "Borrado"]) expect(html).not.toContain(fuera);
  });
});

describe("Ajustes › Anotar desde el iPhone", () => {
  const conVentana = <T,>(fn: () => T): T => {
    const g = globalThis as unknown as { window?: unknown };
    const antes = g.window;
    g.window = { location: { origin: "https://flowtracker.example", protocol: "https:" } };
    try { return fn(); } finally { g.window = antes; }
  };
  const pintarAjustes = (inicial: NonNullable<Parameters<typeof AtajosSettings>[0]>["inicial"]) => conVentana(() => renderToStaticMarkup(<AtajosSettings inicial={inicial} />));

  it("sin activar, un solo botón: Activar", () => {
    const html = pintarAjustes({ estado: { active: false } });
    expect(html).toContain("Activar</button>");
    expect(html).not.toContain("Copiar mi enlace");
  });

  it("recién activado, pasos simples con el enlace para copiar", () => {
    const html = pintarAjustes({ estado: { active: true, createdAt: llegada, lastUsedAt: null }, clave: "fta_prueba" });
    expect(html).toContain(">Copiar</button>");
    // El enlace largo no se muestra: sólo si el teléfono no deja copiarlo solo.
    expect(html).not.toContain("https://flowtracker.example/api/sync/v1/capture/fta_prueba");
    expect(html).toContain("<strong>Apple Pay</strong>");
    expect(html).toContain('role="status">Sin gastos aún</span>');
    // Sin enlaces de iCloud lo dice, sin mandar a la persona a pedirle nada a nadie.
    expect(html).toContain("Aún no disponible");
    expect(html).not.toMatch(/quien configura/);
    expect(html).not.toMatch(/pronto/i);
    // Lo técnico queda plegado en «Más opciones».
    expect(html).toMatch(/<details class="atajos-pliegue"><summary>Más opciones/);
    // Las piezas de Ajustes › Cuenta: ni pasos con marcas ni botones con forma de enlace.
    expect(html).not.toMatch(/text-button|type="checkbox"|<ol/);
  });

  it("el camino principal es Apple Pay y Gasto rápido: lo demás queda plegado para después", () => {
    const html = pintarAjustes({ estado: { active: true, createdAt: llegada, lastUsedAt: null }, clave: "fta_prueba" });
    const principal = html.slice(0, html.indexOf("<details"));
    // Dos filas para agregar, lo automático primero, y la cuenta de Yape y de Plin.
    expect(principal.match(/<strong>[^<]+<\/strong>/g)).toEqual(["<strong>Apple Pay</strong>", "<strong>Gasto rápido</strong>", "<strong>Yape</strong>", "<strong>Plin</strong>"]);
    expect(principal.indexOf("<strong>Apple Pay</strong>")).toBeLessThan(principal.indexOf("Gasto rápido"));
    expect(principal).not.toContain("Comprobante");
    expect(principal).not.toContain("Automatización");
    expect(html).toMatch(/<summary>Más formas de anotar.*?<\/summary><div><div class="setting-row">.*Comprobante de Yape o Plin/);
    // Sin párrafos seguidos: ninguna nota larga en el camino principal.
    expect(principal).not.toContain('class="account-note"');
  });

  it("el comando de la Mac sólo aparece para quien configura, en su Mac", () => {
    const estado = { active: true, createdAt: llegada, lastUsedAt: null };
    const comun = pintarAjustes({ estado, clave: "fta_prueba", paraQuienConfigura: false });
    expect(comun).not.toContain("npm run");
    expect(comun).not.toContain("Copiar comando para la Mac");
    expect(comun).not.toContain("Para quien configura");
    const enLaMac = pintarAjustes({ estado, clave: "fta_prueba", paraQuienConfigura: true });
    expect(enLaMac).toContain("npm run atajos:armar");
    expect(enLaMac).toContain("Copiar comando</button>");
  });

  it("el total del mes empieza apagado y dice quién más puede verlo", () => {
    const apagado = pintarAjustes({ estado: { active: true, createdAt: llegada, lastUsedAt: null, total: false }, clave: "fta_prueba" });
    expect(apagado).toContain("Total del mes</strong>");
    // El ejemplo muestra lo que cambia: con el total apagado no lo dice.
    expect(apagado).not.toContain("Este mes llevas");
    expect(apagado).toContain('role="switch" aria-checked="false"');
    expect(apagado).toContain("También lo ve quien tenga tu enlace");
    // Fuera del camino principal.
    expect(apagado.indexOf("Total del mes")).toBeGreaterThan(apagado.indexOf("Más opciones"));
    const encendido = pintarAjustes({ estado: { active: true, createdAt: llegada, lastUsedAt: null, total: true }, clave: "fta_prueba" });
    expect(encendido).toContain('role="switch" aria-checked="true"');
    expect(encendido).toContain("Este mes llevas S/\u00a0640.00 confirmados.");
  });

  it("en otro aparato no muestra el enlace y explica cómo conseguir uno", () => {
    const html = pintarAjustes({ estado: { active: true, createdAt: llegada, lastUsedAt: llegada } });
    expect(html).not.toContain("fta_");
    expect(html).toContain("Disponible solo en el aparato donde lo activaste.");
    expect(html).toContain('role="status">Funcionando</span>');
    expect(html).toContain("<dt>Último gasto</dt>");
  });

  it("ya funcionando, arriba queda el último gasto y configurar se pliega", () => {
    const html = pintarAjustes({ estado: { active: true, createdAt: llegada, lastUsedAt: llegada }, clave: "fta_prueba" });
    const principal = html.slice(0, html.indexOf("<details"));
    expect(principal).toContain("<dt>Último gasto</dt>");
    // Sólo quedan a la vista las cuentas de Yape y Plin.
    expect(principal.match(/<strong>[^<]+<\/strong>/g)).toEqual(["<strong>Yape</strong>", "<strong>Plin</strong>"]);
    // Un solo aviso de estado y ningún botón principal compitiendo.
    expect(html).not.toContain("button-primary");
    expect(html).toContain("<summary>Configurar otro iPhone");
  });

  it("cuándo llegó se dice como se diría: hoy, ayer o la fecha", () => {
    const ahora = new Date(2026, 11, 22, 18, 0).getTime();
    expect(cuandoLlego(new Date(2026, 11, 22, 10, 41).getTime(), ahora)).toMatch(/^Hoy, 10:41/);
    expect(cuandoLlego(new Date(2026, 11, 21, 23, 5).getTime(), ahora)).toMatch(/^Ayer, 11:05/);
    expect(cuandoLlego(new Date(2026, 11, 3, 9, 0).getTime(), ahora)).toMatch(/^3 de diciembre, 9:00/);
  });

  it("sin conexión lo dice y ofrece intentar de nuevo, en vez de dejar Activar apagado", () => {
    const html = pintarAjustes({ sinRespuesta: true });
    expect(html).toContain("No se pudo revisar si está activo.");
    expect(html).toContain("Reintentar</button>");
    expect(html).not.toContain(">Activar<");
  });

  it("el camino principal no usa palabras técnicas", () => {
    const html = pintarAjustes({ estado: { active: true, createdAt: llegada, lastUsedAt: null }, clave: "fta_prueba" });
    const principal = html.slice(0, html.indexOf("<details"));
    for (const palabra of ["buzón", "clave", "JSON", "POST", "URL", "terminal", "npm"]) expect(principal, palabra).not.toContain(palabra);
    // Comillas rectas y sin punto medio, como pide la guía (secciones 5 y 8).
    expect(html).not.toMatch(/«|»| · /);
  });
});

describe("tras cambiar la contraseña o cerrar las otras sesiones", () => {
  const guardado = new Map<string, string>();
  const conRevision = (motivo: "clave" | "sesiones", fn: () => void) => {
    vi.stubGlobal("localStorage", { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => { guardado.set(k, v); }, removeItem: (k: string) => { guardado.delete(k); } });
    vi.stubGlobal("window", { location: { origin: "https://flowtracker.example", protocol: "https:" } });
    try { pedirRevisarEnlace(motivo); fn(); } finally { guardado.clear(); vi.unstubAllGlobals(); }
  };
  const activo = { estado: { active: true, createdAt: llegada, lastUsedAt: llegada }, clave: "fta_prueba" };
  const veces = (html: string, texto: string) => html.split(texto).length - 1;

  it("Ajustes pregunta qué hacer con el enlace, y los botones salen una sola vez", () => conRevision("clave", () => {
    const html = renderToStaticMarkup(<AtajosSettings inicial={activo} />);
    expect(html).toContain("Tu enlace sigue activo</strong>");
    expect(html).toContain("Cambiaste tu contraseña, pero este enlace funciona aparte.");
    expect(html).toContain("Mantener el enlace</button>");
    for (const boton of ["Crear un enlace nuevo</strong>", "Apagar los atajos</strong>"]) expect(veces(html, boton)).toBe(1);
    expect(html).not.toMatch(/type="checkbox"|text-button|button-danger/);
    enlaceRevisado();
    const despues = renderToStaticMarkup(<AtajosSettings inicial={activo} />);
    expect(despues).not.toContain("Tu enlace sigue activo");
    expect(veces(despues, "Apagar los atajos</strong>")).toBe(1);
  }));

  it("al confirmar dice qué pasa, con Cancelar y un solo botón principal", () => {
    const nada = async () => {};
    for (const [accion, pregunta, boton] of [["nuevo", "¿Crear un enlace nuevo?", "Crear enlace"], ["apagar", "¿Apagar los atajos?", "Apagar"]] as const) {
      const html = renderToStaticMarkup(<AccionesDelEnlace inicial={accion} ocupado={false} onNuevo={nada} onApagar={nada} />);
      expect(html).toContain(pregunta);
      expect(html).toContain(`>${boton}</button>`);
      expect(html).toContain("Cancelar</button>");
      expect(veces(html, "button-primary")).toBe(1);
      expect(html).not.toContain("enlace-accion\"");
    }
  });

  it("con los atajos apagados no pregunta nada", () => conRevision("clave", () => {
    expect(renderToStaticMarkup(<AtajosSettings inicial={{ estado: { active: false } }} />)).not.toContain("sigue activo");
    expect(renderToStaticMarkup(<EnlaceDeAtajosVivo onRevisar={() => {}} />)).toBe("");
  }));

  it("Inicio también lo dice, con el motivo", () => conRevision("sesiones", () => {
    const html = renderToStaticMarkup(<EnlaceDeAtajosVivo inicial onRevisar={() => {}} />);
    expect(html).toContain("<strong>Tus atajos siguen activos</strong> Cerraste las otras sesiones,");
    expect(html).toContain("Mantener</button>");
    expect(html).toContain("Revisar</button>");
  }));

  it("queda anotado al cambiar la contraseña y al cerrar las otras sesiones", async () => {
    vi.stubGlobal("localStorage", { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => { guardado.set(k, v); }, removeItem: (k: string) => { guardado.delete(k); } });
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("location", { origin: "https://flowtracker.example", protocol: "https:", reload: () => {} });
    vi.stubGlobal("navigator", { onLine: false });
    let falla = false;
    vi.stubGlobal("fetch", async (url: string) => (falla
      ? new Response(JSON.stringify({ error: { code: "bad-password", message: "No es la actual." } }), { status: 401 })
      : new Response(JSON.stringify(String(url).endsWith("/password") ? { token: "t2", email: "g@prueba.pe", expiresAt: Date.now() + 1e9 } : { ok: true }), { status: 200 })));
    try {
      const { account } = await import("../../account/controller");
      await account.adoptar({ token: "t", email: "g@prueba.pe", expiresAt: Date.now() + 1e9 });
      expect(enlacePorRevisar()).toBeNull();
      falla = true;
      await expect(account.changePassword("mal", "nueva-clave-77")).rejects.toThrow();
      expect(enlacePorRevisar()).toBeNull();
      falla = false;
      await account.revokeOtherSessions();
      expect(enlacePorRevisar()?.motivo).toBe("sesiones");
      await account.changePassword("vieja", "nueva-clave-77");
      expect(enlacePorRevisar()?.motivo).toBe("clave");
    } finally { guardado.clear(); vi.unstubAllGlobals(); }
  });
});

describe("desde el perfil de la casa", () => {
  it("avisa en una fila que hay gastos del iPhone esperando en el perfil personal", () => {
    const html = renderToStaticMarkup(<PorResolver doc={emptyDoc()} onNavigate={() => {}} atajosEnOtroPerfil={{ cantidad: 3, onIr: () => {} }} />);
    expect(html).toContain("Por anotar");
    expect(html).toContain("Esperan en tu perfil personal");
    expect(html).toContain("<b>3</b>");
    expect(html).not.toMatch(/type="checkbox"|text-button|button-danger/);
  });

  it("sin gastos esperando no dice nada", () => {
    expect(renderToStaticMarkup(<PorResolver doc={emptyDoc()} onNavigate={() => {}} atajosEnOtroPerfil={{ cantidad: 0, onIr: () => {} }} />)).toBe("");
  });
});
