/* La guía de primeros pasos (Gonzalo, 2026-12-24: empezar «debe ser mucho más
 * fluido»). Entre crear la cuenta e Inicio: cuatro datos, uno por pantalla, con
 * la misma cara de la entrada. Antes esperaban dos tarjetas a la vez y el sueldo
 * y cada gasto fijo abrían una hoja de diez campos.
 *
 * Todo paso se puede dejar vacío. Lo escrito se guarda junto al terminar y,
 * mientras tanto, vive en un borrador del aparato: buscar el saldo en la app del
 * banco puede cerrar ésta. Lo que se omite sigue en Inicio, en «Para empezar». */

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent } from "react";
import { account } from "../account/controller";
import { ArteFlujo } from "../account/EntradaArte";
import { STARTER_FIXED, firstStepsForm, houseFixedExpenses, needsFirstStepsGuide, starterFixedIn } from "../data/firstSteps";
import { dayMonthLabel } from "../data/format";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import type { ProfileDocument, RecurringRule } from "../data/model";
import { isLive, ruleHasEnded } from "../data/selectors";
import { recurringTargetFor } from "../data/subcategoria";
import { todayISO } from "../data/dates";
import { retakeRows } from "../state/retakeView";
import { store } from "../state/useStore";
import { subcategoryColor } from "../visual-kit/categoryVisual";
import { FtMark } from "./Brand";
import { BalanceRow, WalletSwitches } from "./FirstSteps";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Glifo } from "./Glifo";

type Paso = "nombre" | "saldo" | "deudas" | "sueldo" | "fijos";
const TITULO: Record<Paso, string> = { nombre: "Perfil", saldo: "En tus cuentas hoy", deudas: "Deudas hoy", sueldo: "Sueldo", fijos: "Gastos fijos del mes" };
const FIJOS_CON_CASA = "Gastos fijos personales";
const INGRESOS = "Ingresos fijos";

const DIAS = [["15", "Día 15"], ["30", "Día 30"], ["31", "Fin de mes"], ["otro", "Otro día"]] as const;

interface Borrador {
  perfil: string; paso: number; nombre: string;
  saldos: Record<string, string>; medios: Record<string, boolean>;
  sueldo: string; dia: string; otroDia: string;
  fijos: Record<string, { monto?: string; dia?: string }>;
  deudas: Record<string, string>;
}
/* Lleva el prefijo de la app: cerrar la sesión también lo borra. */
const CLAVE = "flowtracker.primeros-pasos";
const vacio = (perfil: string): Borrador => ({ perfil, paso: 0, nombre: "", saldos: {}, medios: {}, sueldo: "", dia: "", otroDia: "", fijos: {}, deudas: {} });
/** Empezar de nuevo deja atrás lo que quedó a medio escribir. */
export const olvidarBorrador = () => localStorage.removeItem(CLAVE);
const leerBorrador = (perfil: string): Borrador => {
  try {
    const leido = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as Borrador | null;
    if (leido?.perfil === perfil) return { ...vacio(perfil), ...leido };
  } catch { /* ilegible: se empieza en blanco */ }
  return vacio(perfil);
};

const ESPERA_MAXIMA = 4_000;

/** "guia": mostrarla. "espera": la cuenta todavía se está poniendo al día y no se
 *  sabe si el perfil en blanco es el de verdad, o hay una invitación
 *  por aceptar: quien llega por una casa entra a la casa, y su guía lo espera en su
 *  perfil. Sin red se sigue a Inicio. */
export function usePrimerosPasos(doc: ProfileDocument, puede: boolean, conInvitacion = false): "guia" | "espera" | null {
  const cuenta = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const toca = puede && needsFirstStepsGuide(doc);
  const alDia = cuenta.phase === "ready" || cuenta.lastSyncedAt != null;
  const esperando = toca && (conInvitacion || (!alDia && cuenta.phase === "working"));
  const [vencida, setVencida] = useState(false);
  useEffect(() => {
    if (!esperando) return;
    const t = setTimeout(() => setVencida(true), ESPERA_MAXIMA);
    return () => clearTimeout(t);
  }, [esperando]);
  // Quien empieza de nuevo ya tenía su libro en este aparato: sin señal también se le
  // piden los saldos. En un perfil recién creado se espera a la cuenta.
  const deNuevo = doc.movements.length > 0;
  return !toca ? null : esperando ? (!vencida ? "espera" : deNuevo ? "guia" : null) : alDia || deNuevo ? "guia" : null;
}

const sinSimbolo = (minor: number, moneda: string) => formatMoney(minor, moneda).replace(/^[^\d]+/, "");
const colorDe = (doc: ProfileDocument, subcategoria: string) => {
  const sub = doc.categories.find((categoria) => categoria.id === recurringTargetFor(doc, subcategoria, "expense", todayISO()));
  return sub ? subcategoryColor(sub, doc.categoryGroups) : "var(--color-ink-muted)";
};

/** Al salir del campo, el monto queda escrito como en el banco: 1,500.00. */
const conMiles = (texto: string, moneda: string) => {
  const minor = texto.trim() ? parseMoneyToMinor(texto, moneda) : null;
  return minor == null || minor < 0 ? texto : sinSimbolo(minor, moneda);
};

const CADENCIA: Record<RecurringRule["cadence"], string> = { monthly: "", weekly: "Semanal", yearly: "Anual" };

/** Una fila de monto y día: un gasto común por llenar, o un fijo que ya estaba. */
interface Fila { id: string; label: string; emoji?: string; color: string; moneda: string; regla?: RecurringRule }

const diaValido = (texto: string) => /^\d{1,2}$/.test(texto) && Number(texto) >= 1 && Number(texto) <= 31;

/** Lo que la casa ya sabe de esta persona: se muestra y no se pregunta. */
export interface CasaEnLaGuia { nombre: string; fijos: ReturnType<typeof houseFixedExpenses>; aporte?: { fecha: string; montoMinor: number; moneda: string } }

export function PrimerosPasos({ doc, nombrePerfil, casa, onAvance }: {
  doc: ProfileDocument; nombrePerfil: string; casa?: CasaEnLaGuia;
  /** Al pasar del primer paso: el «Deshacer» de lo anterior ya no va. */
  onAvance?: () => void;
}) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const { accounts, wallets, bank } = firstStepsForm(doc);
  // Quien llegó invitado, o restableció su perfil, ya tiene nombre.
  const [pasos] = useState<Paso[]>(() => {
    const filas = retakeRows(doc, null, todayISO());
    return [...(nombrePerfil === "Personal" ? ["nombre" as const] : []), "saldo", ...(filas.cards.length + filas.loans.length > 0 ? ["deudas" as const] : []), "sueldo", "fijos"];
  });
  const [b, setB] = useState(() => leerBorrador(doc.profileId));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const poner = (cambio: Partial<Borrador>) => { setB((antes) => ({ ...antes, ...cambio })); setErrores({}); };
  // Sólo cambia cómo se ve lo escrito: no borra los avisos.
  const ordenar = (cambio: Partial<Borrador>) => setB((antes) => ({ ...antes, ...cambio }));
  useEffect(() => { try { localStorage.setItem(CLAVE, JSON.stringify(b)); } catch { /* sin sitio: queda en memoria */ } }, [b]);

  const indice = Math.min(b.paso, pasos.length - 1);
  const paso = pasos[indice]!;
  const ultimo = indice === pasos.length - 1;
  useEffect(() => { form.current?.querySelector<HTMLInputElement>("input:not([type=checkbox])")?.focus({ preventScroll: true }); window.scrollTo(0, 0); }, [paso]);

  const destino = bank ?? accounts[0];
  const monedaFija = destino?.currency ?? "PEN";
  const monto = (texto: string | undefined, en = monedaFija) => (texto?.trim() ? parseMoneyToMinor(texto, en) : undefined);
  const dia = b.dia === "otro" ? b.otroDia.trim() : b.dia;

  // Las deudas vienen escritas con lo que la app calcula: se corrige lo que difiera.
  const deudas = useMemo(() => {
    const { cards, loans } = retakeRows(doc, null, todayISO());
    const varias = (id: string) => cards.filter((row) => row.id === id).length > 1;
    return [...cards.map((row) => ({ ...row, tipo: "card" as const, nombre: varias(row.id) ? `${row.name}, ${simboloDeMoneda(row.currency)}` : row.name })), ...loans.map((row) => ({ ...row, tipo: "loan" as const, nombre: row.name }))];
  }, [doc]);
  const deudaEscrita = (fila: (typeof deudas)[number]) => b.deudas[fila.key] ?? sinSimbolo(Math.max(0, fila.appMinor), fila.currency);

  const filaDe = (regla: RecurringRule): Fila => {
    const sub = doc.categories.find((categoria) => categoria.id === regla.categoryId);
    return { id: regla.id, label: regla.label, regla, emoji: sub?.emoji ?? (regla.type === "income" ? "💼" : undefined), color: sub ? subcategoryColor(sub, doc.categoryGroups) : "var(--color-data-income)",
      moneda: regla.cardCurrency ?? doc.accounts.find((cuenta) => cuenta.id === regla.accountId)?.currency ?? doc.creditCards.find((tarjeta) => tarjeta.id === regla.cardId)?.currency ?? monedaFija };
  };
  const reglas = doc.recurringRules.filter((regla) => isLive(regla) && !ruleHasEnded(regla));
  const ingresos = reglas.filter((regla) => regla.type === "income").map(filaDe);
  // Lo que ya paga la casa entra en el aporte: aquí van sólo los de la persona.
  const propios = reglas.filter((regla) => regla.type === "expense").map(filaDe);
  const yaEstan = starterFixedIn(propios.map((fila) => fila.label));
  const comunes = STARTER_FIXED.filter((fijo) => !casa?.fijos.covered.has(fijo.id) && !yaEstan.has(fijo.id));
  const gastos: Fila[] = [...propios, ...comunes.map((fijo) => ({ id: fijo.id, label: fijo.label, emoji: fijo.emoji, color: colorDe(doc, fijo.subcategory), moneda: monedaFija }))];
  const montoDe = (fila: Fila) => b.fijos[fila.id]?.monto ?? (fila.regla ? sinSimbolo(fila.regla.amountMinor, fila.moneda) : "");
  const diaDe = (fila: Fila) => b.fijos[fila.id]?.dia ?? (fila.regla?.cadence === "monthly" && fila.regla.dueDay != null ? String(fila.regla.dueDay) : "");

  /** Un total sólo cuando todo se puede sumar: una moneda y un mismo plazo. */
  const total = (filas: { moneda: string; texto: string; mensual?: boolean }[]) => {
    const primera = filas[0]?.moneda ?? monedaFija;
    return filas.every((fila) => fila.moneda === primera && fila.mensual !== false)
      ? { minor: filas.reduce((suma, fila) => suma + Math.max(0, monto(fila.texto, fila.moneda) ?? 0), 0), moneda: primera } : null;
  };
  const totalDeFilas = (filas: Fila[]) => total(filas.map((fila) => ({ moneda: fila.moneda, texto: montoDe(fila), mensual: (fila.regla?.cadence ?? "monthly") === "monthly" })));
  const cifra = paso === "saldo" ? total(accounts.map((fila) => ({ moneda: fila.currency, texto: b.saldos[fila.id] ?? "" })))
    : paso === "deudas" ? total(deudas.map((fila) => ({ moneda: fila.currency, texto: deudaEscrita(fila) })))
      : paso === "fijos" ? totalDeFilas(gastos) : paso === "sueldo" && ingresos.length ? totalDeFilas(ingresos) : null;

  const filasDelPaso = paso === "fijos" ? gastos : paso === "sueldo" ? ingresos : [];
  const sinDia = filasDelPaso.some((fila) => montoDe(fila).trim() && !diaDe(fila).trim() && (fila.regla?.cadence ?? "monthly") === "monthly");

  const revisar = (): boolean => {
    const faltas: Record<string, string> = {};
    const NO_VALIDO = "Monto no válido. Ejemplo: 350 o 350.50";
    if (paso === "saldo") for (const fila of accounts) {
      const valor = monto(b.saldos[fila.id], fila.currency);
      if (valor === null || (valor !== undefined && valor < 0)) faltas[fila.id] = NO_VALIDO;
    }
    if (paso === "deudas") for (const fila of deudas) {
      const valor = monto(deudaEscrita(fila), fila.currency);
      if (valor === null || (valor !== undefined && valor < 0)) faltas[fila.key] = NO_VALIDO;
    }
    if (paso === "sueldo" && !ingresos.length && (b.sueldo.trim() || dia)) {
      if (!((monto(b.sueldo) ?? 0) > 0)) faltas.sueldo = b.sueldo.trim() ? NO_VALIDO : "Escribe el monto.";
      if (!dia) faltas.dia = b.dia === "otro" ? "Escribe el día." : "Elige el día de pago.";
      else if (!diaValido(dia)) faltas.dia = "Usa un día del 1 al 31.";
    }
    for (const fila of filasDelPaso) {
      const [escrito, vence] = [montoDe(fila).trim(), diaDe(fila).trim()];
      if (!escrito && (!vence || fila.regla)) continue;
      if (!((monto(escrito, fila.moneda) ?? 0) > 0)) faltas[fila.id] = escrito ? NO_VALIDO : "Escribe el monto.";
      if (vence && !diaValido(vence)) faltas[`${fila.id}-dia`] = "Usa un día del 1 al 31.";
    }
    setErrores(faltas);
    if (!Object.keys(faltas).length) return true;
    focusFirstInvalid(form.current);
    return false;
  };

  const terminar = () => {
    const hoy = todayISO();
    const medios = wallets.filter((medio) => b.medios[medio.id]).map((medio) => medio.id);
    const comun = { cadence: "monthly" as const, accountId: destino?.id, startDate: hoy };
    const sueldo = ingresos.length ? undefined : monto(b.sueldo);
    const conRegla = [...ingresos, ...gastos].filter((fila): fila is Fila & { regla: RecurringRule } => fila.regla != null);
    const corregidas = deudas.flatMap((fila) => {
      const minor = b.deudas[fila.key] == null ? undefined : monto(b.deudas[fila.key], fila.currency) ?? 0;
      return minor == null || minor === Math.max(0, fila.appMinor) ? [] : [{ fila, minor }];
    });
    const tarjetas = [...new Set(corregidas.filter(({ fila }) => fila.tipo === "card").map(({ fila }) => fila.id))];
    const guardado = store.completeFirstSteps({
      balances: accounts.some((fila) => b.saldos[fila.id]?.trim())
        ? accounts.map((fila) => ({ id: fila.id, balanceMinor: monto(b.saldos[fila.id], fila.currency) ?? 0 })) : [],
      wallets: bank && medios.length ? { instrumentIds: medios, accountId: bank.id } : undefined,
      rules: [
        ...(sueldo && diaValido(dia) ? [{ ...comun, label: "Sueldo", type: "income" as const, amountMinor: sueldo, dueDay: Number(dia), sourceId: recurringTargetFor(doc, "Sueldo", "income", hoy) || undefined }] : []),
        ...comunes.flatMap((fijo) => {
          const fila = b.fijos[fijo.id];
          const valor = monto(fila?.monto);
          const vence = fila?.dia?.trim() ?? "";
          return valor ? [{ ...comun, label: fijo.label, type: "expense" as const, amountMinor: valor, dueDay: diaValido(vence) ? Number(vence) : undefined,
            categoryId: recurringTargetFor(doc, fijo.subcategory, "expense", hoy) || undefined, paymentMethod: "debit" as const, behavior: "fixed" as const,
            fixedPayment: true, amountVaries: fijo.varies }] : [];
        })
      ],
      changedRules: conRegla.flatMap((fila) => {
        const valor = monto(montoDe(fila), fila.moneda);
        const vence = fila.regla.cadence === "monthly" && diaValido(diaDe(fila).trim()) ? Number(diaDe(fila)) : undefined;
        const igual = valor === fila.regla.amountMinor && (fila.regla.cadence !== "monthly" || vence === fila.regla.dueDay);
        return valor && !igual ? [{ id: fila.id, amountMinor: valor, dueDay: vence }] : [];
      }),
      removedRuleIds: conRegla.filter((fila) => !montoDe(fila).trim()).map((fila) => fila.id),
      debts: {
        cards: tarjetas.map((id) => ({ id, debtMinorByCurrency: Object.fromEntries(corregidas.filter(({ fila }) => fila.id === id).map(({ fila, minor }) => [fila.currency, minor])) })),
        loans: corregidas.filter(({ fila }) => fila.tipo === "loan").map(({ fila, minor }) => ({ id: fila.id, balanceMinor: minor }))
      }
    });
    if (!guardado) { setErrores({ general: store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez." }); return; }
    if (b.nombre.trim()) store.upsertProfile({ id: doc.profileId, name: b.nombre.trim() });
    olvidarBorrador();
  };

  const seguir = (event: FormEvent) => {
    event.preventDefault();
    if (!revisar()) return;
    onAvance?.();
    if (ultimo) terminar(); else poner({ paso: indice + 1 });
  };

  const filaDeMonto = (fila: Fila) => {
    const cambiar = (cambio: { monto?: string; dia?: string }) => poner({ fijos: { ...b.fijos, [fila.id]: { ...b.fijos[fila.id], ...cambio } } });
    const falla = [errores[fila.id], errores[`${fila.id}-dia`]].filter(Boolean).join(" ");
    const mensual = (fila.regla?.cadence ?? "monthly") === "monthly";
    return (
      <div key={fila.id} className="guia-fijo" role="group" aria-label={fila.label}>
        <span className="guia-fijo-nombre"><span className="guia-fijo-icono" style={{ "--tone": fila.color } as CSSProperties} aria-hidden="true"><Glifo emoji={fila.emoji} /></span><span>{fila.label}</span></span>
        <span className={`field ${errores[fila.id] ? "is-error" : ""}`.trim()}><span className="input-affix"><b>{simboloDeMoneda(fila.moneda)}</b>
          <input inputMode="decimal" autoComplete="off" placeholder="0.00" aria-label={`Monto de ${fila.label}`} value={montoDe(fila)} aria-invalid={errores[fila.id] ? true : undefined}
            aria-describedby={falla ? `${id}-${fila.id}` : undefined} onChange={(e) => cambiar({ monto: e.target.value })}
            onBlur={() => ordenar({ fijos: { ...b.fijos, [fila.id]: { ...b.fijos[fila.id], monto: conMiles(montoDe(fila), fila.moneda) } } })} />
        </span></span>
        {mensual ? <span className={`field ${errores[`${fila.id}-dia`] ? "is-error" : ""}`.trim()}><input inputMode="numeric" autoComplete="off" maxLength={2} placeholder="1 a 31" aria-label={`Día de pago de ${fila.label}, opcional`} value={diaDe(fila)} aria-invalid={errores[`${fila.id}-dia`] ? true : undefined}
          aria-describedby={falla ? `${id}-${fila.id}` : undefined} onChange={(e) => cambiar({ dia: e.target.value })} /></span>
          : <span className="guia-fijo-plazo">{CADENCIA[fila.regla!.cadence]}</span>}
        <FieldError id={`${id}-${fila.id}`}>{falla}</FieldError>
        {fila.regla && !montoDe(fila).trim() && !falla && <small className="guia-nota guia-fijo-retiro" role="status">{fila.label} se retira de los {paso === "sueldo" ? "ingresos" : "gastos"} fijos.</small>}
      </div>
    );
  };
  const cabeza = <div className="guia-fijos-cabeza" aria-hidden="true"><span /><span>Monto</span><span>Día</span></div>;
  const notas = sinDia && <small className="guia-nota" role="status">{paso === "sueldo" ? "Sin día de pago, el ingreso se cuenta por mes y no aparece en el calendario." : "Sin día de pago, el gasto se cuenta por mes y no se resta de tu dinero disponible."}</small>;

  return (
    <main className="acceso guia">
      <div className="acceso-marco">
        <header className="acceso-cara">
          <div className="acceso-marca"><FtMark aria-hidden="true" /><span>FlowTracker</span></div>
          <ArteFlujo />
          <p className="acceso-lema">{doc.movements.length ? "Empezar de nuevo" : "Primeros pasos"}</p>
        </header>
        <section className="acceso-panel" aria-labelledby={`${id}-titulo`}>
          <div className="guia-avance">
            <span className="guia-tramos" aria-hidden="true">{pasos.map((nombre, i) => <i key={nombre} className={i <= indice ? "es-hecho" : undefined} />)}</span>
            <span className="guia-cuenta"><span>Paso {indice + 1} de {pasos.length}</span><span>Opcional</span></span>
          </div>
          <form ref={form} className="acceso-form guia-form" onSubmit={seguir} noValidate>
            <div className="guia-paso" key={paso}>
              <div className="acceso-titulo guia-titulo">
                <h1 id={`${id}-titulo`} aria-live="polite">{paso === "fijos" && casa ? FIJOS_CON_CASA : paso === "sueldo" && ingresos.length ? INGRESOS : TITULO[paso]}</h1>
                {cifra && <strong className="guia-total" data-empty={cifra.minor === 0 || undefined}>{formatMoney(cifra.minor, cifra.moneda)}</strong>}
              </div>

              {paso === "nombre" && (
                <label className="field">
                  <span>Nombre</span>
                  <input value={b.nombre} maxLength={40} autoComplete="given-name" autoCapitalize="words" enterKeyHint="next" onChange={(e) => poner({ nombre: e.target.value })} />
                </label>
              )}

              {paso === "saldo" && <div className="first-steps-form">
                <div className="first-steps-accounts">
                  {accounts.map((fila) => <BalanceRow key={fila.id} row={fila} value={b.saldos[fila.id] ?? ""} error={errores[fila.id]} errorId={`${id}-${fila.id}`}
                    onChange={(valor) => poner({ saldos: { ...b.saldos, [fila.id]: valor } })}
                    onBlur={() => ordenar({ saldos: { ...b.saldos, [fila.id]: conMiles(b.saldos[fila.id] ?? "", fila.currency) } })} />)}
                </div>
                <WalletSwitches wallets={wallets} linked={b.medios} onChange={(medio, si) => poner({ medios: { ...b.medios, [medio]: si } })} />
              </div>}

              {paso === "deudas" && <div className="first-steps-form"><div className="first-steps-accounts">
                {deudas.map((fila) => (
                  <label key={fila.key} className={`field first-steps-account ${errores[fila.key] ? "is-error" : ""}`.trim()}>
                    <span className="first-steps-account-name"><span className="guia-fijo-icono" style={{ "--tone": "var(--color-data-outflow)" } as CSSProperties} aria-hidden="true"><Glifo emoji={fila.emoji ?? (fila.tipo === "card" ? "💳" : "🏦")} /></span>{fila.nombre}</span>
                    <span className="input-affix"><b>{simboloDeMoneda(fila.currency)}</b>
                      <input inputMode="decimal" enterKeyHint="done" autoComplete="off" placeholder="0.00" value={deudaEscrita(fila)} aria-invalid={errores[fila.key] ? true : undefined} aria-describedby={errores[fila.key] ? `${id}-${fila.key}` : undefined}
                        onChange={(e) => poner({ deudas: { ...b.deudas, [fila.key]: e.target.value } })} onBlur={() => ordenar({ deudas: { ...b.deudas, [fila.key]: conMiles(deudaEscrita(fila), fila.currency) } })} />
                    </span>
                    <FieldError id={`${id}-${fila.key}`}>{errores[fila.key]}</FieldError>
                  </label>
                ))}
              </div>
                <small className="guia-nota">Deuda total según los registros anteriores, con las cuotas por vencer.</small>
              </div>}

              {paso === "sueldo" && ingresos.length > 0 && <div className="guia-fijos">{cabeza}{ingresos.map(filaDeMonto)}{notas}</div>}

              {paso === "sueldo" && !ingresos.length && <>
                <label className={`field ${errores.sueldo ? "is-error" : ""}`.trim()}>
                  <span>Monto mensual</span>
                  <span className="input-affix"><b>{simboloDeMoneda(monedaFija)}</b>
                    <input inputMode="decimal" autoComplete="off" placeholder="0.00" value={b.sueldo} aria-invalid={errores.sueldo ? true : undefined} aria-describedby={errores.sueldo ? `${id}-sueldo` : undefined}
                      onChange={(e) => poner({ sueldo: e.target.value })} onBlur={() => ordenar({ sueldo: conMiles(b.sueldo, monedaFija) })} />
                  </span>
                  <FieldError id={`${id}-sueldo`}>{errores.sueldo}</FieldError>
                </label>
                <div className={`field ${errores.dia ? "is-error" : ""}`.trim()}>
                  <span id={`${id}-dias`}>Día de pago</span>
                  <div className="guia-dias" role="radiogroup" aria-labelledby={`${id}-dias`}>
                    {DIAS.map(([valor, nombre]) => (
                      <button key={valor} type="button" role="radio" aria-checked={b.dia === valor} className={`scope-chip ${b.dia === valor ? "is-on" : ""}`.trim()}
                        onClick={() => poner({ dia: b.dia === valor ? "" : valor })}>{nombre}</button>
                    ))}
                  </div>
                  {b.dia === "otro" && <input autoFocus inputMode="numeric" maxLength={2} placeholder="1 a 31" aria-label="Día del mes" value={b.otroDia} aria-invalid={errores.dia ? true : undefined}
                    aria-describedby={errores.dia ? `${id}-dia` : undefined} onChange={(e) => poner({ otroDia: e.target.value })} />}
                  <FieldError id={`${id}-dia`}>{errores.dia}</FieldError>
                </div>
              </>}

              {paso === "fijos" && (
                <div className="guia-fijos">
                  {cabeza}
                  {gastos.map(filaDeMonto)}
                  {casa && (casa.aporte || casa.fijos.labels.length > 0) && (
                    <section className="guia-casa" aria-labelledby={`${id}-casa`}>
                      <h2 id={`${id}-casa`}>{casa.nombre}</h2>
                      <dl>
                        {casa.aporte && <div><dt>Próximo aporte<small>{dayMonthLabel(casa.aporte.fecha)}</small></dt><dd><strong>{formatMoney(casa.aporte.montoMinor, casa.aporte.moneda)}</strong></dd></div>}
                        {casa.fijos.labels.length > 0 && <div><dt>Gastos fijos</dt><dd>{casa.fijos.labels.join(", ")}</dd></div>}
                      </dl>
                    </section>
                  )}
                  {notas}
                </div>
              )}
            </div>
            {errores.general && <p className="form-error" role="alert">{errores.general}</p>}
            <div className="acceso-otras guia-acciones">
              {indice > 0 && <button type="button" className="button-secondary" onClick={() => poner({ paso: indice - 1 })}>Atrás</button>}
              <button type="submit" className="button-primary">{ultimo ? "Ir a Inicio" : "Continuar"}</button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
