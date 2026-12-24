/* El saldo con que cerró el ciclo de la casa: una línea en «Cuenta común» y la
 * hoja con sus tres destinos (CAS-70). Propone conservarlo y no interrumpe. */
import { useId, useState, type FormEvent } from "react";
import { publishAviso } from "../account/session";
import { monthName } from "../data/format";
import type { HouseSaldo, SaldoDestino } from "../data/houseSaldo";
import { formatMoney } from "../data/money";
import { store } from "../state/useStore";
import { FieldError } from "./FormFeedback";
import { Opcion } from "./HojaTarjeta";
import type { HouseMember } from "./HouseholdHome";
import { HojaPie } from "./HojaPie";

const savingsName = (saldo: HouseSaldo) => saldo.savings?.name ?? "Ahorro de la casa";

export function SaldoLine({ saldo, currency, onOpen }: { saldo: HouseSaldo; currency: string; onOpen: () => void }) {
  const mes = monthName(saldo.cycle);
  const destino = saldo.destino === "ahorro" ? `En ${savingsName(saldo)}`
    : saldo.destino === "descontar" ? `Descuento en los depósitos de ${monthName(saldo.discountCycle)}` : "En la cuenta común";
  return (
    <div className="house-sin-registrar house-saldo" role="group" aria-label={`Saldo de ${mes}`}>
      <span><strong>Saldo de {mes}: {formatMoney(saldo.amountMinor, currency)}</strong><small>{destino}</small></span>
      <button type="button" className="button-secondary" onClick={onOpen} aria-haspopup="dialog" aria-label={`Destino del saldo de ${mes}`}>Destino</button>
    </div>
  );
}

export function SaldoForm({ saldo, members, currency, onDone }: { saldo: HouseSaldo; members: HouseMember[]; currency: string; onDone: () => void }) {
  const id = useId();
  const [destino, setDestino] = useState<SaldoDestino>(saldo.destino);
  const [error, setError] = useState<string>();
  const m = (minor: number) => formatMoney(minor, currency);
  const pick = (next: SaldoDestino) => { setDestino(next); setError(undefined); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!store.setHouseSaldo(destino)) { setError(store.getSnapshot().notice?.message ?? "No se pudo guardar el destino."); return; }
    if (destino !== saldo.destino) {
      const mes = monthName(saldo.cycle);
      publishAviso({ undo: true, message: destino === "ahorro" ? `Saldo de ${mes} transferido a ${savingsName(saldo)}.`
        : destino === "descontar" ? `Saldo de ${mes} descontado de los depósitos de ${monthName(saldo.discountCycle)}.` : `Saldo de ${mes} conservado en la cuenta común.` });
    }
    onDone();
  };
  return (
    <form className="hoja-tarjeta" onSubmit={submit}>
      <div className="partida-detail-figure">
        <strong>{m(saldo.amountMinor)}</strong>
        <small>al cierre del ciclo</small>
      </div>
      <section className="hoja-bloque">
        <h3 id={`${id}-destino`}>Destino</h3>
        <div className="hoja-opciones" role="radiogroup" aria-labelledby={`${id}-destino`}>
          <Opcion on={destino === "conservar"} disabled={saldo.locked} onPick={() => pick("conservar")} title="Conservar" hint="En la cuenta común" />
          <Opcion on={destino === "descontar"} disabled={saldo.locked} onPick={() => pick("descontar")} title="Descontar del próximo depósito" hint={`Depósitos de ${monthName(saldo.discountCycle)}`} />
          <Opcion on={destino === "ahorro"} disabled={saldo.locked || !saldo.canSave} onPick={() => pick("ahorro")} title="Pasar a Ahorro"
            hint={saldo.canSave ? `Transferencia de hoy a ${savingsName(saldo)}` : "Monto mayor al saldo actual de la cuenta común"} />
        </div>
      </section>
      {destino === "descontar" && (
        <dl className="house-datos house-cuenta" aria-label="Descuento por persona">
          {saldo.parts.map((part) => <div key={part.profileId}><dt>{members.find((member) => member.id === part.profileId)?.name ?? "Integrante"}</dt><dd>−{m(part.amountMinor)}</dd></div>)}
        </dl>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
      {saldo.locked ? <p className="house-quiet">Descuento usado en un depósito registrado</p> : <HojaPie><button className="button-primary" type="submit">Guardar</button></HojaPie>}
    </form>
  );
}
