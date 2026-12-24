/* La guía de primeros pasos (Gonzalo, 2026-12-24: empezar «debe ser mucho más
 * fluido»). Entre crear la cuenta e Inicio: cuatro datos, uno por pantalla, con
 * la misma cara de la entrada. Antes esperaban dos tarjetas a la vez y el sueldo
 * y cada gasto fijo abrían una hoja de diez campos.
 *
 * Todo paso se puede dejar vacío. Lo escrito se guarda junto al terminar y,
 * mientras tanto, vive en un borrador del aparato: buscar el saldo en la app del
 * banco puede cerrar ésta. Lo que se omite sigue en Inicio, en «Para empezar». */

import { useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent } from "react";
import { account } from "../account/controller";
import { ArteFlujo } from "../account/EntradaArte";
import { STARTER_FIXED, firstStepsForm, houseFixedExpenses, needsFirstStepsGuide } from "../data/firstSteps";
import { dayMonthLabel } from "../data/format";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import type { ProfileDocument } from "../data/model";
import { recurringTargetFor } from "../data/subcategoria";
import { todayISO } from "../data/dates";
import { store } from "../state/useStore";
import { subcategoryColor } from "../visual-kit/categoryVisual";
import { FtMark } from "./Brand";
import { BalanceRow, WalletSwitches } from "./FirstSteps";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Glifo } from "./Glifo";

type Paso = "nombre" | "saldo" | "sueldo" | "fijos";
const TITULO: Record<Paso, string> = { nombre: "Perfil", saldo: "Dinero disponible hoy", sueldo: "Sueldo", fijos: "Gastos fijos del mes" };
const FIJOS_CON_CASA = "Gastos fijos personales";

const DIAS = [["15", "Día 15"], ["30", "Día 30"], ["31", "Fin de mes"], ["otro", "Otro día"]] as const;

interface Borrador {
  perfil: string; paso: number; nombre: string;
  saldos: Record<string, string>; medios: Record<string, boolean>;
  sueldo: string; dia: string; otroDia: string;
  fijos: Record<string, { monto?: string; dia?: string }>;
}
/* Lleva el prefijo de la app: cerrar la sesión también lo borra. */
const CLAVE = "flowtracker.primeros-pasos";
const vacio = (perfil: string): Borrador => ({ perfil, paso: 0, nombre: "", saldos: {}, medios: {}, sueldo: "", dia: "", otroDia: "", fijos: {} });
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
  return !toca ? null : esperando ? (vencida ? null : "espera") : alDia ? "guia" : null;
}

/** Al salir del campo, el monto queda escrito como en el banco: 1,500.00. */
const conMiles = (texto: string, moneda: string) => {
  const minor = texto.trim() ? parseMoneyToMinor(texto, moneda) : null;
  return minor == null || minor < 0 ? texto : formatMoney(minor, moneda).replace(/^[^\d]+/, "");
};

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
  const [pasos] = useState<Paso[]>(() => (nombrePerfil === "Personal" ? ["nombre", "saldo", "sueldo", "fijos"] : ["saldo", "sueldo", "fijos"]));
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

  const moneda = accounts[0]?.currency ?? "PEN";
  const destino = bank ?? accounts[0];
  const monedaFija = destino?.currency ?? "PEN";
  const monto = (texto: string | undefined, en = monedaFija) => (texto?.trim() ? parseMoneyToMinor(texto, en) : undefined);
  const totalSaldos = accounts.reduce((suma, fila) => suma + Math.max(0, monto(b.saldos[fila.id], fila.currency) ?? 0), 0);
  // Lo que ya paga la casa entra en el aporte: aquí van sólo los de la persona.
  const fijos = STARTER_FIXED.filter((fijo) => !casa?.fijos.covered.has(fijo.id));
  const totalFijos = fijos.reduce((suma, fijo) => suma + Math.max(0, monto(b.fijos[fijo.id]?.monto) ?? 0), 0);
  const dia = b.dia === "otro" ? b.otroDia.trim() : b.dia;

  const sinDia = fijos.some((fijo) => b.fijos[fijo.id]?.monto?.trim() && !b.fijos[fijo.id]?.dia?.trim());

  const revisar = (): boolean => {
    const faltas: Record<string, string> = {};
    const NO_VALIDO = "Monto no válido. Ejemplo: 350 o 350.50";
    if (paso === "saldo") for (const fila of accounts) {
      const valor = monto(b.saldos[fila.id], fila.currency);
      if (valor === null || (valor !== undefined && valor < 0)) faltas[fila.id] = NO_VALIDO;
    }
    if (paso === "sueldo" && (b.sueldo.trim() || dia)) {
      if (!((monto(b.sueldo) ?? 0) > 0)) faltas.sueldo = b.sueldo.trim() ? NO_VALIDO : "Escribe el monto.";
      if (!dia) faltas.dia = b.dia === "otro" ? "Escribe el día." : "Elige el día de pago.";
      else if (!diaValido(dia)) faltas.dia = "Usa un día del 1 al 31.";
    }
    if (paso === "fijos") for (const fijo of fijos) {
      const fila = b.fijos[fijo.id];
      if (!fila?.monto?.trim() && !fila?.dia?.trim()) continue;
      if (!((monto(fila.monto) ?? 0) > 0)) faltas[fijo.id] = fila.monto?.trim() ? NO_VALIDO : "Escribe el monto.";
      if (fila.dia?.trim() && !diaValido(fila.dia.trim())) faltas[`${fijo.id}-dia`] = "Usa un día del 1 al 31.";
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
    const sueldo = monto(b.sueldo);
    const guardado = store.completeFirstSteps({
      balances: accounts.some((fila) => b.saldos[fila.id]?.trim())
        ? accounts.map((fila) => ({ id: fila.id, balanceMinor: monto(b.saldos[fila.id], fila.currency) ?? 0 })) : [],
      wallets: bank && medios.length ? { instrumentIds: medios, accountId: bank.id } : undefined,
      rules: [
        ...(sueldo && diaValido(dia) ? [{ ...comun, label: "Sueldo", type: "income" as const, amountMinor: sueldo, dueDay: Number(dia), sourceId: recurringTargetFor(doc, "Sueldo", "income", hoy) || undefined }] : []),
        ...fijos.flatMap((fijo) => {
          const fila = b.fijos[fijo.id];
          const valor = monto(fila?.monto);
          const vence = fila?.dia?.trim() ?? "";
          return valor ? [{ ...comun, label: fijo.label, type: "expense" as const, amountMinor: valor, dueDay: diaValido(vence) ? Number(vence) : undefined,
            categoryId: recurringTargetFor(doc, fijo.subcategory, "expense", hoy) || undefined, paymentMethod: "debit" as const, behavior: "fixed" as const,
            fixedPayment: true, amountVaries: fijo.varies }] : [];
        })
      ]
    });
    if (!guardado) { setErrores({ general: store.getSnapshot().notice?.message ?? "No se pudo guardar." }); return; }
    if (b.nombre.trim()) store.upsertProfile({ id: doc.profileId, name: b.nombre.trim() });
    localStorage.removeItem(CLAVE);
  };

  const seguir = (event: FormEvent) => {
    event.preventDefault();
    if (!revisar()) return;
    onAvance?.();
    if (ultimo) terminar(); else poner({ paso: indice + 1 });
  };

  const colorDe = (subcategoria: string) => {
    const sub = doc.categories.find((categoria) => categoria.id === recurringTargetFor(doc, subcategoria, "expense", todayISO()));
    return sub ? subcategoryColor(sub, doc.categoryGroups) : "var(--color-ink-muted)";
  };

  return (
    <main className="acceso guia">
      <div className="acceso-marco">
        <header className="acceso-cara">
          <div className="acceso-marca"><FtMark aria-hidden="true" /><span>FlowTracker</span></div>
          <ArteFlujo />
          <p className="acceso-lema">Primeros pasos</p>
        </header>
        <section className="acceso-panel" aria-labelledby={`${id}-titulo`}>
          <div className="guia-avance">
            <span className="guia-tramos" aria-hidden="true">{pasos.map((nombre, i) => <i key={nombre} className={i <= indice ? "es-hecho" : undefined} />)}</span>
            <span className="guia-cuenta"><span>Paso {indice + 1} de {pasos.length}</span><span>Opcional</span></span>
          </div>
          <form ref={form} className="acceso-form guia-form" onSubmit={seguir} noValidate>
            <div className="guia-paso" key={paso}>
              <div className="acceso-titulo guia-titulo">
                <h1 id={`${id}-titulo`} aria-live="polite">{paso === "fijos" && casa ? FIJOS_CON_CASA : TITULO[paso]}</h1>
                {paso === "saldo" && <strong className="guia-total" data-empty={totalSaldos === 0 || undefined}>{formatMoney(totalSaldos, moneda)}</strong>}
                {paso === "fijos" && <strong className="guia-total" data-empty={totalFijos === 0 || undefined}>{formatMoney(totalFijos, monedaFija)}</strong>}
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

              {paso === "sueldo" && <>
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
                  <div className="guia-fijos-cabeza" aria-hidden="true"><span /><span>Monto</span><span>Día</span></div>
                  {fijos.map((fijo) => {
                    const fila = b.fijos[fijo.id] ?? {};
                    const cambiar = (cambio: { monto?: string; dia?: string }) => poner({ fijos: { ...b.fijos, [fijo.id]: { ...fila, ...cambio } } });
                    const falla = [errores[fijo.id], errores[`${fijo.id}-dia`]].filter(Boolean).join(" ");
                    return (
                      <div key={fijo.id} className="guia-fijo" role="group" aria-label={fijo.label}>
                        <span className="guia-fijo-nombre"><span className="guia-fijo-icono" style={{ "--tone": colorDe(fijo.subcategory) } as CSSProperties} aria-hidden="true"><Glifo emoji={fijo.emoji} /></span>{fijo.label}</span>
                        <span className={`field ${errores[fijo.id] ? "is-error" : ""}`.trim()}><span className="input-affix"><b>{simboloDeMoneda(monedaFija)}</b>
                          <input inputMode="decimal" autoComplete="off" placeholder="0.00" aria-label={`Monto de ${fijo.label}`} value={fila.monto ?? ""} aria-invalid={errores[fijo.id] ? true : undefined}
                            aria-describedby={falla ? `${id}-${fijo.id}` : undefined} onChange={(e) => cambiar({ monto: e.target.value })} onBlur={() => ordenar({ fijos: { ...b.fijos, [fijo.id]: { ...fila, monto: conMiles(fila.monto ?? "", monedaFija) } } })} />
                        </span></span>
                        <span className={`field ${errores[`${fijo.id}-dia`] ? "is-error" : ""}`.trim()}><input inputMode="numeric" autoComplete="off" maxLength={2} placeholder="1 a 31" aria-label={`Día de pago de ${fijo.label}, opcional`} value={fila.dia ?? ""} aria-invalid={errores[`${fijo.id}-dia`] ? true : undefined}
                          aria-describedby={falla ? `${id}-${fijo.id}` : undefined} onChange={(e) => cambiar({ dia: e.target.value })} /></span>
                        <FieldError id={`${id}-${fijo.id}`}>{falla}</FieldError>
                      </div>
                    );
                  })}
                  {casa && (casa.aporte || casa.fijos.labels.length > 0) && (
                    <section className="guia-casa" aria-labelledby={`${id}-casa`}>
                      <h2 id={`${id}-casa`}>{casa.nombre}</h2>
                      <dl>
                        {casa.aporte && <div><dt>Próximo aporte<small>{dayMonthLabel(casa.aporte.fecha)}</small></dt><dd><strong>{formatMoney(casa.aporte.montoMinor, casa.aporte.moneda)}</strong></dd></div>}
                        {casa.fijos.labels.length > 0 && <div><dt>Gastos fijos</dt><dd>{casa.fijos.labels.join(", ")}</dd></div>}
                      </dl>
                    </section>
                  )}
                  {sinDia && <small className="guia-nota" role="status">Sin día de pago, el gasto no entra en el pronóstico.</small>}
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
